import { describe, expect, it } from 'vitest'
import { CommandSchema, mulDivFloor, TechCommandSchema, type Command, type WeeklyReport } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { applyTechCommand, createInitialState, resolveWeek, riskFixedReserve, startMatch, validateCommands } from '@tc/sim-core'
import { experimentContent } from '../src/experiments/beta-common.ts'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import { service2Player } from '../src/service2-player.ts'
import { techPlayer, TechDecisionSchema, type TechDecision } from '../src/tech-player.ts'

function fixture(seed = 1, regionId = 'industrial', categoryId = 'C01') {
  const content = experimentContent(loadContent('an-phu-beta'))
  const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId, categoryId }], content, 30_000)
  state.round = 10
  const player = state.companies[0]!, tech = state.techState!.companies[0]!
  tech.shop.week = 10
  tech.shop.offers = tech.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot,
    generatedWeek: 10, refreshIndex: 0, status: 'EMPTY' as const, reason: 'NO_ELIGIBLE_PRODUCT' as const }))
  const sku = content.skus.find(row => row.categoryId === player.categoryId)!
  const warehouse = player.workforce.filter(row => row.role === 'warehouse').reduce((sum, row) => sum + row.headcount, 0)
  const capacity = warehouse * content.roles.find(row => row.role === 'warehouse')!.dailyCapacity * 7
  const report: WeeklyReport = { matchId: state.matchId, companyId: player.id, round: 9,
    kpi: { cash: player.cash, profitLastWeek: 0, marketShareBps: 1000 }, alerts: [],
    clusterSku: [{ clusterId: content.outlets.find(row => row.id === player.partnerOutletIds[0])!.clusterId,
      skuId: sku.id, delivered: capacity, shelfSold: capacity, warehouseStock: 10_000, shelfStock: 0, stockoutDays: 2 }],
    revenue: capacity * 100_000, shelfValueSold: capacity * 110_000, cashCollected: 0, receivablesOpen: 100_000_000,
    wages: 9_000_000, competitors: [], ownStockoutDays: 2 }
  state.gtOrders = [{ id: 'backlog', companyId: player.id, outletId: player.partnerOutletIds[0]!, clusterId: report.clusterSku[0]!.clusterId,
    skuId: sku.id, qty: capacity, remainingQty: capacity, wholesalePriceVnd: sku.wholesalePriceVnd, shelfPriceVnd: sku.shelfPriceVnd,
    orderedDay: 56, deliveryDay: 57, receivableDays: 7 }]
  state.inventoryLots.filter(row => row.skuId === sku.id && row.location.kind === 'WAREHOUSE').forEach(row => { row.qty = 10_000; row.expiryDay = 364 })
  state.ledgerBalances[0]!.balances.inventory = state.inventoryLots.filter(row => row.owner.kind === 'COMPANY' && row.owner.companyId === player.id)
    .reduce((sum, row) => sum + row.qty * row.unitCostVnd, 0)
  const ctx = { seed, content: content.tech!, durationWeeks: 52 as const, business: { company: player, content } }
  const offer = (productId: string, slot = 2, targetStars: 1 | 2 | 3 = 1) => {
    const old = tech.shop.offers[slot - 1]!
    const product = content.tech!.products.find(row => row.id === productId)!
    tech.shop.offers[slot - 1] = { offerId: old.offerId, slot: old.slot, generatedWeek: 10, refreshIndex: 0,
      status: 'AVAILABLE', productId: product.id, targetStars,
      priceVnd: content.tech!.families.find(row => row.id === product.familyId)!.basePriceVnd * targetStars }
    return { type: 'BUY_OFFER' as const, offerId: old.offerId, equip: true }
  }
  const own = (familyId: 'dms' | 'erp' | 'hrms', stars: 1 | 2 | 3) => {
    const step = applyTechCommand(ctx, tech,
      { type: 'BUY_DIRECT_ACTIVE', productId: `misa_${familyId}`, equip: true }, player.cash)
    Object.assign(tech, step.company)
    const owned = tech.products.find(row => row.familyId === familyId)!
    owned.stars = stars
    owned.purchasePaymentsVnd = Array.from({ length: stars }, (_, index) => content.tech!.families.find(row => row.id === familyId)!.basePriceVnd * (index + 1))
  }
  const run = (previous: WeeklyReport | undefined = report, tier1Only = false, coverDays = 0, rerolls: 'none' | 'one' | 'max' = 'none') => {
    const before = structuredClone(state)
    const commands = techPlayer(state, content, previous, coverDays, config, tier1Only, rerolls)
    expect(commands.every(command => CommandSchema.safeParse(command).success)).toBe(true)
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    expect(state).toEqual(before)
    return commands
  }
  return { content, config, ctx, state, player, tech, sku, report, capacity, offer, own, run }
}
const purchases = (commands: Command[]) => commands.filter(row => row.type === 'BUY_DIRECT_ACTIVE' || row.type === 'BUY_OFFER')

