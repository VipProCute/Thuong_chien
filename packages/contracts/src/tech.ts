import { z } from 'zod'
import { CompanyIdSchema, IdSchema } from './ids.ts'
import { MoneyVndSchema, QtySchema } from './money.ts'

export const TechFamilyIdSchema = z.enum([
  'dms', 'erp', 'hrms', 'wms', 'tms', 'crm', 'camera_ai', 'scm', 'dwh', 'bi',
  'ai_forecast', 'rpa', 'cloud', 'ipaas', 'anti_ddos', 'waf', 'edr', 'backup_dr', 'ngfw', 'soc_siem',
])
export const TechActiveFamilyIdSchema = z.enum(['dms', 'erp', 'hrms'])
export const TechVendorIdSchema = z.enum(['viettel', 'vnpt', 'fpt', 'cmc', 'misa', 'vin', 'bkav', 'vng'])
export const TechProductIdSchema = IdSchema.regex(new RegExp(`^(${TechVendorIdSchema.options.join('|')})_(${TechFamilyIdSchema.options.join('|')})$`))
export const TechActiveProductIdSchema = TechProductIdSchema.refine(id => TechActiveFamilyIdSchema.options.some(family => id.endsWith(`_${family}`)), 'Direct purchases are ACTIVE families only')
export const TechStarsSchema = z.union([z.literal(1), z.literal(2), z.literal(3)])
export const TechTierSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
const WeekSchema = z.number().int().min(1).max(52)
const BoundaryWeekSchema = z.number().int().min(1).max(53)
const CapacityLevelSchema = z.number().int().min(1).max(6)
const SlotSchema = z.number().int().min(1).max(5)
const RefreshIndexSchema = z.number().int().min(0).max(3)
const NameSchema = z.string().min(1).max(120)
const SourceSchema = z.string().min(1).max(240)
const capacitySlots = [4, 6, 8, 10, 12, 15] as const
const capacityUnlockWeeks = [1, 5, 10, 17, 26, 36] as const
const activeFeatures = {
  dms: [
    ['dms.sku_price', 'dms.region_expand', 'dms.sales_assignment', 'dms.discount'],
    ['dms.region_price', 'dms.promotion', 'dms.segment', 'dms.marketing', 'dms.credit_policy'],
    ['dms.segment_price', 'dms.competitor_rule', 'dms.exclusive', 'dms.auto_price', 'dms.auto_expand'],
  ],
  erp: [
    ['erp.multi_supplier', 'erp.credit', 'erp.loan', 'erp.cost_view'],
    ['erp.long_contract', 'erp.budget', 'erp.asset_buy', 'erp.source_mix', 'erp.margin_view'],
    ['erp.auto_po', 'erp.investment_plan', 'erp.refinance', 'erp.cash_floor', 'erp.auto_budget'],
  ],
  hrms: [
    ['hrms.role_hire', 'hrms.wage', 'hrms.transfer', 'hrms.productivity'],
    ['hrms.expert', 'hrms.kpi', 'hrms.training', 'hrms.manager', 'hrms.retention'],
    ['hrms.executive', 'hrms.auto_hire', 'hrms.budget', 'hrms.auto_allocate', 'hrms.delegate'],
  ],
} as const
export const TechFeatureSchema = z.enum([
  'dms.basic', 'erp.manual', 'hrms.manual', ...activeFeatures.dms.flat(),
  ...activeFeatures.erp.flat(), ...activeFeatures.hrms.flat(),
])

export const TechPrerequisitesSchema = z.strictObject({
  equippedFamilyIds: z.array(TechFamilyIdSchema).max(20),
  minHistoryWeeks: z.number().int().min(0).max(52),
  minPaidActiveApps: z.number().int().min(0).max(3),
}).refine(value => new Set(value.equippedFamilyIds).size === value.equippedFamilyIds.length, 'Duplicate prerequisite family')

