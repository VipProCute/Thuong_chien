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

function trainingFixture() {
  const f = fixture()
  f.content.operations!.dms!.expansionTerms = []
  const headcount = f.player.workforce.filter(row => row.role === 'warehouse').reduce((sum, row) => sum + row.headcount, 0) + 1
  f.player.workforce.push({ ...f.player.workforce.find(row => row.role === 'warehouse')!, headcount, effectiveDay: 64 })
  f.state.hrmsState!.companies[0]!.groups.push({ ...f.state.hrmsState!.companies[0]!.groups.find(row => row.role === 'warehouse')!, headcount, effectiveDay: 64, payrollFromDay: 64 })
  return f
}

function dmsFixture() {
  const f = fixture()
  f.state.gtOrders = []
  f.report.clusterSku[0]!.delivered = Math.floor(f.capacity / 4)
  f.report.revenue = f.report.clusterSku[0]!.delivered * 100_000
  f.report.kpi.profitLastWeek = f.report.revenue / 2
  const storage = f.content.categories.find(row => row.id === f.player.categoryId)!.storage
  const terms = f.content.operations!.dms!.expansionTerms.find(row => row.regionId !== f.player.regionId
    && row.outletIds.some(id => f.content.outlets.some(outlet => outlet.id === id
      && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))))!
  const outletId = terms.outletIds.find(id => f.content.outlets.some(outlet => outlet.id === id
    && (outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage)))!
  f.content.operations!.dms!.expansionTerms = [{ ...terms, costVnd: 1_000_000, requiredSales: 1, outletIds: [outletId] }]
  const decisions: TechDecision[] = []
  const decide = (coverDays = 0) => {
    decisions.length = 0
    const commands = techPlayer(f.state, f.content, f.report, coverDays, f.config, true, 'none', row => decisions.push(row))
    expect(validateCommands(f.state, f.player.id, commands, f.content, f.config).rejected).toEqual([])
    return { commands, decision: decisions.find(row => row.familyId === 'dms')! }
  }
  return { ...f, decisions, decide }
}

function stagedDmsFixture(pending = false) {
  const f = dmsFixture(); f.own('dms', 1)
  const planned = f.decide().commands.find(row => row.type === 'SET_SALES_ASSIGNMENT')!
  if (planned.type !== 'SET_SALES_ASSIGNMENT') throw new Error('ERROR dms-stage seed=1 week=10')
  f.state.dmsState!.companies[0]!.salesAssignments = planned.assignments
  const effectiveDay = pending ? 71 : 64
  f.player.workforce.push({ ...f.player.workforce.find(row => row.role === 'sales')!, headcount: 1, effectiveDay })
  f.state.hrmsState!.companies[0]!.groups.push({ ...f.state.hrmsState!.companies[0]!.groups.find(row => row.role === 'sales')!, headcount: 1, effectiveDay, payrollFromDay: effectiveDay })
  return f
}

