import { ContentSchema, type Content } from '@tc/contracts'

export const sectorSetupToMeasure: Record<string, 'to measure'> = {
  sectorInitialRecognitionAndNeutralRegionalFit: 'to measure',
  sectorPerReturnRecognitionRetention: 'to measure',
  sectorReusedStorageAndRefitPreview: 'to measure',
  sectorOpeningBasketAndStaticOperatingPreview: 'to measure',
  sectorUnestimatedPayback: 'to measure',
}

export function createBetaSectorSetup(content: Content): NonNullable<Content['sectorSetup']> {
  const regions = [...content.regions].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const categories = [...content.categories].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const categoryOf = new Map(content.skus.map(sku => [sku.id, sku.categoryId]))
  const quotes = regions.flatMap(region => {
    const wages = content.roles.reduce((sum, role) => sum + content.startingWorkforce[role.role]
      * (region.baseWeeklyWageVndByRole?.[role.role] ?? role.baseWeeklyWageVnd), 0)
    return categories.map(category => ({
      regionId: region.id, targetCategoryId: category.id,
      regionalFitBps: 10000, returnRetentionBps: 9900, paybackWeeks: null,
      refitVnd: 0, storageVnd: 0,
      openingStockVnd: content.startingInventory.filter(lot => categoryOf.get(lot.skuId) === category.id)
        .reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd, 0),
      twoWeekOperatingVnd: 2 * (region.weeklyRentVnd + wages),
    }))
  })
  return ContentSchema.shape.sectorSetup.unwrap().parse({ initialRecognitionBps: 10000, quotes })
}