export const TechEffectSchema = z.strictObject({
  metric: z.enum([
    'process_loss', 'pick_capacity', 'transport_cost', 'retention', 'theft_loss', 'supplier_delay_risk',
    'cross_app_history', 'diagnosis', 'forecast_error', 'admin_workload', 'infra_cost', 'sync_latency',
    'ddos_impact', 'web_incident_risk', 'malware_risk', 'data_loss', 'network_risk', 'cyber_recovery_time',
    'it_fee', 'admin_cost', 'outlet_acquisition', 'sales_capacity', 'infra_recovery_time',
    'receivable_collection_time', 'facility_expansion_cost', 'residual_cyber_loss', 'marketing_efficiency',
  ]),
  scope: z.enum([
    'process_loss', 'warehouse_pick', 'variable_freight', 'repeat_customers', 'theft_loss', 'supplier_orders',
    'observed_history', 'observed_data', 'forecast_residual', 'admin_workload', 'digital_infrastructure',
    'data_sync', 'digital_orders', 'web', 'endpoint', 'data', 'network', 'cyber_incidents',
    'recurring_it', 'variable_admin', 'prospective_outlets', 'sales', 'ordinary_infra_incidents',
    'controllable_collection_delay', 'facility_investment', 'countered_cyber_loss', 'marketing_prospects',
  ]),
  operation: z.enum(['REDUCE_REMAINDER_BPS', 'ADD_BPS', 'SET_WEEKS', 'SET_LEVEL']),
  value: QtySchema.max(10_000), cap: QtySchema.max(10_000),
  requires: TechPrerequisitesSchema, source: SourceSchema,
}).superRefine((effect, ctx) => {
  const scopes = {
    process_loss: 'process_loss', pick_capacity: 'warehouse_pick', transport_cost: 'variable_freight',
    retention: 'repeat_customers', theft_loss: 'theft_loss', supplier_delay_risk: 'supplier_orders',
    cross_app_history: 'observed_history', diagnosis: 'observed_data', forecast_error: 'forecast_residual',
    admin_workload: 'admin_workload', infra_cost: 'digital_infrastructure', sync_latency: 'data_sync',
    ddos_impact: 'digital_orders', web_incident_risk: 'web', malware_risk: 'endpoint', data_loss: 'data',
    network_risk: 'network', cyber_recovery_time: 'cyber_incidents', it_fee: 'recurring_it', admin_cost: 'variable_admin',
    outlet_acquisition: 'prospective_outlets', sales_capacity: 'sales', infra_recovery_time: 'ordinary_infra_incidents',
    receivable_collection_time: 'controllable_collection_delay', facility_expansion_cost: 'facility_investment',
    residual_cyber_loss: 'countered_cyber_loss', marketing_efficiency: 'marketing_prospects',
  } as const
  if (effect.scope !== scopes[effect.metric]) ctx.addIssue({ code: 'custom', message: 'Effect scope must match its metric' })
  const operation = effect.metric === 'cross_app_history' ? 'SET_WEEKS'
    : effect.metric === 'diagnosis' ? 'SET_LEVEL'
      : ['pick_capacity', 'retention', 'outlet_acquisition', 'sales_capacity', 'marketing_efficiency'].includes(effect.metric)
        ? 'ADD_BPS' : 'REDUCE_REMAINDER_BPS'
  const max = operation === 'SET_WEEKS' ? 52 : operation === 'SET_LEVEL' ? 3 : 10_000
  if (effect.operation !== operation || effect.value > effect.cap || effect.cap > max) {
    ctx.addIssue({ code: 'custom', message: 'Effect operation, value or cap does not match its metric' })
  }
})

