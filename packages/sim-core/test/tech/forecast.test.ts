import { describe, expect, it } from 'vitest'
import type { ResearchHistoryRow, ResearchMatchState, ResearchOwnerView, TechOwnedProduct } from '@tc/contracts'
import { betaTech } from '../../../content/src/beta-tech.ts'
import { createRng, seedFor } from '../../src/rng/index.ts'
import { forecastResearchHistory, getResearchOwnerView, type ForecastInput } from '../../src/tech/data.ts'

const seed = 37
const content: ForecastInput['content'] = { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 }
const stars: TechOwnedProduct['stars'][] = [1, 2, 3]

function report(round: number, packsSold = 100_000_000): ResearchHistoryRow {
  return {
    companyId: 'owner', round,
    sectors: [{ categoryId: 'C01', packsSold, revenueVnd: 10, contributionVnd: 1 }],
    cashVnd: 10, inventoryCostVnd: 10, receivablesVnd: 0, payablesVnd: 0, wagesVnd: 0, profitVnd: 1,
  }
}

function input(throughRound = 4): ForecastInput {
  return {
    seed, durationWeeks: 52, baselineErrorBps: 2000, activeForecastStars: 1, content,
    view: {
      matchId: 'match', companyId: 'owner', throughRound, windowWeeks: 4,
      history: [throughRound - 3, throughRound - 2, throughRound - 1, throughRound].map(round => report(round)),
    },
  }
}

function residual(categoryId: string, offset: number, round = 4): number {
  return createRng(seedFor(seed, `research-forecast:owner:${categoryId}:horizon:${offset}`, round)).nextInt(4001) - 2000
}

