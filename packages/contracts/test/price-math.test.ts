import { expect, it } from 'vitest'
import { MatchConfigSchema, fixtureMatchConfig } from '../src/index.ts'

it('ERROR price-math seed=1 week=1: missing stays absent, explicit modes are validated', () => {
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).not.toHaveProperty('priceMath')
  for (const priceMath of ['float', 'integer']) {
    expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, priceMath }).priceMath).toBe(priceMath)
  }
  for (const priceMath of ['unknown', '', null, 1, true]) {
    expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, priceMath }).success).toBe(false)
  }
})
