import { describe, expect, it } from 'vitest'
import { ContentSchema, TechCompanyStateSchema, TechOwnedProductSchema, fixtureContentMini, fixtureMatchConfig,
  type TechCompanyState, type TechEffect, type TechFamily } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { resolveTechEquipment, equipTechInventory, techEquipmentCosts } from '../src/tech/equipment.ts'
import { applyPlatformEffects } from '../src/tech/platform.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { validateCommands } from '../src/validate.ts'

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
  it('V05 ERROR actual discounted-asset command is currently blocked before any payment seed=11 week=8', () => {
    const config = { ...fixtureMatchConfig, seed: 11 }
    const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, risk: betaRisk })
    const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }]
    const state = startMatch(createInitialState(config, content, seats),
      [{ companyId: 'a', regionId: 'industrial', categoryId: 'C07' }], content, 30000)
    state.round = 8
    const gear = company(['vin_erp', 'vin_wms'])
    gear.shop.week = 8; gear.capacityLevel = 1; gear.capacityUpgradeWeek = 0
    gear.shop.offers.forEach(offer => { offer.generatedWeek = 8 })
    const erp = gear.products.find(row => row.familyId === 'erp')!
    erp.stars = 2; erp.purchasePaymentsVnd.push(2 * erp.purchasePaymentsVnd[0])
    state.techState!.companies = [gear]
    state.erpState = { companies: [{ companyId: 'a' }] }
    const before = structuredClone(state)
    const result = validateCommands(state, 'a', [{ type: 'BUY_ERP_ASSET', offerId: 'warehouse1' }], content, config)
    expect(result.accepted).toEqual([])
    expect(result.rejected[0].reason).toContain('Chưa có chào bán tài sản kho')
    expect(state).toEqual(before)
  })
  // Repro: seed=11 week=8 fixture in the preceding test, vin_erp2 + vin_wms1 (Vin2 => 5% facility discount), BUY_ERP_ASSET warehouse1. Validator always rejects because asset offers are not in content; no undo/resale command exists. Expected an actual-paid-cost purchase/undo/resale loop that cannot return more than paid.
  it.todo('V05 ERROR Vin discounted facility purchase undo and asset resale reconcile actual payment without arbitrage seed=11 week=8')
})