describe('history-only forecast', () => {
  it.each(stars)('ERROR forecast-star-%i seed=37 week=4: exact catalogue reduction on a shared residual, not cumulative', star => {
    const own = input()
    own.activeForecastStars = star
    const before = structuredClone(own)
    const result = forecastResearchHistory(own)
    const family = betaTech.families.find(family => family.id === 'ai_forecast')!
    if (family.kind !== 'PASSIVE') throw new Error('ERROR forecast-catalogue seed=37 week=4')
    const reduction = family.stars[star - 1].effects.find(effect => effect.metric === 'forecast_error')!.value
    expect(reduction).toBe([1000, 3000, 6000][star - 1])
    expect(result).toMatchObject({ level: star, observedWeeks: 4, blockers: [], horizonWeeks: 3, errorReductionBps: reduction })
    expect(result.sectors).toEqual([{
      categoryId: 'C01', observedWeeks: 4,
      weeks: [1, 2, 3].map(offset => ({
        round: 4 + offset, packsSold: 100_000_000 + residual('C01', offset) * (10_000 - reduction),
        lowerPacks: 100_000_000 - 2000 * (10_000 - reduction),
        upperPacks: 100_000_000 + 2000 * (10_000 - reduction),
      })),
    }])
    expect(own).toEqual(before)
  })

  it('ERROR forecast-replay seed=37 week=4: deterministic after reload, independent of future streams and query order', () => {
    const own = input()
    const first = forecastResearchHistory(own)
    for (const round of [5, 6, 7, 52]) createRng(seedFor(seed, 'market', round)).nextU32()
    forecastResearchHistory({ ...own, activeForecastStars: 3 })
    expect(forecastResearchHistory(JSON.parse(JSON.stringify(own)))).toEqual(first)
    expect(forecastResearchHistory({ ...own, seed: seed + 1 }).sectors).not.toEqual(first.sectors)
    expect(JSON.stringify(first)).not.toMatch(/seed|residual|future|opponent/i)
  })

  it('ERROR forecast-owner seed=37 week=4: other companies cannot influence an owner forecast', () => {
    const own = input()
    const match: ResearchMatchState = {
      matchId: 'match', throughRound: 4,
      companies: [
        { companyId: 'owner', throughRound: 4, history: own.view.history },
        { companyId: 'rival', throughRound: 4, history: [{ ...report(4, 999), companyId: 'rival' }] },
      ],
    }
    const first = forecastResearchHistory({ ...own, view: getResearchOwnerView(match, 'owner', 1, content) })
    match.companies[1].history[0].sectors[0].packsSold = 1
    match.companies.reverse()
    expect(forecastResearchHistory({ ...own, view: getResearchOwnerView(match, 'owner', 1, content) })).toEqual(first)
    const otherOwner = { ...own.view, companyId: 'rival', history: own.view.history.map(row => ({ ...row, companyId: 'rival' })) }
    expect(forecastResearchHistory({ ...own, view: otherOwner }).sectors).not.toEqual(first.sectors)
  })

  it('ERROR forecast-isolation seed=37 week=4: sector order and unrelated sectors do not change an existing series', () => {
    const own = input()
    const first = forecastResearchHistory(own).sectors[0]
    for (const row of own.view.history) row.sectors.unshift({ categoryId: 'A', packsSold: 100, revenueVnd: 1, contributionVnd: 0 })
    const result = forecastResearchHistory(own)
    expect(result.sectors.map(sector => sector.categoryId)).toEqual(['A', 'C01'])
    expect(result.sectors[1]).toEqual(first)
    for (const row of own.view.history) row.sectors.reverse()
    expect(forecastResearchHistory(own)).toEqual(result)
  })

  it.each([4, 12, 52] as const)('ERROR forecast-DWH-%i seed=37 week=4: any active DWH window with four observed weeks suffices', windowWeeks => {
    const own = input()
    own.view.windowWeeks = windowWeeks
    expect(forecastResearchHistory(own).blockers).toEqual([])
  })

  it.each([0, 1, 2, 3])('ERROR forecast-history-%i seed=37 week=4: short history cannot enable any star', count => {
    const own = input()
    own.view.history = own.view.history.slice(0, count)
    for (const star of stars) {
      const result = forecastResearchHistory({ ...own, activeForecastStars: star })
      expect(result).toMatchObject({ observedWeeks: count, blockers: ['INSUFFICIENT_HISTORY'], errorReductionBps: 0, horizonWeeks: 0, sectors: [] })
    }
  })

  it('ERROR forecast-locked seed=37 week=4: neither owned history nor stars bypass inactive DWH or Forecast', () => {
    const own = input()
    expect(forecastResearchHistory({ ...own, activeForecastStars: null })).toMatchObject({
      level: 0, blockers: ['FORECAST_INACTIVE'], sectors: [], errorReductionBps: 0,
    })
    const match: ResearchMatchState = {
      matchId: 'match', throughRound: 4,
      companies: [{ companyId: 'owner', throughRound: 4, history: own.view.history }],
    }
    const before = structuredClone(match)
    const off = getResearchOwnerView(match, 'owner', null, content)
    expect(forecastResearchHistory({ ...own, view: off, activeForecastStars: 3 })).toMatchObject({
      blockers: ['DWH_INACTIVE', 'INSUFFICIENT_HISTORY'], sectors: [], errorReductionBps: 0,
    })
    expect(forecastResearchHistory({ ...own, view: off, activeForecastStars: null }).blockers).toEqual([
      'FORECAST_INACTIVE', 'DWH_INACTIVE', 'INSUFFICIENT_HISTORY',
    ])
    expect(match).toEqual(before)
    expect(forecastResearchHistory({ ...own, view: getResearchOwnerView(match, 'owner', 1, content) }).blockers).toEqual([])
  })

  it('ERROR forecast-gaps seed=37 week=12: averages only observed sector rows, does not fill missing weeks or sectors', () => {
    const own = input(12)
    own.baselineErrorBps = 0
    own.view.windowWeeks = 12
    own.view.history = [report(1, 10), report(4, 11), { ...report(8), sectors: [] }, report(12, 0)]
    const result = forecastResearchHistory(own)
    expect(result.observedWeeks).toBe(4)
    expect(result.sectors).toEqual([{
      categoryId: 'C01', observedWeeks: 3,
      weeks: [13, 14, 15].map(round => ({ round, packsSold: 7, lowerPacks: 7, upperPacks: 7 })),
    }])
    own.view.history.forEach(row => { row.sectors = [] })
    expect(forecastResearchHistory(own).sectors).toEqual([])
  })

  it.each([12, 26, 52] as const)('ERROR forecast-duration-%i seed=37 week=final: clips three-week horizon without inventing a post-match round', durationWeeks => {
    for (const remaining of [0, 1, 2, 3]) {
      const own = { ...input(durationWeeks - remaining), durationWeeks }
      const result = forecastResearchHistory(own)
      expect(result.horizonWeeks).toBe(remaining)
      expect(result.sectors.flatMap(sector => sector.weeks.map(week => week.round))).toEqual(
        Array.from({ length: remaining }, (_, i) => durationWeeks - remaining + i + 1),
      )
    }
    expect(() => forecastResearchHistory({ ...input(durationWeeks + 1), durationWeeks })).toThrow()
  })

  it('ERROR forecast-rounding seed=37 week=4: rounds once after rational mean and reduction', () => {
    const own = input()
    own.view.history = [report(1, 1), report(2, 2), report(3, 2), report(4, 2)]
    const result = forecastResearchHistory(own)
    expect(result.sectors[0].weeks).toEqual([1, 2, 3].map(offset => ({
      round: 4 + offset,
      packsSold: Number(7n * (100_000_000n + BigInt(residual('C01', offset)) * 9000n) / 400_000_000n),
      lowerPacks: 1, upperPacks: 2,
    })))
  })

  it('ERROR forecast-integer seed=37 week=4: zero sales and maximum bps remain nonnegative integers inside support', () => {
    const own = input()
    own.baselineErrorBps = 10_000
    for (const star of stars) {
      for (const qty of [0, 1, 100_000_000]) {
        own.view.history = [1, 2, 3, 4].map(round => report(round, qty))
        const weeks = forecastResearchHistory({ ...own, activeForecastStars: star }).sectors[0].weeks
        for (const week of weeks) {
          expect(Number.isSafeInteger(week.packsSold)).toBe(true)
          expect(week.lowerPacks).toBeGreaterThanOrEqual(0)
          expect(week.packsSold).toBeGreaterThanOrEqual(week.lowerPacks)
          expect(week.packsSold).toBeLessThanOrEqual(week.upperPacks)
          if (qty === 0) expect(week.packsSold).toBe(0)
        }
      }
    }
  })

  it('ERROR forecast-overflow seed=37 week=4: rejects unsafe output while preserving exact safe averages', () => {
    const own = input()
    own.view.history = [1, 2, 3, 4].map(round => report(round, Number.MAX_SAFE_INTEGER))
    const before = structuredClone(own)
    expect(() => forecastResearchHistory(own)).toThrow('Research arithmetic overflow')
    expect(own).toEqual(before)
    own.baselineErrorBps = 0
    expect(forecastResearchHistory(own).sectors[0].weeks[0]).toEqual({
      round: 5, packsSold: Number.MAX_SAFE_INTEGER, lowerPacks: Number.MAX_SAFE_INTEGER, upperPacks: Number.MAX_SAFE_INTEGER,
    })
  })

  it('ERROR forecast-boundary seed=37 week=4: rejects foreign, future, duplicate, stale and hidden data', () => {
    const badViews: unknown[] = [
      { ...input().view, seed },
      { ...input().view, history: [...input().view.history, report(5)] },
      { ...input().view, history: [report(1), report(2), report(3), report(3)] },
      { ...input().view, history: [{ ...report(1), companyId: 'rival' }, report(2), report(3), report(4)] },
      { ...input().view, throughRound: 8 },
      { ...input().view, history: [{ ...report(1), futureDemand: 5 }, report(2), report(3), report(4)] },
      { ...input().view, history: [{ ...report(1), sectors: [{ ...report(1).sectors[0], futureRng: 5 }] }, report(2), report(3), report(4)] },
    ]
    for (const view of badViews) expect(() => forecastResearchHistory({ ...input(), view: view as ResearchOwnerView })).toThrow()
    expect(() => forecastResearchHistory({ ...input(), futureEvents: [] } as ForecastInput)).toThrow()
  })

  it('ERROR forecast-input seed=37 week=4: requires explicit valid residual magnitude, seed, duration, stars and content', () => {
    for (const baselineErrorBps of [-1, 0.5, 10_001, NaN, Infinity, undefined]) {
      expect(() => forecastResearchHistory({ ...input(), baselineErrorBps } as ForecastInput)).toThrow()
    }
    for (const badSeed of [-1, 0.5, 0x1_0000_0000, NaN]) {
      expect(() => forecastResearchHistory({ ...input(), seed: badSeed })).toThrow()
    }
    expect(forecastResearchHistory({ ...input(), seed: 0 }).blockers).toEqual([])
    expect(forecastResearchHistory({ ...input(), seed: 0xffff_ffff }).blockers).toEqual([])
    expect(() => forecastResearchHistory({ ...input(), durationWeeks: 13 } as unknown as ForecastInput)).toThrow()
    expect(() => forecastResearchHistory({ ...input(), activeForecastStars: 4 } as unknown as ForecastInput)).toThrow()
    expect(() => forecastResearchHistory({ ...input(), content: { ...content, forecastMinHistoryWeeks: 3 } } as unknown as ForecastInput)).toThrow()
  })
})