describe('T367 live benefits and decisions', () => {
  it.each(['crm', 'wms', 'camera_ai', 'rpa'] as const)('ERROR tech-player-live-%s seed=1 week=10: values only an observable eligible base', familyId => {
    const f = fixture()
    f.state.gtOrders = []
    f.report.clusterSku[0]!.delivered = 1000
    const family = f.content.tech!.families.find(row => row.id === familyId)!
    family.basePriceVnd = 100
    family.stars.forEach(star => { star.weeklyFeeVnd = 1 })
    const receipt = f.state.inventoryLots.find(row => row.skuId === f.sku.id && row.location.kind === 'WAREHOUSE')!
    receipt.receivedDay = 60
    const buy = f.offer(`vnpt_${familyId}`.replace('vnpt_rpa', 'misa_rpa'))
    const decisions: TechDecision[] = []
    const commands = techPlayer(f.state, f.content, f.report, 0, f.config, familyId === 'crm', 'none', row => decisions.push(row))
    expect(commands).toContainEqual(buy)
    expect(validateCommands(f.state, f.player.id, commands, f.content, f.config).rejected).toEqual([])
    const decision = decisions.find(row => row.familyId === familyId)!
    expect(TechDecisionSchema.safeParse(decision).success).toBe(true)
    expect(decision).toMatchObject({ decision: 'BUY', reason: 'BOUGHT', priceVnd: 100, remainingFeesVnd: 42 })
    expect(decision.estimatedGainVnd).toBeGreaterThan(decision.totalCostVnd)
    if (familyId === 'crm') f.report.clusterSku[0]!.shelfSold = 0
    if (familyId === 'wms') receipt.receivedDay = 1
    if (familyId === 'camera_ai') f.content.techOperatingBases!.weeklyWarehouseTheftBps = 0
    if (familyId === 'rpa') f.content.techOperatingBases!.adminMinutesPerOrder = 0
    expect(purchases(f.run(f.report, familyId === 'crm'))).not.toContainEqual(buy)
  })

  it('ERROR tech-player-decision-purity seed=1 week=10: telemetry does not change commands or state, stale evidence has no gain', () => {
    const f = fixture(), before = structuredClone(f.state)
    f.offer('vnpt_wms')
    const offered = structuredClone(f.state), decisions: TechDecision[] = []
    const plain = techPlayer(f.state, f.content, f.report, 0, f.config)
    const logged = techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => decisions.push(row))
    expect(logged).toEqual(plain); expect(f.state).toEqual(offered)
    expect(decisions.some(row => row.reason === 'BOUGHT')).toBe(true)
    expect(decisions.some(row => row.reason === 'NO_LIVE_GAIN')).toBe(true)
    f.report.companyId = 'other'
    const stale: TechDecision[] = []
    techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => stale.push(row))
    expect(stale.every(row => row.decision === 'SKIP' && row.estimatedGainVnd === 0)).toBe(true)
    expect(before.companies).toEqual(f.state.companies)
  })

  it('ERROR tech-player-retention-cap seed=1 week=10: no marginal CRM gain at the retention ceiling', () => {
    const f = fixture(); f.state.gtOrders = []; f.report.clusterSku[0]!.delivered = 1000
    f.content.techOperatingBases!.repeatOrderRetentionBps = 9500
    const family = f.content.tech!.families.find(row => row.id === 'crm')!
    family.basePriceVnd = 1; family.stars.forEach(row => { row.weeklyFeeVnd = 0 })
    const buy = f.offer('vnpt_crm')
    expect(purchases(f.run(f.report, true))).not.toContainEqual(buy)
  })
})

