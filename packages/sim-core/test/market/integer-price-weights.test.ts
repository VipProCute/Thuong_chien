import { describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { fixtureContentMini, fixtureInventoryCase } from '@tc/contracts'
import { resolveWeek } from '../../src/index.ts'
import { integerPriceWeights, priceWeights, WEIGHT_SCALE } from '../../src/market/allocation.ts'

const label = 'ERROR integer-price-weights seed=1 week=1'

describe('integer price weights', () => {
  it(`${label}: hand-checked reference, powers, square root and normalized points`, () => {
    expect(integerPriceWeights([100, 200, 50], [100, 100, 100], 10_000, true)).toEqual([1_000_000, 500_000, 2_000_000])
    expect(integerPriceWeights([100, 200, 50], [100, 100, 100], 20_000, true)).toEqual([1_000_000, 250_000, 4_000_000])
    expect(integerPriceWeights([25, 100, 400], [100, 100, 100], 5000, true)).toEqual([2_000_000, 1_000_000, 500_000])
    expect(integerPriceWeights([100, 200, 50], [100, 100, 100], 10_000)).toEqual([500_000, 250_000, 1_000_000])
    expect(integerPriceWeights([110, 220], [100, 200], 25_000)).toEqual([WEIGHT_SCALE, WEIGHT_SCALE])
    expect(integerPriceWeights([], [], 25_000)).toEqual([])
  })

  it(`${label}: safe bounds, zero price, floor and cap`, () => {
    expect(integerPriceWeights([0, Number.MAX_SAFE_INTEGER, 100], [Number.MAX_SAFE_INTEGER, 1, 100], 100_000, true))
      .toEqual([1_000_000_000, 1, WEIGHT_SCALE])
    expect(integerPriceWeights([0], [100], 10_000, true)).toEqual(integerPriceWeights([1], [100], 10_000, true))
    expect(integerPriceWeights([1, Number.MAX_SAFE_INTEGER], [Number.MAX_SAFE_INTEGER, 1], Number.MAX_SAFE_INTEGER))
      .toEqual([WEIGHT_SCALE, 1])
    for (const bad of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => integerPriceWeights([bad], [100], 10_000)).toThrow()
      expect(() => integerPriceWeights([100], [bad], 10_000)).toThrow()
      expect(() => integerPriceWeights([100], [100], bad)).toThrow()
    }
    expect(() => integerPriceWeights([100], [0], 10_000)).toThrow('positive')
    expect(() => integerPriceWeights([100], [], 10_000)).toThrow('length')
  })

  it(`${label}: cold/warm sweep matches legacy >=99.9%, monotone and positive`, async () => {
    vi.resetModules()
    const { integerPriceWeights } = await import('../../src/market/allocation.ts')
    const content = loadContent('an-phu-m1')
    const betas = new Set([1, 10_000, 25_000, 100_000, 200_000,
      ...content.cohorts.flatMap(row => [row.priceSensitivityBps, ...Object.values(row.priceSensitivityByCategoryBps ?? {})]),
      ...(content.market?.categories.map(row => row.supplierBetaBps) ?? [])])
    for (let beta = 2500; beta <= 200_000; beta += 2500) betas.add(beta)
    let mismatches = 0, cases = 0, maxDifference = 0
    const prices = Array.from({ length: 151 }, (_, i) => 5000 + i * 100)
    for (const beta of betas) for (const anchored of [false, true]) for (const competitor of [5000, 10_000, 20_000]) {
      let previous = Infinity
      for (const price of prices) {
        const actual = integerPriceWeights([price, competitor], [10_000, 10_000], beta, anchored)
        expect(integerPriceWeights([price, competitor], [10_000, 10_000], beta, anchored), label).toEqual(actual)
        const legacy = priceWeights([price, competitor], [10_000, 10_000], beta / 10_000, anchored)
        if (actual[0] > previous || actual.some(weight => !Number.isSafeInteger(weight) || weight < 1)) throw new Error(label)
        previous = actual[0]
        for (let i = 0; i < actual.length; i++) {
          const difference = Math.abs(actual[i] - legacy[i])
          maxDifference = Math.max(maxDifference, difference)
          mismatches += Number(difference !== 0)
          cases++
        }
      }
    }
    process.stdout.write(`Integer price sweep: mismatches=${mismatches}/${cases}, maxDifference=${maxDifference}\n`)
    expect(maxDifference, label).toBeLessThanOrEqual(1)
    expect(mismatches / cases, label).toBeLessThanOrEqual(0.001)
  })

  it(`${label}: both caches clear past 50,000 entries without changing results`, async () => {
    vi.resetModules()
    const { integerPriceWeights } = await import('../../src/market/allocation.ts')
    const clear = vi.spyOn(Map.prototype, 'clear')
    const clearedCaches = clear.mock.contexts as Map<string, unknown>[]
    try {
      const prices = Array.from({ length: 50_001 }, (_, i) => 100_000 + i)
      const sweep = () => prices.map(price => integerPriceWeights([price], [100_000], 10_000, true))
      const cold = sweep()
      expect(clear, label).toHaveBeenCalledTimes(2)
      expect(new Set(clear.mock.contexts).size, label).toBe(2)
      for (const cache of clearedCaches) expect(cache.size, label).toBe(0)
      expect(sweep(), label).toEqual(cold)
      expect(clear, label).toHaveBeenCalledTimes(4)
      for (const cache of clearedCaches) expect(cache.size, label).toBe(0)
      expect(integerPriceWeights([100_001], [100_000], 10_000, true), label).toEqual(cold[1])
      expect(integerPriceWeights([100_001], [100_000], 10_000, true), label).toEqual(cold[1])
      for (const cache of clearedCaches) expect(cache.size, label).toBe(1)
    } finally { clear.mockRestore() }
  })

  it(`${label}: absent config replays float, integer round uses no libm`, () => {
    const { state, config } = fixtureInventoryCase
    for (const marketModel of ['logit-v1', 'logit-v2']) {
      const legacy = { ...config, marketModel }
      expect(resolveWeek(state, [], legacy, fixtureContentMini))
        .toEqual(resolveWeek(state, [], { ...legacy, priceMath: 'float' }, fixtureContentMini))
      const log = vi.spyOn(Math, 'log').mockImplementation(() => { throw new Error(label) })
      const exp = vi.spyOn(Math, 'exp').mockImplementation(() => { throw new Error(label) })
      const pow = vi.spyOn(Math, 'pow').mockImplementation(() => { throw new Error(label) })
      try {
        const result = resolveWeek(state, [], { ...legacy, priceMath: 'integer' }, fixtureContentMini)
        expect(result.state.round).toBe(1)
        expect(log).not.toHaveBeenCalled()
        expect(exp).not.toHaveBeenCalled()
        expect(pow).not.toHaveBeenCalled()
      } finally { vi.restoreAllMocks() }
    }
  })
})
