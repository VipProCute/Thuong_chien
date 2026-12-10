import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, IdSchema, OutletIdSchema, RegionIdSchema, RoleSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema } from './money.ts'
import { TechContentSchema } from './tech.ts'
import { OnlineReachSchema, PublicChannelContentSchema } from './channels.ts'
import { RiskContentSchema, RiskSetupSchema } from './risk.ts'
import { ResearchContentSchema, SectorContentSchema, SectorSetupSchema } from './sector.ts'
import { FinanceContentSchema } from './finance.ts'
import { DmsCampaignTermsSchema, ExpansionTermsSchema, ExclusiveTermsSchema, StaffingRuleSchema, RegionLimitSchema, HrmsAdvancedContentSchema } from './operations.ts'

export const ContentVersionSchema = z.string().min(1).max(80).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
export const StorageSchema = z.enum(['ambient', 'chilled', 'frozen', 'fresh'])
export const StorageCapabilitiesSchema = z.strictObject({ ambient: z.boolean(), chilled: z.boolean(), frozen: z.boolean(), fresh: z.boolean() })
export const ScoringTargetsSchema = z.strictObject({
  equityVnd: MoneyVndSchema.positive(), cumulativeProfitVnd: MoneyVndSchema.positive(), marketShareBps: BpsSchema.positive(),
})
export type ScoringTargets = z.infer<typeof ScoringTargetsSchema>
export const ScoringV2Schema = z.strictObject({
  costOfCapitalBps: z.number().int().min(0).max(5000),
  seatShareWeeks: z.number().int().min(1).max(52).optional(),
  seatPar: z.array(z.strictObject({
    regionId: RegionIdSchema, categoryId: CategoryIdSchema, occupancy: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    profitVnd: SignedMoneyVndSchema,
  })),
}).refine(scoring => new Set(scoring.seatPar.map(row => `${row.regionId}|${row.categoryId}|${row.occupancy}`)).size === scoring.seatPar.length,
  { message: 'Duplicate scoring v2 seat par' })
