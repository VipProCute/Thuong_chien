import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, IdSchema, OutletIdSchema, RegionIdSchema, RoleSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema } from './money.ts'

export const ContentVersionSchema = z.string().min(1).max(80).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
export const StorageSchema = z.enum(['ambient', 'chilled'])
export const PointSchema = z.strictObject({ x: z.number().int().min(0).max(100_000), y: z.number().int().min(0).max(100_000) })
const PublicLevelSchema = z.enum(['LOW', 'MID', 'HIGH'])
const TraitLevelSchema = z.number().int().min(0).max(100)
export const RegionSchema = z.strictObject({
  id: RegionIdSchema, name: z.string().min(1).max(120), open: z.boolean(),
  households: QtySchema, outletCount: QtySchema, weeklyRentVnd: MoneyVndSchema,
  publicProfile: z.strictObject({
    purchasingPower: PublicLevelSchema,
    warehouseName: z.string().min(1).max(80), deliveryNote: z.string().min(1).max(160),
    customerGroups: z.array(z.strictObject({ name: z.string().min(1).max(60), shareBps: BpsSchema })).min(1).max(5)
      .refine(groups => groups.reduce((sum, group) => sum + group.shareBps, 0) === 10_000, { message: 'Customer group shares must sum to 10000' }),
    traits: z.strictObject({ shiftBuying: TraitLevelSchema, priceSensitivity: TraitLevelSchema, outletDensity: TraitLevelSchema, localSupply: TraitLevelSchema }),
  }).optional(),
})
export const ClusterSchema = z.strictObject({
  id: ClusterIdSchema, regionId: RegionIdSchema, name: z.string().min(1).max(120),
})
export const OutletSchema = z.strictObject({
  id: OutletIdSchema, clusterId: ClusterIdSchema, position: PointSchema,
  shelfCapacityPacks: QtySchema, storage: StorageSchema,
  creditLimitVnd: MoneyVndSchema, receivableDays: z.number().int().min(7).max(14),
})
export const CategorySchema = z.strictObject({
  id: CategoryIdSchema, name: z.string().min(1).max(120), standardUnit: z.string().min(1).max(40), storage: StorageSchema,
  publicProfile: z.strictObject({ buyingPattern: z.string().min(1).max(60), regionFit: z.record(RegionIdSchema, PublicLevelSchema) }).optional(),
})
export const SkuSchema = z.strictObject({
  id: SkuIdSchema, categoryId: CategoryIdSchema, name: z.string().min(1).max(120),
  wholesalePriceVnd: MoneyVndSchema.positive(), shelfPriceVnd: MoneyVndSchema.positive(),
  pack: z.strictObject({ label: z.string().min(1).max(80), standardUnits: QtySchema.positive(), capacityUnits: QtySchema.positive() }),
  expiryDays: z.number().int().min(1).max(3650),
})
export const SupplierSchema = z.strictObject({
  id: SupplierIdSchema, name: z.string().min(1).max(120),
  offers: z.array(z.strictObject({
    skuId: SkuIdSchema, leadTimeDays: z.number().int().min(0).max(84),
    unitCostVnd: MoneyVndSchema, moq: QtySchema.positive(),
  })).min(1),
})
export const CohortSchema = z.strictObject({
  id: IdSchema, regionId: RegionIdSchema, clusterId: ClusterIdSchema, count: QtySchema.positive(),
  weeklyEnvelopeVnd: z.record(CategoryIdSchema, MoneyVndSchema),
  weeklyDemandUnits: z.record(CategoryIdSchema, QtySchema),
  priceSensitivityBps: z.number().int().min(1).max(100_000),
  priceSensitivityByCategoryBps: z.record(CategoryIdSchema, z.number().int().min(1).max(200_000)).optional(),
})
export const RoleContentSchema = z.strictObject({
  role: RoleSchema, baseWeeklyWageVnd: MoneyVndSchema, dailyCapacity: QtySchema.positive(),
})
/** Market model parameters; hidden like cohorts (they reveal demand). Missing rows = logit-v1 behaviour. */
export const MarketParamsSchema = z.strictObject({
  categories: z.array(z.strictObject({
    categoryId: CategoryIdSchema,
    outletMarkupBps: z.number().int().min(0).max(10_000).optional(),
    /** Weight of not buying, in bps of the total weight of the category's offers when all sit at reference price. Missing = 0. */
    noBuyWeightBps: z.number().int().min(0).max(1_000_000),
    /** Outlet supplier-split price sensitivity, fixed-point beta (10000 = 1). Missing = 10000. */
    supplierBetaBps: z.number().int().min(1).max(100_000),
  })).default([]),
  /** Local supply (wet market, small shops) per cluster × category: shelf price in bps of each SKU's reference shelf price, packs per SKU per day. */
  localSupply: z.array(z.strictObject({
    clusterId: ClusterIdSchema, categoryId: CategoryIdSchema,
    priceBps: z.number().int().min(1).max(100_000), dailyPacksPerSku: QtySchema.max(1_000_000),
  })).default([]),
})
export type MarketParams = z.infer<typeof MarketParamsSchema>
export const WeekOfYearSchema = z.number().int().min(1).max(52)
export const EffectTargetSchema = z.enum(['demand', 'budget', 'sensitivity', 'supplierCost', 'leadTime', 'deliveryCapacity', 'logistics'])
export const EffectSchema = z.strictObject({
  target: EffectTargetSchema, bps: z.number().int().min(1).max(100_000),
})
export const EffectScopeSchema = z.strictObject({
  regionIds: z.array(RegionIdSchema).optional(), categoryIds: z.array(CategoryIdSchema).optional(),
})
export const SeasonSchema = z.strictObject({
  id: IdSchema, name: z.string().min(1).max(120),
  fromWeek: WeekOfYearSchema, toWeek: WeekOfYearSchema,
  scope: EffectScopeSchema, effects: z.array(EffectSchema).min(1).max(8),
})
export const EventPhaseSchema = z.strictObject({
  weeks: z.number().int().min(1).max(3), effects: z.array(EffectSchema).min(1).max(8),
})
export const MarketEventSchema = z.strictObject({
  id: IdSchema, name: z.string().min(1).max(120), newsText: z.string().min(1).max(240),
  scope: EffectScopeSchema, weight: z.number().int().min(1),
  phases: z.array(EventPhaseSchema).min(1).max(3),
})
export const ModifierClampBpsSchema = z.strictObject({
  min: z.number().int().min(1).max(10_000), max: z.number().int().min(10_000),
})
export const EventRulesSchema = z.strictObject({
  firstWeek: z.number().int().min(1).max(12).default(4),
  gapWeeks: z.strictObject({ min: z.number().int().min(1), max: z.number().int().min(1) })
    .refine(gap => gap.min <= gap.max, { message: 'Event gap min must not exceed max' })
    .refine(gap => gap.max - gap.min < 2 ** 32, { message: 'Event gap range must fit the RNG range' }).default({ min: 3, max: 5 }),
  warningAccuracyBps: BpsSchema.default(7000),
})
export type Effect = z.infer<typeof EffectSchema>
export type EffectScope = z.infer<typeof EffectScopeSchema>
export type Season = z.infer<typeof SeasonSchema>
export type EventPhase = z.infer<typeof EventPhaseSchema>
export type MarketEvent = z.infer<typeof MarketEventSchema>
export type EventRules = z.infer<typeof EventRulesSchema>
export const ContentSchema = z.strictObject({
  contentVersion: ContentVersionSchema,
  map: z.strictObject({ id: IdSchema, name: z.string().min(1).max(120), version: QtySchema.positive(), width: QtySchema.positive(), height: QtySchema.positive() }),
  regions: z.array(RegionSchema).min(1), clusters: z.array(ClusterSchema).min(1), outlets: z.array(OutletSchema).min(1),
  categories: z.array(CategorySchema).min(1), skus: z.array(SkuSchema).min(1), suppliers: z.array(SupplierSchema).min(1),
  cohorts: z.array(CohortSchema).min(1), roles: z.array(RoleContentSchema).length(3),
  startingCashVnd: MoneyVndSchema,
  startingWarehouseCapacityUnits: QtySchema.positive(),
  startingOutletCount: QtySchema.positive(),
  startingWorkforce: z.strictObject({ sales: QtySchema, warehouse: QtySchema, admin: QtySchema }),
  startingInventory: z.array(z.strictObject({ skuId: SkuIdSchema, qty: QtySchema, unitCostVnd: MoneyVndSchema, expiryDay: QtySchema.positive() })),
  market: MarketParamsSchema.optional(),
  /** Logistics cost per pack delivered to an outlet; missing = 300 (the pre-0.4 engine constant). */
  logisticsPerPackVnd: MoneyVndSchema.max(1_000_000).optional(),
  // Optional output types preserve legacy in-memory constructors; Zod still applies these defaults on parse.
  scenarioStarts: z.array(WeekOfYearSchema).default([]).optional(),
  modifierClampBps: ModifierClampBpsSchema.default({ min: 5000, max: 20_000 }).optional(),
  seasons: z.array(SeasonSchema).default([]).optional(),
  events: z.array(MarketEventSchema).default([]).optional(),
  eventRules: EventRulesSchema.optional(),
}).superRefine((content, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  const unique = (ids: string[], label: string) => {
    if (new Set(ids).size !== ids.length) fail(`Duplicate ${label}`)
  }
  for (const key of ['regions', 'clusters', 'outlets', 'categories', 'skus', 'suppliers', 'cohorts'] as const) {
    unique(content[key].map(value => value.id), key)
  }
  for (const key of ['seasons', 'events'] as const) unique((content[key] ?? []).map(value => value.id), key)
  unique((content.scenarioStarts ?? []).map(String), 'scenarioStarts')
  unique(content.roles.map(value => value.role), 'roles')
  const regions = new Map(content.regions.map(value => [value.id, value]))
  const clusters = new Map(content.clusters.map(value => [value.id, value]))
  const categories = new Set(content.categories.map(value => value.id))
  const skus = new Set(content.skus.map(value => value.id))
  for (const key of ['seasons', 'events'] as const) {
    for (const item of content[key] ?? []) {
      for (const regionId of item.scope.regionIds ?? []) if (!regions.has(regionId)) fail(`Unknown ${key} region`)
      for (const categoryId of item.scope.categoryIds ?? []) if (!categories.has(categoryId)) fail(`Unknown ${key} category`)
    }
  }
  for (const category of content.categories) {
    for (const regionId of Object.keys(category.publicProfile?.regionFit ?? {})) if (!regions.has(regionId)) fail('Unknown category region fit')
  }
  for (const cluster of content.clusters) if (!regions.has(cluster.regionId)) fail('Unknown cluster region')
  for (const outlet of content.outlets) {
    if (!clusters.has(outlet.clusterId)) fail('Unknown outlet cluster')
    if (outlet.position.x > content.map.width || outlet.position.y > content.map.height) fail('Outlet outside map')
  }
  for (const region of content.regions) {
    const actual = content.outlets.filter(outlet => clusters.get(outlet.clusterId)?.regionId === region.id).length
    if (region.outletCount !== actual) fail('Region outletCount must match fixed outlets')
    const households = content.cohorts.filter(cohort => cohort.regionId === region.id).reduce((sum, cohort) => sum + BigInt(cohort.count), 0n)
    if (households !== BigInt(region.households)) fail('Cohort counts must match region households')
    if (region.open && actual < content.startingOutletCount) fail('Not enough starting outlets in open region')
  }
  if (!content.regions.some(region => region.open)) fail('At least one region must be open')
  for (const category of content.categories) {
    if (!content.skus.some(sku => sku.categoryId === category.id)) fail(`Category ${category.id} must have at least one SKU`)
  }
  for (const sku of content.skus) if (!categories.has(sku.categoryId)) fail(`Unknown SKU category ${sku.categoryId}`)
  for (const supplier of content.suppliers) {
    unique(supplier.offers.map(offer => offer.skuId), 'supplier offers')
    for (const offer of supplier.offers) if (!skus.has(offer.skuId)) fail('Unknown supplier SKU')
  }
  for (const cohort of content.cohorts) {
    if (!regions.has(cohort.regionId) || clusters.get(cohort.clusterId)?.regionId !== cohort.regionId) fail('Invalid cohort catchment')
    for (const categoryId of Object.keys(cohort.priceSensitivityByCategoryBps ?? {})) {
      if (!categories.has(categoryId)) fail('Unknown cohort price sensitivity category')
    }
    for (const field of ['weeklyEnvelopeVnd', 'weeklyDemandUnits'] as const) {
      const keys = Object.keys(cohort[field])
      if (keys.length !== categories.size || keys.some(key => !categories.has(key))) fail(`Incomplete cohort ${field}`)
    }
  }
  for (const lot of content.startingInventory) if (!skus.has(lot.skuId)) fail('Unknown opening inventory SKU')
  if (content.market) {
    unique(content.market.categories.map(row => row.categoryId), 'market categories')
    unique(content.market.localSupply.map(row => `${row.clusterId}|${row.categoryId}`), 'local supply rows')
    for (const row of content.market.categories) if (!categories.has(row.categoryId)) fail('Unknown market category')
    for (const row of content.market.localSupply) if (!clusters.has(row.clusterId) || !categories.has(row.categoryId)) fail('Unknown local supply cluster or category')
  }
})

export type Content = z.infer<typeof ContentSchema>
export type Region = z.infer<typeof RegionSchema>
export type Outlet = z.infer<typeof OutletSchema>
export type Cluster = z.infer<typeof ClusterSchema>
export type Sku = z.infer<typeof SkuSchema>