describe('T392 bounded execution', () => {
  it.each(['picking', 'cash', 'staff'] as const)('ERROR dms-cancel-release seed=1 week=10: %s invalidates the target and surplus staff leave with severance', kind => {
    const f = stagedDmsFixture()
    if (kind === 'picking') f.report.clusterSku[0]!.delivered = f.capacity
    if (kind === 'cash') {
      const wages = f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
      f.player.cash = 2 * wages + Number(riskFixedReserve(f.state, f.player, f.content)) + 5_000_000
    }
    if (kind === 'staff') f.content.operations!.hrms!.regionLimits.find(row => row.regionId === f.player.regionId && row.role === 'sales')!.maxHeadcount = 2
    const { commands, decision } = f.decide()
    expect(decision.reason).toBe('CANCELLED')
    expect(decision.detail).toContain('released=true')
    expect(commands).toContainEqual({ type: 'LAYOFF', role: 'sales', count: 1, regionId: f.player.regionId })
    expect(commands.some(row => row.type === 'HIRE' || row.type === 'EXPAND_OUTLETS')).toBe(false)
    f.state.researchState!.throughRound = 9
    f.state.researchState!.companies.forEach(row => { row.throughRound = 9 })
    const result = resolveWeek(f.state, commands.map(command => ({ companyId: f.player.id, command })), f.config, f.content)
    expect(result.report.commandsDropped).not.toBe(true)
    expect(result.state.ledgerBalances[0]!.balances.severance).toBe(f.content.operations!.hrms!.staffingRules.find(row => row.role === 'sales')!.severancePerHeadVnd)
    expect(result.state.companies[0]!.workforce.filter(row => row.role === 'sales').reduce((sum, row) => sum + row.headcount, 0)).toBe(2)
    result.state.round = 11; result.state.phase = 'PREPARE'
    const retry: TechDecision[] = []
    const next = techPlayer(result.state, f.content, { ...f.report, round: 10 }, 0, f.config, true, 'none', row => retry.push(row))
    expect(next.some(row => row.type === 'HIRE' || row.type === 'EXPAND_OUTLETS')).toBe(false)
    expect(retry.find(row => row.familyId === 'dms')!.reason).toBe('CANCELLED')
  })

  it('ERROR dms-cancel-pending seed=1 week=10: committed hire delay is honoured, then the abandoned increment is released', () => {
    const f = stagedDmsFixture(true)
    f.report.clusterSku[0]!.delivered = f.capacity
    const { commands, decision } = f.decide()
    expect(decision.reason).toBe('CANCELLED')
    expect(commands.some(row => row.type === 'LAYOFF' || row.type === 'HIRE')).toBe(false)
    const reset = commands.find(row => row.type === 'SET_SALES_ASSIGNMENT')!
    if (reset.type === 'SET_SALES_ASSIGNMENT') f.state.dmsState!.companies[0]!.salesAssignments = reset.assignments
    f.state.round = 11; f.tech.shop.week = 11; f.report.round = 10
    expect(f.decide().commands).toContainEqual({ type: 'LAYOFF', role: 'sales', count: 1, regionId: f.player.regionId })
  })

  it('ERROR dms-cancel-severance seed=1 week=10: never spends more on severance than remaining wages', () => {
    const f = stagedDmsFixture()
    f.report.clusterSku[0]!.delivered = f.capacity
    f.content.operations!.hrms!.staffingRules.find(row => row.role === 'sales')!.severancePerHeadVnd = 1_000_000_000
    const { commands, decision } = f.decide()
    expect(decision.reason).toBe('CANCELLED')
    expect(commands.some(row => row.type === 'LAYOFF')).toBe(false)
  })

  it('ERROR dms-target-pinned seed=1 week=10: a better alternative cannot inherit the chosen target forecast', () => {
    const f = stagedDmsFixture(), original = f.content.operations!.dms!.expansionTerms[0]!
    const alternative = loadContent('an-phu-beta').operations!.dms!.expansionTerms.find(row => row.regionId !== original.regionId && row.regionId !== f.player.regionId)!
    f.content.operations!.dms!.expansionTerms.push({ ...alternative, costVnd: 1, requiredSales: 1 })
    const before = structuredClone(f.state), { commands, decision } = f.decide()
    expect(decision.reason).toBe('ALREADY_OWNED')
    expect(commands).toContainEqual({ type: 'EXPAND_OUTLETS', regionId: original.regionId, budgetVnd: original.costVnd })
    expect(f.state).toEqual(before)
    f.content.regions.find(row => row.id === original.regionId)!.open = false
    const cancelled = f.decide()
    expect(cancelled.decision.reason).toBe('CANCELLED')
    expect(cancelled.commands.some(row => row.type === 'EXPAND_OUTLETS')).toBe(false)
    expect(dmsFixture().decide().decision.reason).toBe('BOUGHT')
  })

  it('ERROR dms-observed-contribution seed=1 week=10: sell-through and real COGS cap the forecast, not cheapest listed offers', () => {
    const f = dmsFixture(), original = f.decide().decision.estimatedGainVnd
    f.report.clusterSku[0]!.shelfSold = 1
    expect(f.decide().decision.estimatedGainVnd).toBeLessThan(original)
    f.report.clusterSku[0]!.shelfSold = f.report.clusterSku[0]!.delivered
    const ledger = f.state.ledgerBalances[0]!.balances
    ledger.revenue = -100_000_000; ledger.cogs = 100_000_000
    expect(f.decide().decision.reason).toBe('NO_LIVE_GAIN')
  })

  it('ERROR dms-headroom-cap seed=1 week=10: target outlet contribution is capped after all home backlog, including unstocked orders', () => {
    const f = dmsFixture(), delivered = f.report.clusterSku[0]!.delivered
    const order = { id: 'home', companyId: f.player.id, outletId: f.player.partnerOutletIds[0]!, clusterId: f.report.clusterSku[0]!.clusterId,
      skuId: f.sku.id, qty: f.capacity - delivered - 10, remainingQty: f.capacity - delivered - 10,
      wholesalePriceVnd: f.sku.wholesalePriceVnd, shelfPriceVnd: f.sku.shelfPriceVnd, orderedDay: 56, deliveryDay: 57, receivableDays: 7 }
    f.state.gtOrders = [order]
    const capped = f.decide().decision
    expect(capped.detail).toContain('deliverablePacks=10,')
    order.qty += 10; order.remainingQty += 10
    f.state.inventoryLots.forEach(row => { row.qty = 0 })
    expect(f.decide().decision.reason).toBe('NO_LIVE_GAIN')
  })

  it('ERROR dms-cancel-real-wage seed=1 week=10: severance is compared with the wages of staff the engine will actually remove', () => {
    const f = stagedDmsFixture()
    f.report.clusterSku[0]!.delivered = f.capacity
    f.state.hrmsState!.companies[0]!.groups.filter(row => row.role === 'sales').forEach(row => { row.weeklyWageVnd = 1 })
    const { commands, decision } = f.decide()
    expect(decision.detail).toContain('keepingVnd=43,')
    expect(commands.some(row => row.type === 'LAYOFF')).toBe(false)
  })

  it.each([0, 1, 2] as const)('ERROR hrms-downtime-deferred seed=1 week=10: HRMS%s cannot disrupt baseline fulfilment', stars => {
    const f = fixture()
    if (stars) f.own('hrms', stars)
    if (stars === 1) f.offer('misa_hrms', 1, 2)
    f.content.operations!.hrms!.advancedContent.trainingPrograms.filter(row => row.role === 'warehouse').forEach(row => { row.durationDays = 280 })
    const decisions: TechDecision[] = []
    const commands = techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => decisions.push(row))
    expect(commands.some(row => row.type === 'TRAIN_STAFF' || row.type === 'BUY_DIRECT_ACTIVE' || row.type === 'BUY_OFFER')).toBe(false)
    expect(decisions.find(row => row.familyId === 'hrms')).toMatchObject({ reason: 'TRAINING_DEFERRED', detail: expect.stringContaining('baselineSustained=false') })
    expect(decisions.find(row => row.familyId === 'hrms')!.detail).not.toContain('lostFulfilmentVnd=0,')
    expect(decisions.find(row => row.familyId === 'hrms')!.estimatedGainVnd).toBeLessThan(0)
  })

  it('ERROR hrms-team-cap seed=1 week=10: training cannot add capacity already supplied by a capped manager bonus', () => {
    const f = trainingFixture(); f.own('hrms', 2)
    const group = f.state.hrmsState!.companies[0]!.groups.find(row => row.role === 'warehouse')!
    f.state.hrmsState!.companies[0]!.groups.push({ ...group, headcount: 1, manager: { effectiveDay: 64, weeklyAllowanceVnd: 0,
      teamCapacityBonusBps: f.content.operations!.hrms!.advancedContent.capacityBonusCapBps } })
    expect(f.run().some(row => row.type === 'TRAIN_STAFF')).toBe(false)
  })

  it('ERROR hrms-upgrade-wait seed=1 week=10: unknown future offers consume productive horizon; safe training still works', () => {
    const f = trainingFixture(), decisions: TechDecision[] = []
    techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => decisions.push(row))
    expect(decisions.find(row => row.familyId === 'hrms')).toMatchObject({ reason: 'BOUGHT', detail: expect.stringContaining('upgradeWaitWeeks=6') })
    f.own('hrms', 1); f.offer('misa_hrms', 1, 2)
    decisions.length = 0
    techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => decisions.push(row))
    expect(decisions.find(row => row.familyId === 'hrms')).toMatchObject({ reason: 'BOUGHT', detail: expect.stringContaining('upgradeWaitWeeks=1') })
  })
})

