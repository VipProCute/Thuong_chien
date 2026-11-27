import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, IdSchema, OutletIdSchema, RegionIdSchema, RoleSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { MoneyVndSchema, QtySchema } from './money.ts'

export const ContentVersionSchema = z.string().min(1).max(80).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
export const StorageSchema = z.enum(['ambient', 'chilled'])
export const PointSchema = z.strictObject({ x: z.number().int().min(0).max(100_000), y: z.number().int().min(0).max(100_000) })
export const RegionSchema = z.strictObject({
  id: RegionIdSchema, name: z.string().min(1).max(120), open: z.boolean(),
  households: QtySchema, outletCount: QtySchema, weeklyRentVnd: MoneyVndSchema,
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
})
export const RoleContentSchema = z.strictObject({
  role: RoleSchema, baseWeeklyWageVnd: MoneyVndSchema, dailyCapacity: QtySchema.positive(),
})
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
}).superRefine((content, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  const unique = (ids: string[], label: string) => {
    if (new Set(ids).size !== ids.length) fail(`Duplicate ${label}`)
  }
  for (const key of ['regions', 'clusters', 'outlets', 'categories', 'skus', 'suppliers', 'cohorts'] as const) {
    unique(content[key].map(value => value.id), key)
  }
  unique(content.roles.map(value => value.role), 'roles')
  const regions = new Map(content.regions.map(value => [value.id, value]))
  const clusters = new Map(content.clusters.map(value => [value.id, value]))
  const categories = new Set(content.categories.map(value => value.id))
  const skus = new Set(content.skus.map(value => value.id))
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
  for (const sku of content.skus) if (!categories.has(sku.categoryId)) fail('Unknown SKU category')
  for (const supplier of content.suppliers) {
    unique(supplier.offers.map(offer => offer.skuId), 'supplier offers')
    for (const offer of supplier.offers) if (!skus.has(offer.skuId)) fail('Unknown supplier SKU')
  }
  for (const cohort of content.cohorts) {
    if (!regions.has(cohort.regionId) || clusters.get(cohort.clusterId)?.regionId !== cohort.regionId) fail('Invalid cohort catchment')
    for (const field of ['weeklyEnvelopeVnd', 'weeklyDemandUnits'] as const) {
      const keys = Object.keys(cohort[field])
      if (keys.length !== categories.size || keys.some(key => !categories.has(key))) fail(`Incomplete cohort ${field}`)
    }
  }
  for (const lot of content.startingInventory) if (!skus.has(lot.skuId)) fail('Unknown opening inventory SKU')
})

export type Content = z.infer<typeof ContentSchema>
export type Region = z.infer<typeof RegionSchema>
export type Outlet = z.infer<typeof OutletSchema>
export type Cluster = z.infer<typeof ClusterSchema>
export type Sku = z.infer<typeof SkuSchema>