const ActiveStarSchema = z.strictObject({
  weeklyFeeVnd: MoneyVndSchema, features: z.array(TechFeatureSchema).min(1).max(5),
})
const PassiveStarSchema = z.strictObject({
  weeklyFeeVnd: MoneyVndSchema, effects: z.array(TechEffectSchema).min(1).max(2),
}).refine(value => new Set(value.effects.map(effect => effect.metric)).size === value.effects.length, 'Duplicate star effect metric')
const familyFields = {
  id: TechFamilyIdSchema, name: NameSchema, tier: TechTierSchema,
  enabled: z.boolean(), basePriceVnd: MoneyVndSchema.positive(),
  applicability: z.array(IdSchema).max(20), requires: TechPrerequisitesSchema,
}
export const TechFamilySchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...familyFields, kind: z.literal('ACTIVE'), stars: z.tuple([ActiveStarSchema, ActiveStarSchema, ActiveStarSchema]) }),
  z.strictObject({ ...familyFields, kind: z.literal('PASSIVE'), stars: z.tuple([PassiveStarSchema, PassiveStarSchema, PassiveStarSchema]) }),
]).superRefine((family, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  const active = TechActiveFamilyIdSchema.safeParse(family.id).success
  if (active !== (family.kind === 'ACTIVE')) fail('Only DMS, ERP and HRMS are ACTIVE')
  const maxPurchaseTotal = active ? BigInt(family.basePriceVnd) * 25n / 4n : BigInt(family.basePriceVnd) * 6n
  if (maxPurchaseTotal > BigInt(Number.MAX_SAFE_INTEGER)) fail('Cumulative three-star purchase price overflows')
  if (new Set(family.applicability).size !== family.applicability.length) fail('Duplicate applicability key')
  if (family.kind === 'ACTIVE' && active) {
    const expected = activeFeatures[family.id as keyof typeof activeFeatures]
    family.stars.forEach((star, index) => {
      const features = expected[index]!
      if (star.features.length !== features.length || features.some(feature => !star.features.includes(feature))) {
        fail('ACTIVE stars must list exactly the newly unlocked family features')
      }
    })
  }
})
export const TechVendorThresholdSchema = z.strictObject({
  count: z.number().int().min(2).max(9), enabled: z.boolean(),
  effects: z.array(TechEffectSchema).min(1).max(2),
}).refine(value => new Set(value.effects.map(effect => effect.metric)).size === value.effects.length, 'Duplicate synergy effect metric')
export const TechVendorSchema = z.strictObject({
  id: TechVendorIdSchema, publicName: NameSchema, enabled: z.boolean(),
  thresholds: z.array(TechVendorThresholdSchema).min(1).max(4),
}).refine(vendor => vendor.thresholds.every((threshold, index) => index === 0 || threshold.count > vendor.thresholds[index - 1]!.count), 'Thresholds must increase without duplicates')
export const TechProductSchema = z.strictObject({
  id: IdSchema, familyId: TechFamilyIdSchema, vendorId: TechVendorIdSchema,
  publicName: NameSchema, enabled: z.boolean(),
}).refine(product => product.id === `${product.vendorId}_${product.familyId}`, 'Product id must be vendorId_familyId')