describe('T385 funded DMS expansion', () => {
  it('ERROR dms-plan-accepted seed=1 week=10: includes extra hires, all incremental wages, project cost and fees', () => {
    const f = dmsFixture(), { commands, decision } = f.decide()
    expect(decision.reason).toBe('BOUGHT')
    expect(decision.estimatedGainVnd).toBeGreaterThan(decision.totalCostVnd)
    const wage = f.content.regions.find(row => row.id === f.player.regionId)!.baseWeeklyWageVndByRole!.sales!
    const hireCost = f.content.operations!.hrms!.staffingRules.find(row => row.role === 'sales')!.hireCostPerHeadVnd
    const fee = f.content.tech!.families.find(row => row.id === 'dms')!.stars[0].weeklyFeeVnd
    const replacements = Math.ceil(f.content.operations!.hrms!.advancedContent.churnBpsByRole.sales * 43 / 10_000)
    expect(decision.futureCostVnd).toBe(1_000_000 + (1 + replacements) * hireCost + 43 * wage + fee)
    expect(decision.remainingFeesVnd).toBe(42 * fee)
    expect(decision.detail).toContain('hires=1')
    expect(commands.some(row => row.type === 'HIRE')).toBe(false)
    expect(decision.detail).toContain('waitWeeks=2')
    expect(commands.some(row => row.type === 'EXPAND_OUTLETS' || row.type === 'SET_SALES_ASSIGNMENT')).toBe(false)
    const expectedBase = service2Player(f.state, f.content, f.report, 14)
    const withOrders = f.decide(14).commands
    expect(withOrders.filter(row => row.type === 'PLACE_PO' || row.type === 'SET_PRICE_INDEX')).toEqual(expectedBase.filter(row => row.type === 'PLACE_PO' || row.type === 'SET_PRICE_INDEX'))
  })

  it.each(['wages', 'fees'] as const)('ERROR dms-plan-not-profitable seed=1 week=10: rejects contribution below %s', cost => {
    const f = dmsFixture()
    if (cost === 'wages') f.content.regions.find(row => row.id === f.player.regionId)!.baseWeeklyWageVndByRole!.sales = 1_000_000_000
    else f.content.tech!.families.find(row => row.id === 'dms')!.stars[0].weeklyFeeVnd = 1_000_000_000
    const { commands, decision } = f.decide()
    expect(decision.reason).toBe('NOT_PROFITABLE')
    expect(decision.estimatedGainVnd).toBeLessThan(decision.totalCostVnd)
    expect(purchases(commands)).toEqual([])
    expect(commands.some(row => row.type === 'HIRE')).toBe(false)
  })

  it.each(['picking', 'sales-limit', 'closed', 'storage', 'lead-time', 'hire-delay', 'no-margin'] as const)(
    'ERROR dms-plan-unusable seed=1 week=10: %s has no live gain', kind => {
      const f = dmsFixture(), terms = f.content.operations!.dms!.expansionTerms[0]!
      if (kind === 'picking') f.report.clusterSku[0]!.delivered = f.capacity
      if (kind === 'sales-limit') f.content.operations!.hrms!.regionLimits.find(row => row.regionId === f.player.regionId && row.role === 'sales')!.maxHeadcount = 2
      if (kind === 'closed') f.content.regions.find(row => row.id === terms.regionId)!.open = false
      if (kind === 'storage') terms.outletIds = [...f.player.partnerOutletIds]
      if (kind === 'lead-time') terms.leadTimeDays = 364
      if (kind === 'hire-delay') f.content.operations!.hrms!.staffingRules.find(row => row.role === 'sales')!.hireDelayDays = 364
      if (kind === 'no-margin') f.report.revenue = 0
      const { commands, decision } = f.decide()
      expect(decision.reason).toBe('NO_LIVE_GAIN')
      expect(decision.detail).toBeTruthy()
      expect(purchases(commands)).toEqual([])
    })

  it('ERROR dms-path-unfunded seed=1 week=10: an affordable licence cannot consume expansion/stock or payroll cash', () => {
    const f = dmsFixture()
    const wages = f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    f.player.cash = 2 * wages + Number(riskFixedReserve(f.state, f.player, f.content)) + 5_000_000
    const { commands, decision } = f.decide()
    expect(decision.reason).toBe('PATH_UNFUNDED')
    expect(decision.detail).toContain('pathCashVnd=')
    expect(purchases(commands)).toEqual([])
  })

  it('ERROR dms-blocked-and-no-offer seed=1 week=10: logs engine rejection and an unavailable previously owned product', () => {
    const f = dmsFixture()
    f.own('erp', 1)
    for (const family of ['crm', 'wms', 'tms']) {
      const buy = f.offer(`vnpt_${family}`)
      Object.assign(f.tech, applyTechCommand(f.ctx, f.tech, buy, f.player.cash).company)
    }
    const blocked = f.decide().decision
    expect(blocked.reason).toBe('BLOCKED'); expect(blocked.detail).toContain('capacity')
    f.tech.products = []; f.tech.everOwnedActiveFamilies = []
    f.own('dms', 1)
    f.tech.products.find(row => row.familyId === 'dms')!.equipped = false
    // The full arm can reconsider a benched licence; tech1 deliberately never repurchases it.
    const decisions: TechDecision[] = []
    techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => decisions.push(row))
    expect(decisions.find(row => row.familyId === 'dms')).toMatchObject({ reason: 'NO_OFFER', detail: expect.any(String) })
  })

  it('ERROR dms-plan-command-lifecycle seed=1 week=10: purchase and hire resolve, then the paid expansion validates with opening DMS', () => {
    const f = dmsFixture(), { commands } = f.decide()
    f.state.researchState!.throughRound = 9
    f.state.researchState!.companies.forEach(row => { row.throughRound = 9 })
    const result = resolveWeek(f.state, commands.map(command => ({ companyId: f.player.id, command })), f.config, f.content)
    expect(result.report.commandsDropped).not.toBe(true)
    const next = result.state
    next.round = 11; next.phase = 'PREPARE'
    const report = { ...f.report, round: 10 }
    const decisions: TechDecision[] = []
    const operating = techPlayer(next, f.content, report, 0, f.config, true, 'none', row => decisions.push(row))
    expect(validateCommands(next, f.player.id, operating, f.content, f.config).rejected).toEqual([])
    expect(operating).toContainEqual({ type: 'HIRE', role: 'sales', count: 1, regionId: f.player.regionId })
    expect(operating.some(row => row.type === 'EXPAND_OUTLETS')).toBe(false)
    expect(operating).toContainEqual({ type: 'SET_SALES_ASSIGNMENT', assignments: [
      { regionId: f.player.regionId!, headcount: 2 },
      { regionId: f.content.operations!.dms!.expansionTerms[0]!.regionId, headcount: 0 }] })
    expect(decisions.find(row => row.familyId === 'dms')!).toMatchObject({ targetStars: 1, priceVnd: 0, detail: expect.stringContaining('path funded') })
    const hired = resolveWeek(next, operating.map(command => ({ companyId: f.player.id, command })), f.config, f.content)
    expect(hired.report.commandsDropped).not.toBe(true)
    const ready = hired.state
    ready.round = 12; ready.phase = 'PREPARE'
    const execute = techPlayer(ready, f.content, { ...f.report, round: 11 }, 0, f.config, true)
    expect(validateCommands(ready, f.player.id, execute, f.content, f.config).rejected).toEqual([])
    expect(execute.some(row => row.type === 'HIRE')).toBe(false)
    expect(execute).toContainEqual({ type: 'EXPAND_OUTLETS', regionId: f.content.operations!.dms!.expansionTerms[0]!.regionId, budgetVnd: 1_000_000 })
    const expanded = resolveWeek(ready, execute.map(command => ({ companyId: f.player.id, command })), f.config, f.content)
    expect(expanded.report.commandsDropped).not.toBe(true)
    expect(expanded.state.dmsState!.companies[0]!.expansions).toHaveLength(1)
  })

  it('ERROR dms-pending-hire seed=1 week=10: counts pending hires once and waits without issuing invalid assignments', () => {
    const f = dmsFixture(); f.own('dms', 1)
    f.player.workforce.push({ ...f.player.workforce.find(row => row.role === 'sales')!, headcount: 1, effectiveDay: 80 })
    f.state.hrmsState!.companies[0]!.groups.push({ ...f.state.hrmsState!.companies[0]!.groups.find(row => row.role === 'sales')!, headcount: 1, effectiveDay: 80, payrollFromDay: 80 })
    const { commands, decision } = f.decide()
    expect(commands.some(row => row.type === 'HIRE' || row.type === 'EXPAND_OUTLETS')).toBe(false)
    expect(commands).toContainEqual({ type: 'SET_SALES_ASSIGNMENT', assignments: [
      { regionId: f.player.regionId!, headcount: 2 },
      { regionId: f.content.operations!.dms!.expansionTerms[0]!.regionId, headcount: 0 }] })
    expect(decision.detail).toContain('hires=0')
    expect(decision.detail).toContain('waitWeeks=3')
  })

  it('ERROR dms-hrms-path seed=1 week=10: no home-only expansion with HRMS and no HRMS purchase that disables destination routing', () => {
    const f = dmsFixture(); f.own('hrms', 1)
    expect(f.decide().decision).toMatchObject({ reason: 'NO_LIVE_GAIN', detail: expect.stringContaining('HRMS regional transfers') })
    f.tech.products = []; f.tech.everOwnedActiveFamilies = []
    f.own('dms', 1)
    f.report.clusterSku[0]!.delivered = f.capacity
    f.state.gtOrders = [{ id: 'backlog', companyId: f.player.id, outletId: f.player.partnerOutletIds[0]!, clusterId: f.report.clusterSku[0]!.clusterId,
      skuId: f.sku.id, qty: 100, remainingQty: 100, wholesalePriceVnd: f.sku.wholesalePriceVnd, shelfPriceVnd: f.sku.shelfPriceVnd,
      orderedDay: 56, deliveryDay: 57, receivableDays: 7 }]
    const decisions: TechDecision[] = []
    techPlayer(f.state, f.content, f.report, 0, f.config, false, 'none', row => decisions.push(row))
    expect(decisions.find(row => row.familyId === 'hrms')).toMatchObject({ reason: 'NO_LIVE_GAIN', detail: expect.stringContaining('destination sales capacity') })
  })

  it.each([true, false])('ERROR dms-maintain-staff seed=1 week=10: replaces expansion churn after commitment with protected cash (funded=%s)', funded => {
    const f = dmsFixture(); f.own('dms', 1)
    const terms = f.content.operations!.dms!.expansionTerms[0]!
    f.state.dmsState!.companies[0]!.expansions = [{ ...terms, committedDay: 64 - terms.leadTimeDays, readyDay: 64, completedDay: 64 }]
    f.player.partnerOutletIds.push(...terms.outletIds)
    if (!funded) f.player.cash = 2 * f.player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
      + Number(riskFixedReserve(f.state, f.player, f.content))
    const { commands, decision } = f.decide()
    expect(commands.some(row => row.type === 'HIRE' && row.role === 'sales' && row.count === 1)).toBe(funded)
    expect(decision.reason).toBe(funded ? 'ALREADY_OWNED' : 'PATH_UNFUNDED')
    expect(decision.detail).toContain(`staffingFunded=${funded}`)
    if (funded) {
      f.player.workforce.push({ ...f.player.workforce.find(row => row.role === 'sales')!, headcount: 1 })
      f.state.hrmsState!.companies[0]!.groups.push({ ...f.state.hrmsState!.companies[0]!.groups.find(row => row.role === 'sales')!, headcount: 1 })
      const restored = f.decide().commands
      expect(restored.some(row => row.type === 'HIRE')).toBe(false)
      expect(restored).toContainEqual({ type: 'SET_SALES_ASSIGNMENT', assignments: [
        { regionId: f.player.regionId!, headcount: 2 }, { regionId: terms.regionId, headcount: 1 }] })
    }
  })

  it('ERROR tech-family-coverage seed=1 week=10: excluded families are logged instead of silently filtered', () => {
    const f = dmsFixture()
    f.content.tech!.families.find(row => row.id === 'dms')!.enabled = false
    f.decide()
    expect(new Set(f.decisions.map(row => row.familyId)).size).toBe(f.content.tech!.families.length)
    expect(f.decisions.find(row => row.familyId === 'dms')).toMatchObject({ reason: 'BLOCKED', detail: 'Family disabled' })
    expect(f.decisions.some(row => row.detail === 'Family not applicable to own business')).toBe(true)
  })
})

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
    const f = trainingFixture()
    const commands = f.run()
    expect(commands).toContainEqual({ type: 'BUY_DIRECT_ACTIVE', productId: 'fpt_hrms', equip: true })
    expect(commands).toContainEqual({ type: 'SET_TECH_FOCUS', productId: 'fpt_hrms' })
    expect(commands.some(row => row.type === 'TRAIN_STAFF')).toBe(false)
    f.report.clusterSku[0]!.delivered = 1
    f.report.revenue = 1
    expect(purchases(f.run())).toEqual([])
  })

  it('ERROR tech-player-hrms-training seed=1 week=10: trains one binding warehouse worker at 2 stars, not idle labour or every worker', () => {
    const f = trainingFixture(); f.own('hrms', 2)
    const commands = f.run()
    expect(commands.filter(row => row.type === 'TRAIN_STAFF')).toHaveLength(1)
    expect(commands.find(row => row.type === 'TRAIN_STAFF')).toMatchObject({ regionId: f.player.regionId, count: 1 })
    f.report.clusterSku[0]!.delivered = 1
    expect(f.run().some(row => row.type === 'TRAIN_STAFF')).toBe(false)
  })

  it('ERROR tech-player-hrms-upgrade seed=1 week=10: takes a useful 2-star offer but cannot use the new entitlement in the same draft', () => {
    const f = trainingFixture(); f.own('hrms', 1)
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
    f.report.clusterSku[0]!.delivered = Math.floor(f.capacity / 40)
    f.state.gtOrders = []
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
