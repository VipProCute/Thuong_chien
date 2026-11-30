import { describe, expect, it } from 'vitest'
import { ContentSchema } from '@tc/contracts'
import { anPhuM1, contentVersions, loadContent, publicContent } from '../src/index.ts'

describe('An Phú M1 scenario content', () => {
  it('passes ContentSchema validation', () => {
    const parsed = ContentSchema.parse(anPhuM1)
    expect(parsed.contentVersion).toBe('an-phu-m1')
  })

  it('omits cohort data, including every cohort-only numeric value', () => {
    const publicData = publicContent(loadContent('an-phu-m1'))
    const serialized = JSON.stringify(publicData)
    const cohortNumbers = anPhuM1.cohorts.flatMap(cohort => [
      cohort.count,
      cohort.priceSensitivityBps,
      ...Object.values(cohort.weeklyEnvelopeVnd),
      ...Object.values(cohort.weeklyDemandUnits),
    ])
    expect(publicData).not.toHaveProperty('cohorts')
    const collectNumbers = (value: unknown): number[] => {
      if (typeof value === 'number') return [value]
      if (Array.isArray(value)) return value.flatMap(collectNumbers)
      if (value && typeof value === 'object') return Object.values(value).flatMap(collectNumbers)
      return []
    }
    const publicNumbers = new Set(collectNumbers(publicData))
    for (const value of new Set(cohortNumbers.filter(number => !publicNumbers.has(number)))) {
      expect(serialized).not.toMatch(new RegExp(`(?<![0-9])${value}(?![0-9])`))
    }
  })

  it('hides event rules while keeping public seasons and calendar', () => {
    const full = loadContent('an-phu-m1')
    const projected = publicContent(full)
    expect(full.eventRules).toBeDefined()
    expect(projected).not.toHaveProperty('eventRules')
    expect(projected.seasons).toEqual(full.seasons)
    expect(projected.scenarioStarts).toEqual(full.scenarioStarts)
    expect(projected.modifierClampBps).toEqual(full.modifierClampBps)
  })

  it('publishes complete, balanced region and category profiles', () => {
    for (const region of anPhuM1.regions) {
      const profile = region.publicProfile!
      expect(profile.customerGroups.reduce((sum, group) => sum + group.shareBps, 0)).toBe(10_000)
      for (const score of Object.values(profile.traits)) expect(score).toBeGreaterThanOrEqual(0)
      for (const score of Object.values(profile.traits)) expect(score).toBeLessThanOrEqual(100)
    }
    for (const category of anPhuM1.categories) {
      expect(Object.keys(category.publicProfile!.regionFit).sort()).toEqual(anPhuM1.regions.map(region => region.id).sort())
    }
  })

  it('provides loadContent and contentVersions export', () => {
    expect(contentVersions).toContain('an-phu-m1')
    expect(loadContent('an-phu-m1')).toBeDefined()
    expect(() => loadContent('unknown_version')).toThrow(/Unknown content version/)
  })

  it('has unique slug IDs across all entities', () => {
    const slugRegex = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
    const allIds: string[] = [
      anPhuM1.map.id,
      ...anPhuM1.regions.map(r => r.id),
      ...anPhuM1.clusters.map(c => c.id),
      ...anPhuM1.outlets.map(o => o.id),
      ...anPhuM1.categories.map(cat => cat.id),
      ...anPhuM1.skus.map(s => s.id),
      ...anPhuM1.suppliers.map(s => s.id),
      ...anPhuM1.cohorts.map(c => c.id),
    ]

    for (const id of allIds) {
      expect(id).toMatch(slugRegex)
    }

    const uniqueIds = new Set(allIds)
    expect(uniqueIds.size).toBe(allIds.length)
  })

  it('ensures every open region has >= startingOutletCount outlets', () => {
    const openRegions = anPhuM1.regions.filter(r => r.open)
    expect(openRegions.length).toBeGreaterThanOrEqual(2)

    for (const region of openRegions) {
      const clusterIds = new Set(anPhuM1.clusters.filter(c => c.regionId === region.id).map(c => c.id))
      const count = anPhuM1.outlets.filter(o => clusterIds.has(o.clusterId)).length
      expect(count).toBeGreaterThanOrEqual(anPhuM1.startingOutletCount)
    }
  })

  it('ensures wholesale price is strictly less than shelf price for every SKU', () => {
    for (const sku of anPhuM1.skus) {
      expect(sku.wholesalePriceVnd).toBeLessThan(sku.shelfPriceVnd)
    }
  })

  it('ensures weekly demand × reference price is within the cohort envelope', () => {
    // Reference price per standard unit for each category (GDD §4.13)
    const referencePriceVnd: Record<string, number> = {
      C01: 5_000,
      C07: 12_000,
      C06: 7_500,
      C16: 2_000,
    }

    for (const cohort of anPhuM1.cohorts) {
      for (const category of anPhuM1.categories) {
        const demand = cohort.weeklyDemandUnits[category.id]
        const envelope = cohort.weeklyEnvelopeVnd[category.id]
        const refPrice = referencePriceVnd[category.id]
        expect(demand).toBeDefined()
        expect(envelope).toBeDefined()
        expect(refPrice).toBeDefined()
        expect(demand * refPrice).toBeLessThanOrEqual(envelope)
      }
    }
  })

  it('satisfies layout requirements: 12 GT outlets total, 3 in factory gate cluster', () => {
    const openRegionClusterIds = new Set(
      anPhuM1.clusters
        .filter(c => anPhuM1.regions.find(r => r.id === c.regionId)?.open)
        .map(c => c.id)
    )
    const openOutlets = anPhuM1.outlets.filter(o => openRegionClusterIds.has(o.clusterId))
    expect(openOutlets.length).toBe(12)

    const factoryGateOutlets = anPhuM1.outlets.filter(o => o.clusterId === 'ind_factory_gate')
    expect(factoryGateOutlets.length).toBe(3)
  })
  it('lets a sensible player profit: credit ceiling, opening stock, delivery capacity (T32)', () => {
    const payroll = anPhuM1.roles.reduce((sum, r) => sum + r.baseWeeklyWageVnd * anPhuM1.startingWorkforce[r.role], 0)
    for (const region of anPhuM1.regions.filter(r => r.open)) {
      const clusterIds = new Set(anPhuM1.clusters.filter(c => c.regionId === region.id).map(c => c.id))
      const outlets = anPhuM1.outlets.filter(o => clusterIds.has(o.clusterId))
      const weeklySellIn = outlets.reduce((sum, o) => sum + (o.creditLimitVnd * 7) / o.receivableDays, 0)
      expect(weeklySellIn).toBeGreaterThanOrEqual(3 * payroll + region.weeklyRentVnd)
    }
    expect(anPhuM1.startingInventory.map(l => l.skuId).sort()).toEqual(anPhuM1.skus.map(s => s.id).sort())
    const used = anPhuM1.startingInventory.reduce((sum, l) => sum + l.qty * anPhuM1.skus.find(s => s.id === l.skuId)!.pack.capacityUnits, 0)
    const warehouse = anPhuM1.roles.find(r => r.role === 'warehouse')!
    expect(used).toBeLessThanOrEqual(anPhuM1.startingWarehouseCapacityUnits)
    expect(used).toBeLessThanOrEqual(warehouse.dailyCapacity * anPhuM1.startingWorkforce.warehouse * 7)
  })
})
