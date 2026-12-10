import { describe, expect, it } from 'vitest'
import { CommandSchema, ContentSchema, DraftSchema, ErpCommandSchema, TechCompanyStateSchema, TechOwnedProductSchema, fixtureContentMini, fixtureMatchConfig,
  type Command, type MatchState, type TechCompanyState, type TechEffect, type TechFamily } from '@tc/contracts'
import { betaTech, betaTechS3 } from '../../content/src/beta-tech.ts'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { resolveTechEquipment, equipTechInventory, techEquipmentCosts } from '../src/tech/equipment.ts'
import { applyPlatformEffects } from '../src/tech/platform.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { applyErpCommand, availableCash, validateCommands } from '../src/validate.ts'
import { resellErpWarehouseAsset } from '../src/tech/erp.ts'
import { techEffects } from '../src/tech/lifecycle.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { isBalanced, MatchStateSchema } from '@tc/contracts'

const keys = [...new Set([...betaTech.families.flatMap(family => family.applicability),
  ...betaTech.vendors.flatMap(vendor => vendor.thresholds.flatMap(tier => tier.effects.map(effect => effect.scope)))])]
function company(ids: string[], capacityLevel = 6): TechCompanyState {
  const products = ids.map(productId => {
    const product = betaTech.products.find(row => row.id === productId)!
    return TechOwnedProductSchema.parse({ productId, vendorId: product.vendorId, familyId: product.familyId,
      equipped: true, stars: 1, purchasePaymentsVnd: [betaTech.families.find(row => row.id === product.familyId)!.basePriceVnd],
      lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] })
  })
  return TechCompanyStateSchema.parse({ companyId: 'a', products, capacityLevel, capacityUpgradeWeek: 36,
    everOwnedActiveFamilies: [...new Set(products.filter(row => ['dms', 'erp', 'hrms'].includes(row.familyId)).map(row => row.familyId))],
    shop: { week: 40, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
      offers: [1, 2, 3, 4, 5].map(slot => ({ offerId: `empty_${slot}`, slot, generatedWeek: 40,
        refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) } })
}
const input = (ids: string[], applicabilityKeys = keys) => ({ company: company(ids), content: betaTech,
  durationWeeks: 52 as const, historyWeeks: 9, applicabilityKeys })
const stack = (ids: string[], vendorId: string, applicabilityKeys = keys) => resolveTechEquipment(input(ids, applicabilityKeys))
  .vendors.find(row => row.vendorId === vendorId)!
const families: Record<string, TechFamily['id'][]> = {
  viettel: ['dms', 'erp', 'hrms', 'wms', 'tms', 'camera_ai', 'scm', 'dwh', 'rpa'],
  vnpt: ['dms', 'hrms', 'wms', 'tms', 'crm', 'camera_ai', 'scm', 'dwh'],
  fpt: ['dwh', 'ai_forecast', 'dms', 'erp', 'hrms', 'wms', 'crm', 'scm'],
  cmc: ['cloud', 'backup_dr', 'ngfw', 'anti_ddos', 'waf'],
  misa: ['dms', 'erp', 'hrms', 'crm'],
  vin: ['dms', 'erp', 'wms', 'tms', 'camera_ai', 'scm'],
  bkav: ['edr', 'backup_dr', 'ngfw', 'anti_ddos', 'soc_siem'],
  vng: ['dms', 'crm', 'dwh', 'bi', 'cloud'],
}
const thresholds = betaTech.vendors.flatMap(vendor => vendor.thresholds.filter(tier => tier.enabled)
  .map(tier => ({ vendor: vendor.id, count: tier.count, effects: tier.effects })))

describe('V01', () => {
  it.each(thresholds)('V01 ERROR $vendor threshold=$count is attainable with distinct usable families and legal capacity week=40', row => {
    const ids = families[row.vendor]!.slice(0, row.count).map(family => `${row.vendor}_${family}`)
    const request = input(ids)
    const result = resolveTechEquipment(request)
    expect(result.activeProducts).toHaveLength(row.count)
    expect(new Set(result.activeProducts.map(product => product.familyId)).size).toBe(row.count)
    expect(result.slotsUsed).toBeLessThanOrEqual(result.slotsTotal)
    expect(result.vendors.find(vendor => vendor.vendorId === row.vendor)).toMatchObject({
      count: row.count, activeThreshold: row.count, effects: row.effects,
    })
    const noExposure = resolveTechEquipment({ ...request, applicabilityKeys: [] })
    expect(noExposure.vendors.every(vendor => vendor.effects.length === 0)).toBe(true)
  })
})

describe('V02', () => {
  it('V02 ERROR duplicate EDR equipment is rejected and a legal vendor swap never inflates Bkav5 week=40', () => {
    const ids = families.bkav!.map(family => `bkav_${family}`)
    const equipped = company(ids)
    const secondEdr = company(['viettel_edr']).products[0]
    const benched = { ...equipped, products: [...equipped.products, { ...secondEdr, equipped: false }] }
    const request = { ...input(ids), company: benched }
    expect(resolveTechEquipment(request).vendors.find(row => row.vendorId === 'bkav')).toMatchObject({ count: 5, activeThreshold: 5 })
    expect(() => resolveTechEquipment({ ...request, company: { ...benched,
      products: [...equipped.products, secondEdr] } })).toThrow('Only one product per family')
    const swapped = equipTechInventory({ ...request, productId: 'viettel_edr', sellReplaced: false, cashVnd: 0 })
    expect(resolveTechEquipment({ ...request, company: { ...benched, products: swapped.products } })
      .vendors.find(row => row.vendorId === 'bkav')).toMatchObject({ count: 4, activeThreshold: 4 })
  })
})

describe('V03', () => {
  it('V03 ERROR MISA cash-only eligible bucket has no collection effect and FPT VNG require their scopes week=40', () => {
    const misa = ['misa_dms', 'misa_erp', 'misa_hrms', 'misa_crm']
    expect(stack(misa, 'misa', keys.filter(key => key !== 'controllable_collection_delay')).effects
      .map(effect => effect.metric)).toEqual(['admin_cost'])
    expect(stack(misa, 'misa').effects.map(effect => effect.metric)).toEqual(['admin_cost', 'receivable_collection_time'])
    expect(stack(['fpt_dms', 'fpt_erp'], 'fpt').effects).toEqual([])
    expect(stack(['vng_dms', 'vng_crm', 'vng_dwh'], 'vng', keys.filter(key => key !== 'marketing_prospects'))
      .effects.map(effect => effect.metric)).toEqual(['retention'])
  })
})

describe('V04', () => {
  it('V04 ERROR Viettel CMC MISA quotes use disjoint IT admin infrastructure buckets with one same-scope cap week=40', () => {
    const ids = ['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms', 'viettel_tms',
      'cmc_cloud', 'cmc_anti_ddos', 'misa_crm', 'misa_bi']
    const request = input(ids), quote = techEquipmentCosts(request, 10000)
    expect(quote.weeklyFeeVnd).toBe(Number(BigInt(quote.grossWeeklyFeeVnd) * 9000n / 10000n))
    expect(quote.variableAdminVnd).toBe(9215)
    const cmc = resolveTechEquipment(request).vendors.find(row => row.vendorId === 'cmc')!
    const cloud = betaTech.families.find(row => row.id === 'cloud')!
    if (cloud.kind !== 'PASSIVE') throw new Error('ERROR V04 cloud fixture week=40')
    const bases = { repeatCustomers: 0, retentionBps: 0, theftLossVnd: 0,
      digitalInfrastructureCostVnd: 10000, syncLatencyUnits: 0 }
    expect(applyPlatformEffects([...cmc.effects, ...cloud.stars[2].effects], bases, betaTech.rules.caps)
      .digitalInfrastructureCostVnd).toBe(6750)
    const catalogue = structuredClone(betaTech)
    for (const id of ['viettel', 'misa']) catalogue.vendors.find(row => row.id === id)!.thresholds.forEach(tier => {
      tier.effects.filter(effect => effect.metric === 'admin_cost').forEach(effect => { effect.value = 4500 })
    })
    expect(techEquipmentCosts({ ...request, content: catalogue }, 10000).variableAdminVnd).toBe(5500)
  })
  const config = { ...fixtureMatchConfig, seed: 11, weeks: 52 as const, stateRules: 'v2' as const }
  const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech,
    channels: { ...anPhuBeta.channels, retailSites: [], onlineSkuEligibility: [] } })
  const ids = ['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms', 'viettel_tms',
    'cmc_anti_ddos', 'cmc_waf', 'misa_crm', 'misa_bi']
  const resolve = makeResolveWeek(marketModels)
  const upgrade: Command = { type: 'UPGRADE_IT_CAPACITY' }
  function opening(data = content, products = ids) {
    const state = startMatch(createInitialState(config, data, [{ id: 'a', name: 'A', profile: 'PLAYER' }]),
      [{ companyId: 'a', regionId: 'industrial', categoryId: 'C07' }], data, 30000)
    state.round = 40; state.gtOrders = []
    state.techState!.companies = [company(products, 5)]
    state.channelsState!.companies[0].onlineChannels = [{ companyId: 'a', kind: 'D2C', status: 'OPEN',
      openedWeek: 38, activationWeek: 39, closedWeek: null }]
    const cost = state.techState!.companies[0].products.flatMap(row => row.purchasePaymentsVnd).reduce((sum, vnd) => sum + vnd, 0)
    state.ledgerBalances[0].balances.tech_asset = cost
    state.ledgerBalances[0].balances.equity -= cost
    return state
  }
  function play(state: MatchState, draft: Command[], data = content) {
    const before = JSON.stringify(state)
    const checked = validateCommands(state, 'a', draft, data, config)
    expect(checked.rejected, 'ERROR V04 commands seed=11 week=40').toEqual([])
    const locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null }
    const result = resolve(locked, checked.accepted, config, data)
    expect(JSON.stringify(resolve(JSON.parse(JSON.stringify(locked)), checked.accepted, config, data)),
      'ERROR V04 resume seed=11 week=40').toBe(JSON.stringify(result))
    expect(result.ledger.every(isBalanced), 'ERROR V04 ledger seed=11 week=40').toBe(true)
    expect(new Set(result.ledger.map(row => row.txId)).size).toBe(result.ledger.length)
    expect(result.state.ledgerBalances[0].balances.cash).toBe(result.state.companies[0].cash)
    expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state)
    expect(JSON.stringify(state)).toBe(before)
    return result
  }
  const debit = (result: ReturnType<typeof play>, cause: string, account = 'tech_fees') => result.ledger
    .filter(row => row.cause.startsWith(cause)).flatMap(row => row.lines)
    .filter(line => line.account === account).reduce((sum, line) => sum + line.debit, 0)
  const gross = (state: MatchState, data = content) => state.techState!.companies[0].products.filter(row => row.equipped)
    .reduce((sum, row) => sum + data.tech!.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd, 0)

  it('V04 ERROR shared-round ledger bills distinct discounted admin infrastructure and recurring IT bases seed=11 week=40', () => {
    const state = opening(), billed = play(state, [upgrade, { type: 'REROLL_SHOP' }])
    const equipment = techEffects({ seed: 11, content: betaTech, durationWeeks: 52,
      business: { company: state.companies[0], content, channels: state.channelsState!.companies[0] } }, state.techState!.companies[0])
    expect(equipment.vendors.find(row => row.vendorId === 'viettel')).toMatchObject({ count: 5, activeThreshold: 5 })
    expect(equipment.vendors.find(row => row.vendorId === 'cmc')).toMatchObject({ count: 2, activeThreshold: 2 })
    expect(equipment.vendors.find(row => row.vendorId === 'misa')!.effects.map(effect => effect.metric)).toEqual(['admin_cost'])
    expect(equipment.vendors.flatMap(row => row.effects).filter(effect => effect.metric === 'admin_cost')).toHaveLength(2)
    expect(debit(billed, 'Tech upkeep ')).toBe(Number(BigInt(gross(state)) * 9000n / 10000n))
    for (const owned of state.techState!.companies[0].products) {
      const base = betaTech.families.find(row => row.id === owned.familyId)!.stars[0].weeklyFeeVnd
      expect(billed.ledger.find(row => row.cause === `Tech upkeep ${owned.productId}`)!.lines).toEqual([
        { account: 'tech_fees', debit: base * 9 / 10, credit: 0 }, { account: 'cash', debit: 0, credit: base * 9 / 10 },
      ])
    }
    expect(debit(billed, 'IT capacity level 6')).toBe(315_000_000)
    expect(billed.ledger.filter(row => row.cause === 'IT capacity level 6')).toHaveLength(1)
    expect(billed.ledger.filter(row => row.cause.startsWith('Tech upkeep '))).toHaveLength(ids.length)
    expect(debit(billed, 'Làm mới cửa hàng công nghệ')).toBe(content.tech!.rules.rerollCostVnd)
    expect(debit(billed, 'Online weekly fixed fee', 'channel_fees')).toBe(2_000_000)
    const noDiscounts = structuredClone(content)
    noDiscounts.tech!.vendors.forEach(vendor => vendor.thresholds.forEach(tier => { tier.enabled = false }))
    const control = play(state, [upgrade, { type: 'REROLL_SHOP' }], noDiscounts)
    expect(debit(control, 'Tech upkeep ')).toBe(gross(state))
    expect(debit(control, 'IT capacity level 6')).toBe(350_000_000)
    expect(debit(control, 'Làm mới cửa hàng công nghệ')).toBe(noDiscounts.tech!.rules.rerollCostVnd)
    expect(debit(billed, 'Trả lương tuần', 'wages')).toBe(debit(control, 'Trả lương tuần', 'wages'))
    expect(debit(billed, 'Tiền thuê kho tuần', 'rent')).toBe(debit(control, 'Tiền thuê kho tuần', 'rent'))
    expect(control.state.companies[0].cash - billed.state.companies[0].cash)
      .toBe(-(gross(state) - debit(billed, 'Tech upkeep ') + 35_000_000))
    expect(debit(billed, '', 'tech_fees')).toBe(debit(billed, 'Tech upkeep ') + 315_000_000 + content.tech!.rules.rerollCostVnd)
    const noAdmin = structuredClone(content)
    noAdmin.tech!.vendors.forEach(vendor => vendor.thresholds.forEach(tier => {
      tier.effects.filter(effect => effect.metric === 'admin_cost').forEach(effect => { effect.value = 0 })
    }))
    expect(JSON.stringify(play(state, [upgrade, { type: 'REROLL_SHOP' }], noAdmin))).toBe(JSON.stringify(billed))
  })

  it('V04 ERROR shared-round neither IT nor infrastructure vendor leaves original debits and replay seed=11 week=40', () => {
    const state = opening(content, ['vnpt_dms', 'fpt_erp', 'vnpt_hrms', 'vnpt_wms', 'vnpt_tms',
      'bkav_anti_ddos', 'bkav_waf', 'misa_crm', 'misa_bi'])
    const result = play(state, [upgrade, { type: 'REROLL_SHOP' }])
    expect(debit(result, 'Tech upkeep ')).toBe(gross(state))
    expect(debit(result, 'IT capacity level 6')).toBe(350_000_000)
    const noCostEffects = structuredClone(content)
    noCostEffects.tech!.vendors.filter(row => ['viettel', 'cmc'].includes(row.id))
      .forEach(vendor => vendor.thresholds.forEach(tier => { tier.enabled = false }))
    expect(JSON.stringify(play(state, [upgrade, { type: 'REROLL_SHOP' }], noCostEffects))).toBe(JSON.stringify(result))
  })

  it('V04 ERROR legacy S3 keeps original capacity debit and upkeep seed=11 week=40', () => {
    const data = { ...content, tech: betaTechS3 }
    const state = opening(data, ['viettel_dms', 'viettel_erp', 'viettel_hrms'])
    state.techState!.companies[0].capacityLevel = 2
    const result = play(state, [upgrade], data)
    expect(result.ledger.find(row => row.cause === 'IT capacity level 3')!.lines).toEqual([
      { account: 'tech_fees', debit: 90_000_000, credit: 0 }, { account: 'cash', debit: 0, credit: 90_000_000 },
    ])
    expect(debit(result, 'Tech upkeep ')).toBe(1_330_000)
  })

  it('V04 ERROR shared-round inactive infrastructure scope cannot discount capacity or recurring IT seed=11 week=40', () => {
    const state = opening()
    state.channelsState!.companies[0].onlineChannels = []
    const result = play(state, [upgrade])
    expect(debit(result, 'IT capacity level 6')).toBe(350_000_000)
    expect(debit(result, 'Tech upkeep ')).toBe(Number(BigInt(gross(state)) * 9000n / 10000n))
  })

  it('V04 ERROR shared-round IT reduction excludes technology acquisition and star upgrades seed=11 week=40', () => {
    const state = opening()
    const dms = content.tech!.families.find(row => row.id === 'dms')!
    const camera = content.tech!.families.find(row => row.id === 'camera_ai')!
    state.techState!.companies[0].shop.offers[0] = { offerId: 'upgrade_dms', slot: 1, generatedWeek: 40,
      refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_dms', targetStars: 2, priceVnd: 2 * dms.basePriceVnd }
    state.techState!.companies[0].shop.offers[1] = { offerId: 'buy_camera', slot: 2, generatedWeek: 40,
      refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_camera_ai', targetStars: 1, priceVnd: camera.basePriceVnd }
    const result = play(state, [{ type: 'BUY_OFFER', offerId: 'upgrade_dms', equip: true },
      { type: 'BUY_OFFER', offerId: 'buy_camera', equip: true }])
    expect(debit(result, 'Mua công nghệ ', 'tech_asset')).toBe(2 * dms.basePriceVnd + camera.basePriceVnd)
    expect(result.state.techState!.companies[0].products.find(row => row.productId === 'viettel_dms')!.purchasePaymentsVnd)
      .toEqual([dms.basePriceVnd, 2 * dms.basePriceVnd])
    const extraFee = dms.stars[1].weeklyFeeVnd - dms.stars[0].weeklyFeeVnd + camera.stars[0].weeklyFeeVnd
    expect(debit(result, 'Tech upkeep ')).toBe(Number(BigInt(gross(state) + extraFee) * 9000n / 10000n))
    expect(result.ledger.some(row => row.cause.startsWith('IT capacity level '))).toBe(false)
  })

  it.each([false, true])('V04 ERROR shared-round Cloud and CMC multiply once then cap capped=%s seed=11 week=40', capped => {
    const data = structuredClone(content)
    if (capped) {
      data.tech!.vendors.find(row => row.id === 'cmc')!.thresholds.forEach(tier => {
        tier.effects.filter(effect => effect.metric === 'infra_cost').forEach(effect => { effect.value = 4500 })
      })
      data.tech!.families.find(row => row.id === 'cloud')!.stars.forEach(star => {
        if ('effects' in star) star.effects[0].value = 4500
      })
      data.tech!.vendors.find(row => row.id === 'viettel')!.thresholds.forEach(tier => {
        tier.effects.filter(effect => effect.metric === 'it_fee').forEach(effect => { effect.value = 4500 })
      })
    }
    data.tech!.families.find(row => row.id === 'dms')!.stars[0].weeklyFeeVnd = 400_003
    const state = opening(data, ids.map(id => id === 'cmc_waf' ? 'cmc_cloud' : id))
    const cloud = state.techState!.companies[0].products.find(row => row.familyId === 'cloud')!
    cloud.stars = 3; cloud.purchasePaymentsVnd.push(50_000_000, 75_000_000)
    state.ledgerBalances[0].balances.tech_asset! += 125_000_000
    state.ledgerBalances[0].balances.equity -= 125_000_000
    const result = play(state, [upgrade], data)
    expect(debit(result, 'IT capacity level 6')).toBe(capped ? 192_500_000 : 236_250_000)
    expect(debit(result, 'Tech upkeep ')).toBe(Number(BigInt(gross(state, data)) * (capped ? 5500n : 9000n) / 10000n))
  })

  it('V04 ERROR shared-round capacity affordability uses the discounted debit and refuses repeat seed=11 week=40', () => {
    const state = opening()
    const delta = state.companies[0].cash - 345_000_000
    state.companies[0].cash -= delta
    state.ledgerBalances[0].balances.cash -= delta
    state.ledgerBalances[0].balances.equity += delta
    expect(play(state, [upgrade]).state.techState!.companies[0].capacityLevel).toBe(6)
    const checked = validateCommands(state, 'a', [upgrade, upgrade], content, config)
    expect(checked.accepted.map(row => row.command)).toEqual([upgrade])
    expect(checked.rejected).toHaveLength(1)
  })
})

