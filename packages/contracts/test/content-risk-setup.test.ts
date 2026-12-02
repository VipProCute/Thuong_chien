import { expect, test } from 'vitest'
import { ContentSchema, fixtureBetaContent, fixtureContentMini } from '../src/index.ts'
import { RiskSetupSchema } from '../src/risk.ts'

const riskSetup = {
  settings: { disruptionEnabled: false, cyberEnabled: false, hazardsEnabled: false, peace: false },
  scheduleRules: [], seasonWindows: [], operations: {}, inventoryAverage: 'opening_owned_stock',
}

test('ERROR optional risk setup preserves old content and parses strict content terms', () => {
  expect(ContentSchema.parse(fixtureContentMini).riskSetup).toBeUndefined()
  expect(ContentSchema.parse({ ...fixtureBetaContent, riskSetup }).riskSetup).toEqual(riskSetup)
  expect(RiskSetupSchema.safeParse({ ...riskSetup, extra: 1 }).success).toBe(false)
  expect(RiskSetupSchema.safeParse({ ...riskSetup, operations: { extra: 1 } }).success).toBe(false)
  expect(ContentSchema.safeParse({ ...fixtureContentMini, riskSetup }).success).toBe(false)
})

test('ERROR risk setup rejects invalid scopes, regions, durations and missing impacts', () => {
  const rule = { id: 'flood', hazardId: 'warehouse_flood', round: 5, durationDays: 1, occurrenceBps: 10000,
    scope: 'WAREHOUSE', regionId: fixtureBetaContent.regions[0].id }
  const valid = { ...riskSetup, scheduleRules: [rule], operations: { hazards: {
    warehouse_flood: { inventoryLossBps: 1500, recoveryFeeVnd: 0, storeHoursCutBps: 0 },
  } } }
  expect(ContentSchema.safeParse({ ...fixtureBetaContent, riskSetup: valid }).success).toBe(true)
  for (const change of [{ scope: 'COMPANY' }, { durationDays: 2 }, { regionId: 'unknown' }, { occurrenceBps: 10001 }, { round: 3 }]) {
    expect(ContentSchema.safeParse({ ...fixtureBetaContent, riskSetup: { ...valid, scheduleRules: [{ ...rule, ...change }] } }).success).toBe(false)
  }
  expect(ContentSchema.safeParse({ ...fixtureBetaContent, riskSetup: { ...valid, operations: {} } }).success).toBe(false)
  expect(ContentSchema.safeParse({ ...fixtureBetaContent, riskSetup: { ...valid,
    settings: { ...valid.settings, cyberEnabled: true } } }).success).toBe(false)
})