export const TechRulesSchema = z.strictObject({
  starRule: z.literal('REPURCHASE_UPGRADES'),
  purchaseMultipliers: z.tuple([z.literal(1), z.literal(2), z.literal(3)]),
  star3MinWeek: z.strictObject({ weeks12: z.literal(6), weeks26And52: z.literal(10) }),
  benchSize: z.literal(8), sellRefundBps: z.literal(4000), oneEquippedPerFamily: z.literal(true),
  capacitySlots: z.tuple([z.literal(4), z.literal(6), z.literal(8), z.literal(10), z.literal(12), z.literal(15)]),
  capacityUpgradeCostsVnd: z.tuple([z.literal(50_000_000), z.literal(90_000_000), z.literal(150_000_000), z.literal(230_000_000), z.literal(350_000_000)]),
  capacityUnlockWeeks: z.tuple([z.literal(5), z.literal(10), z.literal(17), z.literal(26), z.literal(36)]),
  sliceMaxSlots: z.literal(8), shopSlots: z.literal(5), activeSlot: z.literal(1),
  rerollCostVnd: MoneyVndSchema.positive().max(5_000_000), maxRerollsPerWeek: z.literal(3), lockDurationWeeks: z.literal(1),
  focusSlot: z.literal(5), focusChanceBps: z.literal(2500), focusGuaranteeAfterMisses: z.literal(3),
  directFirstActivePriceBps: z.literal(12_500),
  tierWeightsByWeek: z.tuple([
    z.strictObject({ fromWeek: z.literal(1), weightsBps: z.tuple([z.literal(7500), z.literal(2500), z.literal(0), z.literal(0)]) }),
    z.strictObject({ fromWeek: z.literal(5), weightsBps: z.tuple([z.literal(5500), z.literal(3500), z.literal(1000), z.literal(0)]) }),
    z.strictObject({ fromWeek: z.literal(13), weightsBps: z.tuple([z.literal(3500), z.literal(4000), z.literal(2000), z.literal(500)]) }),
    z.strictObject({ fromWeek: z.literal(26), weightsBps: z.tuple([z.literal(2000), z.literal(3500), z.literal(3000), z.literal(1500)]) }),
  ]),
  caps: z.strictObject({
    costReductionBps: z.literal(4500), processLossReductionBps: z.literal(7500), theftLossReductionBps: z.literal(8500),
    capacityBonusBps: z.literal(6000), retentionBps: z.literal(9500), cyberPreventionBps: z.literal(9500),
    cyberImpactReductionBps: z.literal(9700), recoveryTimeReductionBps: z.literal(8500), outletAcquisitionBps: z.literal(8500),
  }),
})
const ShopTierWeightsByWeekSchema = z.array(z.strictObject({
  fromWeek: WeekSchema,
  weightsBps: z.tuple([QtySchema.max(10_000), QtySchema.max(10_000), QtySchema.max(10_000), QtySchema.max(10_000)])
    .refine(weights => weights.some(weight => weight > 0), 'At least one tier must be open'),
})).min(1).max(52).refine(bands => bands[0]?.fromWeek === 1
  && bands.every((band, index) => index === 0 || band.fromWeek > bands[index - 1]!.fromWeek),
  'Shop tier bands must start at week 1 and increase without duplicates')

export const TechContentSchema = z.strictObject({
  profile: z.enum(['S3', 'BETA']), rules: TechRulesSchema,
  // Absence must not materialize a default field in historical content hashes.
  shopTierWeightsByWeek: ShopTierWeightsByWeekSchema.optional(),
  families: z.array(TechFamilySchema).min(1).max(20),
  vendors: z.array(TechVendorSchema).min(1).max(8),
  products: z.array(TechProductSchema).min(1).max(76),
}).superRefine((content, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  for (const key of ['families', 'vendors', 'products'] as const) {
    if (new Set(content[key].map(value => value.id)).size !== content[key].length) fail(`Duplicate tech ${key}`)
  }
  const families = new Set(content.families.map(family => family.id))
  const vendors = new Set(content.vendors.map(vendor => vendor.id))
  for (const product of content.products) {
    if (!families.has(product.familyId) || !vendors.has(product.vendorId)) fail('Unknown product family/vendor')
  }
  for (const family of content.families) {
    const prerequisites = [family.requires, ...(family.kind === 'PASSIVE' ? family.stars.flatMap(star => star.effects.map(effect => effect.requires)) : [])]
    if (prerequisites.some(requires => requires.equippedFamilyIds.some(id => !families.has(id) || id === family.id))) fail('Unknown or self-referencing prerequisite family')
  }
  for (const vendor of content.vendors) {
    for (const threshold of vendor.thresholds) {
      if (threshold.effects.some(effect => effect.requires.equippedFamilyIds.some(id => !families.has(id)))) fail('Unknown synergy prerequisite family')
    }
  }
  if (content.profile === 'BETA' && (content.families.length !== 20 || content.vendors.length !== 8 || content.products.length !== 76
    || content.vendors.reduce((sum, vendor) => sum + vendor.thresholds.length, 0) !== 28)) fail('Full Beta requires 20 families, 8 vendors, 76 products and 28 thresholds')
})

