import { describe, expect, it } from 'vitest'
import { createRng, seedFor } from '../src/rng/index.js'

describe('seeded RNG', () => {
  it('matches mulberry32 golden values', () => {
    const values = (seed: number) => { const rng = createRng(seed); return Array.from({ length: 5 }, () => rng.nextU32()) }
    expect(values(1)).toEqual([2693262067, 11749833, 2265367787, 4213581821, 4159151403])
    expect(values(123456789)).toEqual([1107202814, 4169434471, 3372958138, 885470128, 1301683845])
  })
  it('repeats sequences and isolates streams', () => {
    const sequence = (seed: number) => { const rng = createRng(seed); return Array.from({ length: 5 }, () => rng.nextU32()) }
    expect(sequence(17)).toEqual(sequence(17))
    expect(seedFor(17, 'market', 2)).not.toBe(seedFor(17, 'npc', 2))
  })
  it('distributes nextInt(6) evenly and rejects invalid bounds', () => {
    const rng = createRng(1), counts = Array(6).fill(0)
    for (let i = 0; i < 60000; i++) counts[rng.nextInt(6)]++
    for (const count of counts) expect(count).toBeGreaterThanOrEqual(9500)
    for (const count of counts) expect(count).toBeLessThanOrEqual(10500)
    expect(() => rng.nextInt(0)).toThrow()
  })
})
