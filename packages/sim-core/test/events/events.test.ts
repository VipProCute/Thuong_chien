import { ContentSchema, MarketNewsSchema, type Content, type Effect, type MatchConfig } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { demandDirection, eventSchedule, modifiersFor, newsFor, seasonOf, type ScheduledEvent } from '../../src/index.ts'

function fixture(): Content {
  const regions = ['north', 'south', 'closed']
  return ContentSchema.parse({
    contentVersion: 'events-test',
    map: { id: 'map', name: 'Test', version: 1, width: 100, height: 100 },
    regions: regions.map(id => ({ id, name: id, open: id !== 'closed', households: 1, outletCount: 1, weeklyRentVnd: 0 })),
    clusters: regions.map(id => ({ id: `cluster_${id}`, regionId: id, name: id })),
    outlets: regions.map(id => ({
      id: `outlet_${id}`, clusterId: `cluster_${id}`, position: { x: 0, y: 0 }, shelfCapacityPacks: 100,
      storage: 'ambient', creditLimitVnd: 100_000, receivableDays: 7,
    })),
    categories: ['C01', 'C07'].map(id => ({ id, name: id, standardUnit: 'pack', storage: 'ambient' })),
    skus: ['C01', 'C07'].map(categoryId => ({
      id: `sku_${categoryId}`, categoryId, name: categoryId, wholesalePriceVnd: 100, shelfPriceVnd: 200,
      pack: { label: 'pack', standardUnits: 1, capacityUnits: 1 }, expiryDays: 30,
    })),
    suppliers: [{ id: 'supplier', name: 'Supplier', offers: ['C01', 'C07'].map(id => ({ skuId: `sku_${id}`, leadTimeDays: 1, unitCostVnd: 50, moq: 1 })) }],
    cohorts: regions.map(id => ({
      id: `cohort_${id}`, regionId: id, clusterId: `cluster_${id}`, count: 1,
      weeklyEnvelopeVnd: { C01: 1000, C07: 1000 }, weeklyDemandUnits: { C01: 1, C07: 1 }, priceSensitivityBps: 10_000,
    })),
    roles: ['sales', 'warehouse', 'admin'].map(role => ({ role, baseWeeklyWageVnd: 1, dailyCapacity: 1 })),
    startingCashVnd: 100_000, startingWarehouseCapacityUnits: 100, startingOutletCount: 1,
    startingWorkforce: { sales: 1, warehouse: 1, admin: 1 }, startingInventory: [],
    seasons: [{ id: 'wrap', name: 'Wrapping season', fromWeek: 50, toWeek: 3, scope: {}, effects: [{ target: 'budget', bps: 12_000 }] }],
    events: [{
      id: 'surge', name: 'Surge', newsText: 'Demand rises, then falls.', scope: {}, weight: 1,
      phases: [{ weeks: 1, effects: [{ target: 'demand', bps: 15_000 }] }, { weeks: 2, effects: [{ target: 'demand', bps: 8000 }] }],
    }],
    eventRules: { firstWeek: 4, gapWeeks: { min: 3, max: 5 }, warningAccuracyBps: 7000 },
  })
}

function config(seed = 7): MatchConfig {
  return { matchId: 'events_test', seed, contentVersion: 'events-test', weeks: 12, prepareSeconds: 30, mode: 'STANDARD_PVE', events: 'on', startWeekOfYear: 50 }
}

function check(value: unknown, name: string, seed = 7, week = 1) {
  return expect(value, `ERROR ${name} seed=${seed} week=${week}`)
}

function realEvents(schedule: ScheduledEvent[]): ScheduledEvent[] {
  return schedule.filter(event => !event.falseWarning)
}

function scheduled(effects: Effect[], overrides: Partial<ScheduledEvent> = {}): ScheduledEvent {
  return {
    eventId: 'surge', regionId: 'north', categoryIds: ['C01'], startRound: 4,
    phases: [{ fromRound: 4, toRound: 5, effects }], warned: true, ...overrides,
  }
}

