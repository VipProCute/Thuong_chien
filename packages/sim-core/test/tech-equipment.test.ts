import { describe, expect, it } from 'vitest'
import {
  TechCompanyStateSchema, TechContentSchema, TechOwnedProductSchema, TechVendorStackDtoSchema,
  type TechCompanyState, type TechContent, type TechOwnedProduct,
} from '@tc/contracts'
// Fixed S3 cost examples use the original catalogue, not current Beta tuning.
import { betaTechBaseline as betaTech } from '../../content/src/beta-tech.ts'
import {
  equipTechInventory, resolveTechEquipment, techEquipmentCosts, type TechEquipmentInput,
} from '../src/tech/equipment.ts'
import { lockTechInventory, techProductsForWeek, unequipTechInventory } from '../src/tech/inventory.ts'

const initialFamilies = ['dms', 'erp', 'hrms', 'wms', 'tms']
const initialVendors = ['viettel', 'vnpt', 'misa']
const content = TechContentSchema.parse({
  ...betaTech, profile: 'S3',
  families: betaTech.families.filter(family => initialFamilies.includes(family.id)),
  vendors: betaTech.vendors.filter(vendor => initialVendors.includes(vendor.id)).map(vendor => ({
    ...vendor, thresholds: vendor.thresholds.slice(0, 1),
  })),
  products: betaTech.products.filter(product => initialFamilies.includes(product.familyId) && initialVendors.includes(product.vendorId)),
})
function owned(productId: string, equipped = true, stars: 1 | 2 | 3 = 1): TechOwnedProduct {
  const product = betaTech.products.find(product => product.id === productId)!
  const base = betaTech.families.find(family => family.id === product.familyId)!.basePriceVnd
  return TechOwnedProductSchema.parse({
    productId, familyId: product.familyId, vendorId: product.vendorId, equipped, stars,
    purchasePaymentsVnd: [base, 2 * base, 3 * base].slice(0, stars),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [],
  })
}
function company(products: TechOwnedProduct[] = [], week = 10, capacityLevel = 1): TechCompanyState {
  return TechCompanyStateSchema.parse({
    companyId: 'c1', capacityLevel, capacityUpgradeWeek: capacityLevel === 1 ? 0 : [0, 5, 10, 17, 26, 36][capacityLevel - 1],
    everOwnedActiveFamilies: [...new Set(products.map(product => product.familyId).filter((id): id is 'dms' | 'erp' | 'hrms' => ['dms', 'erp', 'hrms'].includes(id)))],
    products,
    shop: { week, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
      offers: [1, 2, 3, 4, 5].map(slot => ({
        offerId: `empty-${slot}`, slot, generatedWeek: week, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT',
      })),
    },
  })
}
function input(products: TechOwnedProduct[] = [], changes: Partial<TechEquipmentInput> = {}): TechEquipmentInput {
  return { content, company: changes.company ?? company(products), durationWeeks: 52,
    applicabilityKeys: ['process_loss', 'warehouse_pick', 'variable_freight'], historyWeeks: 9, ...changes }
}
function equip(state: TechCompanyState, productId: string, sellReplaced = false, cashVnd = 0, catalogue = content) {
  return equipTechInventory({ company: state, content: catalogue, durationWeeks: 52, productId, sellReplaced, cashVnd })
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}
function fullCatalogue(): TechContent {
  return TechContentSchema.parse({ ...betaTech, profile: 'S3' })
}
const fourEquipped = () => ['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms'].map(id => owned(id))
const eightBenched = () => ['vnpt_wms', 'vnpt_dms', 'vnpt_hrms', 'vnpt_tms', 'misa_dms', 'misa_erp', 'misa_hrms', 'viettel_tms'].map(id => owned(id, false))

