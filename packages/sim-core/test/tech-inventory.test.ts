import { describe, expect, it } from 'vitest'
import {
  TechCompanyStateSchema, TechContentSchema, TechOwnedProductSchema, TechVendorIdSchema,
} from '@tc/contracts'
import type { TechCompanyState, TechContent, TechFamily, TechOwnedProduct } from '@tc/contracts'
import {
  lockTechInventory, purchaseTechInventory, sellTechInventory, techProductsForWeek,
  techPurchasePrice, techSaleRefund, unequipTechInventory,
} from '../src/tech/inventory.ts'

const requires = { equippedFamilyIds: [], minHistoryWeeks: 0, minPaidActiveApps: 0 }
// Synthetic boundary catalogue, not the S3/Beta balance seed.
const passiveStar: Extract<TechFamily, { kind: 'PASSIVE' }>['stars'][0] = {
  weeklyFeeVnd: 0, effects: [{
    metric: 'process_loss', scope: 'process_loss', operation: 'REDUCE_REMAINDER_BPS',
    value: 1500, cap: 7500, requires, source: 'Synthetic inventory fixture',
  }],
}
const families: TechFamily[] = (['wms', 'tms', 'crm', 'rpa', 'cloud'] as const).map(id => ({
  id, name: id, kind: 'PASSIVE', tier: 2, enabled: true, basePriceVnd: 20_000_000,
  applicability: [], requires, stars: [passiveStar, passiveStar, passiveStar],
}))
families.push({
  id: 'dms', name: 'DMS', kind: 'ACTIVE', tier: 1, enabled: true, basePriceVnd: 15_000_000, applicability: [], requires,
  stars: [
    { weeklyFeeVnd: 400_000, features: ['dms.sku_price', 'dms.region_expand', 'dms.sales_assignment', 'dms.discount'] },
    { weeklyFeeVnd: 800_000, features: ['dms.region_price', 'dms.promotion', 'dms.segment', 'dms.marketing', 'dms.credit_policy'] },
    { weeklyFeeVnd: 1_600_000, features: ['dms.segment_price', 'dms.competitor_rule', 'dms.exclusive', 'dms.auto_price', 'dms.auto_expand'] },
  ],
})
const content: TechContent = TechContentSchema.parse({
  profile: 'S3', families,
  vendors: TechVendorIdSchema.options.map(id => ({
    id, publicName: 'Fixture vendor', enabled: true,
    thresholds: [{ count: 2, enabled: true, effects: [{
      metric: 'it_fee', scope: 'recurring_it', operation: 'REDUCE_REMAINDER_BPS', value: 500, cap: 4500,
      requires, source: 'Synthetic inventory fixture',
    }] }],
  })),
  products: families.flatMap(family => TechVendorIdSchema.options.map(vendorId => ({
    id: `${vendorId}_${family.id}`, familyId: family.id, vendorId, publicName: 'Fixture product', enabled: true,
  }))),
  rules: {
    starRule: 'REPURCHASE_UPGRADES', purchaseMultipliers: [1, 2, 3], star3MinWeek: { weeks12: 6, weeks26And52: 10 },
    benchSize: 8, sellRefundBps: 4000, oneEquippedPerFamily: true,
    capacitySlots: [4, 6, 8, 10, 12, 15], capacityUpgradeCostsVnd: [50_000_000, 90_000_000, 150_000_000, 230_000_000, 350_000_000],
    capacityUnlockWeeks: [5, 10, 17, 26, 36], sliceMaxSlots: 8,
    shopSlots: 5, activeSlot: 1, rerollCostVnd: 5_000_000, maxRerollsPerWeek: 3, lockDurationWeeks: 1,
    focusSlot: 5, focusChanceBps: 2500, focusGuaranteeAfterMisses: 3, directFirstActivePriceBps: 12_500,
    tierWeightsByWeek: [
      { fromWeek: 1, weightsBps: [7500, 2500, 0, 0] }, { fromWeek: 5, weightsBps: [5500, 3500, 1000, 0] },
      { fromWeek: 13, weightsBps: [3500, 4000, 2000, 500] }, { fromWeek: 26, weightsBps: [2000, 3500, 3000, 1500] },
    ],
    caps: { costReductionBps: 4500, processLossReductionBps: 7500, theftLossReductionBps: 8500, capacityBonusBps: 6000, retentionBps: 9500, cyberPreventionBps: 9500, cyberImpactReductionBps: 9700, recoveryTimeReductionBps: 8500, outletAcquisitionBps: 8500 },
  },
})
function owned(productId = 'viettel_wms', equipped = false, stars: 1 | 2 | 3 = 1): TechOwnedProduct {
  const product = content.products.find(row => row.id === productId)!
  const base = content.families.find(row => row.id === product.familyId)!.basePriceVnd
  return TechOwnedProductSchema.parse({
    productId, familyId: product.familyId, vendorId: product.vendorId, stars,
    purchasePaymentsVnd: [base, base * 2, base * 3].slice(0, stars), equipped,
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [],
  })
}
function company(products: TechOwnedProduct[] = [], week = 10): TechCompanyState {
  return TechCompanyStateSchema.parse({
    companyId: 'c1', capacityLevel: 1, capacityUpgradeWeek: 0,
    everOwnedActiveFamilies: products.some(row => row.familyId === 'dms') ? ['dms'] : [], products,
    shop: { week, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
      offers: [1, 2, 3, 4, 5].map(slot => ({
        offerId: `offer-${slot}`, slot, generatedWeek: week, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT',
      })),
    },
  })
}
function purchase(state = company(), changes: Partial<Parameters<typeof purchaseTechInventory>[0]> = {}) {
  return purchaseTechInventory({ company: state, content, durationWeeks: 52, productId: 'viettel_wms', cashVnd: 1_000_000_000, equip: true, ...changes })
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}
const equippedFour = () => ['wms', 'tms', 'crm', 'rpa'].map(id => owned(`viettel_${id}`, true))
const benchEight = () => TechVendorIdSchema.options.map(id => owned(`${id}_cloud`))

