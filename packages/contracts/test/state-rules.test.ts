import { expect, it } from 'vitest'
import { MatchConfigSchema, fixtureMatchConfig } from '../src/index.ts'

it('ERROR state-rules seed=1 week=1: missing stays absent and only v2 is accepted', () => {
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).not.toHaveProperty('stateRules')
  expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, stateRules: 'v2' }).stateRules).toBe('v2')
  for (const stateRules of ['v1', 'unknown', '', null, 1, true]) {
    expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, stateRules }).success).toBe(false)
  }
})
