import { describe, expect, it } from 'vitest'
import { ContentSchema, fixtureContentMini, type Content } from '../src/index.ts'

type Override = NonNullable<Content['npcV3ProfileTuning']>['BALANCED']
const bounds = {
  carryingWeight: [0, 1], cashPenaltyWeight: [0, 20], safetyWeeks: [0, 52], shareWeight: [0, 10_000],
  lowPriceWeight: [0, 10_000_000], tau: [1, 10_000_000], priorElasticity: [-8, -0.1],
  newsTrust: [0, 1], warningCoverDays: [0, 21],
} as const
const parse = (npcV3ProfileTuning: unknown) => ContentSchema.safeParse({ ...fixtureContentMini, npcV3ProfileTuning })

describe('T363 optional v3 operational profile tuning', () => {
  it('ERROR absent tuning inserts no default; empty and partial profiles round-trip', () => {
    expect(ContentSchema.parse(fixtureContentMini)).toEqual(fixtureContentMini)
    expect(ContentSchema.parse(fixtureContentMini)).not.toHaveProperty('npcV3ProfileTuning')
    for (const npcV3ProfileTuning of [{}, { LEAN_OPERATOR: {} }, { BRAND_BUILDER: { carryingWeight: 0.1 } }]) {
      const content = { ...fixtureContentMini, npcV3ProfileTuning }
      expect(ContentSchema.parse(content)).toEqual(content)
    }
  })

  it('ERROR all seven profile keys accept the operational bounds', () => {
    const min: Override = Object.fromEntries(Object.entries(bounds).map(([key, [value]]) => [key, value]))
    const max: Override = Object.fromEntries(Object.entries(bounds).map(([key, [, value]]) => [key, value]))
    for (const override of [{ ...min, covers: [7] }, { ...max, covers: [7, 10, 14, 21] }]) {
      const npcV3ProfileTuning = Object.fromEntries(['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER',
        'SERVICE_CHAMPION', 'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED'].map(profile => [profile, override]))
      const content = { ...fixtureContentMini, npcV3ProfileTuning }
      expect(ContentSchema.parse(content)).toEqual(content)
    }
  })

  it.each(Object.entries(bounds))('ERROR %s rejects out-of-bounds and nonfinite values', (key, [min, max]) => {
    for (const value of [min - 0.01, max + 0.01, NaN, Infinity, -Infinity, null, '1']) {
      expect(parse({ BALANCED: { [key]: value } }).success, `${key}=${value}`).toBe(false)
    }
  })

  it('ERROR integer day/week fields and nonempty bounded cover grid are enforced', () => {
    for (const key of ['safetyWeeks', 'warningCoverDays']) expect(parse({ BALANCED: { [key]: 1.5 } }).success).toBe(false)
    for (const covers of [[], [6], [22], [7.5], [7, 10, 14, 21, 21], [NaN], [Infinity], ['7'], null]) {
      expect(parse({ BALANCED: { covers } }).success, String(covers)).toBe(false)
    }
  })

  it('ERROR unknown profiles, inactive fields, price overrides and nonobjects are rejected', () => {
    for (const tuning of [{ PLAYER: {} }, { UNKNOWN: {} }, { BALANCED: { marginWeight: 1 } },
      { BALANCED: { paybackWeeks: 1 } }, { BALANCED: { setupNoise: 1 } }, { BALANCED: { prices: [9500] } },
      { BALANCED: null }, { BALANCED: [] }, null, []]) expect(parse(tuning).success).toBe(false)
  })
})
