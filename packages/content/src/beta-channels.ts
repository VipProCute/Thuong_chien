import { ContentSchema, type Content, type PublicChannelContent } from '@tc/contracts'

const regionSeeds = [
  { regionId: 'industrial', name: 'Cửa hàng Cổng Xưởng', weeklyRentVnd: 1_800_000, reachBps: 600 },
  { regionId: 'residential', name: 'Cửa hàng Phố Nhà', weeklyRentVnd: 1_500_000, reachBps: 1200 },
  { regionId: 'central_market', name: 'Cửa hàng Chợ Giữa', weeklyRentVnd: 4_000_000, reachBps: 900 },
  { regionId: 'new_urban', name: 'Cửa hàng Phố Mới', weeklyRentVnd: 3_000_000, reachBps: 1600 },
  { regionId: 'suburban', name: 'Cửa hàng Vườn Ven', weeklyRentVnd: 1_000_000, reachBps: 400 },
] as const

// V01 §6 / V02 §6 rank physical catalogue packs, not unlike consumption quanta (C07 is one meal each).
const largestPhysicalPack: Record<string, string> = {
  C01: 'C01-03', C02: 'C02-01', C05: 'C05-03', C07: 'C07-03', C08: 'C08-01',
  C09: 'C09-03', C10: 'C10-03', C11: 'C11-03', C12: 'C12-03', C13: 'C13-03',
}
const disabledCategories = new Set(['C04', 'C06', 'C14', 'C15'])
// T347 game assumptions, to measure; rationale and old → new values in decisions.md.
const fulfilment = {
  packingPerOrderVnd: 2_000, sellerShippingPerOrderVnd: 10_000, returnHandlingPerOrderVnd: 5_000,
  returnRateBps: 200, returnDelayDays: 7, newCustomerMarketingPerOrderVnd: 2_000, deliveryDays: 2,
}

// Join the actual Beta catalogue instead of inventing another owner's map, SKU or cohort IDs.
export function createBetaChannels(content: Content): Required<Pick<Content, 'channels' | 'onlineReach'>> {
  const channels: PublicChannelContent = {
    openingRules: {
      gt: { startAvailable: true, receivableDays: 7 },
      ownedStore: { requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true },
    },
    retailSites: regionSeeds.flatMap(seed => {
      const clusters = content.clusters.filter(row => row.regionId === seed.regionId)
        .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      if (!clusters.length) throw new Error(`Beta channel site needs a positioned cluster or outlet in ${seed.regionId}`)
      return clusters.map((cluster, index) => {
        const outlet = content.outlets.filter(row => row.clusterId === cluster.id)
          .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)[0]
        const origin = cluster.position ?? outlet?.position
        if (!origin) throw new Error(`Beta channel site needs a positioned cluster or outlet in ${cluster.id}`)
        const position = { ...origin }
        // T361: co-located GT offers merge into one choice point, so keep the store distinct.
        while (content.outlets.some(row => row.position.x === position.x && row.position.y === position.y)) {
          position.x = position.x < content.map.width ? position.x + 1 : 0
          if (position.x === 0) position.y = position.y < content.map.height ? position.y + 1 : 0
          if (position.x === origin.x && position.y === origin.y) throw new Error(`No free Beta retail site position in ${cluster.id}`)
        }
        return {
          id: `site_${index === 0 ? seed.regionId : cluster.id}`, name: index === 0 ? seed.name : `Cửa hàng ${cluster.name}`,
          regionId: seed.regionId, clusterId: cluster.id,
          position, shelfCapacityPacks: 6000, dailyServiceCapacityPacks: 1500,
          permittedHandling: ['ambient', 'chilled', 'frozen', 'fresh'],
          openingCostVnd: 20_000_000, weeklyRentVnd: seed.weeklyRentVnd,
          // T369 game assumption, to measure: one paid operator, not a two-shift store.
          weeklyFixedCashCostVnd: seed.weeklyRentVnd + 200_000, buildDays: 7, staffRequired: 1,
        }
      })
    }),
    onlineChannels: [
      { kind: 'MARKETPLACE', requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0,
        weeklyFixedVnd: 200_000, platformFeeBps: 1800, settlementDays: 7, createsWebExposure: false,
        fulfilment: { ...fulfilment } },
      { kind: 'D2C', requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 20_000_000, buildDays: 7,
        weeklyFixedVnd: 2_000_000, paymentFeeBps: 200, prepaidSettlementDays: 2,
        cod: { refusalBps: 500, settlementDaysAfterDelivery: 3 }, createsWebExposure: true,
        fulfilment: { ...fulfilment, sellerShippingPerOrderVnd: 16_000, newCustomerMarketingPerOrderVnd: 12_000 } },
    ],
    onlineSkuEligibility: content.skus.map(sku => {
      const category = content.categories.find(row => row.id === sku.categoryId)
      if (!category) throw new Error(`Unknown Beta channel SKU category ${sku.categoryId}`)
      const largest = Math.max(...content.skus.filter(row => row.categoryId === sku.categoryId).map(row => row.pack.standardUnits))
      const physicalWinner = largestPhysicalPack[sku.categoryId]
      const packClass = (physicalWinner ? sku.id === physicalWinner : sku.pack.standardUnits === largest) ? 'LARGE' : 'STANDARD'
      return {
        skuId: sku.id, categoryId: sku.categoryId, handling: category.storage, packClass,
        onlineAllowed: category.storage === 'ambient' && !disabledCategories.has(category.id)
          && (!physicalWinner || packClass === 'LARGE'),
      }
    }),
  }
  const onlineReach = content.cohorts.flatMap(cohort => {
    const seed = regionSeeds.find(row => row.regionId === cohort.regionId)
    if (!seed) throw new Error(`Unknown Beta online reach region ${cohort.regionId}`)
    return content.categories.flatMap(category => [
      { cohortId: cohort.id, categoryId: category.id, occasion: 'PLANNED' as const,
        reachBps: channels.onlineSkuEligibility.some(row => row.categoryId === category.id && row.onlineAllowed) ? seed.reachBps : 0 },
      { cohortId: cohort.id, categoryId: category.id, occasion: 'IMMEDIATE_USE' as const, reachBps: 0 },
    ])
  })
  const parsed = ContentSchema.parse({ ...content, channels, onlineReach })
  return { channels: parsed.channels!, onlineReach: parsed.onlineReach! }
}