describe('seeded event schedule', () => {
  const content = fixture()
  const schedules = Array.from({ length: 1000 }, (_, seed) => eventSchedule(config(seed), content))

  it('is JSON-identical for the same seed and does not mutate its inputs', () => {
    const input = fixture()
    const match = config()
    const before = JSON.stringify({ input, match })
    const first = eventSchedule(match, input)
    check(JSON.stringify(first), 'determinism').toBe(JSON.stringify(eventSchedule(match, input)))
    for (let week = 1; week <= 12; week++) {
      modifiersFor(match, input, first, week)
      newsFor(match, input, first, week)
    }
    check(JSON.stringify({ input, match }), 'input-mutation').toBe(before)
    first[0].phases[0].effects[0].bps = 1
    check(JSON.stringify({ input, match }), 'schedule-alias').toBe(before)
    check(new Set(schedules.map(value => JSON.stringify(value))).size, 'seed-variation').toBeGreaterThan(100)
  })

  it.each([undefined, 'off'] as const)('is inert when events is %s, even with calendar and supplied schedule', events => {
    const match = { ...config(), events }
    check(eventSchedule(match, content), 'events-off-schedule').toEqual([])
    check(modifiersFor(match, content, [scheduled([{ target: 'demand', bps: 15_000 }])], 4), 'events-off-modifiers', 7, 4)
      .toEqual({ cohort: new Map(), supply: new Map() })
    check(newsFor(match, content, schedules[7], 1), 'events-off-news').toEqual([])
  })

  it('handles absent rules, absent events, empty scopes and a first start past the match', () => {
    for (const input of [
      { ...content, eventRules: undefined }, { ...content, events: undefined }, { ...content, events: [] },
      { ...content, eventRules: { ...content.eventRules!, firstWeek: 13 } },
      { ...content, events: [{ ...content.events![0], scope: { categoryIds: [] } }] },
    ]) check(eventSchedule(config(), input), 'empty-schedule').toEqual([])
  })

  it('keeps first starts and gaps within the rules and has a median of 2–3 events over 1000 seeds', () => {
    for (let seed = 0; seed < schedules.length; seed++) {
      const events = realEvents(schedules[seed])
      check(events.length, 'event-count', seed).toBeGreaterThanOrEqual(2)
      for (let i = 0; i < events.length; i++) {
        const event = events[i]
        check(event.startRound, 'first-week', seed, event.startRound).toBeGreaterThanOrEqual(4)
        check(event.startRound, 'last-week', seed, event.startRound).toBeLessThanOrEqual(12)
        if (i > 0) {
          const gap = event.startRound - events[i - 1].startRound
          check(gap, 'gap-min', seed, event.startRound).toBeGreaterThanOrEqual(3)
          check(gap, 'gap-max', seed, event.startRound).toBeLessThanOrEqual(5)
        }
        for (const phase of event.phases) {
          check(phase.fromRound, 'phase-start', seed, phase.fromRound).toBeGreaterThanOrEqual(event.startRound)
          check(phase.toRound, 'phase-end', seed, phase.toRound).toBeLessThanOrEqual(12)
        }
      }
    }
    const counts = schedules.map(value => realEvents(value).length).sort((a, b) => a - b)
    check(counts[500], 'median-frequency', 500, 12).toBeGreaterThanOrEqual(2)
    check(counts[500], 'median-frequency', 500, 12).toBeLessThanOrEqual(3)
  })

  it('warns the configured share of real events and produces false alarms over 1000 seeds', () => {
    const events = schedules.flatMap(realEvents)
    const warned = events.filter(event => event.warned).length / events.length
    check(Math.abs(warned - 0.7), 'warning-accuracy', 999, 12).toBeLessThanOrEqual(0.05)
    const falseWarnings = schedules.flat().filter(event => event.falseWarning)
    check(Math.abs(falseWarnings.length / events.length - 0.3), 'false-warning-frequency', 999, 12).toBeLessThanOrEqual(0.05)
    for (let seed = 0; seed < schedules.length; seed++) {
      for (const warning of schedules[seed].filter(event => event.falseWarning)) {
        check(warning.phases, 'false-warning-no-phases', seed, warning.startRound).toEqual([])
        check(warning.warned, 'false-warning-visible', seed, warning.startRound).toBe(true)
        const active = realEvents(schedules[seed]).some(event => event.regionId === warning.regionId
          && event.categoryIds.some(id => warning.categoryIds.includes(id))
          && event.phases.some(phase => phase.fromRound <= warning.startRound && phase.toRound >= warning.startRound))
        check(active, 'false-warning-non-event', seed, warning.startRound).toBe(false)
      }
    }
  })

  it.each([0, 10_000])('handles warning accuracy %i exactly', warningAccuracyBps => {
    const input = fixture()
    input.eventRules!.warningAccuracyBps = warningAccuracyBps
    const schedule = eventSchedule(config(), input)
    check(realEvents(schedule).every(event => event.warned === (warningAccuracyBps === 10_000)), 'extreme-accuracy').toBe(true)
    check(schedule.some(event => event.falseWarning), 'extreme-false-warnings').toBe(warningAccuracyBps === 0)
  })

  it('keeps the real calendar unchanged when warning accuracy changes', () => {
    const input = fixture()
    input.eventRules!.warningAccuracyBps = 0
    const withoutWarnings = realEvents(eventSchedule(config(), input)).map(({ warned, ...event }) => event)
    input.eventRules!.warningAccuracyBps = 10_000
    const withWarnings = realEvents(eventSchedule(config(), input)).map(({ warned, ...event }) => event)
    check(withWarnings, 'warning-independent-calendar').toEqual(withoutWarnings)
  })

  it('clips phases to round 12 and reports the remaining scheduled duration', () => {
    const input = { ...fixture(), seasons: [] }
    input.eventRules!.firstWeek = 11
    const schedule = eventSchedule(config(), input)
    const event = realEvents(schedule)[0]
    check(event.phases, 'clipped-phases', 7, 11).toEqual([
      { fromRound: 11, toRound: 11, effects: [{ target: 'demand', bps: 15_000 }] },
      { fromRound: 12, toRound: 12, effects: [{ target: 'demand', bps: 8000 }] },
    ])
    check(newsFor(config(), input, schedule, 11).find(item => item.kind === 'EVENT')?.weeksLeft, 'clipped-news-duration', 7, 11).toBe(2)
    check(newsFor(config(), input, schedule, 12).find(item => item.kind === 'EVENT')?.weeksLeft, 'last-round-duration', 7, 12).toBe(1)
    check(modifiersFor(config(), input, schedule, 12).cohort.get(`cohort_${event.regionId}:C01`)?.demandBps, 'clipped-last-phase', 7, 12).toBe(8000)
  })

  it.each([26, 52] as const)('schedules events through week %i of a long match and clips the last phase there', weeks => {
    for (let seed = 0; seed < 200; seed++) {
      const schedule = eventSchedule({ ...config(seed), weeks }, content)
      const events = realEvents(schedule)
      check(events.at(-1)!.startRound, 'long-last-start', seed, weeks).toBeGreaterThan(weeks - 6)
      check(events[0].startRound, 'long-first-week', seed, events[0].startRound).toBe(4)
      for (const event of schedule) {
        check(event.startRound, 'long-start-bound', seed, event.startRound).toBeLessThanOrEqual(weeks)
        for (const phase of event.phases) check(phase.toRound, 'long-phase-end', seed, phase.toRound).toBeLessThanOrEqual(weeks)
      }
    }
    const input = { ...fixture(), seasons: [] }
    input.eventRules!.firstWeek = weeks - 1
    check(realEvents(eventSchedule({ ...config(), weeks }, input))[0].phases.map(phase => [phase.fromRound, phase.toRound]), 'long-clip', 7, weeks)
      .toEqual([[weeks - 1, weeks - 1], [weeks, weeks]])
  })

  it('picks by weight and chooses uniformly among open regions for unscoped events', () => {
    const input = fixture()
    input.events = [{ ...input.events![0], id: 'heavy', weight: 4 }, { ...input.events![0], id: 'light', weight: 1 }]
    const first = Array.from({ length: 1000 }, (_, seed) => realEvents(eventSchedule(config(seed), input))[0])
    check(Math.abs(first.filter(event => event.eventId === 'heavy').length / 1000 - 0.8), 'event-weight', 999, 4).toBeLessThan(0.05)
    check(Math.abs(first.filter(event => event.regionId === 'north').length / 1000 - 0.5), 'region-uniform', 999, 4).toBeLessThan(0.05)
    check(first.some(event => event.regionId === 'closed'), 'open-regions-only', 999, 4).toBe(false)
    check(first.every(event => JSON.stringify(event.categoryIds) === '["C01","C07"]'), 'all-categories', 999, 4).toBe(true)
    input.events[0].scope = { regionIds: ['south'], categoryIds: ['C07'] }
    input.events = [input.events[0]]
    check(realEvents(eventSchedule(config(), input)).every(event => event.regionId === 'south' && event.categoryIds.join() === 'C07'), 'explicit-scope').toBe(true)
  })

  it('never overlaps a region/category, including multi-phase events longer than the minimum gap', () => {
    const input = fixture()
    input.events![0].scope = { regionIds: ['north'], categoryIds: ['C01'] }
    input.events![0].phases = Array.from({ length: 3 }, () => ({ weeks: 3, effects: [{ target: 'demand' as const, bps: 15_000 }] }))
    input.eventRules!.gapWeeks = { min: 1, max: 2 }
    for (let seed = 0; seed < 1000; seed++) {
      const events = realEvents(eventSchedule(config(seed), input))
      for (let i = 0; i < events.length; i++) {
        for (const other of events.slice(i + 1)) {
          const intersects = events[i].regionId === other.regionId && events[i].categoryIds.some(id => other.categoryIds.includes(id))
            && events[i].phases.some(a => other.phases.some(b => a.fromRound <= b.toRound && a.toRound >= b.fromRound))
          check(intersects, 'overlap', seed, other.startRound).toBe(false)
        }
      }
    }
  })

  it('allows simultaneous durations in disjoint regions or categories', () => {
    const input = fixture()
    input.eventRules!.gapWeeks = { min: 1, max: 1 }
    input.events = ['C01', 'C07'].map(categoryId => ({
      ...input.events![0], id: `event_${categoryId}`, scope: { categoryIds: [categoryId] },
      phases: [{ weeks: 3, effects: [{ target: 'demand', bps: 15_000 }] }],
    }))
    const events = realEvents(eventSchedule(config(), input))
    check(events.slice(0, 4).map(event => event.startRound), 'disjoint-starts', 7, 4).toEqual([4, 5, 6, 7])
    check(new Set(events.slice(0, 3).map(event => `${event.regionId}:${event.categoryIds[0]}`)).size, 'disjoint-scopes', 7, 4).toBe(3)
  })
})

