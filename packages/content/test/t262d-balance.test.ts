import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { anPhuBeta as beta, publicContent } from '../src/index.ts'

const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8').split('## Beta: T262d')[1] ?? ''

// Exact exceptions, not a blanket permission for future margins outside research's 5–25%.
const exceptionRatios: Record<string, number[]> = {
  C01: [.672, .7, .728], C02: [.696, .725, .754],
  'C03-01': [.48, .5, .52], 'C03-02': [.72, .75, .78], 'C03-03': [.72, .75, .78],
  C05: [.672, .7, .728], C06: [.672, .7, .728],
  'C07-01': [.6, .625, .65], 'C07-02': [.576, .6, .624], 'C07-03': [.6, .625, .65],
  C08: [.72, .75, .78], C11: [.72, .76, .8], C12: [.735, .775, .815],
  C13: [.72, .76, .8], C15: [.72, .76, .8], C17: [.72, .76, .8],
  'C18-01': [.345, .385, .425], 'C18-02': [.72, .76, .8], 'C18-03': [.72, .76, .8],
  C19: [.55, .59, .63], C20: [.72, .76, .8],
}

describe('T262d content-only balance invariants', () => {
  it('ERROR T262d: bounds every supplier spread or pins its documented exception', () => {
    let count = 0
    const used = new Set<string>()
    for (const sku of beta.skus) {
      const offers = beta.suppliers.flatMap(supplier => supplier.offers.filter(offer => offer.skuId === sku.id))
        .sort((a, b) => a.unitCostVnd - b.unitCostVnd)
      expect(offers, `ERROR T262d profiles ${sku.id}`).toHaveLength(3)
      const key = exceptionRatios[sku.id] ? sku.id : sku.categoryId
      for (const [index, offer] of offers.entries()) {
        count++
        expect(Number.isSafeInteger(offer.unitCostVnd), `ERROR T262d integer ${sku.id}`).toBe(true)
        const ratio = offer.unitCostVnd / sku.wholesalePriceVnd
        if (ratio >= .75 && ratio <= .95) continue
        used.add(key)
        expect(exceptionRatios[key]?.[index], `ERROR T262d spread exception ${sku.id}/${index}`).toBe(ratio)
        expect(rationale.includes(`\`${key}\``), `ERROR T262d exception provenance ${key}`).toBe(true)
      }
    }
    expect(count).toBe(180)
    expect([...used].sort()).toEqual(Object.keys(exceptionRatios).sort())
  })

  it('ERROR T262d: derives changed frequencies before cohort rounding and keeps public fit consistent', () => {
    const residential: Record<string, number> = {
      drinking_water: 16, canned_fish: 1.17, canned_meat: .52, canned_beans: 1.04,
      everyday_biscuit: 3.5, candy: 1.75, biscuit_gift: 49 / 120,
      dishwashing: 6.175, floor_cleaning: 1.3, kitchen_cleaning: 1.3,
      diaper_s: .9, diaper_l: 1.386, baby_wipes: 3,
      toilet_paper: 1.65, facial_tissue: 39.6, kitchen_paper: 11,
    }
    for (const cohort of beta.cohorts.filter(row => row.regionId === 'residential')) {
      for (const [group, units] of Object.entries(residential)) {
        expect(cohort.weeklyDemandByGroupMilliUnits![group], `ERROR T262d frequency ${cohort.id}/${group}`)
          .toBe(Math.round(units * cohort.count * 1000))
      }
    }
    const shown = publicContent(beta)
    expect(shown.regions).toEqual(beta.regions)
    expect(shown.suppliers).toEqual(beta.suppliers)
    for (const category of shown.categories) {
      const baseline = beta.cohorts.find(row => row.regionId === 'residential')!.weeklyDemandUnits[category.id]!
      for (const region of beta.regions) {
        const demand = beta.cohorts.find(row => row.regionId === region.id)!.weeklyDemandUnits[category.id]!
        const ratio = demand / Math.max(1, baseline)
        expect(category.publicProfile!.regionFit[region.id], `ERROR T262d public fit ${region.id}/${category.id}`)
          .toBe(ratio >= 1.1 ? 'HIGH' : ratio <= .85 ? 'LOW' : 'MID')
      }
    }
  })

  it('ERROR T262d: retains exact C17 5:4:2 opening mix after the frequency denominator changes', () => {
    const costs = [33840n, 21600n, 28800n]
    const weights = [5n, 4n, 2n]
    const total = costs.reduce((sum, cost, index) => sum + cost * weights[index]!, 0n)
    expect(beta.startingInventory.filter(lot => lot.skuId.startsWith('C17-')).map(lot => lot.qty))
      .toEqual(weights.map(weight => Number(17_280_000n * weight / total)))
  })

  it('ERROR T262d: keeps every supported seat opening asset quote inside whole-pack tolerance', () => {
    let seats = 0
    for (const region of beta.regions) {
      const clusterIds = new Set(beta.clusters.filter(cluster => cluster.regionId === region.id).map(cluster => cluster.id))
      for (const category of beta.categories) {
        if (!beta.outlets.some(outlet => clusterIds.has(outlet.clusterId)
          && (outlet.storageCapabilities ?? { [outlet.storage]: true })[category.storage])) continue
        seats++
        const lots = beta.startingInventory.filter(lot => lot.skuId.startsWith(`${category.id}-`))
        const value = lots.reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd, 0)
        const remainderBound = lots.reduce((sum, lot) => sum + lot.unitCostVnd, 0)
        const quote = beta.sectorSetup!.quotes.find(row => row.regionId === region.id && row.targetCategoryId === category.id)!
        expect(quote.openingStockVnd, `ERROR T262d quote ${region.id}/${category.id}`).toBe(value)
        expect(value, `ERROR T262d target ${region.id}/${category.id}`).toBeLessThanOrEqual(17_280_000)
        expect(17_280_000 - value, `ERROR T262d remainder ${region.id}/${category.id}`).toBeLessThan(remainderBound)
        expect(lots.reduce((sum, lot) => sum + lot.qty * beta.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits, 0),
          `ERROR T262d capacity ${region.id}/${category.id}`).toBeLessThanOrEqual(6000)
      }
    }
    expect(seats).toBe(97)
  })
})