export const TechUpkeepArrearSchema = z.strictObject({
  payableId: IdSchema, week: WeekSchema, outstandingVnd: MoneyVndSchema.positive(),
})
export const TechOwnedProductSchema = z.strictObject({
  productId: TechProductIdSchema, familyId: TechFamilyIdSchema, vendorId: TechVendorIdSchema,
  stars: TechStarsSchema, purchasePaymentsVnd: z.array(MoneyVndSchema.positive()).min(1).max(3), equipped: z.boolean(),
  lastUpkeepWeek: z.number().int().min(0).max(52), suspendedFromWeek: BoundaryWeekSchema.nullable(),
  arrears: z.array(TechUpkeepArrearSchema).max(52),
}).superRefine((product, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (product.productId !== `${product.vendorId}_${product.familyId}`) fail('Owned product id must be vendorId_familyId')
  if (product.purchasePaymentsVnd.length !== product.stars) fail('Repurchase count must equal stars')
  if (product.purchasePaymentsVnd.reduce((sum, payment) => sum + BigInt(payment), 0n) > BigInt(Number.MAX_SAFE_INTEGER)) fail('Actual purchase total overflows')
  if (new Set(product.arrears.map(arrear => arrear.week)).size !== product.arrears.length
    || new Set(product.arrears.map(arrear => arrear.payableId)).size !== product.arrears.length) fail('Duplicate upkeep period/payable')
  if (product.arrears.some(arrear => arrear.week > product.lastUpkeepWeek)) fail('Arrears must have been billed')
  if (product.arrears.length && product.suspendedFromWeek === null) fail('Unpaid upkeep must schedule suspension')
  if (product.arrears.reduce((sum, arrear) => sum + BigInt(arrear.outstandingVnd), 0n) > BigInt(Number.MAX_SAFE_INTEGER)) fail('Upkeep arrears total overflows')
})
const offerFields = {
  offerId: IdSchema, slot: SlotSchema, generatedWeek: WeekSchema, refreshIndex: RefreshIndexSchema,
}
const pricedOfferFields = { ...offerFields, productId: TechProductIdSchema, targetStars: TechStarsSchema, priceVnd: MoneyVndSchema.positive() }
export const TechOfferSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...pricedOfferFields, status: z.literal('AVAILABLE') }),
  z.strictObject({ ...pricedOfferFields, status: z.literal('SOLD') }),
  z.strictObject({ ...offerFields, status: z.literal('EMPTY'), reason: z.enum(['NO_ELIGIBLE_PRODUCT', 'INVALIDATED']) }),
])
export const TechShopStateSchema = z.strictObject({
  week: WeekSchema, rerollsUsed: RefreshIndexSchema, lockedForWeek: BoundaryWeekSchema.nullable(),
  focusProductId: TechProductIdSchema.nullable(), focusMisses: z.number().int().min(0).max(3),
  offers: z.array(TechOfferSchema).length(5),
}).superRefine((shop, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (shop.offers.some((offer, index) => offer.slot !== index + 1)) fail('Offers must be ordered by slots 1–5')
  const first = shop.offers[0]
  if (first && first.status !== 'EMPTY' && !TechActiveProductIdSchema.safeParse(first.productId).success) fail('Slot 1 must be ACTIVE or empty if exhausted')
  if (new Set(shop.offers.map(offer => offer.offerId)).size !== 5) fail('Offer ids must be unique; products may repeat')
  if (shop.lockedForWeek !== null && shop.lockedForWeek !== shop.week + 1) fail('Shop lock lasts only the following week')
  if (shop.focusProductId === null && shop.focusMisses !== 0) fail('No focus means no misses')
  if (shop.offers.some(offer => offer.generatedWeek > shop.week
    || (offer.generatedWeek === shop.week && offer.refreshIndex > shop.rerollsUsed))) fail('Offer generation cannot be in the future')
  if (shop.rerollsUsed > 0 && shop.offers.some(offer => offer.generatedWeek !== shop.week || offer.refreshIndex !== shop.rerollsUsed)) fail('A whole-shop reroll replaces every slot with the current generation')
  const prices = new Map<string, number>()
  for (const offer of shop.offers) {
    if (offer.status !== 'AVAILABLE') continue
    const price = prices.get(offer.productId)
    if (price !== undefined && price !== offer.priceVnd) fail('Available duplicate products must have the same live price')
    prices.set(offer.productId, offer.priceVnd)
  }
})
export const TechCompanyStateSchema = z.strictObject({
  companyId: CompanyIdSchema, capacityLevel: CapacityLevelSchema,
  capacityUpgradeWeek: z.number().int().min(0).max(52),
  everOwnedActiveFamilies: z.array(TechActiveFamilyIdSchema).max(3),
  products: z.array(TechOwnedProductSchema).max(23), shop: TechShopStateSchema,
}).superRefine((company, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (new Set(company.products.map(product => product.productId)).size !== company.products.length) fail('Duplicate owned product')
  const equipped = company.products.filter(product => product.equipped)
  if (equipped.length > capacitySlots[company.capacityLevel - 1]!) fail('IT capacity exceeded')
  if (new Set(equipped.map(product => product.familyId)).size !== equipped.length) fail('Only one product per family may be equipped')
  if (company.products.length - equipped.length > 8) fail('Bench capacity exceeded')
  if (new Set(company.everOwnedActiveFamilies).size !== company.everOwnedActiveFamilies.length) fail('Duplicate active ownership history')
  for (const product of company.products) {
    const active = TechActiveFamilyIdSchema.safeParse(product.familyId)
    if (active.success && !company.everOwnedActiveFamilies.includes(active.data)) fail('Active purchase history must survive ownership/sale')
    if (product.lastUpkeepWeek > company.shop.week) fail('Cannot bill future upkeep')
    if (product.arrears.some(arrear => product.suspendedFromWeek! > arrear.week + 1)) fail('Suspension cannot be delayed past the first unpaid week')
  }
  if (company.capacityUpgradeWeek > company.shop.week || company.shop.week < capacityUnlockWeeks[company.capacityLevel - 1]!
    || (company.capacityLevel === 1 ? company.capacityUpgradeWeek !== 0 : company.capacityUpgradeWeek < capacityUnlockWeeks[company.capacityLevel - 1]!)) fail('Invalid IT capacity upgrade week')
  if (company.shop.focusProductId !== null && !company.products.some(product => product.productId === company.shop.focusProductId)) fail('Focus must be owned')
  for (const offer of company.shop.offers) {
    if (offer.status !== 'AVAILABLE') continue
    const owned = company.products.find(product => product.productId === offer.productId)
    if (offer.targetStars !== (owned?.stars ?? 0) + 1) fail('Available offers must reflect the next star, excluding maxed products')
  }
  const payableIds = company.products.flatMap(product => product.arrears.map(arrear => arrear.payableId))
  if (new Set(payableIds).size !== payableIds.length) fail('Payable ids must be unique across products')
})
export const TechMatchStateSchema = z.strictObject({
  profile: z.enum(['S3', 'BETA']), durationWeeks: z.union([z.literal(12), z.literal(26), z.literal(52)]),
  companies: z.array(TechCompanyStateSchema).min(1).max(8),
}).superRefine((match, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (new Set(match.companies.map(company => company.companyId)).size !== match.companies.length) fail('Duplicate company tech slice')
  for (const company of match.companies) {
    if (company.shop.week > match.durationWeeks) fail('Shop week exceeds match duration')
    if (match.profile === 'S3' && company.capacityLevel > 3) fail('S3 is capped at eight slots; Beta is not')
    if (company.shop.week < (match.durationWeeks === 12 ? 6 : 10)
      && (company.products.some(product => product.stars === 3)
        || company.shop.offers.some(offer => offer.status !== 'EMPTY' && offer.targetStars === 3))) fail('Three stars are not yet available')
  }
})