describe('T353 techPlayer', () => {
  it.each([1, 2])('ERROR tech-player-wms seed=%i week=10: buys a profitable visible WMS only with stock-backed capacity saturation', seed => {
    const f = fixture(seed), buy = f.offer('vnpt_wms')
    expect(f.run()).toContainEqual(buy)
    f.report.clusterSku[0]!.delivered = f.capacity - 1
    expect(f.run()).not.toContainEqual(buy)
    f.report.clusterSku[0]!.delivered = f.capacity
    f.state.gtOrders = []
    expect(f.run()).not.toContainEqual(buy)
  })

  it('ERROR tech-player-wms-stock seed=1 week=10: demand without usable matching stock is not a picking bottleneck', () => {
    const f = fixture(), buy = f.offer('vnpt_wms')
    for (const lot of f.state.inventoryLots) if (lot.skuId === f.sku.id) lot.qty = 0
    expect(f.run()).not.toContainEqual(buy)
  })

  it.each(['expired', 'future', 'thin', 'other-owner'] as const)('ERROR tech-player-wms-usable-stock seed=1 week=10: %s inventory cannot fund the projected extra throughput', kind => {
    const f = fixture(), buy = f.offer('vnpt_wms')
    f.content.operations!.hrms!.advancedContent.trainingPrograms = []
    for (const lot of f.state.inventoryLots) if (lot.skuId === f.sku.id && lot.location.kind === 'WAREHOUSE') {
      if (kind === 'expired') lot.expiryDay = 63
      if (kind === 'future') lot.receivedDay = 65
      if (kind === 'thin') lot.qty = 1
      if (kind === 'other-owner') lot.owner = { kind: 'COMPANY', companyId: 'rival' }
    }
    expect(f.run()).not.toContainEqual(buy)
  })

  it('ERROR tech-player-wms-profit seed=1 week=10: stock-backed saturation alone does not justify unprofitable WMS', () => {
    const f = fixture(), buy = f.offer('vnpt_wms')
    f.report.revenue = 1
    expect(f.run()).not.toContainEqual(buy)
  })

  it('ERROR tech-player-wms-upgrade seed=1 week=10: evaluates marginal capacity and fees instead of buying every upgrade', () => {
    const f = fixture(), buy = f.offer('vnpt_wms')
    const step = applyTechCommand(f.ctx, f.tech, TechCommandSchema.parse(buy), f.player.cash)
    Object.assign(f.tech, step.company)
    const upgrade = f.offer('vnpt_wms', 3, 2)
    f.report.clusterSku[0]!.delivered = Math.floor(f.capacity * 1.05)
    expect(f.run()).toContainEqual(upgrade)
    f.report.clusterSku[0]!.delivered = f.capacity
    expect(f.run()).not.toContainEqual(upgrade)
  })

  it('ERROR tech-player-tms seed=1 week=10: buys only when the observed variable GT freight share pays for price and upkeep', () => {
    const f = fixture(), buy = f.offer('vnpt_tms')
    f.content.logisticsPerPackVnd = 1
    expect(f.run()).not.toContainEqual(buy)
    // The break-even share is derived from the catalogue price, 8% saving and remaining weeks, not a new balance constant.
    const family = f.content.tech!.families.find(row => row.id === 'tms')!
    if (family.kind !== 'PASSIVE') throw new Error('ERROR tech-player-tms-family seed=1 week=10')
    const savingBps = family.stars[0].effects.find(row => row.metric === 'transport_cost')!.value
    const weeks = 42
    const rate = Math.ceil((family.basePriceVnd + family.stars[0].weeklyFeeVnd * weeks) * 10_000 / (f.capacity * savingBps * weeks))
    f.content.logisticsPerPackVnd = rate - 1
    expect(f.run()).not.toContainEqual(buy)
    f.content.logisticsPerPackVnd = rate + 1
    expect(f.run()).toContainEqual(buy)
    f.report.clusterSku[0]!.delivered = 0
    expect(f.run()).not.toContainEqual(buy)
  })

  it.each(['wrong-owner', 'stale', 'wrong-match', 'absent'] as const)('ERROR tech-player-report seed=1 week=10: ignores %s report evidence', kind => {
    const f = fixture(), buy = f.offer('vnpt_wms')
    if (kind === 'wrong-owner') f.report.companyId = 'rival'
    if (kind === 'stale') f.report.round = 8
    if (kind === 'wrong-match') f.report.matchId = 'other'
    const commands = kind === 'absent' ? techPlayer(f.state, f.content, undefined, 0, f.config) : f.run()
    expect(commands).not.toContainEqual(buy)
    expect(purchases(commands)).toEqual([])
  })

  it('ERROR tech-player-hrms-plan seed=1 week=10: buys HRMS1 only for a funded profitable training path and focuses its 2-star upgrade', () => {
    const f = fixture()
    const commands = f.run()
    expect(commands).toContainEqual({ type: 'BUY_DIRECT_ACTIVE', productId: 'fpt_hrms', equip: true })
    expect(commands).toContainEqual({ type: 'SET_TECH_FOCUS', productId: 'fpt_hrms' })
    expect(commands.some(row => row.type === 'TRAIN_STAFF')).toBe(false)
    f.report.clusterSku[0]!.delivered = 1
    expect(purchases(f.run())).toEqual([])
  })

  it('ERROR tech-player-hrms-training seed=1 week=10: trains one binding warehouse worker at 2 stars, not idle labour or every worker', () => {
    const f = fixture(); f.own('hrms', 2)
    const commands = f.run()
    expect(commands.filter(row => row.type === 'TRAIN_STAFF')).toHaveLength(1)
    expect(commands.find(row => row.type === 'TRAIN_STAFF')).toMatchObject({ regionId: f.player.regionId, count: 1 })
    f.report.clusterSku[0]!.delivered = 1
    expect(f.run().some(row => row.type === 'TRAIN_STAFF')).toBe(false)
  })

  it('ERROR tech-player-hrms-upgrade seed=1 week=10: takes a useful 2-star offer but cannot use the new entitlement in the same draft', () => {
    const f = fixture(); f.own('hrms', 1)
    const buy = f.offer('misa_hrms', 1, 2), commands = f.run()
    expect(commands).toContainEqual(buy)
    expect(commands.some(row => row.type === 'TRAIN_STAFF')).toBe(false)
    f.own('erp', 2)
    f.offer('misa_erp', 3, 3)
    expect(f.run().some(row => row.type === 'BUY_OFFER' && row.offerId === f.tech.shop.offers[2]!.offerId)).toBe(false)
  })

  it('ERROR tech-player-hrms-path-reserve seed=1 week=10: declines HRMS1 when the training/2-star path cannot be funded', () => {
    const f = fixture()
    const wages = f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    // HRMS1 itself (direct price + first fee) is affordable; the 2-star upgrade and training on top are not.
    const hrms = f.content.tech!.families.find(row => row.id === 'hrms')!
    f.player.cash = 2 * wages + Number(riskFixedReserve(f.state, f.player, f.content))
      + mulDivFloor(hrms.basePriceVnd, f.content.tech!.rules.directFirstActivePriceBps, 10_000) + hrms.stars[0]!.weeklyFeeVnd
    expect(purchases(f.run())).toEqual([])
  })

  it('ERROR tech-player-hrms-first-worker seed=1 week=10: does not retrain an already-skilled first eligible worker for an unskilled later worker', () => {
    const f = fixture(); f.own('hrms', 2)
    const program = f.content.operations!.hrms!.advancedContent.trainingPrograms.find(row => row.role === 'warehouse')!
    const groups = f.state.hrmsState!.companies[0]!.groups
    const group = groups.find(row => row.role === 'warehouse')!
    const later = { ...group, headcount: 1 }
    group.headcount -= 1
    groups.push(later)
    group.capacityBonusBps = program.capacityBonusBps
    f.report.clusterSku[0]!.delivered = f.capacity * 2
    expect(f.run().some(row => row.type === 'TRAIN_STAFF')).toBe(false)
  })

  it('ERROR tech-player-hrms-unusable seed=1 week=10: skips training-only HRMS without usable training programs', () => {
    const f = fixture()
    f.content.operations!.hrms!.advancedContent.trainingPrograms = []
    expect(purchases(f.run())).toEqual([])
  })

  it('ERROR tech-player-tier1 seed=1 week=10: no HRMS1 holding, higher tiers, saturated CRM or upgrade focus in the isolated arm', () => {
    const f = fixture()
    f.offer('vnpt_wms'); f.offer('vnpt_tms', 3); f.offer('vnpt_crm', 4); f.offer('misa_hrms', 1)
    const commands = f.run(f.report, true)
    expect(purchases(commands)).toEqual([])
    expect(commands.some(row => row.type === 'SET_TECH_FOCUS')).toBe(false)
  })

  it.each([false, true])('ERROR tech-player-reserve seed=1 week=10: discretionary tech cannot consume two payrolls (tier1Only=%s)', tier1Only => {
    const f = fixture()
    f.offer('vnpt_wms'); f.offer('vnpt_tms', 3)
    f.player.cash = f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0) * 2
    expect(purchases(f.run(f.report, tier1Only))).toEqual([])
  })

  it('ERROR tech-player-fee-reserve seed=1 week=10: WMS price without marginal upkeep is insufficient', () => {
    const f = fixture(), buy = f.offer('vnpt_wms')
    f.content.operations!.hrms!.advancedContent.trainingPrograms = []
    const family = f.content.tech!.families.find(row => row.id === 'wms')!
    const wages = f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    const reserve = 2 * wages + Number(riskFixedReserve(f.state, f.player, f.content))
    f.player.cash = reserve + family.basePriceVnd
    expect(purchases(f.run())).toEqual([])
    const decisions: TechDecision[] = []
    techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => decisions.push(row))
    expect(decisions.find(row => row.familyId === 'wms')).toMatchObject({ decision: 'SKIP', reason: 'BLOCKED',
      detail: 'Purchase plus upkeep exceeds protected operating surplus' })
    f.player.cash += family.stars[0].weeklyFeeVnd
    expect(purchases(f.run())).toEqual([buy])
  })

  it('ERROR tech-player-funded seed=1 week=10: pays purchases and retains pending POs, due payables, rent, fees and payroll', () => {
    const f = fixture(); f.offer('vnpt_wms')
    f.state.purchaseOrders.push({ id: 'pending', companyId: f.player.id, supplierId: f.content.suppliers[0]!.id,
      skuId: f.sku.id, qty: 1, unitCostVnd: 1_000_000, placedDay: 60, etaDay: 65, payableId: null })
    f.state.payables.push({ id: 'due', companyId: f.player.id, supplierId: f.content.suppliers[0]!.id,
      purchaseOrderId: 'old', amountVnd: 2_000_000, outstandingVnd: 2_000_000, dueDay: 64 })
    const commands = f.run()
    let cash = f.player.cash, tech = f.tech
    for (const command of commands) if (TechCommandSchema.safeParse(command).success) {
      const step = applyTechCommand(f.ctx, tech, TechCommandSchema.parse(command), cash)
      cash = step.cashVnd; tech = step.company
    }
    const wages = f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    const fees = tech.products.filter(row => row.equipped).reduce((sum, row) => sum + f.content.tech!.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd, 0)
    expect(cash).toBeGreaterThanOrEqual(2 * wages + fees + Number(riskFixedReserve(f.state, f.player, f.content)) + 3_000_000)
  })

  it('ERROR tech-player-erp-acquisition seed=1 week=10: large receivables and stockouts do not prove a new ERP purchase returns profit', () => {
    const f = fixture()
    f.content.operations!.hrms!.advancedContent.trainingPrograms = []
    f.state.inventoryLots = []
    const buy = f.offer('misa_erp', 1)
    const commands = f.run(f.report, false, 14)
    expect(commands.some(row => row.type === 'PLACE_PO')).toBe(true)
    expect(commands).not.toContainEqual(buy)
    expect(purchases(commands)).toEqual([])
  })

  it('ERROR tech-player-erp seed=1 week=10: uses opening credit and a complete cash floor without duplicate auto-POs', () => {
    const f = fixture(); f.own('erp', 3)
    f.state.inventoryLots = []
    const commands = f.run(f.report, false, 14)
    expect(commands.some(row => row.type === 'PLACE_CREDIT_PO')).toBe(true)
    expect(commands).toContainEqual({ type: 'SET_ERP_CASH_FLOOR', enabled: true,
      minimumVnd: Number(riskFixedReserve(f.state, f.player, f.content)) + 2 * f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
        + f.content.tech!.families.find(row => row.id === 'erp')!.stars[2]!.weeklyFeeVnd })
    expect(commands.some(row => row.type === 'SET_REPLENISHMENT')).toBe(false)
  })

  it('ERROR tech-player-erp-budget seed=1 week=10: raises a binding purchasing cap before funded replenishment', () => {
    const f = fixture(); f.own('erp', 2)
    f.state.inventoryLots = []
    f.state.erpState!.companies[0]!.budget = { companyId: f.player.id, departments: [
      { departmentId: 'purchasing', limitVnd: 0, reservedVnd: 0 },
    ] }
    const commands = f.run(f.report, false, 14)
    expect(commands[0]).toMatchObject({ type: 'SET_ERP_BUDGET' })
    expect(commands.some(row => row.type === 'PLACE_PO' || row.type === 'PLACE_CREDIT_PO')).toBe(true)
    expect(commands.some(row => row.type === 'BUY_OFFER' || row.type === 'BUY_DIRECT_ACTIVE')).toBe(false)
  })

  it('ERROR tech-player-dms-gain seed=1 week=10: buys and then uses expansion only with spare pick capacity and positive expected margin', () => {
    const f = fixture()
    f.report.clusterSku[0]!.delivered = Math.floor(f.capacity / 4)
    f.player.partnerOutletIds = f.player.partnerOutletIds.slice(0, 1)
    const storage = f.content.categories.find(row => row.id === f.player.categoryId)!.storage
    const terms = f.content.operations!.dms!.expansionTerms.find(row => row.regionId !== f.player.regionId
      && row.outletIds.some(id => f.content.outlets.some(outlet => outlet.id === id
        && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))))!
    f.content.operations!.dms!.expansionTerms = [{ ...terms, requiredSales: 1, outletIds: terms.outletIds.filter(id =>
      f.content.outlets.some(outlet => outlet.id === id && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))).slice(0, 1) }]
    const commands = f.run()
    expect(commands).toContainEqual({ type: 'BUY_DIRECT_ACTIVE', productId: 'fpt_dms', equip: true })
    expect(commands.some(row => row.type === 'EXPAND_OUTLETS')).toBe(false)
    f.own('dms', 1)
    const operating = f.run()
    expect(operating.some(row => row.type === 'SET_SALES_ASSIGNMENT')).toBe(true)
    expect(operating.some(row => row.type === 'EXPAND_OUTLETS')).toBe(true)
    f.report.revenue = 1
    expect(f.run().some(row => row.type === 'EXPAND_OUTLETS')).toBe(false)
  })

  it('ERROR tech-player-dms seed=1 week=10: declines unpriced exclusives and expansions with no expected incremental margin', () => {
    const f = fixture(); f.own('dms', 3)
    expect(f.run().some(row => ['EXPAND_OUTLETS', 'SIGN_DMS_EXCLUSIVE'].includes(row.type))).toBe(false)
  })

  it('ERROR tech-player-last-week seed=1 week=52: does not start tech investment at the horizon', () => {
    const f = fixture(); f.state.round = 52; f.tech.shop.week = 52; f.report.round = 51
    expect(purchases(f.run())).toEqual([])
  })

  it.each([false, true])('ERROR tech-player-no-purchase-parity seed=1 week=10: cash-bound new_urban operations equal service2 despite fixed obligations (tier1Only=%s)', tier1Only => {
    const f = fixture(1, 'new_urban', 'C04')
    f.state.inventoryLots = []
    f.state.gtOrders = []
    f.report.clusterSku[0]!.delivered = 0
    f.report.revenue = 0
    f.player.cash = 2 * f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0) + 60_000_000
    f.state.payables.push({ id: 'due', companyId: f.player.id, supplierId: f.content.suppliers[0]!.id,
      purchaseOrderId: 'old', amountVnd: 5_000_000, outstandingVnd: 5_000_000, dueDay: 64 })
    const baseline = service2Player(f.state, f.content, f.report, 14)
    expect(riskFixedReserve(f.state, f.player, f.content)).toBe(4_400_000n)
    expect(baseline.some(row => row.type === 'PLACE_PO')).toBe(true)
    const commands = f.run(f.report, tier1Only, 14)
    expect(purchases(commands)).toEqual([])
    expect(commands).toEqual(baseline)
  })

  it('ERROR tech-player-operating-priority seed=1 week=10: unchanged service2 orders leave no discretionary funds for otherwise profitable tech', () => {
    const f = fixture(), buy = f.offer('vnpt_wms')
    f.content.operations!.hrms!.advancedContent.trainingPrograms = []
    expect(f.run()).toContainEqual(buy)
    const payroll = 2 * f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    f.player.cash = payroll + 40_000_000
    const baseline = service2Player(f.state, f.content, f.report, 14)
    const poCost = baseline.reduce((sum, row) => {
      if (row.type !== 'PLACE_PO') return sum
      const offer = f.content.suppliers.find(supplier => supplier.id === row.supplierId)!.offers.find(offer => offer.skuId === row.skuId)!
      return sum + row.qty * offer.unitCostVnd
    }, 0)
    const family = f.content.tech!.families.find(row => row.id === 'wms')!
    expect(poCost).toBeGreaterThan(0)
    expect(poCost + payroll + Number(riskFixedReserve(f.state, f.player, f.content)) + family.basePriceVnd + family.stars[0].weeklyFeeVnd)
      .toBeGreaterThan(f.player.cash)
    expect(f.run(f.report, false, 14)).toEqual(baseline)
  })

  it('ERROR tech-player-fallback seed=1 week=10: no-tech behavior remains service2', () => {
    const f = fixture(), { tech: _tech, ...content } = f.content
    expect(techPlayer({ ...f.state, techState: undefined }, content, f.report, 14, f.config)).toEqual(service2Player(f.state, content, f.report, 14))
  })

  it('ERROR tech-reroll-default seed=1 week=10: explicit none is byte-identical and preserves all operating commands', () => {
    const f = fixture()
    expect(f.run()).toEqual(f.run(f.report, false, 0, 'none'))
    const baseline = f.run().filter(command => !TechCommandSchema.safeParse(command).success)
    for (const policy of ['one', 'max'] as const) {
      const commands = f.run(f.report, false, 0, policy)
      expect(commands.filter(command => !TechCommandSchema.safeParse(command).success)).toEqual(baseline)
      expect(commands.filter(command => command.type === 'REROLL_SHOP')).toHaveLength(policy === 'one' ? 1 : 3)
    }
  })

  it('ERROR tech-reroll-reserve seed=1 week=10: affordable means surplus, never the protected payroll/fixed reserve', () => {
    const f = fixture()
    f.content.operations!.hrms!.advancedContent.trainingPrograms = []
    const reserve = 2 * f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
      + Number(riskFixedReserve(f.state, f.player, f.content))
    f.player.cash = reserve + f.content.tech!.rules.rerollCostVnd - 1
    expect(f.run(f.report, false, 0, 'max').some(row => row.type === 'REROLL_SHOP')).toBe(false)
    f.player.cash++
    expect(f.run(f.report, false, 0, 'max').filter(row => row.type === 'REROLL_SHOP')).toHaveLength(1)
    expect(() => techPlayer(f.state, f.content, f.report, 0, f.config, true, 'one')).toThrow('Tier-1 isolation')
    expect(() => techPlayer(f.state, f.content, f.report, 0, f.config, false, 'bad' as 'one')).toThrow()
  })

  it('ERROR tech-player-resolve seed=1 week=10: funded live purchases resolve without dropped commands', () => {
    const f = fixture(); f.offer('vnpt_wms')
    const commands = f.run()
    f.state.researchState!.throughRound = 9
    f.state.researchState!.companies.forEach(row => { row.throughRound = 9 })
    const result = resolveWeek(f.state, commands.map(command => ({ companyId: f.player.id, command })), f.config, f.content)
    expect(result.report.commandsDropped).not.toBe(true)
    expect(result.state.companies[0]!.cash).toBeGreaterThan(0)
  })
})