describe('V05', () => {
  const config = { ...fixtureMatchConfig, seed: 11, stateRules: 'v2' as const }
  const offer = { offerId: 'warehouse1', costVnd: 200_003, warehouseCapacityUnits: 6000, resaleBps: 6000 }
  const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, risk: betaRisk, erpAssetOffers: [offer] })
  const buy = { type: 'BUY_ERP_ASSET' as const, offerId: offer.offerId }
  const resolve = makeResolveWeek(marketModels)
  function opening(tier = 2, week = 8) {
    const state = startMatch(createInitialState(config, content, [{ id: 'a', name: 'A', profile: 'PLAYER' }]),
      [{ companyId: 'a', regionId: 'industrial', categoryId: 'C07' }], content, 30000)
    state.round = week; state.gtOrders = []
    const gear = company(tier === 0 ? ['viettel_erp'] : tier === 2 ? ['vin_erp', 'vin_wms'] : ['vin_dms', 'vin_erp', 'vin_wms', 'vin_tms'])
    gear.shop.week = week; gear.capacityLevel = 1; gear.capacityUpgradeWeek = 0
    gear.shop.offers.forEach(offer => { offer.generatedWeek = week })
    const erp = gear.products.find(row => row.familyId === 'erp')!
    erp.stars = 2; erp.purchasePaymentsVnd.push(2 * erp.purchasePaymentsVnd[0])
    state.techState!.companies = [gear]
    state.erpState = { companies: [{ companyId: 'a' }] }
    const asset = gear.products.flatMap(row => row.purchasePaymentsVnd).reduce((sum, cost) => sum + cost, 0)
    state.ledgerBalances[0].balances.tech_asset = asset
    state.ledgerBalances[0].balances.equity -= asset
    return state
  }
  function purchase(state: ReturnType<typeof opening>, id: string) {
    const owner = state.companies[0], gear = state.techState!.companies[0]
    const equipment = techEffects({ seed: 11, content: betaTech, durationWeeks: state.techState!.durationWeeks,
      business: { company: owner, content } }, gear)
    return applyErpCommand({ state, company: owner, erp: state.erpState!.companies[0], command: buy, content,
      activeErpStars: 2, facilityEffects: equipment.vendors.flatMap(row => row.effects),
      week: state.round, id, cashVnd: availableCash(state, owner) })
  }
  function play(state: MatchState, draft: Command[]) {
    const checked = validateCommands(state, 'a', draft, content, config)
    expect(checked.rejected, `ERROR V05 draft seed=11 week=${state.round}`).toEqual([])
    const locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null }
    const result = resolve(locked, checked.accepted, config, content)
    expect(JSON.stringify(resolve(JSON.parse(JSON.stringify(locked)), checked.accepted, config, content)),
      `ERROR V05 resume seed=11 week=${state.round}`).toBe(JSON.stringify(result))
    expect(result.ledger.every(isBalanced), `ERROR V05 ledger seed=11 week=${state.round}`).toBe(true)
    expect(new Set(result.ledger.map(row => row.txId)).size).toBe(result.ledger.length)
    expect(result.state.ledgerBalances[0].balances.cash).toBe(result.state.companies[0].cash)
    expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state)
    return result
  }
  const next = (state: MatchState): MatchState => ({ ...state, round: state.round + 1, phase: 'PREPARE', phaseDeadline: 30000 })

  it.each([0, 2, 4])('V05 ERROR shared-round week1 buy week3 sell uses actual payment without ERP license tier=%i seed=11 week=3', tier => {
    const state = opening(tier, 1), before = structuredClone(state)
    const paid = Number(BigInt(offer.costVnd) * BigInt(tier === 0 ? 10000 : tier === 2 ? 9500 : 9000) / 10000n)
    const pending = purchase(state, 'pending')
    expect(pending.company.warehouseCapacityUnits).toBe(state.companies[0].warehouseCapacityUnits)
    expect(pending.company.cash).toBe(state.companies[0].cash - paid)
    const first = play(state, [buy])
    const asset = first.state.erpState!.companies[0].assets![0]
    expect(asset).toMatchObject({ purchasedDay: 1, costVnd: paid })
    expect(first.state.companies[0].warehouseCapacityUnits).toBe(state.companies[0].warehouseCapacityUnits + 6000)
    expect(first.state.ledgerBalances[0].balances.fixed_asset).toBe(paid)
    const second = play(next(first.state), [{ type: 'UNEQUIP_TECH', productId: tier === 0 ? 'viettel_erp' : 'vin_erp' }])
    expect(second.state.companies[0].warehouseCapacityUnits).toBe(first.state.companies[0].warehouseCapacityUnits)
    const resumed = next(JSON.parse(JSON.stringify(second.state)))
    const sell: Command = { type: 'SELL_ERP_ASSET', assetId: asset.id }
    const sale = play(resumed, [sell])
    const withoutSale = play(resumed, [])
    const refund = Number(BigInt(paid) * 6000n / 10000n)
    const entries = sale.ledger.filter(row => row.cause === 'erp.asset_resale')
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ week: 3, day: 1, lines: [
      { account: 'cash', debit: refund, credit: 0 },
      { account: 'channel_fees', debit: paid - refund, credit: 0 },
      { account: 'fixed_asset', debit: 0, credit: paid },
    ] })
    expect(refund).toBeLessThan(paid)
    expect(sale.state.companies[0].cash - withoutSale.state.companies[0].cash).toBe(refund)
    expect(sale.state.companies[0].warehouseCapacityUnits).toBe(state.companies[0].warehouseCapacityUnits)
    expect(sale.state.erpState!.companies[0].assets).toEqual([])
    expect(sale.state.ledgerBalances[0].balances.fixed_asset ?? 0).toBe(0)
    expect((sale.state.ledgerBalances[0].balances.channel_fees ?? 0) - (withoutSale.state.ledgerBalances[0].balances.channel_fees ?? 0)).toBe(paid - refund)
    expect(validateCommands(resumed, 'a', [sell, sell], content, config).accepted.map(row => row.command)).toEqual([sell])
    expect(validateCommands(next(sale.state), 'a', [sell], content, config).rejected[0].reason).toBe('Không tìm thấy tài sản kho của công ty')
    expect(state).toEqual(before)
  })

  it('V05 ERROR resale command is strict and legacy drafts still parse seed=11 week=1', () => {
    const sell = { type: 'SELL_ERP_ASSET', assetId: 'erp_1_0_0' }
    expect(CommandSchema.parse(sell)).toEqual(sell)
    expect(ErpCommandSchema.parse(sell)).toEqual(sell)
    for (const invalid of [{ type: 'SELL_ERP_ASSET' }, { ...sell, assetId: '' }, { ...sell, assetId: 'bad id' },
      { ...sell, assetId: 'a'.repeat(81) }, { ...sell, assetId: 1 }, { ...sell, refundVnd: 1 }, { ...sell, resaleBps: 10000 }]) {
      expect(CommandSchema.safeParse(invalid).success).toBe(false)
      expect(ErpCommandSchema.safeParse(invalid).success).toBe(false)
    }
    const legacy = { round: 1, expectedVersion: 0, idempotencyKey: 'legacy', commands: [buy] }
    expect(DraftSchema.parse(legacy)).toEqual(legacy)
  })

  it('V05 ERROR unknown foreign pending and missing-term sales reject atomically seed=11 week=1', () => {
    const state = opening(0, 1), before = structuredClone(state)
    const sell: Command = { type: 'SELL_ERP_ASSET', assetId: 'erp_1_0_0' }
    expect(validateCommands(state, 'a', [sell], content, config).rejected[0].reason).toBe('Không tìm thấy tài sản kho của công ty')
    const checked = validateCommands(state, 'a', [buy, sell], content, config)
    expect(checked.accepted.map(row => row.command)).toEqual([buy])
    expect(checked.rejected[0].reason).toBe('Chỉ được bán tài sản kho đã hoàn tất mua từ tuần trước')
    const first = play(state, [buy])
    const saleState = next(first.state)
    const foreign = structuredClone(saleState)
    foreign.erpState!.companies[0].assets![0].companyId = 'other'
    expect(validateCommands(foreign, 'a', [sell], content, config).accepted).toEqual([])
    expect(validateCommands(saleState, 'a', [sell], { ...content, erpAssetOffers: undefined }, config).accepted).toEqual([])
    expect(() => applyErpCommand({ state: { purchaseOrders: saleState.purchaseOrders, payables: saleState.payables },
      company: saleState.companies[0], erp: saleState.erpState!.companies[0], command: sell, content,
      activeErpStars: null, week: 2, id: 'no_inventory', cashVnd: availableCash(saleState, saleState.companies[0]) }))
      .toThrow('Thiếu dữ liệu tồn kho')
    const overflow = structuredClone(saleState)
    overflow.companies[0].cash = Number.MAX_SAFE_INTEGER
    expect(validateCommands(overflow, 'a', [sell], content, config).accepted).toEqual([])
    expect(state).toEqual(before)
  })

  it('V05 ERROR removing draft purchase before Ready leaves no asset payment or budget reservation seed=11 week=1', () => {
    const state = opening(0, 1), before = structuredClone(state)
    const budget: Command = { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'assets', limitVnd: offer.costVnd }] }
    expect(validateCommands(state, 'a', [budget, buy], content, config).rejected).toEqual([])
    const result = play(state, [budget])
    const baseline = play(state, [])
    expect(result.state.companies).toEqual(baseline.state.companies)
    expect(result.ledger).toEqual(baseline.ledger)
    expect(result.state.erpState!.companies[0].assets).toBeUndefined()
    expect(result.state.erpState!.companies[0].budget!.departments[0].reservedVnd).toBe(0)
    expect(state).toEqual(before)
  })

  it('V05 ERROR rejects absent unknown wrong-region offers no ERP gate insufficient cash floor and budget seed=11 week=8', () => {
    const state = opening(), before = structuredClone(state)
    const check = (data = content, draft = [buy], snapshot = state) => validateCommands(snapshot, 'a', draft, data, config)
    expect(check({ ...content, erpAssetOffers: undefined }).rejected[0].reason).toContain('Chưa có chào bán')
    expect(check(content, [{ ...buy, offerId: 'unknown' }]).rejected).toHaveLength(1)
    expect(check({ ...content, erpAssetOffers: [{ ...offer, regionId: 'residential' }] }).rejected).toHaveLength(1)
    const noGate = structuredClone(state)
    noGate.techState!.companies[0].products = []
    expect(check(content, [buy], noGate).rejected[0].reason).toContain('ERP 2★')
    const poor = structuredClone(state)
    poor.companies[0].cash = offer.costVnd - 1
    expect(check(content, [buy], poor).rejected).toHaveLength(1)
    const floored = structuredClone(state)
    const erpProduct = floored.techState!.companies[0].products.find(row => row.familyId === 'erp')!
    erpProduct.stars = 3; erpProduct.purchasePaymentsVnd.push(3 * erpProduct.purchasePaymentsVnd[0])
    floored.erpState!.companies[0].policies = { cashFloor: { enabled: true, minimumVnd: floored.companies[0].cash } }
    expect(check(content, [buy], floored).rejected).toHaveLength(1)
    const capped = structuredClone(state)
    capped.erpState!.companies[0].budget = { companyId: 'a', departments: [{ departmentId: 'assets', limitVnd: 1, reservedVnd: 0 }] }
    expect(check(content, [buy], capped).rejected).toHaveLength(1)
    capped.erpState!.companies[0].budget!.departments[0].limitVnd = 400_000
    const bought = purchase(capped, 'budgeted')
    expect(bought.erp.budget!.departments[0].reservedVnd).toBe(bought.erp.assets![0].costVnd)
    expect(state).toEqual(before)
  })

  it('V05 ERROR capacity starts next day and resale cannot strand warehouse stock seed=11 week=8', () => {
    const state = opening(0)
    state.companies[0].partnerOutletIds = []
    for (const lot of state.inventoryLots) lot.expiryDay = 365
    const used = state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE').reduce((sum, lot) =>
      sum + lot.qty * content.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits, 0)
    state.companies[0].warehouseCapacityUnits = used
    state.purchaseOrders = [{ id: 'delivery', companyId: 'a', supplierId: 'noodle_supplier', skuId: 'noodle_cup',
      qty: 10, unitCostVnd: 7000, placedDay: 48, etaDay: 50, payableId: null }]
    const validation = validateCommands(state, 'a', [buy], content, config)
    expect(validation.rejected).toEqual([])
    const result = resolve({ ...state, phase: 'LOCKED', phaseDeadline: null }, validation.accepted, config, content)
    expect(result.ledger.find(row => row.cause === 'Nhận hàng nhà cung cấp')?.day).toBe(2)
    const erp = result.state.erpState!.companies[0], company = result.state.companies[0]
    const input = { company, erp, assetId: erp.assets![0].id, offers: content.erpAssetOffers!, inventoryLots: result.state.inventoryLots,
      skus: content.skus, week: 9, phase: 'PREPARE' as const, txId: 'sale' }
    expect(() => resellErpWarehouseAsset(input)).toThrow('below stock')
    expect(() => resellErpWarehouseAsset({ ...input, week: 8 })).toThrow('resolved')
    const saleState: MatchState = { ...result.state, round: 9, phase: 'PREPARE', phaseDeadline: 30000 }
    const sell: Command = { type: 'SELL_ERP_ASSET', assetId: input.assetId }
    const before = structuredClone(saleState)
    expect(validateCommands(saleState, 'a', [sell], content, config).accepted).toEqual([])
    expect(() => resolve({ ...saleState, phase: 'LOCKED', phaseDeadline: null }, [{ companyId: 'a', command: sell }], config, content)).toThrow('below stock')
    expect(saleState).toEqual(before)
    const boundary = structuredClone(saleState)
    const stockUnits = boundary.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === 'a')
      .reduce((sum, lot) => sum + lot.qty * content.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits, 0)
    boundary.companies[0].warehouseCapacityUnits = stockUnits + offer.warehouseCapacityUnits
    expect(play(boundary, [sell]).state.companies[0].warehouseCapacityUnits).toBe(stockUnits)
    const next = resolve({ ...result.state, round: 9, phase: 'LOCKED', phaseDeadline: null }, [], config, content)
    expect(next.state.companies[0].warehouseCapacityUnits).toBe(used + offer.warehouseCapacityUnits)
  })

  it('V05 ERROR frozen vendor discount survives draft removal and absent offers retain replay seed=11 week=8', () => {
    const state = opening(4), locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null }
    const checked = validateCommands(state, 'a', [{ type: 'UNEQUIP_TECH', productId: 'vin_wms' }, buy], content, config)
    expect(checked.rejected).toEqual([])
    const result = resolve(locked, checked.accepted, config, content)
    expect(result.state.erpState!.companies[0].assets![0].costVnd).toBe(Number(BigInt(offer.costVnd) * 9000n / 10000n))
    const opted = resolve(locked, [], config, content)
    const legacy = resolve(locked, [], config, { ...content, erpAssetOffers: undefined })
    expect(opted).toEqual(legacy)
  })

  it('V05 ERROR resale handles zero proceeds and rejects overflow foreign ownership and absent terms seed=11 week=8', () => {
    const state = opening(), bought = purchase(state, 'asset')
    const input = { company: { ...bought.company, warehouseCapacityUnits: bought.company.warehouseCapacityUnits + 6000 },
      erp: bought.erp, assetId: 'asset', offers: content.erpAssetOffers!, inventoryLots: [], skus: content.skus,
      week: 9, phase: 'PREPARE' as const, txId: 'sale' }
    const zero = resellErpWarehouseAsset({ ...input, offers: [{ ...offer, resaleBps: 0 }] })
    expect(zero.company.cash).toBe(input.company.cash)
    expect(zero.entries.every(isBalanced)).toBe(true)
    expect(zero.entries[0].lines).toContainEqual({ account: 'channel_fees', debit: bought.erp.assets![0].costVnd, credit: 0 })
    expect(() => resellErpWarehouseAsset({ ...input, company: { ...input.company, cash: Number.MAX_SAFE_INTEGER } })).toThrow('overflow')
    expect(() => resellErpWarehouseAsset({ ...input, company: { ...input.company, id: 'other' } })).toThrow()
    expect(() => resellErpWarehouseAsset({ ...input, offers: [] })).toThrow('terms')
    const full = structuredClone(state)
    full.companies[0].warehouseCapacityUnits = Number.MAX_SAFE_INTEGER
    expect(validateCommands(full, 'a', [buy], content, config).rejected).toHaveLength(1)
  })

  it('V05 ERROR content offers validate strict bounded positive unique referenced values seed=11 week=8', () => {
    expect(ContentSchema.safeParse({ ...content, erpAssetOffers: undefined }).success).toBe(true)
    for (const erpAssetOffers of [[{ ...offer, costVnd: 0 }], [{ ...offer, costVnd: Number.MAX_SAFE_INTEGER + 1 }],
      [{ ...offer, warehouseCapacityUnits: 0 }], [{ ...offer, warehouseCapacityUnits: 1.5 }], [{ ...offer, resaleBps: 10000 }],
      [{ ...offer, extra: 1 }], [{ ...offer, regionId: 'missing' }], [offer, offer], Array.from({ length: 101 }, (_, i) => ({ ...offer, offerId: `offer_${i}` }))]) {
      expect(ContentSchema.safeParse({ ...content, erpAssetOffers }).success).toBe(false)
    }
  })
})
