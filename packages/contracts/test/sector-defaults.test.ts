import { expect, test } from 'vitest'
import { CostsSchema, RoundQuoteSchema, SectorSetupSchema } from '../src/sector.ts'
import { SimulationDaySchema } from '../src/index.ts'

const costs = { refitVnd: 1000, storageVnd: 2000, openingStockVnd: 70000, twoWeekOperatingVnd: 20000000 }
const quote = { ...costs, targetCategoryId: 'C01', regionalFitBps: 7500, returnRetentionBps: 10000, paybackWeeks: 4 }
const setup = { initialRecognitionBps: 8000, quotes: [{ ...quote, regionId: 'industrial' }] }

test('ERROR sector setup has strict region/target quotes without host company/day seed=23 week=1', () => {
  expect(SectorSetupSchema.parse(JSON.parse(JSON.stringify(setup)))).toEqual(setup)
  expect(SectorSetupSchema.parse({ ...setup, quotes: [] }).quotes).toEqual([])
  expect(SectorSetupSchema.pick({ initialRecognitionBps: true }).parse({ initialRecognitionBps: 8000 }))
    .toEqual({ initialRecognitionBps: 8000 })
  expect(SectorSetupSchema.safeParse({ ...setup, extra: true }).success).toBe(false)
  for (const patch of [{ companyId: 'a' }, { day: 1 }, { regionId: '' }, { targetCategoryId: '' },
    { regionalFitBps: 10001 }, { returnRetentionBps: -1 }, { paybackWeeks: -1 }, { paybackWeeks: 0.5 }]) {
    expect(SectorSetupSchema.safeParse({ ...setup, quotes: [{ ...setup.quotes[0], ...patch }] }).success).toBe(false)
  }
  expect(SectorSetupSchema.safeParse({ ...setup, initialRecognitionBps: 10001 }).success).toBe(false)
})

test('ERROR moved sector costs and round quote retain validation semantics seed=23 week=1', () => {
  const roundQuote = { ...quote, companyId: 'a', day: 1 }
  expect(CostsSchema.parse(costs)).toEqual(costs)
  expect(RoundQuoteSchema.parse(roundQuote)).toEqual(roundQuote)
  for (const day of [-1, 0, 0.5, 1, 10000, 10001, Number.NaN, Number.POSITIVE_INFINITY, '1', null, undefined]) {
    expect(RoundQuoteSchema.shape.day.safeParse(day).success).toBe(SimulationDaySchema.safeParse(day).success)
  }
  expect(RoundQuoteSchema.parse({ ...roundQuote, day: 0, paybackWeeks: null }).paybackWeeks).toBeNull()
  expect(RoundQuoteSchema.parse({ ...roundQuote, day: 10000, paybackWeeks: Number.MAX_SAFE_INTEGER }).day).toBe(10000)
  for (const patch of [{ day: -1 }, { day: 10001 }, { companyId: '' }, { regionId: 'industrial' },
    { paybackWeeks: Number.MAX_SAFE_INTEGER + 1 }]) {
    expect(RoundQuoteSchema.safeParse({ ...roundQuote, ...patch }).success).toBe(false)
  }
  for (const field of Object.keys(costs)) {
    for (const value of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(CostsSchema.safeParse({ ...costs, [field]: value }).success).toBe(false)
      expect(SectorSetupSchema.safeParse({ ...setup, quotes: [{ ...setup.quotes[0], [field]: value }] }).success).toBe(false)
    }
  }
})
