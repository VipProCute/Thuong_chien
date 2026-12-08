import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  TechCommandSchema, TechCommandSchemas, TechCompanyStateSchema, TechContentSchema, TechEffectSchema,
  TechFamilyIdSchema, TechFamilySchema, TechFeatureSchema, TechMatchStateSchema, TechOfferSchema, TechOwnedProductSchema,
  TechOwnerProjectionSchema, TechPrerequisitesSchema, TechProductIdSchema, TechProductSchema, TechRulesSchema,
  TechShopStateSchema, TechVendorIdSchema, TechVendorSchema, TechVendorStackDtoSchema,
} from '../src/tech.ts'
import type { TechCommand, TechCompanyState, TechContent, TechEffect, TechFamily, TechOwnedProduct, TechShopState } from '../src/tech.ts'

const requires = { equippedFamilyIds: [], minHistoryWeeks: 0, minPaidActiveApps: 0 }
const effect: TechEffect = {
  metric: 'process_loss', scope: 'process_loss', operation: 'REDUCE_REMAINDER_BPS', value: 1500, cap: 7500,
  requires, source: 'GDD §5.2 WMS 1★',
}
const family: TechFamily = {
  id: 'wms', name: 'WMS', kind: 'PASSIVE', tier: 2, enabled: true, basePriceVnd: 20_000_000,
  applicability: ['warehouse'], requires,
  stars: [
    { weeklyFeeVnd: 500_000, effects: [effect, { ...effect, metric: 'pick_capacity', scope: 'warehouse_pick', operation: 'ADD_BPS', value: 500, cap: 6000 }] },
    { weeklyFeeVnd: 1_000_000, effects: [{ ...effect, value: 3500 }, { ...effect, metric: 'pick_capacity', scope: 'warehouse_pick', operation: 'ADD_BPS', value: 1200, cap: 6000 }] },
    { weeklyFeeVnd: 2_000_000, effects: [{ ...effect, value: 6500 }, { ...effect, metric: 'pick_capacity', scope: 'warehouse_pick', operation: 'ADD_BPS', value: 2500, cap: 6000 }] },
  ],
}
const dms: TechFamily = {
  id: 'dms', name: 'DMS', kind: 'ACTIVE', tier: 1, enabled: true, basePriceVnd: 15_000_000, applicability: [], requires,
  stars: [
    { weeklyFeeVnd: 400_000, features: ['dms.sku_price', 'dms.region_expand', 'dms.sales_assignment', 'dms.discount'] },
    { weeklyFeeVnd: 800_000, features: ['dms.region_price', 'dms.promotion', 'dms.segment', 'dms.marketing', 'dms.credit_policy'] },
    { weeklyFeeVnd: 1_600_000, features: ['dms.segment_price', 'dms.competitor_rule', 'dms.exclusive', 'dms.auto_price', 'dms.auto_expand'] },
  ],
}
const product = { id: 'viettel_wms', familyId: 'wms', vendorId: 'viettel', publicName: 'Phần mềm kho A', enabled: true } as const
const vendor = {
  id: 'viettel', publicName: 'Nhà cung cấp A', enabled: true,
  thresholds: [{ count: 3, enabled: true, effects: [{ ...effect, metric: 'it_fee', scope: 'recurring_it', value: 500, cap: 4500 }] }],
} as const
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
  caps: { costReductionBps: 4500, processLossReductionBps: 7500, theftLossReductionBps: 8500, capacityBonusBps: 6000, retentionBps: 9500, cyberPreventionBps: 9500, cyberImpactReductionBps: 9700, recoveryTimeReductionBps: 8500, outletAcquisitionBps: 8500 },
}
// This is a boundary fixture, not the complete S3 or Beta content seed.
const content = { profile: 'S3', rules, families: [family], vendors: [vendor], products: [product] }
const owned: TechOwnedProduct = {
  productId: 'viettel_wms', familyId: 'wms', vendorId: 'viettel', stars: 2,
  purchasePaymentsVnd: [20_000_000, 40_000_000], equipped: true, lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [],
}
const shop: TechShopState = {
  week: 10, rerollsUsed: 0, lockedForWeek: null, focusProductId: 'viettel_wms', focusMisses: 3,
  offers: [
    { offerId: 'offer1', slot: 1, generatedWeek: 10, refreshIndex: 0, status: 'AVAILABLE', productId: 'misa_dms', targetStars: 1, priceVnd: 15_000_000 },
    { offerId: 'offer2', slot: 2, generatedWeek: 10, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_wms', targetStars: 3, priceVnd: 60_000_000 },
    { offerId: 'offer3', slot: 3, generatedWeek: 10, refreshIndex: 0, status: 'SOLD', productId: 'vnpt_tms', targetStars: 1, priceVnd: 20_000_000 },
    { offerId: 'offer4', slot: 4, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' },
    { offerId: 'offer5', slot: 5, generatedWeek: 10, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_wms', targetStars: 3, priceVnd: 60_000_000 },
  ],
}
const company: TechCompanyState = { companyId: 'c1', capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [], products: [owned], shop }
const commands: TechCommand[] = [
  { type: 'BUY_OFFER', offerId: 'offer1', equip: false }, { type: 'REROLL_SHOP' }, { type: 'LOCK_SHOP', locked: true },
  { type: 'SET_TECH_FOCUS', productId: 'viettel_wms' }, { type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: true },
  { type: 'EQUIP_TECH', productId: 'viettel_wms', sellReplaced: false }, { type: 'UNEQUIP_TECH', productId: 'viettel_wms' },
  { type: 'SELL_TECH', productId: 'viettel_wms' }, { type: 'UPGRADE_IT_CAPACITY' }, { type: 'PAY_TECH_ARREARS', productId: 'viettel_wms' },
]
const freeFeatures = ['dms.basic', 'erp.manual', 'hrms.manual']
const owner = {
  company,
  features: TechFeatureSchema.options.map(feature => ({ feature, enabled: freeFeatures.includes(feature) })),
  vendors: [],
}
const roundTrip = (schema: z.ZodType, value: unknown) => expect(schema.parse(JSON.parse(JSON.stringify(value)))).toEqual(value)

for (const command of commands) {
  describe(command.type, () => {
    it('ERROR accepts the strict command and composes into the shared discriminated union', () => {
      roundTrip(TechCommandSchema, command)
      expect(z.discriminatedUnion('type', [...TechCommandSchemas, z.strictObject({ type: z.literal('LEGACY') })]).parse(command)).toEqual(command)
    })
    for (const injection of [{ priceVnd: 1 }, { stars: 3 }, { companyId: 'other' }, { seed: 1 }]) {
      it(`ERROR rejects client authority ${Object.keys(injection)[0]}`, () => expect(TechCommandSchema.safeParse({ ...command, ...injection }).success).toBe(false))
    }
    for (const field of Object.keys(command)) {
      it(`ERROR rejects missing ${field}`, () => {
        const invalid = { ...command } as Record<string, unknown>
        delete invalid[field]
        expect(TechCommandSchema.safeParse(invalid).success).toBe(false)
      })
    }
  })
}
it('ERROR accepts clearing focus and rejects unsafe IDs and unbounded command payloads', () => {
  expect(TechCommandSchema.parse({ type: 'SET_TECH_FOCUS', productId: null })).toEqual({ type: 'SET_TECH_FOCUS', productId: null })
  for (const command of commands) {
    for (const field of ['productId', 'offerId']) {
      if (!(field in command)) continue
      for (const invalid of ['', '../other', 'x'.repeat(81), 1, ...(field === 'productId' ? ['viettel_unknown'] : [])]) {
        expect(TechCommandSchema.safeParse({ ...command, [field]: invalid }).success).toBe(false)
      }
    }
  }
  expect(TechCommandSchema.safeParse({ type: 'BUY_OFFER', offerId: 'offer1', equip: 'true' }).success).toBe(false)
  expect(TechCommandSchema.safeParse({ type: 'MERGE_TECH', productIds: ['viettel_wms', 'vnpt_wms'] }).success).toBe(false)
})

it('ERROR round-trips content, all offer states, state slices and the private owner DTO', () => {
  for (const [schema, fixture] of [[TechContentSchema, content], [TechFamilySchema, dms], [TechShopStateSchema, shop],
    [TechOwnedProductSchema, owned], [TechCompanyStateSchema, company], [TechMatchStateSchema, { profile: 'BETA', durationWeeks: 52, companies: [company] }], [TechOwnerProjectionSchema, owner]] as const) roundTrip(schema, fixture)
  for (const offer of shop.offers) roundTrip(TechOfferSchema, offer)
  for (const id of ['viettel_camera_ai', 'bkav_soc_siem', 'cmc_backup_dr']) expect(TechProductIdSchema.safeParse(id).success).toBe(true)
})
it('ERROR validates family kind, exactly three stars and cumulative ACTIVE permissions', () => {
  for (const fixture of [
    { ...dms, id: 'erp' }, { ...family, id: 'dms' }, { ...dms, stars: dms.stars.slice(0, 2) },
    { ...dms, stars: [{ ...dms.stars[0], features: ['dms.basic'] }, ...dms.stars.slice(1)] },
    { ...dms, stars: [{ ...dms.stars[0], features: Array(4).fill('dms.sku_price') }, ...dms.stars.slice(1)] },
    { ...family, stars: [{ ...family.stars[0], effects: [effect, effect] }, ...family.stars.slice(1)] },
    { ...family, applicability: ['warehouse', 'warehouse'] }, { ...family, tier: 5 },
  ]) expect(TechFamilySchema.safeParse(fixture).success).toBe(false)
})
it('ERROR bounds money, rejects overflow, and keeps exact integer purchase payment history', () => {
  for (const value of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN, '20000000']) {
    expect(TechFamilySchema.safeParse({ ...family, basePriceVnd: value }).success).toBe(false)
    expect(TechOwnedProductSchema.safeParse({ ...owned, purchasePaymentsVnd: [value, 40_000_000] }).success).toBe(false)
  }
  expect(TechFamilySchema.safeParse({ ...family, basePriceVnd: Math.floor(Number.MAX_SAFE_INTEGER / 6) }).success).toBe(true)
  expect(TechFamilySchema.safeParse({ ...family, basePriceVnd: Math.floor(Number.MAX_SAFE_INTEGER / 6) + 1 }).success).toBe(false)
  expect(TechOwnedProductSchema.safeParse({ ...owned, purchasePaymentsVnd: [Number.MAX_SAFE_INTEGER, 1] }).success).toBe(false)
  expect(TechOwnedProductSchema.safeParse({ ...owned, stars: 3 }).success).toBe(false)
  expect(TechOwnedProductSchema.safeParse({ ...owned, stars: 3, purchasePaymentsVnd: [20_000_000, 40_000_000, 60_000_000] }).success).toBe(true)
})
it('ERROR T345 absent schedule keeps old literals and serialized content unchanged', () => {
  const parsed = TechContentSchema.parse(content)
  expect(parsed).not.toHaveProperty('shopTierWeightsByWeek')
  expect(parsed.rules.tierWeightsByWeek).toEqual([
    { fromWeek: 1, weightsBps: [7500, 2500, 0, 0] },
    { fromWeek: 5, weightsBps: [5500, 3500, 1000, 0] },
    { fromWeek: 13, weightsBps: [3500, 4000, 2000, 500] },
    { fromWeek: 26, weightsBps: [2000, 3500, 3000, 1500] },
  ])
  expect(parsed).toEqual(content)
  expect(JSON.stringify(parsed)).not.toContain('shopTierWeightsByWeek')
})
it('ERROR T345 optional schedule validates ordered weeks and bounded nonempty tier weights', () => {
  const first = { fromWeek: 1, weightsBps: [7500, 2500, 0, 0] }
  const next = { fromWeek: 5, weightsBps: [5500, 3500, 10_000, 5000] }
  roundTrip(TechContentSchema, { ...content, shopTierWeightsByWeek: [first, next] })
  for (const schedule of [
    null, [], [next], [first, first], [first, next, { ...next, fromWeek: 4 }],
    [first, { ...next, fromWeek: 53 }], [first, { ...next, fromWeek: 4.5 }],
    [{ ...first, weightsBps: [0, 0, 0, 0] }], [{ ...first, weightsBps: [7500, 2500, -1, 0] }],
    [{ ...first, weightsBps: [7500, 2500, 10_001, 0] }], [{ ...first, weightsBps: [7500, 2500, 0.5, 0] }],
    [{ ...first, weightsBps: [7500, 2500, 0] }], [{ ...first, unlockWeek: 1 }],
  ]) expect(TechContentSchema.safeParse({ ...content, shopTierWeightsByWeek: schedule }).success).toBe(false)
})
it('ERROR T370 accepts both integer reroll price edges without changing other rules', () => {
  for (const rerollCostVnd of [1, 175_000, 5_000_000]) {
    roundTrip(TechRulesSchema, { ...rules, rerollCostVnd })
    roundTrip(TechContentSchema, { ...content, rules: { ...rules, rerollCostVnd } })
  }
})
it.each([
  0, -1, 0.5, 175_000.5, 5_000_001, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1,
  Infinity, NaN, '175000', null, undefined,
])('ERROR T370 rejects invalid reroll price %s', rerollCostVnd => {
  expect(TechRulesSchema.safeParse({ ...rules, rerollCostVnd }).success).toBe(false)
  expect(TechContentSchema.safeParse({ ...content, rules: { ...rules, rerollCostVnd } }).success).toBe(false)
})
it('ERROR preserves exact GDD default rules, tier tables, capacity gates and caps', () => {
  roundTrip(TechRulesSchema, rules)
  for (const patch of [
    { shopSlots: 6 }, { benchSize: 9 }, { sellRefundBps: 5000 },
    ...[0, 2, 4, 3.5].map(maxRerollsPerWeek => ({ maxRerollsPerWeek })),
    { directFirstActivePriceBps: 22500 }, { focusChanceBps: 1500 }, { lockDurationWeeks: 2 }, { focusSlot: 4 },
    { purchaseMultipliers: [1, 3, 9] }, { star3MinWeek: { weeks12: 6, weeks26And52: 6 } },
    { capacitySlots: [4, 6, 8, 10, 12, 16] }, { capacityUnlockWeeks: [5, 10, 17, 26, 35] },
    { capacityUpgradeCostsVnd: [1, 90_000_000, 150_000_000, 230_000_000, 350_000_000] },
    { tierWeightsByWeek: [{ fromWeek: 1, weightsBps: [7501, 2499, 0, 0] }, ...rules.tierWeightsByWeek.slice(1)] },
    { caps: { ...rules.caps, theftLossReductionBps: 7500 } },
  ]) expect(TechRulesSchema.safeParse({ ...rules, ...patch }).success).toBe(false)
})
it('ERROR validates effect units, scope bounds, prerequisites and replacement values', () => {
  for (const fixture of [effect, { ...effect, metric: 'cross_app_history', scope: 'observed_history', operation: 'SET_WEEKS', value: 52, cap: 52 },
    { ...effect, metric: 'diagnosis', scope: 'observed_data', operation: 'SET_LEVEL', value: 3, cap: 3 },
    { ...effect, metric: 'forecast_error', scope: 'forecast_residual', requires: { equippedFamilyIds: ['dwh'], minHistoryWeeks: 4, minPaidActiveApps: 0 } },
    { ...effect, metric: 'sync_latency', scope: 'data_sync', requires: { ...requires, minPaidActiveApps: 2 } }]) expect(TechEffectSchema.safeParse(fixture).success).toBe(true)
  for (const patch of [{ operation: 'ADD_BPS' }, { value: 7501 }, { value: 0.5 }, { cap: 10001 }, { source: '' },
    { metric: 'diagnosis', operation: 'SET_LEVEL', value: 4, cap: 4 }, { metric: 'cross_app_history', operation: 'SET_WEEKS', value: 53, cap: 53 }]) {
    expect(TechEffectSchema.safeParse({ ...effect, ...patch }).success).toBe(false)
  }
  for (const patch of [{ minHistoryWeeks: 53 }, { minPaidActiveApps: 4 }, { equippedFamilyIds: ['dwh', 'dwh'] }]) {
    expect(TechPrerequisitesSchema.safeParse({ ...requires, ...patch }).success).toBe(false)
  }
})
it('ERROR validates catalogue references, canonical IDs, cardinalities and threshold ordering', () => {
  for (const patch of [
    { families: [family, family] }, { vendors: [vendor, vendor] }, { products: [product, product] },
    { families: [family], products: [{ ...product, id: 'viettel_dms', familyId: 'dms' }] },
    { products: [{ ...product, id: 'vnpt_wms', vendorId: 'vnpt' }] }, { products: [{ ...product, id: 'wrong' }] },
    { families: [{ ...family, requires: { ...requires, equippedFamilyIds: ['dwh'] } }] },
    { families: [{ ...family, requires: { ...requires, equippedFamilyIds: ['wms'] } }] },
    { profile: 'BETA' }, { products: Array(77).fill(product) },
    { vendors: [{ ...vendor, thresholds: [{ ...vendor.thresholds[0], effects: [{ ...effect, requires: { ...requires, equippedFamilyIds: ['dwh'] } }] }] }] },
  ]) expect(TechContentSchema.safeParse({ ...content, ...patch }).success).toBe(false)
  for (const fixture of [{ ...vendor, thresholds: [vendor.thresholds[0], vendor.thresholds[0]] },
    { ...vendor, thresholds: [{ ...vendor.thresholds[0], count: 5 }, vendor.thresholds[0]] },
    { ...vendor, thresholds: [{ ...vendor.thresholds[0], effects: [effect, effect] }] }]) expect(TechVendorSchema.safeParse(fixture).success).toBe(false)
  expect(TechProductSchema.safeParse({ ...product, publicName: 'x'.repeat(121) }).success).toBe(false)
})
it('ERROR bounds five stable ordered offers, rerolls, one-week lock and focus counters', () => {
  roundTrip(TechShopStateSchema, { ...shop, lockedForWeek: 11, rerollsUsed: 3, offers: shop.offers.map(offer => ({ ...offer, refreshIndex: 3 })) })
  roundTrip(TechShopStateSchema, { ...shop, offers: shop.offers.map(offer => ({ ...offer, generatedWeek: 9, refreshIndex: 3 })) })
  for (const patch of [
    { offers: shop.offers.slice(1) }, { offers: [...shop.offers, shop.offers[0]] },
    { offers: shop.offers.map(offer => ({ ...offer, offerId: 'same' })) },
    { offers: [...shop.offers].reverse() }, { offers: shop.offers.map(offer => ({ ...offer, generatedWeek: 11 })) },
    { offers: shop.offers.map(offer => ({ ...offer, refreshIndex: 1 })) },
    { rerollsUsed: 4 }, { rerollsUsed: 0.5 }, { lockedForWeek: 12 }, { focusMisses: 4 }, { focusMisses: -1 },
    { focusProductId: null }, { week: 53 },
  ]) expect(TechShopStateSchema.safeParse({ ...shop, ...patch }).success).toBe(false)
})
it('ERROR retains SOLD/no-refill and supports deterministic EMPTY slots without prices', () => {
  expect(TechOfferSchema.safeParse({ ...shop.offers[3], priceVnd: 1 }).success).toBe(false)
  expect(TechOfferSchema.safeParse({ ...shop.offers[0], priceVnd: Number.MAX_SAFE_INTEGER + 1 }).success).toBe(false)
  const empty = { ...company, products: [], shop: { ...shop, focusProductId: null, focusMisses: 0, offers: shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) } }
  expect(TechCompanyStateSchema.safeParse(empty).success).toBe(true)
})
it('ERROR enforces next-star duplicate repricing and excludes maxed products', () => {
  for (const patch of [{ products: [] }, { products: [owned, owned] }, { shop: { ...shop, focusProductId: 'vnpt_wms' } },
    { shop: { ...shop, offers: shop.offers.map(offer => offer.status === 'AVAILABLE' && offer.productId === owned.productId ? { ...offer, targetStars: 2 } : offer) } },
    { products: [{ ...owned, stars: 3, purchasePaymentsVnd: [20_000_000, 40_000_000, 60_000_000] }] }]) {
    expect(TechCompanyStateSchema.safeParse({ ...company, ...patch }).success).toBe(false)
  }
  const maxed = { ...owned, stars: 3, purchasePaymentsVnd: [20_000_000, 40_000_000, 60_000_000] }
  const invalidated = shop.offers.map(offer => offer.status === 'AVAILABLE' && offer.productId === owned.productId
    ? { offerId: offer.offerId, slot: offer.slot, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: 'INVALIDATED' } : offer)
  expect(TechCompanyStateSchema.safeParse({ ...company, products: [maxed], shop: { ...shop, offers: invalidated } }).success).toBe(true)
})
it('ERROR validates free-app ownership history and vendor swaps without moving stars', () => {
  const active = { ...owned, productId: 'misa_dms', familyId: 'dms', vendorId: 'misa', stars: 1, purchasePaymentsVnd: [18_750_000] }
  const activeCompany = { ...company, products: [owned, active], shop: { ...shop, offers: shop.offers.map(offer => offer.slot === 1 ? { ...offer, targetStars: 2, priceVnd: 30_000_000 } : offer) } }
  expect(TechCompanyStateSchema.safeParse(activeCompany).success).toBe(false)
  expect(TechCompanyStateSchema.safeParse({ ...activeCompany, everOwnedActiveFamilies: ['dms'] }).success).toBe(true)
  expect(TechCompanyStateSchema.safeParse({ ...company, everOwnedActiveFamilies: ['dms'] }).success).toBe(true)
  expect(TechCompanyStateSchema.safeParse({ ...company, everOwnedActiveFamilies: ['dms', 'dms'] }).success).toBe(false)
  const other = { ...owned, productId: 'vnpt_wms', vendorId: 'vnpt', stars: 1, purchasePaymentsVnd: [20_000_000] }
  expect(TechCompanyStateSchema.safeParse({ ...company, products: [owned, other] }).success).toBe(false)
  expect(TechCompanyStateSchema.safeParse({ ...company, products: [{ ...owned, equipped: false }, other] }).success).toBe(true)
})
it('ERROR limits the bench to eight and counts suspended or inapplicable equipped items as slots', () => {
  const extras = ['viettel_tms', 'viettel_crm', 'viettel_camera_ai', 'viettel_scm', 'viettel_dwh', 'viettel_bi', 'viettel_ai_forecast', 'viettel_rpa', 'viettel_cloud']
    .map(productId => ({ ...owned, productId, familyId: productId.slice('viettel_'.length), equipped: false }))
  expect(TechCompanyStateSchema.safeParse({ ...company, products: [owned, ...extras.slice(0, 8)] }).success).toBe(true)
  expect(TechCompanyStateSchema.safeParse({ ...company, products: [owned, ...extras] }).success).toBe(false)
  const equipped = [owned, ...extras.slice(0, 4).map(product => ({ ...product, equipped: true, suspendedFromWeek: 2 }))]
  expect(TechCompanyStateSchema.safeParse({ ...company, products: equipped }).success).toBe(false)
  expect(TechCompanyStateSchema.safeParse({ ...company, capacityLevel: 2, capacityUpgradeWeek: 5, products: equipped }).success).toBe(true)
})
it('ERROR checks capacity unlock weeks, duration gates and the independent S3 cap', () => {
  for (const [level, week] of [[1, 1], [2, 5], [3, 10], [4, 17], [5, 26], [6, 36]]) {
    const state = { ...company, capacityLevel: level, capacityUpgradeWeek: level === 1 ? 0 : week, shop: { ...shop, week: Math.max(10, week) } }
    expect(TechCompanyStateSchema.safeParse(state).success).toBe(true)
    if (level > 1) expect(TechCompanyStateSchema.safeParse({ ...state, capacityUpgradeWeek: week - 1 }).success).toBe(false)
  }
  for (const durationWeeks of [12, 26, 52]) {
    const gate = durationWeeks === 12 ? 6 : 10
    for (const week of [gate - 1, gate]) {
      const state = { ...company, shop: { ...shop, week, offers: shop.offers.map(offer => ({ ...offer, generatedWeek: week })) } }
      expect(TechMatchStateSchema.safeParse({ profile: 'BETA', durationWeeks, companies: [state] }).success).toBe(week === gate)
    }
  }
  const highCapacity = { ...company, capacityLevel: 4, capacityUpgradeWeek: 17, shop: { ...shop, week: 17 } }
  expect(TechMatchStateSchema.safeParse({ profile: 'S3', durationWeeks: 52, companies: [highCapacity] }).success).toBe(false)
  expect(TechMatchStateSchema.safeParse({ profile: 'BETA', durationWeeks: 52, companies: [highCapacity] }).success).toBe(true)
  expect(TechMatchStateSchema.safeParse({ profile: 'BETA', durationWeeks: 12, companies: [{ ...company, shop: { ...shop, week: 13 } }] }).success).toBe(false)
  expect(TechMatchStateSchema.safeParse({ profile: 'BETA', durationWeeks: 52, companies: [company, company] }).success).toBe(false)
})
it('ERROR records upkeep once per period and permits pending reactivation only after arrears resolution', () => {
  const arrear = { payableId: 'payable1', week: 9, outstandingVnd: 1_000_000 }
  const suspended = { ...owned, lastUpkeepWeek: 9, suspendedFromWeek: 10, arrears: [arrear] }
  roundTrip(TechOwnedProductSchema, suspended)
  roundTrip(TechOwnedProductSchema, { ...suspended, arrears: [{ ...arrear, outstandingVnd: 1 }] })
  roundTrip(TechOwnedProductSchema, { ...suspended, arrears: [] })
  for (const patch of [{ suspendedFromWeek: null }, { lastUpkeepWeek: 8 }, { arrears: [arrear, arrear] },
    { arrears: [{ ...arrear, outstandingVnd: 0 }] },
    { arrears: [{ ...arrear, outstandingVnd: Number.MAX_SAFE_INTEGER }, { ...arrear, week: 8, payableId: 'payable2', outstandingVnd: 1 }] }]) {
    expect(TechOwnedProductSchema.safeParse({ ...suspended, ...patch }).success).toBe(false)
  }
  expect(TechCompanyStateSchema.safeParse({ ...company, products: [{ ...suspended, suspendedFromWeek: 11 }] }).success).toBe(false)
  expect(TechCompanyStateSchema.safeParse({ ...company, products: [{ ...owned, lastUpkeepWeek: 11 }] }).success).toBe(false)
})
it('ERROR keeps owner projections strict and does not leak pools, seeds or other companies', () => {
  for (const patch of [{ seed: 1 }, { pools: [] }, { companies: [company] }, { futureOffers: [] }, { rivals: [company] }]) {
    expect(TechOwnerProjectionSchema.safeParse({ ...owner, ...patch }).success).toBe(false)
  }
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, company: { ...company, seed: 1 } }).success).toBe(false)
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, company: { ...company, shop: { ...shop, pool: [] } } }).success).toBe(false)
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, features: owner.features.slice(1) }).success).toBe(false)
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, features: Array(45).fill(owner.features[0]) }).success).toBe(false)
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, features: owner.features.map(flag => ({ ...flag, enabled: false })) }).success).toBe(false)
})
it('ERROR paid feature flags require sufficient equipped, unsuspended stars', () => {
  const active = { ...owned, productId: 'viettel_dms', familyId: 'dms', stars: 2, purchasePaymentsVnd: [15_000_000, 30_000_000] }
  const activeOwner = { ...owner, company: { ...company, everOwnedActiveFamilies: ['dms'], products: [owned, active] },
    features: owner.features.map(flag => ({ ...flag, enabled: flag.enabled || [...dms.stars[0].features, ...dms.stars[1].features].includes(flag.feature) })) }
  expect(TechOwnerProjectionSchema.safeParse(activeOwner).success).toBe(true)
  for (const patch of [{ equipped: false }, { suspendedFromWeek: 10 }, { stars: 1, purchasePaymentsVnd: [15_000_000] }]) {
    expect(TechOwnerProjectionSchema.safeParse({ ...activeOwner, company: { ...activeOwner.company, products: [owned, { ...active, ...patch }] } }).success).toBe(false)
  }
})
it('ERROR rejects stale whole-shop rerolls, mismatched duplicate prices and non-ACTIVE slot 1', () => {
  expect(TechShopStateSchema.safeParse({ ...shop, rerollsUsed: 1 }).success).toBe(false)
  expect(TechShopStateSchema.safeParse({ ...shop, rerollsUsed: 1, offers: shop.offers.map(offer => ({ ...offer, generatedWeek: 9, refreshIndex: 1 })) }).success).toBe(false)
  expect(TechShopStateSchema.safeParse({ ...shop, offers: shop.offers.map(offer => offer.slot === 5 ? { ...offer, priceVnd: 1 } : offer) }).success).toBe(false)
  expect(TechShopStateSchema.safeParse({ ...shop, offers: shop.offers.map(offer => offer.slot === 1 ? { ...offer, productId: 'viettel_wms' } : offer) }).success).toBe(false)
  expect(TechCommandSchema.safeParse({ type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_wms', equip: true }).success).toBe(false)
  expect(TechEffectSchema.safeParse({ ...effect, scope: 'variable_admin' }).success).toBe(false)
})
it('ERROR keeps ACTIVE markup plus all repurchases within safe integer totals', () => {
  const max = Number(BigInt(Number.MAX_SAFE_INTEGER) * 4n / 25n)
  expect(TechFamilySchema.safeParse({ ...dms, basePriceVnd: max }).success).toBe(true)
  expect(TechFamilySchema.safeParse({ ...dms, basePriceVnd: max + 1 }).success).toBe(false)
})
it('ERROR rejects inflated owner stacks and incomplete cumulative feature flags', () => {
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, vendors: [{ vendorId: 'viettel', count: 15, activeThreshold: 9, effects: vendor.thresholds[0].effects }] }).success).toBe(false)
  const active = { ...owned, productId: 'viettel_dms', familyId: 'dms', stars: 2, purchasePaymentsVnd: [15_000_000, 30_000_000] }
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, company: { ...company, everOwnedActiveFamilies: ['dms'], products: [owned, active] },
    features: owner.features.map(flag => ({ ...flag, enabled: flag.enabled || flag.feature === 'dms.region_price' })) }).success).toBe(false)
  const validStack = { vendorId: 'viettel', count: 1, activeThreshold: null, effects: [] }
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, vendors: [validStack] }).success).toBe(true)
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, vendors: [validStack, validStack] }).success).toBe(false)
  expect(TechOwnerProjectionSchema.safeParse({ ...owner, company: { ...company, products: [{ ...owned, suspendedFromWeek: 10 }] }, vendors: [validStack] }).success).toBe(false)
})
it('ERROR accepts the complete Beta cardinality and independently rejects each missing dimension', () => {
  // Cardinality fixture only: approved economic coefficients and product matrix are content-owner tests.
  const families = TechFamilyIdSchema.options.map(id => {
    if (!['dms', 'erp', 'hrms'].includes(id)) return { ...family, id }
    const features = TechFeatureSchema.options.filter(feature => feature.startsWith(`${id}.`) && !freeFeatures.includes(feature))
    return { ...dms, id, stars: [0, 1, 2].map(index => ({ weeklyFeeVnd: dms.stars[index]!.weeklyFeeVnd, features: features.slice(index === 0 ? 0 : index === 1 ? 4 : 9, index === 0 ? 4 : index === 1 ? 9 : 14) })) }
  })
  const vendors = TechVendorIdSchema.options.map((id, index) => ({ ...vendor, id,
    thresholds: [2, 3, 4, ...(index < 4 ? [5] : [])].map(count => ({ ...vendor.thresholds[0], count })) }))
  const products = TechVendorIdSchema.options.flatMap(vendorId => TechFamilyIdSchema.options.map(familyId => ({
    ...product, id: `${vendorId}_${familyId}`, vendorId, familyId,
  }))).slice(0, 76)
  const beta = { profile: 'BETA', rules, families, vendors, products }
  roundTrip(TechContentSchema, beta)
  for (const patch of [{ families: families.slice(1), products: products.filter(product => product.familyId !== families[0]!.id) },
    { vendors: vendors.slice(1), products: products.filter(product => product.vendorId !== vendors[0]!.id) },
    { products: products.slice(1) }, { vendors: vendors.map((vendor, index) => index === 0 ? { ...vendor, thresholds: vendor.thresholds.slice(1) } : vendor) }]) {
    expect(TechContentSchema.safeParse({ ...beta, ...patch }).success).toBe(false)
  }
})
it('ERROR vendor DTOs replace thresholds instead of stacking and reject impossible totals', () => {
  roundTrip(TechVendorStackDtoSchema, { vendorId: 'viettel', count: 2, activeThreshold: null, effects: [] })
  roundTrip(TechVendorStackDtoSchema, { vendorId: 'viettel', count: 3, activeThreshold: 3, effects: vendor.thresholds[0].effects })
  for (const patch of [{ count: 2 }, { effects: [] }, { activeThreshold: null }, { count: 16 }]) {
    expect(TechVendorStackDtoSchema.safeParse({ vendorId: 'viettel', count: 3, activeThreshold: 3, effects: vendor.thresholds[0].effects, ...patch }).success).toBe(false)
  }
})
