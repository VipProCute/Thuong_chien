import { MatchStateSchema, OutletStockHistorySchema, fixtureBetaMatchState, type MatchState } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { marketModels } from '../../src/market/models/index.ts'
import { recordOutletStockDay } from '../../src/market/reorder.ts'
import { lcg, order, reorderInput, sale, shelf } from './fixtures.ts'

type History = NonNullable<MatchState['outletStockHistory']>
const observations = (days: { day: number; soldQty: number }[]): History => [{ outletId: 'gt_factory_01', skuId: 'noodle_cup', days }]
const quantity = (model: string, input: ReturnType<typeof reorderInput>) =>
  marketModels[model].outletReorderDay({ ...input, rng: lcg(1) }).reduce((sum, row) => sum + row.qty, 0)

describe('logit-v3r outlet recovery', () => {
  it('ERROR empty week seed=1 week=3 keeps the previous target while v3 drops to trial', () => {
    const history = observations([{ day: 7, soldQty: 10 }])
    const input = reorderInput({ day: 13, recentSales: [sale(10)], outletStockHistory: history })
    expect(quantity('logit-v3r', input)).toBe(140)
    const emptyWeek = { ...input, day: 14, recentSales: [] }
    expect(quantity('logit-v3r', emptyWeek)).toBe(140)
    expect(quantity('logit-v3', emptyWeek)).toBe(1)
    expect(quantity('logit-v3r', { ...emptyWeek, day: 100 })).toBe(140)
  })

  it('ERROR observed zero seed=1 week=3 lowers demand, not an unobserved stockout', () => {
    const input = reorderInput({ day: 14, recentSales: [], outletStockHistory: observations([{ day: 14, soldQty: 0 }]) })
    expect(quantity('logit-v3r', input)).toBe(1)
    expect(quantity('logit-v3r', { ...input, day: 22 })).toBe(1)
  })

  it('ERROR partial week seed=1 week=2 scales 5 packs / 3 stocked days to ceil(5 * 14 / 3) = 24', () => {
    const input = reorderInput({ day: 14, recentSales: [sale(5)],
      outletStockHistory: observations([{ day: 8, soldQty: 2 }, { day: 10, soldQty: 3 }, { day: 14, soldQty: 0 }]) })
    expect(quantity('logit-v3r', input)).toBe(24)
    expect(quantity('logit-v3', input)).toBe(10)
    input.content.skus[0].expiryDays = 3
    expect(quantity('logit-v3r', input)).toBe(5)
  })

  it('ERROR recovery caps seed=1 week=2 still subtracts stock/orders and obeys shared credit/space', () => {
    const input = reorderInput({ day: 14, recentSales: [], shelves: [shelf({ qty: 2 })],
      openOrders: [order({ qty: 3, remainingQty: 3 })], outletStockHistory: observations([{ day: 7, soldQty: 10 }]) })
    expect(quantity('logit-v3r', input)).toBe(135)
    input.content.outlets[0].shelfCapacityPacks = 20
    expect(quantity('logit-v3r', input)).toBe(15)
    input.content.outlets[0].creditLimitVnd = 80_000
    expect(quantity('logit-v3r', input)).toBe(5)
  })

  it('ERROR unseen SKU seed=1 week=3 keeps opening target, including an opening zero-sales window', () => {
    const input = reorderInput({ day: 14, recentSales: [], outletStockHistory: [] })
    input.content.openingGtCoverDays = 14
    const opening = quantity('logit-v3r', input)
    expect(opening).toBeGreaterThan(1)
    expect(quantity('logit-v3', input)).toBe(1)
    expect(quantity('logit-v3r', { ...input, day: 8, outletStockHistory: observations([{ day: 1, soldQty: 0 }]) })).toBe(opening)
  })

  it.each(['logit-v1', 'logit-v2', 'logit-v3'])('ERROR %s ignores observations seed=1 week=2', model => {
    const input = reorderInput({ day: 14 })
    const baseline = marketModels[model].outletReorderDay(input)
    expect(marketModels[model].outletReorderDay({ ...input, rng: lcg(1),
      outletStockHistory: observations([{ day: 14, soldQty: 1000 }]) })).toEqual(baseline)
    expect(quantity('logit-v3r', input)).toBe(quantity('logit-v3', input))
  })

  it('ERROR observation recording seed=1 week=3 counts days across suppliers, excludes local, keeps bounded history without mutation', () => {
    let history: History = []
    for (let day = 1; day <= 21; day++) {
      const before = structuredClone(history)
      const next = recordOutletStockDay(day, history, [shelf(), shelf({ supplierCompanyId: 'company_b' }),
        shelf({ supplierCompanyId: 'local', skuId: 'local_only' })], [sale(2), sale(3, { supplierCompanyId: 'company_b' }), sale(99, { supplierCompanyId: 'local' })])
      expect(history).toEqual(before)
      history = next
      expect(history).toHaveLength(1)
      expect(history[0].days).toHaveLength(Math.min(day, 7))
      expect(history[0].days.at(-1)).toEqual({ day, soldQty: 5 })
    }
    const empty = recordOutletStockDay(22, history, [shelf({ qty: 0 })], [])
    expect(quantity('logit-v3r', reorderInput({ day: 30, recentSales: [], outletStockHistory: empty }))).toBe(70)
    const zero = recordOutletStockDay(30, empty, [shelf()], [])
    expect(zero[0].days).toEqual([{ day: 30, soldQty: 0 }])
    expect(() => recordOutletStockDay(30, zero, [shelf()], [])).toThrow('not in the past')
  })

  it('ERROR observation validation seed=1 week=2 rejects future/unknown observations and overflow', () => {
    const input = reorderInput({ day: 14, outletStockHistory: observations([{ day: 15, soldQty: 1 }]) })
    expect(() => quantity('logit-v3r', input)).toThrow('future stock observation')
    expect(() => quantity('logit-v3r', { ...input, outletStockHistory: [{ ...input.outletStockHistory![0], outletId: 'missing' }] })).toThrow()
    expect(() => quantity('logit-v3r', { ...input, outletStockHistory: observations([{ day: 14, soldQty: Number.MAX_SAFE_INTEGER }]) })).toThrow()
  })

  it('ERROR state compatibility seed=1 week=1 parses old and new states and bounds integer observations', () => {
    expect(MatchStateSchema.parse(fixtureBetaMatchState)).not.toHaveProperty('outletStockHistory')
    const outletStockHistory = observations([{ day: 7, soldQty: 0 }])
    expect(MatchStateSchema.parse({ ...fixtureBetaMatchState, outletStockHistory }).outletStockHistory).toEqual(outletStockHistory)
    for (const days of [[{ day: 1, soldQty: -1 }], [{ day: 1, soldQty: 0.5 }], [{ day: 0, soldQty: 0 }],
      [{ day: 1, soldQty: 1 }, { day: 1, soldQty: 2 }], [{ day: 1, soldQty: 1 }, { day: 8, soldQty: 2 }]]) {
      expect(OutletStockHistorySchema.safeParse(observations(days)).success).toBe(false)
    }
    expect(OutletStockHistorySchema.safeParse([...outletStockHistory, ...outletStockHistory]).success).toBe(false)
    expect(OutletStockHistorySchema.safeParse(observations(Array.from({ length: 8 }, (_, day) => ({ day: day + 1, soldQty: 0 })))).success).toBe(false)
  })
})