describe('tech inventory', () => {
  it.each([false, true])('ERROR repurchases upgrade one SKU at P/2P/3P and conserve cash equipped=%s week=10', equip => {
    const startCash = 200_000_000
    let state = freeze(company())
    let cashVnd = startCash
    let totalPaid = 0
    for (const stars of [1, 2, 3]) {
      const update = purchase(state, { equip, cashVnd })
      totalPaid += update.paymentVnd
      cashVnd = update.cashVnd
      state = freeze(TechCompanyStateSchema.parse({ ...state, products: update.products, everOwnedActiveFamilies: update.everOwnedActiveFamilies }))
      expect(state.products).toHaveLength(1)
      expect(state.products[0]).toMatchObject({ stars, equipped: equip, productId: 'viettel_wms' })
      expect(update.paymentVnd).toBe(stars * 20_000_000)
      expect(startCash - cashVnd).toBe(totalPaid)
      expect(totalPaid).toBe(state.products[0].purchasePaymentsVnd.reduce((sum, n) => sum + n, 0))
    }
    expect(totalPaid).toBe(120_000_000)
    expect(() => purchase(state)).toThrow('already three stars')
  })

  it('ERROR never merges stars across vendors or families, or replaces an equipped family week=10', () => {
    const state = freeze(company([owned('viettel_wms', true, 2), owned('vnpt_tms', false, 2)]))
    const update = purchase(state, { productId: 'vnpt_wms' })
    expect(update.products).toEqual([...state.products, owned('vnpt_wms')])
    expect(update.paymentVnd).toBe(20_000_000)
    expect(new Set(update.products.map(row => row.productId)).size).toBe(3)
    const otherFamily = purchase(state, { productId: 'viettel_tms', equip: false })
    expect(otherFamily.products[2]).toEqual(owned('viettel_tms'))
    expect(state.products).toHaveLength(2)
  })

  it('ERROR auto-benches new purchases at full equipment capacity and preserves unrelated SKUs week=10', () => {
    const state = freeze(company(equippedFour()))
    const update = purchase(state, { productId: 'vnpt_cloud' })
    expect(update.products.slice(0, 4)).toEqual(state.products)
    expect(update.products[4]).toEqual(owned('vnpt_cloud'))
    expect(update.products.filter(row => row.equipped)).toHaveLength(4)
  })

  it('ERROR uses available equipment slots or explicitly buys to bench week=10', () => {
    const state = company(equippedFour().slice(0, 3))
    expect(purchase(state, { productId: 'vnpt_cloud' }).products[3].equipped).toBe(true)
    expect(purchase(state, { productId: 'vnpt_cloud', equip: false }).products[3].equipped).toBe(false)
  })

  it('ERROR bench-full rejects new SKUs even with a free equipped slot, while owned upgrades remain legal week=10', () => {
    const state = freeze(company([...equippedFour(), ...benchEight()]))
    for (const equip of [false, true]) expect(() => purchase(state, { productId: 'vnpt_wms', equip })).toThrow('bench is full')
    const freeSlot = freeze(company(benchEight()))
    expect(() => purchase(freeSlot, { productId: 'vnpt_wms' })).toThrow('bench is full')
    for (const productId of ['viettel_wms', 'vnpt_cloud']) {
      const update = purchase(state, { productId })
      expect(update.products).toHaveLength(12)
      expect(update.products.filter(row => !row.equipped)).toHaveLength(8)
      expect(update.products.find(row => row.productId === productId)?.stars).toBe(2)
      expect(update.products.filter(row => row.productId !== productId)).toEqual(state.products.filter(row => row.productId !== productId))
    }
  })

  it('ERROR upgrades preserve bench placement, suspension and linked upkeep history week=10', () => {
    const product = { ...owned(), lastUpkeepWeek: 9, suspendedFromWeek: 10,
      arrears: [{ payableId: 'upkeep-9', week: 9, outstandingVnd: 500_000 }] }
    const state = freeze(company([product]))
    const update = purchase(state)
    expect(update.products[0]).toEqual({ ...product, stars: 2, purchasePaymentsVnd: [20_000_000, 40_000_000] })
  })

  it.each([
    [12, 5, false], [12, 6, true], [12, 7, true],
    [26, 9, false], [26, 10, true], [26, 11, true],
    [52, 9, false], [52, 10, true], [52, 11, true],
  ] as const)('ERROR star3 boundary duration=%i week=%i allowed=%s', (durationWeeks, week, allowed) => {
    const state = freeze(company([owned('viettel_wms', true, 2)], week))
    const buy = () => purchase(state, { durationWeeks })
    if (allowed) expect(buy().products[0].stars).toBe(3)
    else expect(buy).toThrow('Three stars are not yet available')
    expect(purchase(company([owned()], week), { durationWeeks }).products[0].stars).toBe(2)
  })

  it('ERROR direct first ACTIVE costs 125%, keeps actual payments and cannot bypass lifetime history week=10', () => {
    const first = purchase(company(), { productId: 'misa_dms', kind: 'DIRECT_ACTIVE' })
    expect(first.paymentVnd).toBe(18_750_000)
    expect(first.everOwnedActiveFamilies).toEqual(['dms'])
    let state = company(first.products)
    expect(() => purchase(state, { productId: 'misa_dms', kind: 'DIRECT_ACTIVE' })).toThrow('first lifetime')
    expect(() => purchase(state, { productId: 'vnpt_dms', kind: 'DIRECT_ACTIVE' })).toThrow('first lifetime')
    const upgrade = purchase(state, { productId: 'misa_dms' })
    expect(upgrade.paymentVnd).toBe(30_000_000)
    state = company(upgrade.products)
    const sale = sellTechInventory(state, 'misa_dms', upgrade.cashVnd)
    expect(sale.refundVnd).toBe(19_500_000)
    expect(sale.everOwnedActiveFamilies).toEqual(['dms'])
    state = { ...state, products: sale.products }
    expect(() => purchase(state, { productId: 'vnpt_dms', kind: 'DIRECT_ACTIVE' })).toThrow('first lifetime')
    expect(purchase(state, { productId: 'vnpt_dms' }).paymentVnd).toBe(15_000_000)
    expect(() => purchase(company(), { kind: 'DIRECT_ACTIVE' })).toThrow('first lifetime')
    expect(purchase(company(), { productId: 'misa_dms' }).everOwnedActiveFamilies).toEqual(['dms'])
  })

  it('ERROR refunds floor(40% actual payments), not catalogue price, rerolls, fees or individual stars week=10', () => {
    const product = { ...owned('viettel_wms', true, 2), purchasePaymentsVnd: [101, 202], lastUpkeepWeek: 9,
      suspendedFromWeek: 10, arrears: [{ payableId: 'debt', week: 9, outstandingVnd: 50 }] }
    const state = freeze(company([product, owned('vnpt_tms')]))
    expect(techSaleRefund(product)).toBe(121)
    const sale = sellTechInventory(state, product.productId, 10)
    expect(sale.cashVnd).toBe(131)
    expect(sale.products).toEqual([state.products[1]])
    expect(sale.sold).toEqual(product)
    expect(sale.sold.arrears).toEqual(product.arrears)
    expect(state.products).toHaveLength(2)
    const repurchase = purchase(company(sale.products))
    expect(repurchase.products[1].stars).toBe(1)
    expect(repurchase.paymentVnd).toBe(20_000_000)
    expect(() => sellTechInventory(company(sale.products), product.productId, sale.cashVnd)).toThrow('not owned')
  })

  it('ERROR unequip is atomic at bench capacity and does not lose SKU metadata week=10', () => {
    const state = freeze(company([...equippedFour(), ...benchEight()]))
    expect(() => unequipTechInventory(state, 'viettel_wms')).toThrow('bench is full')
    expect(unequipTechInventory(state, 'vnpt_cloud')).toEqual(state.products)
    const room = freeze(company([...equippedFour(), ...benchEight().slice(0, 7)]))
    const moved = unequipTechInventory(room, 'viettel_wms')
    expect(moved).toHaveLength(11)
    expect(moved.filter(row => !row.equipped)).toHaveLength(8)
    expect(moved[0]).toEqual({ ...room.products[0], equipped: false })
    expect(moved.slice(1)).toEqual(room.products.slice(1))
    expect(() => unequipTechInventory(company(), 'viettel_wms')).toThrow('not owned')
  })

  it('ERROR validates money, IDs, state, content, duration and purchase flags without mutating inputs week=10', () => {
    const state = freeze(company())
    for (const cashVnd of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) expect(() => purchase(state, { cashVnd })).toThrow()
    expect(() => purchase(state, { cashVnd: 19_999_999 })).toThrow('Insufficient cash')
    expect(purchase(state, { cashVnd: 20_000_000 }).cashVnd).toBe(0)
    expect(() => purchase(state, { productId: '../wms' })).toThrow()
    expect(() => purchase(state, { productId: 'viettel_scm' })).toThrow('not enabled')
    expect(() => purchase(state, { equip: 'true' as unknown as boolean })).toThrow()
    expect(() => purchase(state, { kind: 'INVALID' as 'SHOP' })).toThrow('Unknown tech purchase kind')
    expect(() => purchase(state, { durationWeeks: 13 as 12 })).toThrow()
    expect(() => purchase(company([], 13), { durationWeeks: 12 })).toThrow()
    expect(() => purchase({ ...state, products: [owned(), owned()] })).toThrow()
    for (const key of ['families', 'vendors', 'products'] as const) {
      const disabled = structuredClone(content)
      disabled[key].find(row => row.id === (key === 'families' ? 'wms' : key === 'vendors' ? 'viettel' : 'viettel_wms'))!.enabled = false
      expect(() => purchase(state, { content: disabled })).toThrow('not enabled')
    }
    expect(state.products).toEqual([])
    expect(() => sellTechInventory(company([owned()]), 'viettel_wms', -1)).toThrow()
    expect(() => techSaleRefund({ ...owned(), purchasePaymentsVnd: [Number.MAX_SAFE_INTEGER + 1] })).toThrow()
  })

  it('ERROR exact integer prices and refunds near safe-integer boundaries reject cumulative/cash overflow week=10', () => {
    const odd = structuredClone(content)
    odd.families.find(row => row.id === 'dms')!.basePriceVnd = 101
    expect(purchase(company(), { content: odd, productId: 'misa_dms', kind: 'DIRECT_ACTIVE' }).paymentVnd).toBe(126)
    const huge = structuredClone(content)
    const base = Number(BigInt(Number.MAX_SAFE_INTEGER) * 4n / 25n)
    huge.families.find(row => row.id === 'dms')!.basePriceVnd = base
    const large = purchase(company(), { content: huge, productId: 'misa_dms', kind: 'DIRECT_ACTIVE', cashVnd: Number.MAX_SAFE_INTEGER })
    expect(large.paymentVnd).toBe(Number(BigInt(base) * 12_500n / 10_000n))
    const tooLarge = structuredClone(content)
    tooLarge.families[0].basePriceVnd = Number.MAX_SAFE_INTEGER
    expect(() => purchase(company(), { content: tooLarge })).toThrow()
    const nearMax = { ...owned(), purchasePaymentsVnd: [Number.MAX_SAFE_INTEGER] }
    expect(() => purchase(company([nearMax]))).toThrow('Actual purchase total overflows')
    expect(techSaleRefund(nearMax)).toBe(Number(BigInt(Number.MAX_SAFE_INTEGER) * 4000n / 10_000n))
    const state = freeze(company([owned()]))
    expect(() => sellTechInventory(state, 'viettel_wms', Number.MAX_SAFE_INTEGER)).toThrow('cash overflow')
    expect(sellTechInventory(state, 'viettel_wms', Number.MAX_SAFE_INTEGER - 8_000_000).cashVnd).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('ERROR quote and deterministic replay agree without consuming offers or changing focus week=10', () => {
    const state = company([owned()])
    state.shop.focusProductId = 'viettel_wms'
    state.shop.focusMisses = 2
    const input = freeze({ company: state, content, durationWeeks: 52 as const, productId: 'viettel_wms', cashVnd: 100_000_000, equip: true })
    expect(techPurchasePrice(input)).toBe(40_000_000)
    const first = purchaseTechInventory(input)
    expect(purchaseTechInventory(JSON.parse(JSON.stringify(input)))).toEqual(first)
    expect(input.company.shop.focusMisses).toBe(2)
    expect(input.company.shop.offers.every(row => row.status === 'EMPTY')).toBe(true)
  })

  it('ERROR lock snapshots delay purchases/upgrades/sales until the next week, including the final boundary week=10', () => {
    const current = freeze(company([owned('viettel_wms', true)]))
    const update = purchase(current)
    const draft = company(update.products)
    const locked = lockTechInventory(draft)
    expect(locked.effectiveFromWeek).toBe(11)
    expect(draft.products[0].stars).toBe(2)
    expect(techProductsForWeek(current.products, locked, 10)[0].stars).toBe(1)
    expect(techProductsForWeek(current.products, locked, 11)[0].stars).toBe(2)
    draft.products[0].stars = 3
    draft.products[0].purchasePaymentsVnd.push(60_000_000)
    expect(locked.products[0].stars).toBe(2)
    const sale = sellTechInventory(company(update.products), 'viettel_wms', 0)
    const saleLock = lockTechInventory(company(sale.products))
    expect(techProductsForWeek(current.products, saleLock, 10)).toEqual(current.products)
    expect(techProductsForWeek(current.products, saleLock, 11)).toEqual([])
    const firstLock = lockTechInventory(company([owned()]))
    expect(techProductsForWeek([], firstLock, 10)).toEqual([])
    expect(techProductsForWeek([], firstLock, 11)).toEqual(firstLock.products)
    const finalLock = lockTechInventory(company([owned()], 52))
    expect(finalLock.effectiveFromWeek).toBe(53)
    expect(techProductsForWeek([], finalLock, 52)).toEqual([])
    for (const week of [0, 1.5, 54]) expect(() => techProductsForWeek([], finalLock, week)).toThrow()
    expect(() => techProductsForWeek([], { ...finalLock, effectiveFromWeek: 1 }, 1)).toThrow()
  })
})
