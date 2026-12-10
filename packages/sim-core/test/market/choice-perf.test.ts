import { expect, it, vi } from 'vitest'
import { chooseDay, choiceNeeds } from '../../src/market/models/choice.ts'
import type { MarketCarry } from '../../src/market/types.ts'
import { lcg, scenario, shelf } from './fixtures.ts'

it('ERROR choice-work seed=7 week=1: catalogue scans and offer normalization stay bounded across cohorts', () => {
  const skuCount = 16
  for (const cohortCount of [2, 24]) {
    const content = scenario(100)
    const baseSku = content.skus[0]!, baseCohort = content.cohorts[0]!
    content.skus = Array.from({ length: skuCount }, (_, index) => ({
      ...baseSku, id: `sku_${index}`, pack: { ...baseSku.pack, standardUnits: 1 },
      choice: { comparisonGroupId: 'meal', brandId: `brand_${index % 4}`, mixWeight: 1, qualityBps: 0 },
    }))
    content.cohorts = Array.from({ length: cohortCount }, (_, index) => ({
      ...structuredClone(baseCohort), id: `cohort_${index}`, weeklyDemandByGroupMilliUnits: { meal: 700_000 },
    }))
    const shelves = content.skus.map(sku => shelf({ skuId: sku.id, qty: 100_000 }))
    const before = JSON.stringify({ content, shelves })
    let groupReads = 0
    for (const sku of content.skus) {
      Object.defineProperty(sku.choice!, 'comparisonGroupId', {
        enumerable: true, get: () => { groupReads++; return 'meal' },
      })
    }
    const scans = vi.spyOn(content.skus, 'filter')
    try {
      const rng = lcg(7)
      let carry: MarketCarry = {}, sold = 0
      for (let day = 1; day <= 7; day++) {
        const input = { day, content, shelves, carry, rng, priceMath: 'integer' as const }
        const needs = choiceNeeds(input).needs
        expect(needs).toHaveLength(cohortCount)
        expect(needs.every(row => row.units === 100)).toBe(true)
        const result = chooseDay({ ...input, needs })
        carry = result.carry
        sold += result.sales.reduce((total, row) => total + row.qty, 0)
      }
      expect(sold).toBe(700 * cohortCount)
      expect(scans.mock.calls.length).toBe(14 * content.categories.length)
      expect(groupReads).toBeLessThanOrEqual(7 * (2 * skuCount ** 2 + 20 * cohortCount * skuCount))
      expect(groupReads).toBeGreaterThan(7 * cohortCount * skuCount)
      scans.mockRestore()
      expect(JSON.stringify({ content, shelves })).toBe(before)
    } finally {
      scans.mockRestore()
    }
  }
})