describe('tech equipment', () => {
  it('ERROR equips one owned SKU without a fee and is idempotent week=10', () => {
    const state = freeze(company([owned('viettel_wms', false, 2)]))
    const first = equip(state, 'viettel_wms', false, 123)
    expect(first).toMatchObject({ cashVnd: 123, refundVnd: 0, sold: null })
    expect(first.products).toEqual([{ ...state.products[0], equipped: true }])
    expect(equip({ ...state, products: first.products }, 'viettel_wms')).toMatchObject({ products: first.products, refundVnd: 0 })
    expect(state.products[0].equipped).toBe(false)
  })

  it('ERROR swaps vendors atomically at full equipment and bench capacity without transferring stars week=10', () => {
    const state = freeze(company([...fourEquipped(), ...eightBenched()]))
    const result = equip(state, 'vnpt_wms')
    expect(result.products.filter(product => product.equipped)).toHaveLength(4)
    expect(result.products.filter(product => !product.equipped)).toHaveLength(8)
    expect(result.products.find(product => product.productId === 'viettel_wms')).toEqual({ ...state.products[3], equipped: false })
    expect(result.products.find(product => product.productId === 'vnpt_wms')).toMatchObject({ stars: 1, equipped: true })
    expect(result.everOwnedActiveFamilies).toEqual(state.everOwnedActiveFamilies)
    const stacks = resolveTechEquipment(input(result.products)).vendors
    expect(stacks.find(vendor => vendor.vendorId === 'viettel')).toMatchObject({ count: 3, activeThreshold: 3 })
    expect(stacks.find(vendor => vendor.vendorId === 'vnpt')).toMatchObject({ count: 1, activeThreshold: null })
  })

  it('ERROR explicit replacement sale refunds actual payments, retains debt metadata and rejects overflow week=10', () => {
    const old = { ...owned('viettel_wms', true, 2), purchasePaymentsVnd: [101, 202], lastUpkeepWeek: 9,
      suspendedFromWeek: 10, arrears: [{ payableId: 'upkeep-9', week: 9, outstandingVnd: 50 }] }
    const state = freeze(company([old, owned('vnpt_wms', false)]))
    const result = equip(state, 'vnpt_wms', true, 10)
    expect(result).toMatchObject({ cashVnd: 131, refundVnd: 121, sold: old, products: [owned('vnpt_wms')] })
    expect(state.products).toHaveLength(2)
    expect(() => equip(state, 'vnpt_wms', true, Number.MAX_SAFE_INTEGER)).toThrow('overflow')
    expect(equip(state, 'vnpt_wms', false, Number.MAX_SAFE_INTEGER).cashVnd).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('ERROR rejects a new equipped family at capacity, but unequip then equip uses the same slot week=10', () => {
    const state = freeze(company([...fourEquipped(), owned('vnpt_tms', false)]))
    expect(() => equip(state, 'vnpt_tms')).toThrow('IT capacity exceeded')
    const products = unequipTechInventory(state, 'viettel_wms')
    expect(equip({ ...state, products }, 'vnpt_tms').products.filter(product => product.equipped)).toHaveLength(4)
    expect(state.products[3].equipped).toBe(true)
  })

  it.each([[1, 1, 4], [2, 5, 6], [3, 10, 8]] as const)(
    'ERROR S3 uses legal level=%i week=%i slots=%i', (level, week, slots) => {
      expect(resolveTechEquipment(input([], { company: company([], week, level), historyWeeks: week - 1 })).slotsTotal).toBe(slots)
    },
  )

  it.each([[4, 17, 10], [5, 26, 12], [6, 36, 15]] as const)(
    'ERROR Beta equip accepts unlocked level=%i week=%i slots=%i but S3 refuses it', (level, week, slots) => {
      const products = betaTech.families.slice(0, slots).map(family => {
        const product = betaTech.products.find(product => product.familyId === family.id)!
        return owned(product.id)
      })
      const state = company(products, week, level)
      const result = equip(state, products[0].productId, false, 0, betaTech)
      expect(result.products.filter(product => product.equipped)).toHaveLength(slots)
      expect(() => equip(state, products[0].productId, false, 0, fullCatalogue())).toThrow()
    },
  )

  it('ERROR rejects unowned, unknown, disabled, malformed and illegal state inputs week=10', () => {
    const state = freeze(company([owned('viettel_wms', false)]))
    expect(() => equip(state, 'vnpt_wms')).toThrow('not owned')
    expect(() => equip(state, '../wms')).toThrow()
    expect(() => equip(state, 'viettel_wms', 'true' as unknown as boolean)).toThrow()
    for (const cash of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) expect(() => equip(state, 'viettel_wms', false, cash)).toThrow()
    for (const key of ['products', 'families', 'vendors'] as const) {
      const disabled = structuredClone(content)
      disabled[key].find(row => row.id === (key === 'products' ? 'viettel_wms' : key === 'families' ? 'wms' : 'viettel'))!.enabled = false
      expect(() => equip(state, 'viettel_wms', false, 0, disabled)).toThrow('not enabled')
    }
    expect(() => equip(company([owned('bkav_edr')]), 'bkav_edr')).toThrow('Unknown owned')
    expect(() => equip({ ...state, products: [owned('viettel_wms'), owned('vnpt_wms')] }, 'vnpt_wms')).toThrow()
    expect(() => equip({ ...state, products: [state.products[0], state.products[0]] }, 'viettel_wms')).toThrow()
    expect(() => equip({ ...state, capacityLevel: 4 }, 'viettel_wms')).toThrow()
  })

  it('ERROR free tools, bench items and extra stars never inflate vendor stacks week=10', () => {
    const products = [owned('misa_dms', true, 3), owned('misa_erp', false, 3)]
    expect(resolveTechEquipment(input(products)).vendors.find(vendor => vendor.vendorId === 'misa')).toMatchObject({ count: 1, activeThreshold: null })
    const enabled = resolveTechEquipment(input([products[0], { ...products[1], equipped: true }]))
    expect(enabled.vendors.find(vendor => vendor.vendorId === 'misa')).toMatchObject({ count: 2, activeThreshold: 2,
      effects: [{ metric: 'admin_cost', value: 500 }] })
    expect(resolveTechEquipment(input()).vendors.every(vendor => vendor.count === 0 && vendor.effects.length === 0)).toBe(true)
    enabled.vendors.forEach(vendor => expect(TechVendorStackDtoSchema.safeParse(vendor).success).toBe(true))
  })

  it('ERROR S3 thresholds use catalogue values, not vendor-specific hardcoded effects week=10', () => {
    for (const [ids, vendorId, metric, value] of [
      [['viettel_dms', 'viettel_erp', 'viettel_wms'], 'viettel', 'it_fee', 500],
      [['vnpt_dms', 'vnpt_wms'], 'vnpt', 'outlet_acquisition', 300],
      [['misa_dms', 'misa_erp'], 'misa', 'admin_cost', 500],
    ] as const) {
      const result = resolveTechEquipment(input(ids.map(id => owned(id))))
      expect(result.vendors.find(vendor => vendor.vendorId === vendorId)?.effects).toMatchObject([{ metric, value }])
    }
    expect(resolveTechEquipment(input([], { content: betaTech })).vendors).toHaveLength(8)
  })

  it('ERROR highest enabled threshold replaces lower levels and disabled content never counts week=10', () => {
    const catalogue = fullCatalogue()
    const products = ['misa_dms', 'misa_erp', 'misa_hrms', 'misa_crm'].map(id => owned(id))
    const request = input(products, { content: catalogue, applicabilityKeys: ['repeat_customers'] })
    const top = resolveTechEquipment(request).vendors.find(vendor => vendor.vendorId === 'misa')!
    expect(top).toMatchObject({ count: 4, activeThreshold: 4, effects: [{ value: 1500 }, { value: 1000 }] })
    catalogue.vendors.find(vendor => vendor.id === 'misa')!.thresholds[2].enabled = false
    expect(resolveTechEquipment(request).vendors.find(vendor => vendor.vendorId === 'misa')).toMatchObject({ activeThreshold: 3, effects: [{ value: 1000 }, { value: 500 }] })
    catalogue.products.find(product => product.id === 'misa_hrms')!.enabled = false
    expect(resolveTechEquipment(request).vendors.find(vendor => vendor.vendorId === 'misa')?.count).toBe(3)
    catalogue.families.find(family => family.id === 'crm')!.enabled = false
    expect(resolveTechEquipment(request).vendors.find(vendor => vendor.vendorId === 'misa')?.count).toBe(2)
    catalogue.vendors.find(vendor => vendor.id === 'misa')!.enabled = false
    expect(resolveTechEquipment(request)).toMatchObject({ slotsUsed: 4, activeProducts: [] })
  })

  it('ERROR inapplicable and suspended equipment consumes slots but grants no effect or stack week=10', () => {
    const suspended = { ...owned('viettel_dms'), lastUpkeepWeek: 9, suspendedFromWeek: 10,
      arrears: [{ payableId: 'arrear', week: 9, outstandingVnd: 400_000 }] }
    const request = input([suspended, owned('viettel_wms'), owned('viettel_erp')], { applicabilityKeys: [] })
    const result = resolveTechEquipment(freeze(request))
    expect(result).toMatchObject({ slotsUsed: 3, activeProducts: [owned('viettel_erp')] })
    expect(result.vendors.find(vendor => vendor.vendorId === 'viettel')).toMatchObject({ count: 1, activeThreshold: null })
    const notYetSuspended = input([{ ...suspended, suspendedFromWeek: 11, arrears: [] }, owned('viettel_wms'), owned('viettel_erp')])
    expect(resolveTechEquipment(notYetSuspended).vendors.find(vendor => vendor.vendorId === 'viettel')?.activeThreshold).toBe(3)
  })

  it('ERROR prerequisites depend on eligible paid apps and observed history, independent of input order week=10', () => {
    const catalogue = fullCatalogue()
    const products = [owned('fpt_ai_forecast'), owned('fpt_dwh'), owned('fpt_ipaas'), owned('fpt_erp'), owned('fpt_dms')]
    const request = input(products, { content: catalogue, company: company(products, 10, 2),
      applicabilityKeys: ['forecast_residual', 'observed_history', 'data_sync'], historyWeeks: 4 })
    expect(resolveTechEquipment(request).activeProducts).toHaveLength(5)
    expect(resolveTechEquipment({ ...request, historyWeeks: 3 }).activeProducts.map(product => product.familyId)).not.toContain('ai_forecast')
    const inactive = products.map(product => product.familyId === 'dwh' || product.familyId === 'dms'
      ? { ...product, suspendedFromWeek: 10 } : product)
    const result = resolveTechEquipment({ ...request, company: company(inactive, 10, 2) })
    expect(result.activeProducts.map(product => product.familyId)).toEqual(['erp'])
    const reversed = resolveTechEquipment({ ...request, company: company([...products].reverse(), 10, 2) })
    expect(reversed.vendors).toEqual(resolveTechEquipment(request).vendors)
    expect(() => resolveTechEquipment({ ...request, historyWeeks: 10 })).toThrow('completed history')
    expect(() => resolveTechEquipment({ ...request, historyWeeks: 0.5 })).toThrow()
    expect(() => resolveTechEquipment({ ...request, applicabilityKeys: ['../bad'] })).toThrow()
  })

  it('ERROR cyclic prerequisites cannot bootstrap active licenses week=10', () => {
    const catalogue = structuredClone(content)
    catalogue.families.find(family => family.id === 'wms')!.requires.equippedFamilyIds = ['tms']
    catalogue.families.find(family => family.id === 'tms')!.requires.equippedFamilyIds = ['wms']
    expect(resolveTechEquipment(input([owned('viettel_wms'), owned('viettel_tms')], { content: catalogue })).activeProducts).toEqual([])
  })

  it('ERROR equips N/A equipment legally and only exposed defense counts without requiring an incident week=10', () => {
    const state = company([owned('viettel_wms', false)])
    const update = equip(state, 'viettel_wms')
    expect(resolveTechEquipment(input(update.products, { applicabilityKeys: [] }))).toMatchObject({ slotsUsed: 1, activeProducts: [] })
    const request = input([owned('bkav_edr'), owned('bkav_backup_dr')], { content: fullCatalogue(), applicabilityKeys: ['endpoint', 'data'] })
    expect(resolveTechEquipment(request).vendors.find(vendor => vendor.vendorId === 'bkav')?.count).toBe(2)
    expect(resolveTechEquipment({ ...request, applicabilityKeys: [] }).vendors.find(vendor => vendor.vendorId === 'bkav')?.count).toBe(0)
  })

  it('ERROR draft vendor swaps and stars affect preview, never the previous effective week week=10', () => {
    const current = company([owned('viettel_dms'), owned('viettel_erp'), owned('viettel_wms', true, 2), owned('vnpt_wms', false)])
    const draft = { ...current, products: equip(current, 'vnpt_wms').products }
    const locked = freeze(lockTechInventory(draft))
    const before = techProductsForWeek(current.products, locked, 10)
    expect(resolveTechEquipment(input(before)).vendors.find(vendor => vendor.vendorId === 'viettel')?.activeThreshold).toBe(3)
    expect(techEquipmentCosts(input(before), 0).grossWeeklyFeeVnd).toBe(2_000_000)
    const after = techProductsForWeek(current.products, locked, 11)
    const next = input(after, { company: company(after, 11), historyWeeks: 10 })
    expect(resolveTechEquipment(next).vendors.find(vendor => vendor.vendorId === 'viettel')?.activeThreshold).toBeNull()
    expect(techEquipmentCosts(next, 0).grossWeeklyFeeVnd).toBe(1_500_000)
    expect(before.find(product => product.productId === 'viettel_wms')?.stars).toBe(2)
    expect(after.find(product => product.productId === 'vnpt_wms')?.stars).toBe(1)
    expect(current.products[2].equipped).toBe(true)
  })
})

describe('tech equipment cost quotes', () => {
  it('ERROR quotes only current-star equipped fees, excluding bench and cumulative star fees week=10', () => {
    const request = input([owned('viettel_wms', true, 3), owned('vnpt_tms', false, 3)])
    expect(techEquipmentCosts(freeze(request), 123)).toEqual({
      grossWeeklyFeeVnd: 2_000_000, weeklyFeeVnd: 2_000_000,
      grossVariableAdminVnd: 123, variableAdminVnd: 123, totalVnd: 2_000_123,
    })
  })

  it('ERROR S3 cost bonuses are business-wide, scoped to IT versus variable admin, with no purchase or wage discount week=10', () => {
    const products = ['viettel_dms', 'viettel_wms', 'viettel_tms', 'misa_erp', 'misa_hrms'].map(id => owned(id))
    const request = input(products, { company: company(products, 10, 2) })
    expect(techEquipmentCosts(request, 1_000_000)).toEqual({
      grossWeeklyFeeVnd: 2_400_000, weeklyFeeVnd: 2_280_000,
      grossVariableAdminVnd: 1_000_000, variableAdminVnd: 950_000, totalVnd: 3_230_000,
    })
    expect(request.company.products[0].purchasePaymentsVnd).toEqual([15_000_000])
    expect(techEquipmentCosts(input(), 0).totalVnd).toBe(0)
  })

  it('ERROR exact remainder multiplication floors only final money and applies the global cost cap once week=10', () => {
    const catalogue = structuredClone(content)
    const admin = catalogue.vendors.find(vendor => vendor.id === 'misa')!.thresholds[0].effects[0]
    for (const vendor of catalogue.vendors) vendor.thresholds = [{ count: 2, enabled: true, effects: [{ ...admin, value: 3000 }] }]
    const products = ['viettel_dms', 'viettel_wms', 'misa_erp', 'misa_hrms'].map(id => owned(id))
    const request = input(products, { content: catalogue })
    expect(techEquipmentCosts(request, 101).variableAdminVnd).toBe(55)
    for (const vendor of catalogue.vendors) vendor.thresholds[0].effects[0].value = 1000
    expect(techEquipmentCosts(request, 101).variableAdminVnd).toBe(81)
    catalogue.vendors[0].thresholds[0].effects[0].cap = 1500
    catalogue.vendors.find(vendor => vendor.id === 'misa')!.thresholds[0].effects[0].cap = 1500
    expect(techEquipmentCosts(request, 101).variableAdminVnd).toBe(85)
  })

  it('ERROR unavailable vendor effect prerequisites do not fall back to a lower threshold week=10', () => {
    const catalogue = structuredClone(content)
    catalogue.vendors.find(vendor => vendor.id === 'misa')!.thresholds[0].effects[0].requires.minHistoryWeeks = 10
    expect(resolveTechEquipment(input([owned('misa_erp'), owned('misa_hrms')], { content: catalogue })).vendors.find(vendor => vendor.vendorId === 'misa'))
      .toMatchObject({ count: 2, activeThreshold: null, effects: [] })
  })

  it('ERROR exact safe-integer costs reject fee sum and total overflow and invalid money week=10', () => {
    const catalogue = structuredClone(content)
    const family = catalogue.families.find(family => family.id === 'wms')!
    family.stars[0].weeklyFeeVnd = Number.MAX_SAFE_INTEGER
    const request = input([owned('viettel_wms')], { content: catalogue })
    expect(techEquipmentCosts(request, 0).weeklyFeeVnd).toBe(Number.MAX_SAFE_INTEGER)
    expect(() => techEquipmentCosts(request, 1)).toThrow('overflow')
    expect(() => techEquipmentCosts(input([owned('viettel_wms'), owned('viettel_erp')], { content: catalogue }), 0)).toThrow('overflow')
    for (const value of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) expect(() => techEquipmentCosts(input(), value)).toThrow()
    const reduction = catalogue.vendors.find(vendor => vendor.id === 'misa')!.thresholds[0].effects[0]
    catalogue.vendors.find(vendor => vendor.id === 'misa')!.thresholds[0].effects = [{ ...reduction, value: 501 }]
    const discounted = input([owned('misa_erp'), owned('misa_hrms')], { content: catalogue })
    const base = Number.MAX_SAFE_INTEGER - 2_000_000
    expect(techEquipmentCosts(discounted, base).variableAdminVnd).toBe(Number(BigInt(base) * 9499n / 10_000n))
  })
})