export const TechCommandSchemas = [
  z.strictObject({ type: z.literal('BUY_OFFER'), offerId: IdSchema, equip: z.boolean() }),
  z.strictObject({ type: z.literal('REROLL_SHOP') }),
  z.strictObject({ type: z.literal('LOCK_SHOP'), locked: z.boolean() }),
  z.strictObject({ type: z.literal('SET_TECH_FOCUS'), productId: TechProductIdSchema.nullable() }),
  z.strictObject({ type: z.literal('BUY_DIRECT_ACTIVE'), productId: TechActiveProductIdSchema, equip: z.boolean() }),
  z.strictObject({ type: z.literal('EQUIP_TECH'), productId: TechProductIdSchema, sellReplaced: z.boolean() }),
  z.strictObject({ type: z.literal('UNEQUIP_TECH'), productId: TechProductIdSchema }),
  z.strictObject({ type: z.literal('SELL_TECH'), productId: TechProductIdSchema }),
  z.strictObject({ type: z.literal('UPGRADE_IT_CAPACITY') }),
  z.strictObject({ type: z.literal('PAY_TECH_ARREARS'), productId: TechProductIdSchema }),
] as const
export const TechCommandSchema = z.discriminatedUnion('type', TechCommandSchemas)
export const TechFeatureFlagSchema = z.strictObject({ feature: TechFeatureSchema, enabled: z.boolean() })
export const TechVendorStackDtoSchema = z.strictObject({
  vendorId: TechVendorIdSchema, count: z.number().int().min(0).max(15),
  activeThreshold: z.number().int().min(2).max(9).nullable(),
  effects: z.array(TechEffectSchema.safeExtend({
    applies: z.boolean().optional(),
    reason: z.enum(['FORECAST_INACTIVE', 'PREREQUISITES_NOT_MET', 'OUT_OF_SCOPE',
      'NO_ELIGIBLE_RECEIVABLES', 'NO_MARKETING']).optional(),
  }).superRefine((effect, ctx) => {
    if (effect.applies === false ? effect.reason === undefined : effect.reason !== undefined) {
      ctx.addIssue({ code: 'custom', message: 'Only an inactive projected effect must have a reason' })
    }
  })).max(2),
}).refine(value => value.activeThreshold === null ? value.effects.length === 0 : value.activeThreshold <= value.count && value.effects.length > 0, 'Invalid active vendor threshold')
export const TechOwnerProjectionSchema = z.strictObject({
  company: TechCompanyStateSchema,
  features: z.array(TechFeatureFlagSchema).length(45),
  vendors: z.array(TechVendorStackDtoSchema).max(8),
}).superRefine((owner, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (new Set(owner.features.map(flag => flag.feature)).size !== 45) fail('Feature flags must cover each feature exactly once')
  if (new Set(owner.vendors.map(vendor => vendor.vendorId)).size !== owner.vendors.length) fail('Duplicate vendor stack')
  for (const vendor of owner.vendors) {
    const equipped = owner.company.products.filter(product => product.vendorId === vendor.vendorId && product.equipped
      && (product.suspendedFromWeek === null || product.suspendedFromWeek > owner.company.shop.week))
    if (vendor.count > equipped.length) fail('Vendor stack exceeds equipped, unsuspended families')
  }
  for (const flag of owner.features) {
    if (['dms.basic', 'erp.manual', 'hrms.manual'].includes(flag.feature)) {
      if (!flag.enabled) fail('Free survival features are always enabled')
      continue
    }
    const family = flag.feature.split('.')[0] as keyof typeof activeFeatures
    const star = activeFeatures[family].findIndex(features => (features as readonly string[]).includes(flag.feature)) + 1
    const enabled = owner.company.products.some(product => product.familyId === family && product.equipped && product.stars >= star
      && (product.suspendedFromWeek === null || product.suspendedFromWeek > owner.company.shop.week))
    if (flag.enabled !== enabled) fail('Paid feature flags must match cumulative equipped, unsuspended star unlocks')
  }
})

export type TechFamily = z.infer<typeof TechFamilySchema>
export type TechProduct = z.infer<typeof TechProductSchema>
export type TechVendor = z.infer<typeof TechVendorSchema>
export type TechContent = z.infer<typeof TechContentSchema>
export type TechEffect = z.infer<typeof TechEffectSchema>
export type TechOwnedProduct = z.infer<typeof TechOwnedProductSchema>
export type TechShopState = z.infer<typeof TechShopStateSchema>
export type TechCompanyState = z.infer<typeof TechCompanyStateSchema>
export type TechMatchState = z.infer<typeof TechMatchStateSchema>
export type TechCommand = z.infer<typeof TechCommandSchema>
export type TechOwnerProjection = z.infer<typeof TechOwnerProjectionSchema>