describe('season calendar', () => {
  it('handles wrap boundaries, week 52 rollover, and a missing start week', () => {
    const content = fixture()
    for (const [start, round, active] of [[51, 1, true], [2, 1, true], [49, 1, false], [50, 1, true], [3, 1, true], [4, 1, false], [52, 2, true], [50, 7, false]] as const) {
      check(seasonOf({ ...config(), startWeekOfYear: start }, content, round).length, 'season-wrap', 7, round).toBe(active ? 1 : 0)
    }
    check(seasonOf({ ...config(), startWeekOfYear: undefined }, content, 1), 'missing-calendar').toEqual([])
    check(seasonOf(config(), { ...content, seasons: undefined }, 1), 'missing-seasons').toEqual([])
  })

  it('wraps the calendar over a 52-week match: each year week appears once and the New Year season stays contiguous', () => {
    const content = fixture(), match = { ...config(), weeks: 52 as const, startWeekOfYear: 44 }
    const active = Array.from({ length: 52 }, (_, i) => seasonOf(match, content, i + 1).length ? i + 1 : 0).filter(Boolean)
    // Start week 44: year weeks 50..52 are rounds 7..9, weeks 1..3 are rounds 10..12.
    check(active, 'year-wrap-rounds', 7, 52).toEqual([7, 8, 9, 10, 11, 12])
    check(newsFor(match, content, [], 9).find(item => item.kind === 'SEASON')?.weeksLeft, 'year-wrap-weeks-left', 7, 9).toBe(4)
    check(newsFor(match, content, [], 10).find(item => item.kind === 'SEASON')?.weeksLeft, 'year-wrap-weeks-left', 7, 10).toBe(3)
    check(seasonOf({ ...match, startWeekOfYear: 1 }, content, 52).length, 'round-52-week-52', 7, 52).toBe(1)
  })

  it('returns all active seasons, including ordinary inclusive windows', () => {
    const input = fixture()
    input.seasons!.push({ ...input.seasons![0], id: 'ordinary', fromWeek: 49, toWeek: 51 })
    check(seasonOf(config(), input, 1).map(season => season.id), 'multiple-seasons').toEqual(['wrap', 'ordinary'])
    check(seasonOf(config(), input, 2).map(season => season.id), 'inclusive-season-end', 7, 2).toEqual(['wrap', 'ordinary'])
    check(seasonOf(config(), input, 3).map(season => season.id), 'ordinary-season-end', 7, 3).toEqual(['wrap'])
  })
})