export type ScoringV2 = z.infer<typeof ScoringV2Schema>
export const PointSchema = z.strictObject({ x: z.number().int().min(0).max(100_000), y: z.number().int().min(0).max(100_000) })
const PublicLevelSchema = z.enum(['LOW', 'MID', 'HIGH'])
const TraitLevelSchema = z.number().int().min(0).max(100)
export const RegionSchema = z.strictObject({
  id: RegionIdSchema, name: z.string().min(1).max(120), open: z.boolean(),
  households: QtySchema, outletCount: QtySchema, weeklyRentVnd: MoneyVndSchema,
  /** Missing = global role wages; Beta supplies all three regional base wages. */
  baseWeeklyWageVndByRole: z.strictObject({ sales: MoneyVndSchema, warehouse: MoneyVndSchema, admin: MoneyVndSchema }).optional(),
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
  position: PointSchema.optional(),
})
export const OutletSchema = z.strictObject({
  id: OutletIdSchema, clusterId: ClusterIdSchema, position: PointSchema,
  shelfCapacityPacks: QtySchema, storage: StorageSchema,
  /** Missing = legacy storage semantics; explicit flags are authoritative for Beta eligibility. */
  storageCapabilities: StorageCapabilitiesSchema.optional(),
  creditLimitVnd: MoneyVndSchema, receivableDays: z.number().int().min(7).max(14),
}).refine(outlet => !outlet.storageCapabilities || outlet.storageCapabilities[outlet.storage], { message: 'Primary storage must be supported' })
export const CategorySchema = z.strictObject({
  id: CategoryIdSchema, name: z.string().min(1).max(120), standardUnit: z.string().min(1).max(40), storage: StorageSchema,
  publicProfile: z.strictObject({ buyingPattern: z.string().min(1).max(60), regionFit: z.record(RegionIdSchema, PublicLevelSchema) }).optional(),
})
export const SkuSchema = z.strictObject({
  id: SkuIdSchema, categoryId: CategoryIdSchema, name: z.string().min(1).max(120),
  wholesalePriceVnd: MoneyVndSchema.positive(), shelfPriceVnd: MoneyVndSchema.positive(),
  pack: z.strictObject({ label: z.string().min(1).max(80), standardUnits: QtySchema.positive(), capacityUnits: QtySchema.positive() }),
  expiryDays: z.number().int().min(1).max(3650),
  /** Missing = category economics; explicit gift/use overrides apply only to this SKU. */
  outletMarkupBps: z.number().int().min(0).max(10_000).optional(),
  priceSensitivityBps: z.number().int().min(1).max(200_000).optional(),
  /** Only equivalent uses share a group; mix weights are normalized within a brand (clone invariance). */
  choice: z.strictObject({ comparisonGroupId: IdSchema, brandId: IdSchema, mixWeight: QtySchema.positive(), qualityBps: BpsSchema }).optional(),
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
  /** Cohort-total expected weekly milli-standard-units per use group; aggregate households before rounding. */
  weeklyDemandByGroupMilliUnits: z.record(IdSchema, QtySchema).optional(),
  priceSensitivityBps: z.number().int().min(1).max(100_000),
  priceSensitivityByCategoryBps: z.record(CategoryIdSchema, z.number().int().min(1).max(200_000)).optional(),
  /** Per household, including flexible money above the category envelopes; missing = legacy envelopes. */
  weeklyWalletVnd: MoneyVndSchema.optional(),
  maxTransactionVnd: MoneyVndSchema.optional(),
}).refine(cohort => cohort.weeklyWalletVnd === undefined
  || Object.values(cohort.weeklyEnvelopeVnd).reduce((sum, value) => sum + BigInt(value), 0n) <= BigInt(cohort.weeklyWalletVnd),
{ message: 'Category envelopes must fit the household wallet' })
export const RoleContentSchema = z.strictObject({
  role: RoleSchema, baseWeeklyWageVnd: MoneyVndSchema, dailyCapacity: QtySchema.positive(),
})
export const StockoutSubstitutionSchema = z.strictObject({
  sameOutletBps: BpsSchema, otherOutletBps: BpsSchema, deferBps: BpsSchema, abandonBps: BpsSchema,
  maxDeferralDays: QtySchema.positive(),
}).refine(row => row.sameOutletBps + row.otherOutletBps + row.deferBps + row.abandonBps === 10_000,
  { message: 'Stockout branches must sum to 10000' })
