import { describe, expect, it } from 'vitest'
import { ContentSchema, TechCompanyStateSchema, TechOwnedProductSchema, fixtureContentMini, fixtureMatchConfig,
  type TechCompanyState, type TechEffect, type TechFamily } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { resolveTechEquipment, equipTechInventory, techEquipmentCosts } from '../src/tech/equipment.ts'
import { applyPlatformEffects } from '../src/tech/platform.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { applyErpCommand, availableCash, validateCommands } from '../src/validate.ts'
import { undoErpWarehouseAsset, resellErpWarehouseAsset } from '../src/tech/erp.ts'
import { techEffects } from '../src/tech/lifecycle.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { applyEntries } from '../src/ledger/index.ts'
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
  // Incomplete proof: the 9-product week=40 quote above yields 9215 admin and 6750 infrastructure from synthetic 10000 bases; current contracts/content expose no corresponding shared-round expense bases. GDD §6.3 keeps CMC inactive until buckets exist; obtain approved bases before an actual ledger fixture, not an asserted runtime arithmetic defect.
  it.todo('V04 ERROR shared-round ledger bills distinct discounted admin infrastructure and recurring IT bases week=40')
})

describe('V05', () => {
  const config = { ...fixtureMatchConfig, seed: 11, stateRules: 'v2' as const }
  const offer = { offerId: 'warehouse1', costVnd: 200_003, warehouseCapacityUnits: 6000, resaleBps: 6000 }
  const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, risk: betaRisk, erpAssetOffers: [offer] })
  const buy = { type: 'BUY_ERP_ASSET' as const, offerId: offer.offerId }
  const resolve = makeResolveWeek(marketModels)
  function opening(tier = 2) {
    const state = startMatch(createInitialState(config, content, [{ id: 'a', name: 'A', profile: 'PLAYER' }]),
      [{ companyId: 'a', regionId: 'industrial', categoryId: 'C07' }], content, 30000)
    state.round = 8; state.gtOrders = []
    const gear = company(tier === 0 ? ['viettel_erp'] : tier === 2 ? ['vin_erp', 'vin_wms'] : ['vin_dms', 'vin_erp', 'vin_wms', 'vin_tms'])
    gear.shop.week = 8; gear.capacityLevel = 1; gear.capacityUpgradeWeek = 0
    gear.shop.offers.forEach(offer => { offer.generatedWeek = 8 })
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
      week: 8, id, cashVnd: availableCash(state, owner) })
  }
  it.each([0, 2, 4])('V05 ERROR purchase undo resale reconcile actual payment without arbitrage tier=%i seed=11 week=8', tier => {
    const state = opening(tier), before = structuredClone(state)
    const validation = validateCommands(state, 'a', [buy], content, config)
    expect(validation.rejected).toEqual([])
    const paid = Number(BigInt(offer.costVnd) * BigInt(tier === 0 ? 10000 : tier === 2 ? 9500 : 9000) / 10000n)
    const first = purchase(state, 'first')
    expect(first.erp.assets![0].costVnd).toBe(paid)
    expect(first.company.warehouseCapacityUnits).toBe(state.companies[0].warehouseCapacityUnits)
    expect(first.company.cash).toBe(state.companies[0].cash - paid)
    const undo = undoErpWarehouseAsset({ company: first.company, erp: first.erp, assetId: 'first', week: 8, phase: 'PREPARE', txId: 'undo' })
    expect(undo.company).toEqual(state.companies[0])
    expect(undo.erp.assets).toEqual([])
    const balances = applyEntries(state.ledgerBalances, [...first.entries, ...undo.entries], row => row.companyId)
    expect(balances[0].balances.cash).toBe(state.companies[0].cash)
    expect(balances[0].balances.fixed_asset).toBe(0)
    const second = purchase({ ...state, companies: [undo.company], erpState: { companies: [undo.erp] } }, 'second')
    expect(second.erp.assets![0].costVnd).toBe(paid)
    const locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null }
    const result = resolve(locked, validation.accepted, config, content)
    expect(resolve(JSON.parse(JSON.stringify(locked)), validation.accepted, config, content)).toEqual(result)
    expect(result.ledger.every(isBalanced)).toBe(true)
    const company = result.state.companies[0], erp = result.state.erpState!.companies[0]
    expect(company.warehouseCapacityUnits).toBe(state.companies[0].warehouseCapacityUnits + 6000)
    expect(erp.assets![0].costVnd).toBe(paid)
    expect(result.state.ledgerBalances[0].balances.fixed_asset).toBe(paid)
    expect(result.state.ledgerBalances[0].balances.cash).toBe(company.cash)
    const saleInput = { company, erp, assetId: erp.assets![0].id, offers: content.erpAssetOffers!,
      inventoryLots: result.state.inventoryLots, skus: content.skus, week: 9, phase: 'PREPARE' as const, txId: 'sale' }
    const sale = resellErpWarehouseAsset(saleInput)
    const refund = Number(BigInt(paid) * 6000n / 10000n)
    expect(sale.company.cash - company.cash).toBe(refund)
    expect(refund).toBeLessThan(paid)
    expect(sale.company.warehouseCapacityUnits).toBe(state.companies[0].warehouseCapacityUnits)
    expect(sale.erp.assets).toEqual([])
    const closing = applyEntries(result.state.ledgerBalances, sale.entries, row => row.companyId)[0].balances
    expect(closing.cash).toBe(sale.company.cash)
    expect(closing.fixed_asset).toBe(0)
    expect(closing.channel_fees).toBe(paid - refund)
    expect(sale.entries.every(isBalanced)).toBe(true)
    expect(() => resellErpWarehouseAsset({ ...saleInput, company: sale.company, erp: sale.erp })).toThrow()
    expect(() => undoErpWarehouseAsset({ company, erp, assetId: erp.assets![0].id, week: 9, phase: 'PREPARE', txId: 'late' })).toThrow()
    expect(state).toEqual(before)
    expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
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
    expect(undoErpWarehouseAsset({ company: bought.company, erp: bought.erp, assetId: 'budgeted', week: 8, phase: 'PREPARE', txId: 'undo' })
      .erp.budget!.departments[0].reservedVnd).toBe(0)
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
    expect(() => undoErpWarehouseAsset({ company, erp, assetId: input.assetId, week: 8, phase: 'LOCKED' as 'PREPARE', txId: 'bad' })).toThrow()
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
    expect(() => undoErpWarehouseAsset({ company: { ...bought.company, cash: Number.MAX_SAFE_INTEGER }, erp: bought.erp,
      assetId: 'asset', week: 8, phase: 'PREPARE', txId: 'undo' })).toThrow('overflow')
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