describe('fixed-point modifiers', () => {
  it('combines all seven metrics with exact scopes and neutral fields', () => {
    const input = fixture()
    const match = config()
    const event = scheduled([
      { target: 'demand', bps: 15_000 }, { target: 'budget', bps: 12_500 }, { target: 'sensitivity', bps: 8000 },
      { target: 'supplierCost', bps: 11_000 }, { target: 'leadTime', bps: 20_000 },
      { target: 'deliveryCapacity', bps: 7500 }, { target: 'logistics', bps: 13_000 },
    ])
    const result = modifiersFor(match, input, [event], 4)
    check(result.cohort.get('cohort_north:C01'), 'cohort-metrics', 7, 4).toEqual({ demandBps: 15_000, budgetBps: 15_000, sensitivityBps: 8000 })
    check(result.cohort.get('cohort_south:C01'), 'other-region-season', 7, 4).toEqual({ demandBps: 10_000, budgetBps: 12_000, sensitivityBps: 10_000 })
    check(result.cohort.get('cohort_north:C07'), 'other-category-season', 7, 4).toEqual({ demandBps: 10_000, budgetBps: 12_000, sensitivityBps: 10_000 })
    check([...result.supply], 'supply-metrics', 7, 4).toEqual([['north:C01', { supplierCostBps: 11_000, leadTimeBps: 20_000, deliveryCapacityBps: 7500, logisticsBps: 13_000 }]])
  })

  it('applies season scopes and omits neutral entries', () => {
    const input = fixture()
    input.seasons![0].scope = { regionIds: ['south'], categoryIds: ['C07'] }
    check([...modifiersFor(config(), input, [], 1).cohort], 'season-scope').toEqual([
      ['cohort_south:C07', { demandBps: 10_000, budgetBps: 12_000, sensitivityBps: 10_000 }],
    ])
    input.seasons = []
    check(modifiersFor(config(), input, [], 1), 'empty-modifiers').toEqual({ cohort: new Map(), supply: new Map() })
    const event = scheduled([{ target: 'demand', bps: 20_000 }, { target: 'demand', bps: 5000 }])
    check(modifiersFor(config(), input, [event], 4), 'cancelling-modifiers', 7, 4).toEqual({ cohort: new Map(), supply: new Map() })
  })

  it('applies only the current event phase and ignores warnings', () => {
    const input = { ...fixture(), seasons: [] }
    const event = scheduled([{ target: 'demand', bps: 15_000 }], { phases: [
      { fromRound: 4, toRound: 4, effects: [{ target: 'demand', bps: 15_000 }] },
      { fromRound: 5, toRound: 6, effects: [{ target: 'demand', bps: 8000 }] },
    ] })
    const schedule = [event, scheduled([], { falseWarning: true, phases: [], startRound: 5 })]
    for (const [week, expected] of [[3, undefined], [4, 15_000], [5, 8000], [6, 8000], [7, undefined]] as const) {
      check(modifiersFor(config(), input, schedule, week).cohort.get('cohort_north:C01')?.demandBps, 'phase-modifier', 7, week).toBe(expected)
    }
  })

  it('rounds half up only after multiplying and is independent of effect order', () => {
    const input = { ...fixture(), seasons: [], modifierClampBps: { min: 1, max: 100_000 } }
    for (const [values, expected] of [[[10_001, 5000], 5001], [[10_001, 10_001, 5000], 5001]] as const) {
      const effects = values.map(bps => ({ target: 'demand' as const, bps }))
      for (const order of [effects, [...effects].reverse()]) {
        check(modifiersFor(config(), input, [scheduled(order)], 4).cohort.get('cohort_north:C01')?.demandBps, 'half-up', 7, 4).toBe(expected)
      }
    }
  })

  it('clamps every metric after combining, with defaults for legacy content', () => {
    const input = { ...fixture(), seasons: [], modifierClampBps: undefined }
    const targets = ['demand', 'budget', 'sensitivity', 'supplierCost', 'leadTime', 'deliveryCapacity', 'logistics'] as const
    for (const [bps, expected] of [[50_000, 20_000], [1, 5000]]) {
      const result = modifiersFor(config(), input, [scheduled(targets.map(target => ({ target, bps })))], 4)
      check(Object.values(result.cohort.get('cohort_north:C01')!), 'cohort-clamp', 7, 4).toEqual([expected, expected, expected])
      check(Object.values(result.supply.get('north:C01')!), 'supply-clamp', 7, 4).toEqual([expected, expected, expected, expected])
    }
    const result = modifiersFor(config(), input, [scheduled([{ target: 'demand', bps: 50_000 }, { target: 'demand', bps: 2000 }])], 4)
    check(result.cohort.size, 'clamp-after-multiply', 7, 4).toBe(0)
    const many = scheduled(Array.from({ length: 40 }, () => ({ target: 'demand', bps: 100_000 })))
    check(modifiersFor(config(), input, [many], 4).cohort.get('cohort_north:C01')?.demandBps, 'bigint-no-overflow', 7, 4).toBe(20_000)
  })
})

