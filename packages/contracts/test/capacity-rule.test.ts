import { expect, it } from 'vitest'
import { MatchConfigSchema, fixtureMatchConfig } from '../src/index.ts'

it('ERROR capacity-rule seed=1 week=1: old saves keep the field absent; new rules are explicit and validated', () => {
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).not.toHaveProperty('capacityRule')
  for (const capacityRule of ['company-order', 'neutral']) {
    expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, capacityRule }).capacityRule).toBe(capacityRule)
  }
  for (const capacityRule of ['unknown', '', null, 1, true]) {
    expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, capacityRule }).success).toBe(false)
  }
})
