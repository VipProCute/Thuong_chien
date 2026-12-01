import { describe, expect, it } from 'vitest'
import type { Season, Effect } from '@tc/contracts'
import { effectPhrase, seasonBands, seasonRows } from '../src/screens/setup/seasons.ts'

const season: Season = { id: 'rain', name: 'Mùa mưa', fromWeek: 50, toWeek: 3, scope: {}, effects: [{ target: 'demand', bps: 11000 }] }

describe('season strip', () => {
  it('maps inclusive seasons across the new year and hides non-overlaps', () => {
    expect(seasonBands([season], 48)).toEqual([{ season, start: 3, end: 8 }])
    expect(seasonBands([{ ...season, fromWeek: 2, toWeek: 4 }], 51)[0]).toMatchObject({ start: 4, end: 6 })
    expect(seasonBands([season], 10)).toEqual([])
    expect(seasonBands([season])).toEqual([])
    expect(seasonBands([{ ...season, fromWeek: 10, toWeek: 8 }], 5).map(({ start, end }) => [start, end])).toEqual([[1, 4], [6, 12]])
  })
  it('ERROR full-year-season seed=1 week=52: follows the requested duration across year rollover', () => {
    expect(seasonBands([season], 48, 52).map(({ start, end }) => [start, end])).toEqual([[3, 8]])
    const late = { ...season, fromWeek: 40, toWeek: 42 }
    expect(seasonBands([late], 1, 12)).toEqual([])
    expect(seasonBands([late], 1, 52)).toEqual([{ season: late, start: 40, end: 42 }])
    expect(seasonBands([season], 1, 52).map(({ start, end }) => [start, end])).toEqual([[1, 3], [50, 52]])
  })
  it('describes each effect direction without numbers', () => {
    const targets: Effect['target'][] = ['demand', 'budget', 'sensitivity', 'supplierCost', 'leadTime', 'deliveryCapacity', 'logistics']
    for (const target of targets) {
      expect(effectPhrase({ target, bps: 11000 })).toMatch(/ tăng$/)
      expect(effectPhrase({ target, bps: 9000 })).toMatch(/ giảm$/)
      expect(effectPhrase({ target, bps: 10000 })).toMatch(/ không đổi$/)
    }
    expect(effectPhrase({ target: 'demand', bps: 11000 }, ['nước'])).toBe('Nhu cầu nước tăng')
    expect(effectPhrase({ target: 'budget', bps: 9000 })).toBe('Ngân sách hộ giảm')
  })
})

it('ERROR season-rows seed=1 week=1: same-name windows share one row', () => {
  const pay = (id: string, week: number): Season => ({ id, name: 'KCN: tuần nhận lương', fromWeek: week, toWeek: week, scope: {}, effects: [{ target: 'budget', bps: 11_000 }] })
  const rows = seasonRows(seasonBands([pay('p4', 4), pay('p8', 8)], 1))
  expect(rows.map(row => [row.name, row.bands.map(band => band.start)])).toEqual([['KCN: tuần nhận lương', [4, 8]]])
})