describe('public market news', () => {
  it('shows active seasons, one-round-ahead warnings, active events and no expired news', () => {
    const input = fixture()
    const event = scheduled([], { phases: [{ fromRound: 4, toRound: 6, effects: [{ target: 'demand', bps: 15_000 }] }] })
    check(newsFor(config(), input, [event], 1), 'season-news').toEqual([{
      kind: 'SEASON', id: 'wrap', name: 'Wrapping season', text: 'Wrapping season',
      regionIds: ['north', 'south'], categoryIds: ['C01', 'C07'], weeksLeft: 6, demandDirection: 'UP',
    }])
    const noSeason = { ...input, seasons: [] }
    check(newsFor(config(), noSeason, [event], 2), 'no-early-warning', 7, 2).toEqual([])
    check(newsFor(config(), noSeason, [event], 3), 'warning-news', 7, 3).toEqual([{
      kind: 'WARNING', id: 'surge', name: 'Surge', text: 'Demand rises, then falls.', regionIds: ['north'], categoryIds: ['C01'], weeksLeft: 0, demandDirection: 'UP',
    }])
    for (const week of [4, 5, 6]) {
      const news = newsFor(config(), noSeason, [event], week)
      check(news[0].kind, 'active-news', 7, week).toBe('EVENT')
      check(news[0].weeksLeft, 'event-weeks-left', 7, week).toBe(7 - week)
    }
    check(newsFor(config(), noSeason, [event], 7), 'expired-news', 7, 7).toEqual([])
    check(newsFor(config(), noSeason, [{ ...event, warned: false }], 3), 'unwarned-no-leak', 7, 3).toEqual([])
    const falseWarning = { ...event, falseWarning: true as const, phases: [] }
    check(newsFor(config(), noSeason, [falseWarning], 3)[0].kind, 'false-warning-news', 7, 3).toBe('WARNING')
    check(newsFor(config(), noSeason, [falseWarning], 4), 'false-warning-no-event', 7, 4).toEqual([])
  })

  it('never leaks beyond the next round across 1000 seeds and emits contract-valid news', () => {
    const input = fixture()
    for (let seed = 0; seed < 1000; seed++) {
      const match = config(seed)
      const schedule = eventSchedule(match, input)
      for (let week = 1; week <= 12; week++) {
        for (const item of newsFor(match, input, schedule, week)) {
          check(MarketNewsSchema.safeParse(item).success, 'news-schema', seed, week).toBe(true)
          if (item.kind === 'SEASON') {
            check(seasonOf(match, input, week).some(season => season.id === item.id), 'season-active', seed, week).toBe(true)
            continue
          }
          const matches = schedule.filter(event => event.eventId === item.id && event.regionId === item.regionIds[0])
          if (item.kind === 'WARNING') {
            check(matches.some(event => event.warned && event.startRound === week + 1), 'warning-no-leak', seed, week).toBe(true)
          } else {
            check(matches.some(event => !event.falseWarning && event.startRound <= week
              && event.phases.some(phase => phase.fromRound <= week && phase.toRound >= week)), 'event-no-leak', seed, week).toBe(true)
          }
        }
      }
    }
  })
})

describe('demandDirection', () => {
  it('ERROR news-direction seed=1 week=1: sign of demand/budget effects only', () => {
    expect(demandDirection([{ target: 'demand', bps: 15_000 }, { target: 'budget', bps: 11_000 }])).toBe('UP')
    expect(demandDirection([{ target: 'demand', bps: 8000 }, { target: 'logistics', bps: 15_000 }])).toBe('DOWN')
    expect(demandDirection([{ target: 'demand', bps: 15_000 }, { target: 'budget', bps: 9000 }])).toBe('MIXED')
    expect(demandDirection([{ target: 'supplierCost', bps: 12_000 }])).toBe('MIXED')
  })
})
