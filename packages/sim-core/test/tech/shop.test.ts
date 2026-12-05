import { describe, expect, it } from 'vitest'
import {
  TechContentSchema, TechFeatureSchema, TechMatchStateSchema, TechShopStateSchema,
  type TechContent, type TechFamily, type TechOwnedProduct, type TechShopState,
} from '@tc/contracts'
import { betaTech, betaTechBaseline, betaTechS3 } from '../../../content/src/beta-tech.ts'
import { createRng, seedFor } from '../../src/rng/index.ts'
import {
  advanceTechShop, createTechShop, lockTechShop, quoteDirectActivePurchase, quoteTechShopOffer,
  reconcileTechShop, rerollTechShop, setTechShopFocus, settleTechShopOffer, type TechShopInput,
} from '../../src/tech/shop.ts'

const requires = { equippedFamilyIds: [], minHistoryWeeks: 0, minPaidActiveApps: 0 }
const rules: TechContent['rules'] = {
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
  caps: { costReductionBps: 4500, processLossReductionBps: 7500, theftLossReductionBps: 8500, capacityBonusBps: 6000,
    retentionBps: 9500, cyberPreventionBps: 9500, cyberImpactReductionBps: 9700, recoveryTimeReductionBps: 8500, outletAcquisitionBps: 8500 },
}
function active(id: 'dms' | 'erp' | 'hrms', tier: 1 | 2, price: number): TechFamily {
  const features = TechFeatureSchema.options.filter(feature => feature.startsWith(`${id}.`)
    && !['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature))
  return { id, name: id, kind: 'ACTIVE', tier, enabled: true, basePriceVnd: price, applicability: [], requires,
    stars: [
      { weeklyFeeVnd: 400_000, features: features.slice(0, 4) },
      { weeklyFeeVnd: 800_000, features: features.slice(4, 9) },
      { weeklyFeeVnd: 1_600_000, features: features.slice(9) },
    ] }
}
function passive(id: 'wms' | 'tms' | 'scm' | 'dwh' | 'ai_forecast' | 'ipaas', tier: 1 | 2 | 3 | 4, price = 20_000_000): TechFamily {
  const star = (value: number): Extract<TechFamily, { kind: 'PASSIVE' }>['stars'][number] => ({
    weeklyFeeVnd: 500_000, effects: [{
      metric: 'process_loss', scope: 'process_loss', operation: 'REDUCE_REMAINDER_BPS', value, cap: 7500,
      requires, source: 'Shop boundary fixture; not the T214 effect catalogue',
    }],
  })
  return { id, name: id, kind: 'PASSIVE', tier, enabled: true, basePriceVnd: price, applicability: [], requires,
    stars: [star(1500), star(3500), star(6500)] }
}
// Local boundary catalogue, deliberately unequal vendor counts; not the missing T214 content seed.
function fixture(): TechShopInput {
  const families = [active('dms', 1, 15_000_000), active('erp', 2, 25_000_000), active('hrms', 1, 15_000_000),
    passive('wms', 2), passive('tms', 2)]
  const vendorIds = ['viettel', 'vnpt', 'misa'] as const
  const vendors = vendorIds.map((id, index) => ({ id, publicName: `Supplier ${index + 1}`, enabled: true,
    thresholds: [{ count: 2, enabled: true, effects: [{ metric: 'it_fee', scope: 'recurring_it', operation: 'REDUCE_REMAINDER_BPS',
      value: 500, cap: 4500, requires, source: 'Shop boundary fixture' }] }] }))
  const products = families.flatMap(family => (family.id === 'hrms' ? vendorIds.slice(0, 1) : vendorIds).map(vendorId => ({
    id: `${vendorId}_${family.id}`, familyId: family.id, vendorId, publicName: 'Software', enabled: true,
  })))
  return { seed: 42, durationWeeks: 52, companyId: 'c1', products: [], everOwnedActiveFamilies: [], applicabilityKeys: [], historyWeeks: 0,
    content: TechContentSchema.parse({ profile: 'S3', rules, families, vendors, products }) }
}
function own(input: TechShopInput, productId: string, stars: 1 | 2 | 3 = 1, equipped = false): TechOwnedProduct {
  const product = input.content.products.find(product => product.id === productId)!
  const family = input.content.families.find(family => family.id === product.familyId)!
  const owned: TechOwnedProduct = { productId, familyId: product.familyId, vendorId: product.vendorId, stars,
    purchasePaymentsVnd: Array.from({ length: stars }, (_, index) => family.basePriceVnd * (index + 1)), equipped,
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }
  input.products.push(owned)
  if (family.kind === 'ACTIVE' && !input.everOwnedActiveFamilies.includes(family.id as 'dms' | 'erp' | 'hrms')) {
    input.everOwnedActiveFamilies.push(family.id as 'dms' | 'erp' | 'hrms')
  }
  return owned
}
function singleProduct(productId = 'viettel_dms'): TechShopInput {
  const input = fixture()
  const product = input.content.products.find(product => product.id === productId)!
  input.content.products = [product]
  input.content.families = input.content.families.filter(family => family.id === product.familyId)
  return input
}
function available(shop: TechShopState) {
  return shop.offers.filter(offer => offer.status === 'AVAILABLE')
}
function assertMatch(input: TechShopInput, shop: TechShopState) {
  expect(TechMatchStateSchema.safeParse({ profile: input.content.profile, durationWeeks: input.durationWeeks, companies: [{
    companyId: input.companyId, products: input.products, everOwnedActiveFamilies: input.everOwnedActiveFamilies,
    capacityLevel: 1, capacityUpgradeWeek: 0, shop,
  }] }).success).toBe(true)
}
function purchase(input: TechShopInput, shop: TechShopState, offerId: string): TechShopState {
  const offer = quoteTechShopOffer(input, shop, offerId)
  const owned = input.products.find(product => product.productId === offer.productId)
  if (owned) {
    owned.stars = offer.targetStars
    owned.purchasePaymentsVnd.push(offer.priceVnd)
  } else {
    own(input, offer.productId).purchasePaymentsVnd = [offer.priceVnd]
  }
  return settleTechShopOffer(input, shop, offerId)
}
function addFamily(input: TechShopInput, family: TechFamily) {
  input.content.families.push(family)
  input.content.products.push({ id: `viettel_${family.id}`, familyId: family.id, vendorId: 'viettel', publicName: 'Software', enabled: true })
}
function roundTrip<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T }

// Independent tier -> family -> vendor reference with explicit acceptance tables.
function referenceDraw(input: TechShopInput, week: number, refresh: number, slot: number, focus?: string): string | undefined {
  const rng = createRng(seedFor(input.seed, `tech-shop:${input.companyId}:refresh:${refresh}:slot:${slot}`, week))
  if (focus && rng.nextInt(10_000) < 2500) return focus
  const legacyWeights = week < 5 ? [7500, 2500, 0, 0] : week < 13 ? [5500, 3500, 1000, 0]
    : week < 26 ? [3500, 4000, 2000, 500] : [2000, 3500, 3000, 1500]
  const weights = input.content.shopTierWeightsByWeek?.findLast(band => band.fromWeek <= week)!.weightsBps ?? legacyWeights
  let families = input.content.families.filter(family => weights[family.tier - 1]! > 0 && (slot !== 1 || family.kind === 'ACTIVE'))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  if (!families.length) return undefined
  if (slot !== 1) {
    const tiers = [1, 2, 3, 4].filter(tier => families.some(family => family.tier === tier))
    const draw = rng.nextInt(tiers.reduce((sum, tier) => sum + weights[tier - 1]!, 0))
    let sum = 0
    const tier = tiers.find(tier => { sum += weights[tier - 1]!; return draw < sum })!
    families = families.filter(family => family.tier === tier)
  }
  const family = families[rng.nextInt(families.length)]!
  const products = input.content.products.filter(product => product.familyId === family.id)
    .sort((a, b) => a.vendorId < b.vendorId ? -1 : a.vendorId > b.vendorId ? 1 : 0)
  return products[rng.nextInt(products.length)]!.id
}

for (const seed of [0, 1, 7, 42, 0xffff_ffff]) {
  for (const week of [1, 4, 5, 12, 13, 25, 26, 52]) {
    it(`ERROR deterministic tier/family/vendor draws and ACTIVE slot seed=${seed} week=${week}`, () => {
      const input = fixture()
      input.seed = seed
      addFamily(input, passive('scm', 3, 35_000_000))
      addFamily(input, passive('ai_forecast', 4, 60_000_000))
      const before = roundTrip(input)
      const shop = createTechShop(input, week)
      expect(shop).toEqual(createTechShop(roundTrip(input), week))
      expect(shop.offers.map(offer => offer.status === 'AVAILABLE' ? offer.productId : undefined))
        .toEqual([1, 2, 3, 4, 5].map(slot => referenceDraw(input, week, 0, slot)))
      expect(shop.offers[0]).toMatchObject({ status: 'AVAILABLE' })
      expect(new Set(shop.offers.map(offer => offer.offerId)).size).toBe(5)
      assertMatch(input, shop)
      expect(input).toEqual(before)
    })
  }
}

it('ERROR T345 Beta schedule controls deterministic tier draws seed=42 week=9', () => {
  for (const seed of [0, 1, 7, 42, 0xffff_ffff]) {
    for (const week of [1, 4, 5, 8, 9, 12, 13, 25, 26, 52]) {
      const input = fixture()
      input.seed = seed
      addFamily(input, passive('scm', 3))
      addFamily(input, passive('ai_forecast', 4))
      input.content.shopTierWeightsByWeek = betaTech.shopTierWeightsByWeek
      const shop = createTechShop(input, week)
      expect(shop, `ERROR T345 deterministic seed=${seed} week=${week}`).toEqual(createTechShop(roundTrip(input), week))
      expect(shop.offers.map(offer => offer.status === 'AVAILABLE' ? offer.productId : undefined),
        `ERROR T345 schedule seed=${seed} week=${week}`)
        .toEqual([1, 2, 3, 4, 5].map(slot => referenceDraw(input, week, 0, slot)))
    }
  }
})

it('ERROR T345 low-tier-only draws and S3 remain unchanged for every week seed=42 week=52', () => {
  for (const seed of [1, 2, 3, 42]) {
    for (let week = 1; week <= 52; week++) {
      const input = { ...fixture(), seed }
      const scheduled = roundTrip(input)
      scheduled.content.shopTierWeightsByWeek = betaTech.shopTierWeightsByWeek
      expect(createTechShop(scheduled, week), `ERROR T345 low-tier seed=${seed} week=${week}`).toEqual(createTechShop(input, week))
      input.content = betaTechS3
      const explicitLegacy = roundTrip(input)
      explicitLegacy.content.shopTierWeightsByWeek = roundTrip(betaTechBaseline.rules.tierWeightsByWeek)
      expect(createTechShop(input, week), `ERROR T345 S3 seed=${seed} week=${week}`).toEqual(createTechShop(explicitLegacy, week))
    }
  }
})

it('ERROR T345 earlier tier4 still requires ownership history equipment and the star gate seed=42 week=10', () => {
  const input = fixture()
  input.content.shopTierWeightsByWeek = betaTech.shopTierWeightsByWeek
  addFamily(input, passive('dwh', 3))
  const forecast = passive('ai_forecast', 4)
  forecast.requires = { ...requires, equippedFamilyIds: ['dwh'], minHistoryWeeks: 4 }
  addFamily(input, forecast)
  const dwh = own(input, 'viettel_dwh', 1, true)
  let shop = createTechShop(input, 8)
  expect(() => setTechShopFocus(input, shop, 'viettel_ai_forecast')).toThrow('owned')
  own(input, 'viettel_ai_forecast', 2)
  shop = setTechShopFocus(input, shop, 'viettel_ai_forecast')
  shop.focusMisses = 3
  input.historyWeeks = 4
  expect(rerollTechShop(input, shop, 5_000_000).shop.focusMisses).toBe(3)
  shop = advanceTechShop(input, shop)
  expect(shop.week).toBe(9)
  expect(shop.focusMisses).toBe(3)
  shop = advanceTechShop(input, shop)
  expect(shop.offers[4]).toMatchObject({ productId: 'viettel_ai_forecast', targetStars: 3 })
  shop.focusMisses = 3
  for (const [history, equipped] of [[3, true], [4, false]] as const) {
    input.historyWeeks = history
    dwh.equipped = equipped
    expect(rerollTechShop(input, shop, 5_000_000).shop.offers[4]).not.toMatchObject({ productId: 'viettel_ai_forecast' })
  }
  input.historyWeeks = 4
  dwh.equipped = true
  expect(rerollTechShop(input, shop, 5_000_000).shop.offers[4]).toMatchObject({ productId: 'viettel_ai_forecast', targetStars: 3 })
})

it('ERROR public offer IDs contain no match-seed state across refreshes seed=42 week=10', () => {
  const input = fixture()
  input.companyId = 'c'.repeat(80)
  const before = roundTrip(input)
  const ids = (shop: TechShopState) => shop.offers.map(offer => offer.offerId)
  const expected = [1, 2, 3, 4, 5].map(slot => `shop_${seedFor(0, input.companyId, 0).toString(16)}_10_0_${slot}`)
  for (const seed of [0, 1, 42, 0xffff_ffff]) {
    const data = { ...input, seed }
    const shop = createTechShop(data, 10)
    expect(ids(shop)).toEqual(expected)
    expect(ids(rerollTechShop(data, shop, 5_000_000).shop))
      .toEqual(expected.map(id => id.replace('_10_0_', '_10_1_')))
    const disabled = roundTrip(data)
    disabled.content.products.forEach(product => { product.enabled = false })
    expect(ids(createTechShop(disabled, 10))).toEqual(expected)
  }
  expect(input).toEqual(before)
})

it('ERROR company pools are independent, duplicate-allowed and catalogue-order invariant seed=42 week=10', () => {
  const input = singleProduct()
  const shop = createTechShop(input, 10)
  expect(available(shop).map(offer => offer.productId)).toEqual(Array(5).fill('viettel_dms'))
  const other = { ...roundTrip(input), companyId: 'c2' }
  const otherBefore = createTechShop(other, 10)
  purchase(input, shop, shop.offers[0]!.offerId)
  expect(createTechShop(other, 10)).toEqual(otherBefore)
  expect(shop.offers[0]!.offerId).not.toBe(otherBefore.offers[0]!.offerId)
  const full = fixture()
  const normal = createTechShop(full, 10)
  full.content.families.reverse()
  full.content.vendors.reverse()
  full.content.products.reverse()
  expect(createTechShop(full, 10)).toEqual(normal)
  expect(createTechShop({ ...full, companyId: 'c2' }, 10).offers).not.toEqual(normal.offers)
})

it('ERROR renormalizes nonempty open tiers and exhausts without retries seed=42 week=1', () => {
  const onlyWms = singleProduct('viettel_wms')
  const shop = createTechShop(onlyWms, 1)
  expect(shop.offers[0]).toMatchObject({ status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })
  expect(available(shop).map(offer => offer.productId)).toEqual(Array(4).fill('viettel_wms'))
  onlyWms.content.products[0]!.enabled = false
  expect(createTechShop(onlyWms, 1).offers.every(offer => offer.status === 'EMPTY')).toBe(true)
  const closed = fixture()
  closed.content.products = []
  closed.content.families = []
  addFamily(closed, passive('ai_forecast', 4, 60_000_000))
  expect(createTechShop(closed, 12).offers.every(offer => offer.status === 'EMPTY')).toBe(true)
  expect(available(createTechShop(closed, 13))).toHaveLength(4)
})

it('ERROR enabled/applicability/prerequisite gates use paid unsuspended equipped licenses seed=42 week=10', () => {
  const input = fixture()
  const gated = passive('ipaas', 3, 35_000_000)
  gated.applicability = ['warehouse', 'digital']
  gated.requires = { equippedFamilyIds: ['dms'], minHistoryWeeks: 4, minPaidActiveApps: 2 }
  addFamily(input, gated)
  own(input, 'viettel_dms', 1, true)
  const erp = own(input, 'viettel_erp', 1, true)
  let shop = createTechShop(input, 10)
  shop = setTechShopFocus(input, shop, 'viettel_erp')
  expect(() => quoteDirectActivePurchase(input, shop, 'viettel_dms')).toThrow()
  const ipaas = own(input, 'viettel_ipaas')
  shop = setTechShopFocus(input, shop, ipaas.productId)
  shop.focusMisses = 3
  const focusSlot = () => rerollTechShop(input, shop, 5_000_000).shop.offers[4]
  expect(focusSlot()).not.toMatchObject({ productId: ipaas.productId })
  input.applicabilityKeys = ['warehouse']
  input.historyWeeks = 4
  expect(focusSlot()).not.toMatchObject({ productId: ipaas.productId })
  input.applicabilityKeys.push('digital')
  expect(focusSlot()).toMatchObject({ productId: ipaas.productId })
  erp.equipped = false
  expect(focusSlot()).not.toMatchObject({ productId: ipaas.productId })
  erp.equipped = true
  erp.suspendedFromWeek = 10
  expect(focusSlot()).not.toMatchObject({ productId: ipaas.productId })
  erp.suspendedFromWeek = 11
  expect(focusSlot()).toMatchObject({ productId: ipaas.productId })
  for (const row of [input.content.products.find(product => product.id === ipaas.productId)!, gated, input.content.vendors[0]!]) {
    row.enabled = false
    expect(focusSlot()).not.toMatchObject({ productId: ipaas.productId })
    row.enabled = true
  }
})

it('ERROR cyclic prerequisites cannot bootstrap one another seed=42 week=10', () => {
  const input = fixture()
  const wms = input.content.families.find(family => family.id === 'wms')!
  const tms = input.content.families.find(family => family.id === 'tms')!
  wms.requires = { ...requires, equippedFamilyIds: ['tms'] }
  tms.requires = { ...requires, equippedFamilyIds: ['wms'] }
  own(input, 'viettel_wms', 1, true)
  own(input, 'viettel_tms', 1, true)
  const shop = createTechShop(input, 10)
  expect(available(shop).every(offer => !offer.productId.endsWith('_wms') && !offer.productId.endsWith('_tms'))).toBe(true)
})

for (const [durationWeeks, minWeek] of [[12, 6], [26, 10], [52, 10]] as const) {
  it(`ERROR star3 boundary excludes owned 2-star and maxed SKUs seed=42 week=${minWeek - 1} duration=${durationWeeks}`, () => {
    const input = singleProduct()
    input.durationWeeks = durationWeeks
    const owned = own(input, 'viettel_dms', 2)
    let shop = setTechShopFocus(input, createTechShop(input, minWeek - 1), owned.productId)
    shop.focusMisses = 3
    expect(shop.offers.every(offer => offer.status === 'EMPTY')).toBe(true)
    expect(rerollTechShop(input, shop, 5_000_000).shop.focusMisses).toBe(3)
    shop = advanceTechShop(input, shop)
    expect(available(shop).every(offer => offer.targetStars === 3 && offer.priceVnd === 45_000_000)).toBe(true)
    expect(shop.focusMisses).toBe(0)
    assertMatch(input, shop)
    shop = purchase(input, shop, shop.offers[0]!.offerId)
    expect(shop.offers[0]).toMatchObject({ status: 'SOLD', targetStars: 3 })
    expect(shop.offers.slice(1).every(offer => offer.status === 'EMPTY' && offer.reason === 'INVALIDATED')).toBe(true)
    expect(rerollTechShop(input, shop, 5_000_000).shop.offers.every(offer => offer.status === 'EMPTY')).toBe(true)
    assertMatch(input, shop)
  })
}

describe('S09 purchase handoff', () => {
  it('ERROR SOLD has no refill, duplicate terms update in place and retries do not upgrade seed=42 week=10', () => {
    const input = singleProduct()
    let shop = createTechShop(input, 10)
    const ids = shop.offers.map(offer => offer.offerId)
    const before = roundTrip(shop)
    expect(() => settleTechShopOffer(input, shop, ids[0]!)).toThrow('accepted purchase')
    expect(shop).toEqual(before)
    shop = purchase(input, shop, ids[0]!)
    expect(shop.offers[0]).toMatchObject({ status: 'SOLD', targetStars: 1, priceVnd: 15_000_000 })
    expect(available(shop).every(offer => offer.targetStars === 2 && offer.priceVnd === 30_000_000)).toBe(true)
    expect(shop.offers.map(offer => offer.offerId)).toEqual(ids)
    expect(() => quoteTechShopOffer(input, shop, ids[0]!)).toThrow('not available')
    expect(settleTechShopOffer(input, shop, ids[0]!)).toEqual(shop)
    expect(input.products[0]!.stars).toBe(1)
    shop = purchase(input, shop, ids[1]!)
    expect(available(shop).every(offer => offer.targetStars === 3 && offer.priceVnd === 45_000_000)).toBe(true)
    shop = purchase(input, shop, ids[2]!)
    expect(shop.offers.slice(3).every(offer => offer.status === 'EMPTY')).toBe(true)
    expect(shop.offers.slice(0, 3).map(offer => offer.status)).toEqual(['SOLD', 'SOLD', 'SOLD'])
    expect(input.products[0]!.purchasePaymentsVnd).toEqual([15_000_000, 30_000_000, 45_000_000])
    assertMatch(input, shop)
  })
  it('ERROR stale and disabled offers cannot be quoted; revalidation never refills seed=42 week=10', () => {
    const input = singleProduct()
    const shop = createTechShop(input, 10)
    own(input, 'viettel_dms')
    expect(() => quoteTechShopOffer(input, shop, shop.offers[0]!.offerId)).toThrow('stale')
    const repriced = reconcileTechShop(input, shop)
    expect(available(repriced).every(offer => offer.targetStars === 2)).toBe(true)
    input.content.vendors[0]!.enabled = false
    expect(() => quoteTechShopOffer(input, repriced, shop.offers[0]!.offerId)).toThrow('ineligible')
    const invalidated = reconcileTechShop(input, repriced)
    expect(invalidated.offers.every(offer => offer.status === 'EMPTY')).toBe(true)
    input.content.vendors[0]!.enabled = true
    expect(reconcileTechShop(input, invalidated)).toEqual(invalidated)
    expect(() => quoteTechShopOffer(input, repriced, 'unknown')).toThrow('not available')
  })
})

describe('S10 committed rerolls and replay', () => {
  it('ERROR rerolls cost exactly 5M, replace all slots and exhaust at three seed=42 week=10', () => {
    const input = fixture()
    let shop = lockTechShop(createTechShop(input, 10), true)
    let cash = 15_000_000
    for (let refresh = 1; refresh <= 3; refresh++) {
      const saved = roundTrip({ input, shop, cash })
      const result = rerollTechShop(input, shop, cash)
      expect(result).toEqual(rerollTechShop(saved.input, saved.shop, saved.cash))
      expect(result.costVnd).toBe(5_000_000)
      expect(result.cashVnd).toBe(cash - 5_000_000)
      expect(result.shop.lockedForWeek).toBeNull()
      expect(result.shop.rerollsUsed).toBe(refresh)
      expect(result.shop.offers.every(offer => offer.generatedWeek === 10 && offer.refreshIndex === refresh)).toBe(true)
      expect(result.shop.offers.map(offer => offer.offerId)).not.toEqual(shop.offers.map(offer => offer.offerId))
      shop = result.shop
      cash = result.cashVnd
      assertMatch(input, shop)
    }
    expect(() => rerollTechShop(input, shop, 100_000_000)).toThrow('limit')
    expect(advanceTechShop(input, shop).rerollsUsed).toBe(0)
    expect(() => rerollTechShop(input, createTechShop(input, 10), 4_999_999)).toThrow('Insufficient')
  })
  it('ERROR reload, reconcile and ordinary purchase undo preserve committed generation and cash seed=42 week=10', () => {
    const input = singleProduct()
    const committed = rerollTechShop(input, createTechShop(input, 10), 50_000_000)
    const saved = roundTrip(committed)
    const purchased = purchase(input, committed.shop, committed.shop.offers[0]!.offerId)
    expect(purchased.rerollsUsed).toBe(1)
    // Integration restores the ordinary-purchase snapshot, never the pre-reroll snapshot.
    input.products = []
    input.everOwnedActiveFamilies = []
    expect(reconcileTechShop(input, saved.shop)).toEqual(committed.shop)
    expect(saved.cashVnd).toBe(45_000_000)
    expect(rerollTechShop(input, saved.shop, saved.cashVnd).shop.rerollsUsed).toBe(2)
    expect(reconcileTechShop(input, saved.shop)).toEqual(saved.shop)
  })
})

describe('S11 one-week lock', () => {
  it('ERROR retains unsold IDs, refills SOLD, consumes lock and never refreshes on unlock seed=42 week=10', () => {
    const input = singleProduct()
    let shop = createTechShop(input, 10)
    shop = purchase(input, shop, shop.offers[0]!.offerId)
    const locked = lockTechShop(shop, true)
    expect(lockTechShop(locked, false)).toEqual(shop)
    const next = advanceTechShop(input, locked)
    expect(next.week).toBe(11)
    expect(next.lockedForWeek).toBeNull()
    expect(next.offers[0]).toMatchObject({ status: 'AVAILABLE', generatedWeek: 11, targetStars: 2 })
    expect(next.offers.slice(1)).toEqual(shop.offers.slice(1))
    assertMatch(input, next)
    const following = advanceTechShop(input, next)
    expect(following.offers.every(offer => offer.generatedWeek === 12)).toBe(true)
    expect(following.offers.map(offer => offer.offerId)).not.toEqual(next.offers.map(offer => offer.offerId))
    const rerolled = rerollTechShop(input, lockTechShop(next, true), 5_000_000).shop
    expect(rerolled.offers.every(offer => offer.generatedWeek === 11 && offer.refreshIndex === 1)).toBe(true)
    assertMatch(input, rerolled)
  })
  it('ERROR invalid locked offers become EMPTY rather than free replacements seed=42 week=10', () => {
    const input = singleProduct()
    const locked = lockTechShop(createTechShop(input, 10), true)
    input.content.products[0]!.enabled = false
    const next = advanceTechShop(input, locked)
    expect(next.offers.map(offer => offer.offerId)).toEqual(locked.offers.map(offer => offer.offerId))
    expect(next.offers.every(offer => offer.status === 'EMPTY' && offer.reason === 'INVALIDATED')).toBe(true)
    input.content.products[0]!.enabled = true
    expect(available(advanceTechShop(input, next))).toHaveLength(5)
  })
  it('ERROR locked slot5 freezes pity; sold slot5 refill advances pity once seed=42 week=10', () => {
    const input = singleProduct()
    own(input, 'viettel_dms')
    let shop = setTechShopFocus(input, createTechShop(input, 10), 'viettel_dms')
    shop.focusMisses = 3
    const next = advanceTechShop(input, lockTechShop(shop, true))
    expect(next.focusMisses).toBe(3)
    expect(next.offers[4]).toEqual(shop.offers[4])
    shop = purchase(input, shop, shop.offers[4]!.offerId)
    const refilled = advanceTechShop(input, lockTechShop(shop, true))
    expect(refilled.offers[4]).toMatchObject({ status: 'AVAILABLE', targetStars: 3, generatedWeek: 11 })
    expect(refilled.focusMisses).toBe(0)
    expect(refilled.offers.slice(0, 4).every(offer => offer.status === 'AVAILABLE' && offer.targetStars === 3)).toBe(true)
  })
})

describe('S12 slot5 focus', () => {
  it.each([0, 1, 7, 42, 91, 0xffff_ffff])('ERROR 25 percent override and natural-hit reset seed=%i week=10', seed => {
    const input = fixture()
    input.seed = seed
    own(input, 'viettel_dms')
    const shop = setTechShopFocus(input, createTechShop(input, 10), 'viettel_dms')
    const result = rerollTechShop(input, shop, 5_000_000).shop
    const expected = referenceDraw(input, 10, 1, 5, 'viettel_dms')
    expect(result.offers[4]).toMatchObject({ productId: expected })
    expect(result.focusMisses).toBe(expected === 'viettel_dms' ? 0 : 1)
  })
  const missSeed = Array.from({ length: 64 }, (_, seed) => seed).find(seed => {
    const input = { ...fixture(), seed }
    return [1, 2, 3].every(refresh => referenceDraw(input, 10, refresh, 5, 'viettel_dms') !== 'viettel_dms')
      && [1, 2, 3, 4].some(slot => referenceDraw(input, 10, 1, slot) === 'viettel_dms')
  })!
  it(`ERROR three misses guarantee the fourth, other slots do not count seed=${missSeed} week=10`, () => {
    const input = { ...fixture(), seed: missSeed }
    own(input, 'viettel_dms')
    let shop = setTechShopFocus(input, createTechShop(input, 10), 'viettel_dms')
    for (let misses = 1; misses <= 3; misses++) {
      shop = rerollTechShop(input, shop, 15_000_000).shop
      expect(shop.focusMisses).toBe(misses)
    }
    shop = advanceTechShop(input, shop)
    expect(shop.offers[4]).toMatchObject({ productId: 'viettel_dms' })
    expect(shop.focusMisses).toBe(0)
  })
  it('ERROR target changes reset, identical target is a no-op, maxed/ineligible targets freeze seed=42 week=10', () => {
    const input = fixture()
    own(input, 'viettel_dms')
    own(input, 'viettel_erp')
    let shop = setTechShopFocus(input, createTechShop(input, 10), 'viettel_dms')
    shop.focusMisses = 3
    expect(setTechShopFocus(input, shop, 'viettel_dms')).toEqual(shop)
    expect(setTechShopFocus(input, shop, 'viettel_erp').focusMisses).toBe(0)
    expect(setTechShopFocus(input, shop, null).focusMisses).toBe(0)
    expect(() => setTechShopFocus(input, shop, 'misa_dms')).toThrow('owned')
    input.content.products.find(product => product.id === 'viettel_dms')!.enabled = false
    expect(rerollTechShop(input, shop, 5_000_000).shop.focusMisses).toBe(3)
    input.content.products.find(product => product.id === 'viettel_dms')!.enabled = true
    input.products[0]!.stars = 3
    input.products[0]!.purchasePaymentsVnd = [15_000_000, 30_000_000, 45_000_000]
    shop = reconcileTechShop(input, shop)
    expect(rerollTechShop(input, shop, 5_000_000).shop.focusMisses).toBe(3)
    input.products.shift()
    shop = reconcileTechShop(input, shop)
    expect(shop.focusProductId).toBeNull()
    expect(shop.focusMisses).toBe(0)
  })
})

describe('S14 direct first purchase', () => {
  it('ERROR 125 percent is first-only across vendors and sale/rebuy, passive is not direct seed=42 week=10', () => {
    const input = fixture()
    let shop = createTechShop(input, 10)
    expect(quoteDirectActivePurchase(input, shop, 'misa_dms')).toEqual({ productId: 'misa_dms', targetStars: 1, priceVnd: 18_750_000 })
    const owned = own(input, 'misa_dms')
    owned.purchasePaymentsVnd = [18_750_000]
    shop = reconcileTechShop(input, shop)
    expect(() => quoteDirectActivePurchase(input, shop, 'viettel_dms')).toThrow('lifetime')
    input.products = []
    shop = reconcileTechShop(input, shop)
    expect(() => quoteDirectActivePurchase(input, shop, 'misa_dms')).toThrow('lifetime')
    expect(quoteDirectActivePurchase(input, shop, 'viettel_erp').priceVnd).toBe(31_250_000)
    expect(() => quoteDirectActivePurchase(input, shop, 'viettel_wms')).toThrow('ACTIVE')
    expect(() => quoteDirectActivePurchase(input, shop, 'bkav_dms')).toThrow()
    input.content.vendors[0]!.enabled = false
    expect(() => quoteDirectActivePurchase(input, shop, 'viettel_erp')).toThrow()
    input.content.vendors[0]!.enabled = true
    input.content.families.find(family => family.id === 'erp')!.applicability = ['digital']
    expect(() => quoteDirectActivePurchase(input, shop, 'viettel_erp')).toThrow()
  })
  it('ERROR first ordinary shop purchase also disables direct, sale restores 1-star shop eligibility seed=42 week=10', () => {
    const input = singleProduct()
    let shop = createTechShop(input, 10)
    shop = purchase(input, shop, shop.offers[0]!.offerId)
    expect(() => quoteDirectActivePurchase(input, shop, 'viettel_dms')).toThrow()
    input.products = []
    shop = reconcileTechShop(input, shop)
    expect(available(shop).every(offer => offer.targetStars === 1 && offer.priceVnd === 15_000_000)).toBe(true)
    expect(() => quoteDirectActivePurchase(input, shop, 'viettel_dms')).toThrow()
    expect(shop.offers[0]).toMatchObject({ status: 'SOLD' })
  })
  it('ERROR exact BigInt pricing floors the markup and rejects unsafe cumulative payments seed=42 week=10', () => {
    const input = singleProduct()
    input.content.families[0]!.basePriceVnd = 21
    let shop = createTechShop(input, 10)
    expect(quoteDirectActivePurchase(input, shop, 'viettel_dms').priceVnd).toBe(26)
    input.content.families[0]!.basePriceVnd = Number(BigInt(Number.MAX_SAFE_INTEGER) * 4n / 25n)
    shop = createTechShop(input, 10)
    expect(quoteDirectActivePurchase(input, shop, 'viettel_dms').priceVnd)
      .toBe(Number(BigInt(input.content.families[0]!.basePriceVnd) * 5n / 4n))
    expect(rerollTechShop(input, shop, Number.MAX_SAFE_INTEGER).cashVnd).toBe(Number.MAX_SAFE_INTEGER - 5_000_000)
    input.content.families[0]!.basePriceVnd++
    expect(() => createTechShop(input, 10)).toThrow()
    input.content.families[0]!.basePriceVnd = 15_000_000
    const owned = own(input, 'viettel_dms', 2)
    owned.purchasePaymentsVnd = [Number.MAX_SAFE_INTEGER, 1]
    expect(() => createTechShop(input, 10)).toThrow()
  })
})

it('ERROR slot1 never bypasses an unopened ACTIVE tier seed=42 week=4', () => {
  const input = singleProduct('viettel_erp')
  input.content.families[0]!.tier = 3
  expect(createTechShop(input, 4).offers.every(offer => offer.status === 'EMPTY')).toBe(true)
  expect(available(createTechShop(input, 5))).toHaveLength(5)
})

it('ERROR rejects duplicate/unknown ownership and missing lifetime history seed=42 week=10', () => {
  const input = singleProduct()
  const owned = own(input, 'viettel_dms')
  input.products.push(roundTrip(owned))
  expect(() => createTechShop(input, 10)).toThrow('Duplicate')
  input.products.pop()
  input.everOwnedActiveFamilies.push('dms')
  expect(() => createTechShop(input, 10)).toThrow('Duplicate')
  input.everOwnedActiveFamilies = []
  expect(() => createTechShop(input, 10)).toThrow('lifetime')
  input.everOwnedActiveFamilies = ['dms']
  input.products = [{ ...owned, productId: 'misa_dms', vendorId: 'misa' }]
  expect(() => createTechShop(input, 10)).toThrow('Unknown')
})

it('ERROR rejects unaccepted settlement terms and premature three-star state seed=42 week=5', () => {
  const input = singleProduct()
  let shop = createTechShop(input, 5)
  const owned = own(input, 'viettel_dms')
  owned.purchasePaymentsVnd = [1]
  expect(() => settleTechShopOffer(input, shop, shop.offers[0]!.offerId)).toThrow('accepted purchase')
  owned.stars = 2
  owned.purchasePaymentsVnd = [15_000_000, 30_000_000]
  expect(() => settleTechShopOffer(input, shop, shop.offers[0]!.offerId)).toThrow('accepted purchase')
  owned.stars = 3
  owned.purchasePaymentsVnd.push(45_000_000)
  expect(() => createTechShop(input, 5)).toThrow('Three stars')
  input.products = []
  shop = createTechShop(input, 10)
  shop.week = 5
  shop.offers = shop.offers.map(offer => offer.status === 'AVAILABLE'
    ? { ...offer, generatedWeek: 5, targetStars: 3, priceVnd: 45_000_000 } : offer)
  expect(() => reconcileTechShop(input, shop)).toThrow('Three-star offers')
})

it('ERROR prerequisites see completed history and advancing may include the just-finished week seed=42 week=10', () => {
  const input = fixture()
  const shop = createTechShop(input, 10)
  input.historyWeeks = 10
  expect(() => createTechShop(input, 10)).toThrow('completed history')
  expect(advanceTechShop(input, shop).week).toBe(11)
})

it('ERROR rejects malformed boundary inputs and never mutates on failure seed=42 week=10', () => {
  const input = fixture()
  const shop = createTechShop(input, 10)
  const before = roundTrip({ input, shop })
  for (const cash of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => rerollTechShop(input, shop, cash)).toThrow()
  }
  for (const seed of [-1, 0.5, 0x1_0000_0000]) expect(() => createTechShop({ ...input, seed }, 10)).toThrow()
  for (const week of [0, 1.5, 53]) expect(() => createTechShop(input, week)).toThrow()
  expect(() => createTechShop({ ...input, durationWeeks: 12 }, 13)).toThrow('duration')
  expect(() => advanceTechShop(input, createTechShop(input, 52))).toThrow()
  expect(lockTechShop(createTechShop(input, 52), true).lockedForWeek).toBe(53)
  expect(() => setTechShopFocus(input, shop, '../bad')).toThrow()
  expect(() => quoteTechShopOffer(input, shop, '../bad')).toThrow()
  expect(() => createTechShop({ ...input, unexpected: true } as TechShopInput, 10)).toThrow()
  expect(() => rerollTechShop(input, { ...shop, rerollsUsed: 4 }, 5_000_000)).toThrow()
  expect({ input, shop }).toEqual(before)
  expect(TechShopStateSchema.parse(shop)).toEqual(shop)
})