export const PantryRulesSchema = z.strictObject({
  maxWeeks: z.number().int().min(0).max(52), capacityUnitsPerHousehold: QtySchema, weeklyDecayBps: BpsSchema,
})
/** Market model parameters; hidden like cohorts (they reveal demand). Missing rows = logit-v1 behaviour. */
export const MarketParamsSchema = z.strictObject({
  /** Paid category awareness and explicit GT/cohort audiences; absent keeps legacy DMS commands unavailable. */
  dms: z.strictObject({
    maxCampaignDemandLiftBps: BpsSchema.positive(),
    outletSegments: z.array(z.strictObject({ outletId: OutletIdSchema, segment: z.enum(['BUDGET', 'BALANCED', 'PREMIUM']) })).max(10_000),
    cohortSegments: z.array(z.strictObject({ cohortId: IdSchema, segment: z.enum(['BUDGET', 'BALANCED', 'PREMIUM']) })).max(10_000),
  }).optional(),
  categories: z.array(z.strictObject({
    categoryId: CategoryIdSchema,
    outletMarkupBps: z.number().int().min(0).max(10_000).optional(),
    /** Weight of not buying, in bps of the total weight of the category's offers when all sit at reference price. Missing = 0. */
    noBuyWeightBps: z.number().int().min(0).max(1_000_000),
    /** Outlet supplier-split price sensitivity, fixed-point beta (10000 = 1). Missing = 10000. */
    supplierBetaBps: z.number().int().min(1).max(100_000),
    /** logit-v1/v2 only: same outlet / other outlet / defer / lost; missing retains historical category defaults. */
    legacyStockoutSplitBps: z.tuple([BpsSchema, BpsSchema, BpsSchema, BpsSchema])
      .refine(split => split.reduce((sum, bps) => sum + bps, 0) === 10_000, { message: 'Legacy stockout branches must sum to 10000' }).optional(),
    substitution: StockoutSubstitutionSchema.optional(),
    pantry: PantryRulesSchema.optional(),
    brandWeightBps: QtySchema.optional(), serviceWeightBps: QtySchema.optional(),
  })).default([]),
  regions: z.array(z.strictObject({
    regionId: RegionIdSchema, storeChoiceLambdaBps: BpsSchema.positive(), distancePenaltyBps: QtySchema,
  })).optional(),
  /** Directed, allowed use substitutions only; absent = no cross-group substitution. */
  substitutions: z.array(z.strictObject({ fromGroupId: IdSchema, toGroupId: IdSchema, weightBps: BpsSchema.positive() })).optional(),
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
  firstWeek: z.number().int().min(1).max(52).default(4),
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
export const ErpAssetOfferSchema = z.strictObject({
  offerId: IdSchema, regionId: RegionIdSchema.optional(), costVnd: MoneyVndSchema.positive(),
  warehouseCapacityUnits: QtySchema.positive(), resaleBps: BpsSchema.max(9999),
})
const NpcV3ProfileOverrideSchema = z.strictObject({
  carryingWeight: z.number().min(0).max(1), cashPenaltyWeight: z.number().min(0).max(20),
  safetyWeeks: z.number().int().min(0).max(52), shareWeight: z.number().min(0).max(10_000),
  lowPriceWeight: z.number().min(0).max(10_000_000), tau: z.number().min(1).max(10_000_000),
  priorElasticity: z.number().min(-8).max(-0.1), newsTrust: z.number().min(0).max(1),
  warningCoverDays: z.number().int().min(0).max(21),
  covers: z.array(z.number().int().min(7).max(21)).min(1).max(4),
}).partial()
export const ContentSchema = z.strictObject({
  contentVersion: ContentVersionSchema,
  map: z.strictObject({ id: IdSchema, name: z.string().min(1).max(120), version: QtySchema.positive(), width: QtySchema.positive(), height: QtySchema.positive() }),
  regions: z.array(RegionSchema).min(1), clusters: z.array(ClusterSchema).min(1), outlets: z.array(OutletSchema).min(1),
  categories: z.array(CategorySchema).min(1), skus: z.array(SkuSchema).min(1), suppliers: z.array(SupplierSchema).min(1),
  cohorts: z.array(CohortSchema).min(1), roles: z.array(RoleContentSchema).length(3),
  startingCashVnd: MoneyVndSchema,
  startingWarehouseCapacityUnits: QtySchema.positive(),
  /** Absent keeps warehouse purchases disabled for legacy content. */
  erpAssetOffers: z.array(ErpAssetOfferSchema).max(100).optional(),
  startingOutletCount: QtySchema.positive(),
  /** Opt-in GT cold-start cover; absent preserves one-pack trials and historical replay. */
  openingGtCoverDays: z.number().int().min(1).max(14).optional(),
  startingWorkforce: z.strictObject({ sales: QtySchema, warehouse: QtySchema, admin: QtySchema }),
  startingInventory: z.array(z.strictObject({ skuId: SkuIdSchema, qty: QtySchema, unitCostVnd: MoneyVndSchema, expiryDay: QtySchema.positive() })),
  market: MarketParamsSchema.optional(),
  scoringTargets: ScoringTargetsSchema.optional(),
  scoringV2: ScoringV2Schema.optional(),
  /** Logistics cost per pack delivered to an outlet; missing = 300 (the pre-0.4 engine constant). */
  logisticsPerPackVnd: MoneyVndSchema.max(1_000_000).optional(),
  /** Opt-in operating assumptions; absent preserves historical loss-free/fully retained orders. */
  techOperatingBases: z.strictObject({
    repeatOrderRetentionBps: BpsSchema.max(9500),
    receivingProcessLossBps: BpsSchema,
    weeklyWarehouseTheftBps: BpsSchema,
    adminMinutesPerOrder: QtySchema.max(1440),
    variableAdminVndPerMinute: MoneyVndSchema.max(1_000_000),
  }).optional(),
  // Optional output types preserve legacy in-memory constructors; Zod still applies these defaults on parse.
  scenarioStarts: z.array(WeekOfYearSchema).default([]).optional(),
  modifierClampBps: ModifierClampBpsSchema.default({ min: 5000, max: 20_000 }).optional(),
  seasons: z.array(SeasonSchema).default([]).optional(),
  events: z.array(MarketEventSchema).default([]).optional(),
  eventRules: EventRulesSchema.optional(),
  /** Beta sections; absent = the system is off. Map geometry stays in regions/clusters/outlets (routes: to measure). */
  tech: TechContentSchema.optional(), channels: PublicChannelContentSchema.optional(), risk: RiskContentSchema.optional(),
  /** Dealer reorder reduction after a successful traced card; absent preserves historical replay. */
  traceTrustPenaltyBps: BpsSchema.optional(),
  /** Opt-in NPC aggression assumptions; absent keeps historical no-card decisions. */
  npcCardTuning: z.strictObject({
    costThresholdBps: z.strictObject({
      COST_LEADER: MoneyVndSchema.positive().nullable(), COVERAGE_BUILDER: MoneyVndSchema.positive().nullable(),
      DIGITAL_OPTIMIZER: MoneyVndSchema.positive().nullable(), SERVICE_CHAMPION: MoneyVndSchema.positive().nullable(),
      BRAND_BUILDER: MoneyVndSchema.positive().nullable(), LEAN_OPERATOR: MoneyVndSchema.positive().nullable(),
      BALANCED: MoneyVndSchema.positive().nullable(),
    }),
    defenseDamageBps: z.strictObject({ thin: BpsSchema, medium: BpsSchema, thick: BpsSchema }),
    defenseBandThresholds: z.strictObject({ mediumMinScore: QtySchema.positive(), thickMinScore: QtySchema.positive() })
      .refine(rule => rule.mediumMinScore < rule.thickMinScore, 'Defense band cut-offs must increase'),
    cashBufferWeeks: z.number().int().min(0).max(52), tieBreak: z.literal('seeded'),
  }).optional(),
  /** V3 operations only; absent preserves historical preferences and candidate grids. */
  npcV3ProfileTuning: z.strictObject({
    COST_LEADER: NpcV3ProfileOverrideSchema, COVERAGE_BUILDER: NpcV3ProfileOverrideSchema,
    DIGITAL_OPTIMIZER: NpcV3ProfileOverrideSchema, SERVICE_CHAMPION: NpcV3ProfileOverrideSchema,
    BRAND_BUILDER: NpcV3ProfileOverrideSchema, LEAN_OPERATOR: NpcV3ProfileOverrideSchema,
    BALANCED: NpcV3ProfileOverrideSchema,
  }).partial().optional(),
  sector: SectorContentSchema.optional(), research: ResearchContentSchema.optional(), finance: FinanceContentSchema.optional(),
  riskSetup: RiskSetupSchema.optional(), sectorSetup: SectorSetupSchema.optional(),
  operations: z.strictObject({
    dms: z.strictObject({ expansionTerms: z.array(ExpansionTermsSchema), exclusiveTerms: z.array(ExclusiveTermsSchema),
      campaignTerms: z.array(DmsCampaignTermsSchema).max(10_000).optional() }).optional(),
    hrms: z.strictObject({ staffingRules: z.array(StaffingRuleSchema).length(3),
      regionLimits: z.array(RegionLimitSchema).max(15), advancedContent: HrmsAdvancedContentSchema }).optional(),
  }).optional(),
  /** Hidden online demand (T203 ChannelContent.onlineReach), top-level like cohorts so public content omits it. */
  onlineReach: z.array(OnlineReachSchema).max(10_000).optional(),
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
  unique((content.erpAssetOffers ?? []).map(row => row.offerId), 'ERP asset offers')
  for (const offer of content.erpAssetOffers ?? []) {
    if (offer.regionId && !regions.has(offer.regionId)) fail('Unknown ERP asset offer region')
  }
  const clusters = new Map(content.clusters.map(value => [value.id, value]))
  const categories = new Set(content.categories.map(value => value.id))
  const skus = new Set(content.skus.map(value => value.id))
  if (content.scoringV2) {
    // V2 rankings retain legacy components, which still need frozen scenario targets.
    if (!content.scoringTargets) fail('Scoring v2 requires scoringTargets')
    const pars = new Set(content.scoringV2.seatPar.map(row => `${row.regionId}|${row.categoryId}|${row.occupancy}`))
    for (const row of content.scoringV2.seatPar) {
      if (!regions.has(row.regionId) || !categories.has(row.categoryId)) fail('Unknown scoring v2 seat par region or category')
    }
    for (const region of content.regions) {
      for (const category of content.categories) {
        if (!seatAvailable(content, region.id, category.id)) continue
        for (const occupancy of [1, 2, 3]) {
          if (!pars.has(`${region.id}|${category.id}|${occupancy}`)) fail(`Missing scoring v2 seat par ${region.id}/${category.id}/${occupancy}`)
        }
      }
    }
  }
  for (const key of ['seasons', 'events'] as const) {
    for (const item of content[key] ?? []) {
      for (const regionId of item.scope.regionIds ?? []) if (!regions.has(regionId)) fail(`Unknown ${key} region`)
      for (const categoryId of item.scope.categoryIds ?? []) if (!categories.has(categoryId)) fail(`Unknown ${key} category`)
    }
  }
  for (const category of content.categories) {
    for (const regionId of Object.keys(category.publicProfile?.regionFit ?? {})) if (!regions.has(regionId)) fail('Unknown category region fit')
  }
  for (const cluster of content.clusters) {
    if (!regions.has(cluster.regionId)) fail('Unknown cluster region')
    if (cluster.position && (cluster.position.x > content.map.width || cluster.position.y > content.map.height)) fail('Cluster outside map')
  }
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
    if (cohort.weeklyDemandByGroupMilliUnits) {
      const groupCategories = new Map<string, Set<string>>()
      for (const sku of content.skus) {
        const group = sku.choice?.comparisonGroupId ?? sku.categoryId
        const members = groupCategories.get(group) ?? new Set<string>()
        members.add(sku.categoryId)
        groupCategories.set(group, members)
      }
      const keys = Object.keys(cohort.weeklyDemandByGroupMilliUnits)
      if (keys.length !== groupCategories.size || keys.some(key => !groupCategories.has(key))) fail('Incomplete cohort use-group demand')
      if ([...groupCategories.values()].some(members => members.size !== 1)) fail('Use-group demand requires category-unique groups')
    }
    for (const categoryId of Object.keys(cohort.priceSensitivityByCategoryBps ?? {})) {
      if (!categories.has(categoryId)) fail('Unknown cohort price sensitivity category')
    }
    for (const field of ['weeklyEnvelopeVnd', 'weeklyDemandUnits'] as const) {
      const keys = Object.keys(cohort[field])
      if (keys.length !== categories.size || keys.some(key => !categories.has(key))) fail(`Incomplete cohort ${field}`)
    }
  }
  for (const lot of content.startingInventory) if (!skus.has(lot.skuId)) fail('Unknown opening inventory SKU')
  for (const site of content.channels?.retailSites ?? []) {
    if (clusters.get(site.clusterId)?.regionId !== site.regionId) fail('Unknown retail site region or cluster')
    if (site.position.x > content.map.width || site.position.y > content.map.height) fail('Retail site outside map')
  }
  for (const row of content.channels?.onlineSkuEligibility ?? []) {
    if (content.skus.find(sku => sku.id === row.skuId)?.categoryId !== row.categoryId) fail('Unknown online SKU or category')
  }
  const cohorts = new Set(content.cohorts.map(cohort => cohort.id))
  unique((content.onlineReach ?? []).map(row => `${row.cohortId}|${row.categoryId}|${row.occasion}`), 'online reach')
  for (const row of content.onlineReach ?? []) if (!cohorts.has(row.cohortId) || !categories.has(row.categoryId)) fail('Unknown online reach cohort or category')
  for (const profile of content.sector?.profiles ?? []) if (!categories.has(profile.categoryId)) fail('Unknown sector category')
  if (content.riskSetup) {
    if (!content.risk) fail('Risk setup requires risk content')
    for (const rule of content.riskSetup.scheduleRules) if (rule.regionId && !regions.has(rule.regionId)) fail('Unknown hazard rule region')
    for (const warning of content.riskSetup.operations.warnings ?? []) if (!regions.has(warning.regionId)) fail('Unknown risk warning region')
    const cyber = content.riskSetup.operations.cyber
    if (cyber && content.risk) {
      const [min, max] = content.risk.cyber.exposureMultiplierBps
      if (cyber.exposureBps < min || cyber.exposureBps > max) fail('Cyber exposure outside the content range')
      if (['channel_jam', 'web_break', 'malware', 'data_lock', 'network_incident'].some(key => !(key in cyber.impacts))) fail('Missing cyber impact')
    }
    if (content.riskSetup.settings.cyberEnabled && !cyber) fail('Enabled cyber requires impact inputs')
    for (const rule of content.riskSetup.scheduleRules) if (!content.riskSetup.operations.hazards?.[rule.hazardId]) fail('Missing hazard impact')
  }
  if (content.sectorSetup) {
    if (!content.sector) fail('Sector setup requires sector content')
    unique(content.sectorSetup.quotes.map(row => `${row.regionId}:${row.targetCategoryId}`), 'sector setup quotes')
    for (const row of content.sectorSetup.quotes) {
      if (!regions.has(row.regionId) || !content.sector?.profiles.some(profile => profile.categoryId === row.targetCategoryId)) fail('Unknown sector quote region or category')
    }
  }
  const suppliers = new Set(content.suppliers.map(supplier => supplier.id))
  for (const term of content.finance?.supplierCreditTerms ?? []) if (!suppliers.has(term.supplierId)) fail('Unknown credit supplier')
  const dms = content.operations?.dms
  if (dms) {
    if (dms.campaignTerms && !content.market?.dms) fail('Campaign terms require market.dms')
    unique(dms.expansionTerms.map(row => row.id), 'expansion terms')
    unique(dms.expansionTerms.map(row => row.regionId), 'expansion regions')
    unique(dms.exclusiveTerms.map(row => row.id), 'exclusive terms')
    unique(dms.exclusiveTerms.map(row => row.txId), 'exclusive transactions')
    unique([...(dms.campaignTerms ?? []), ...dms.exclusiveTerms].map(row => row.id), 'DMS commitment ids')
    unique([...(dms.campaignTerms ?? []), ...dms.exclusiveTerms].map(row => row.txId), 'DMS commitment transactions')
    for (const term of dms.campaignTerms ?? []) {
      if (!regions.has(term.regionId) || !skus.has(term.skuId)) fail('Unknown campaign region or SKU')
    }
    const outlets = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
    for (const term of dms.expansionTerms) {
      if (!regions.has(term.regionId)) fail('Unknown expansion region')
      for (const id of term.outletIds) {
        const outlet = outlets.get(id)
        if (!outlet || clusters.get(outlet.clusterId)?.regionId !== term.regionId) fail('Invalid expansion outlet region')
      }
    }
    for (const term of dms.exclusiveTerms) {
      if (!outlets.has(term.outletId) || !skus.has(term.skuId)) fail('Unknown exclusive outlet or SKU')
    }
  }
  const hrms = content.operations?.hrms
  if (hrms) {
    unique(hrms.staffingRules.map(row => row.role), 'staffing roles')
    unique(hrms.regionLimits.map(row => `${row.regionId}:${row.role}`), 'region limits')
    for (const row of hrms.regionLimits) if (!regions.has(row.regionId)) fail('Unknown staffing region')
    for (const region of content.regions) {
      for (const role of content.roles) {
        if (!hrms.regionLimits.some(row => row.regionId === region.id && row.role === role.role)) fail('Missing staffing region/role limit')
      }
    }
  }
  if (content.market) {
    if (content.market.dms) {
      const audiences = content.market.dms
      unique(audiences.outletSegments.map(row => row.outletId), 'DMS outlet segments')
      unique(audiences.cohortSegments.map(row => row.cohortId), 'DMS cohort segments')
      for (const row of audiences.outletSegments) if (!content.outlets.some(outlet => outlet.id === row.outletId)) fail('Unknown DMS outlet segment')
      for (const row of audiences.cohortSegments) if (!content.cohorts.some(cohort => cohort.id === row.cohortId)) fail('Unknown DMS cohort segment')
    }
    unique(content.market.categories.map(row => row.categoryId), 'market categories')
    unique(content.market.localSupply.map(row => `${row.clusterId}|${row.categoryId}`), 'local supply rows')
    for (const row of content.market.categories) if (!categories.has(row.categoryId)) fail('Unknown market category')
    for (const row of content.market.localSupply) if (!clusters.has(row.clusterId) || !categories.has(row.categoryId)) fail('Unknown local supply cluster or category')
    unique((content.market.regions ?? []).map(row => row.regionId), 'market regions')
    for (const row of content.market.regions ?? []) if (!regions.has(row.regionId)) fail('Unknown market region')
    const groups = new Set(content.skus.flatMap(sku => sku.choice ? [sku.choice.comparisonGroupId] : []))
    unique((content.market.substitutions ?? []).map(row => `${row.fromGroupId}|${row.toGroupId}`), 'market substitutions')
    for (const row of content.market.substitutions ?? []) {
      if (!groups.has(row.fromGroupId) || !groups.has(row.toGroupId) || row.fromGroupId === row.toGroupId) fail('Invalid substitution groups')
    }
  }
})

export type Content = z.infer<typeof ContentSchema>
export type Region = z.infer<typeof RegionSchema>
export type Outlet = z.infer<typeof OutletSchema>
export type Cluster = z.infer<typeof ClusterSchema>
export type Sku = z.infer<typeof SkuSchema>

// Shared by engine, server, harness and web setup: a seat needs at least one outlet that accepts the category's storage.
export const sectorOutletAccepts = (outlet: z.infer<typeof OutletSchema>, category: Pick<z.infer<typeof CategorySchema>, 'storage'>) =>
  outlet.storageCapabilities ? outlet.storageCapabilities[category.storage] : outlet.storage === category.storage

export const SEAT_UNAVAILABLE_REASON = 'Khu này chưa có điểm bán nhận hàng cần bảo quản phù hợp.'

/** Public outlet facts suffice for setup; existing signed sites are checked separately on a switch. */
export function seatAvailable(content: {
  regions: Region[], categories: z.infer<typeof CategorySchema>[], clusters: Cluster[], outlets: Outlet[],
},
  regionId: string, categoryId: string): boolean {
  const category = content.categories.find(row => row.id === categoryId)
  if (!category || !content.regions.some(row => row.id === regionId && row.open)) return false
  const clusters = new Set(content.clusters.filter(row => row.regionId === regionId).map(row => row.id))
  return content.outlets.some(row => clusters.has(row.clusterId) && sectorOutletAccepts(row, category))
}
