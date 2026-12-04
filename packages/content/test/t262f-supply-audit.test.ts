import { describe, expect, it } from 'vitest'
import { anPhuBeta as beta } from '../src/index.ts'

// Content arithmetic only: these checks do not identify a resolved match's binding constraint.
describe('T262f C19 supply audit', () => {
  it('ERROR T262f seed=1 week=0: central C19 is offered at index 58 with all 12 outlets compatible', () => {
    const seats = beta.regions.filter(region => region.open).flatMap(region => beta.categories.map(category => `${region.id}-${category.id}`))
    expect(seats.indexOf('central_market-C19')).toBe(58)
    const clusters = beta.clusters.filter(cluster => cluster.regionId === 'central_market').map(cluster => cluster.id)
    const outlets = beta.outlets.filter(outlet => clusters.includes(outlet.clusterId))
    expect(outlets).toHaveLength(12)
    expect(beta.categories.find(category => category.id === 'C19')!.storage).toBe('ambient')
    expect(outlets.every(outlet => outlet.storageCapabilities?.ambient)).toBe(true)
    expect(outlets.every(outlet => outlet.shelfCapacityPacks === 12_000 && outlet.creditLimitVnd === 320_000_000)).toBe(true)
  })

  it('ERROR T262f seed=1 week=0: distinguishes nominal pack opportunity from cheap local capacity', () => {
    const cohorts = beta.cohorts.filter(cohort => cohort.regionId === 'central_market')
    const skus = beta.skus.filter(sku => sku.categoryId === 'C19')
    const weeklyPacks = skus.map(sku => cohorts.reduce((sum, cohort) => sum
      + cohort.weeklyDemandByGroupMilliUnits![sku.choice!.comparisonGroupId] / 1000 / sku.pack.standardUnits, 0))
    weeklyPacks.forEach((packs, index) => expect(packs).toBeCloseTo([304, 319.2, 760][index]!, 8))
    expect(cohorts.every(cohort => cohort.weeklyEnvelopeVnd.C19 === 16_000)).toBe(true)
    const local = beta.market!.localSupply.filter(row => row.categoryId === 'C19' && cohorts.some(cohort => cohort.clusterId === row.clusterId))
    expect(local).toEqual([
      { clusterId: 'ct_market_gate', categoryId: 'C19', priceBps: 8000, dailyPacksPerSku: 21 },
      { clusterId: 'ct_old_street', categoryId: 'C19', priceBps: 8000, dailyPacksPerSku: 7 },
    ])
    expect(skus.map(sku => sku.pack.capacityUnits)).toEqual([12, 18, 2])
    expect(weeklyPacks.reduce((sum, packs, index) => sum + packs * skus[index]!.pack.capacityUnits, 0)).toBeCloseTo(10_913.6, 8)
  })

  it('ERROR T262f seed=1 week=0: opening cash and space can fund every supplier MOQ in isolation', () => {
    const opening = beta.startingInventory.filter(lot => lot.skuId.startsWith('C19-'))
    expect(opening.map(lot => lot.qty)).toEqual([56, 59, 142])
    expect(opening.reduce((sum, lot) => sum + lot.qty * beta.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits, 0)).toBe(2018)
    const offers = beta.suppliers.flatMap(supplier => supplier.offers).filter(offer => offer.skuId.startsWith('C19-'))
    expect(offers).toHaveLength(9)
    expect(Math.max(...offers.map(offer => offer.moq * offer.unitCostVnd))).toBe(1_425_600)
    expect(beta.startingCashVnd).toBe(500_000_000)
    expect(beta.startingWarehouseCapacityUnits).toBe(24_000)
  })
})
