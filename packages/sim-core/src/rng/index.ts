import type { Rng } from '@tc/contracts'

export function createRng(seed: number): Rng {
  let state = seed >>> 0
  function nextU32(): number {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return (value ^ (value >>> 14)) >>> 0
  }
  return {
    nextU32,
    nextInt(maxExclusive) {
      if (!Number.isSafeInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x100000000) throw new RangeError('Invalid RNG bound')
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive
      let value: number
      do value = nextU32(); while (value >= limit)
      return value % maxExclusive
    },
  }
}

export function seedFor(matchSeed: number, stream: string, week: number): number {
  const input = `${matchSeed}:${stream}:${week}`
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) hash = Math.imul(hash ^ input.charCodeAt(i), 0x01000193)
  return hash >>> 0
}
