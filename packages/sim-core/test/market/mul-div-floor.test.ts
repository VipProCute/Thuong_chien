import { describe, expect, it } from 'vitest'
import { mulDivFloor as checked } from '@tc/contracts'
import { mulDivFloor } from '../../src/market/allocation.ts'

describe('allocation mulDivFloor fast path', () => {
  it('matches the contracts implementation, including large and invalid inputs', () => {
    const cases: [number, number, number][] = [[0, 5, 3], [7, 3, 2], [10_000, 10_000, 10_000], [999_999, 1_000_000, 7], [2 ** 33, 2 ** 20, 3], [Number.MAX_SAFE_INTEGER, 2, 3]]
    for (const [a, b, c] of cases) expect(mulDivFloor(a, b, c)).toBe(checked(a, b, c))
    for (const bad of [[-1, 1, 1], [1, 1, 0], [1.5, 1, 1], [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 1]] as [number, number, number][]) {
      expect(() => mulDivFloor(...bad)).toThrow()
    }
  })
})
