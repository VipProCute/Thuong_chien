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

it('ERROR rng-salt seed=1 week=1: absent stays absent and only 1..32 lowercase letters, digits and hyphens are accepted', () => {
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).not.toHaveProperty('rngSalt')
  for (const rngSalt of ['j1', 'jitter-3', '-', 'a'.repeat(32)]) {
    expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, rngSalt }).rngSalt).toBe(rngSalt)
  }
  for (const rngSalt of ['', 'a'.repeat(33), 'J1', 'j_1', 'j:1', 'j 1', 'j1\n', 'é', null, 1, true]) {
    expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, rngSalt }).success, String(rngSalt)).toBe(false)
  }
})
