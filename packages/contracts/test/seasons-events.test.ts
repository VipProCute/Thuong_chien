import { describe, expect, it } from 'vitest'
import {
  AlertKindSchema, ContentSchema, EffectSchema, EffectTargetSchema, EventPhaseSchema, EventRulesSchema,
  MarketEventSchema, MarketNewsSchema, MatchConfigSchema, MatchStateSchema, ModifierClampBpsSchema,
  OwnerMatchStateSchema, PlanRequestSchema, PublicContentSchema, SeasonSchema, WeeklyReportSchema,
  fixtureContentMini, fixtureContentSeasonsEvents, fixtureInventoryCase, fixtureMarketNews, fixtureMatchConfig,
} from '../src/index.ts'
import type { Content } from '../src/index.ts'
import { publicContent } from '../../content/src/public.ts'
import { loadContent } from '../../content/src/index.ts'

const season = fixtureContentSeasonsEvents.seasons![0]
const event = fixtureContentSeasonsEvents.events![0]
const initial = fixtureInventoryCase.state
const report = {
  matchId: initial.matchId, companyId: initial.companies[0].id, round: 1,
  kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [],
  revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [],
}
const owner = {
  matchId: initial.matchId, contentVersion: initial.contentVersion, round: initial.round, phase: initial.phase,
  phaseDeadline: initial.phaseDeadline, version: initial.version, company: initial.companies[0], competitors: [],
  inventoryLots: initial.inventoryLots, purchaseOrders: [], gtOrders: initial.gtOrders,
  receivables: [], payables: [], ledgerBalances: initial.ledgerBalances[0],
}
const plan = { contentVersion: fixtureContentMini.contentVersion, regionId: 'industrial', categoryId: 'C07' }

describe('0.7.0 seasons and events', () => {
  it('parses the new content fixture, wrapping seasons and unscoped effects', () => {
    expect(ContentSchema.parse(fixtureContentSeasonsEvents)).toEqual(fixtureContentSeasonsEvents)
    expect(SeasonSchema.parse(season)).toEqual(season)
    expect(MarketEventSchema.parse(event)).toEqual(event)
    for (const scope of [{}, { regionIds: ['industrial'] }, { categoryIds: ['C07'] }]) {
      expect(ContentSchema.safeParse({ ...fixtureContentMini, seasons: [{ ...season, scope }], events: [{ ...event, scope }] }).success).toBe(true)
    }
    expect(SeasonSchema.safeParse({ ...season, fromWeek: 1, toWeek: 52 }).success).toBe(true)
    expect(SeasonSchema.safeParse({ ...season, fromWeek: 1, toWeek: 1 }).success).toBe(true)
    expect(MarketEventSchema.safeParse({ ...event, phases: Array(3).fill({ weeks: 3, effects: Array(8).fill({ target: 'demand', bps: 1 }) }) }).success).toBe(true)
  })

  it('defaults legacy content without enabling events or changing old config/state', () => {
    const { scenarioStarts: _starts, modifierClampBps: _clamp, seasons: _seasons, events: _events, ...legacy } = fixtureContentMini
    expect(ContentSchema.parse(legacy)).toEqual({ ...legacy, scenarioStarts: [], modifierClampBps: { min: 5000, max: 20_000 }, seasons: [], events: [] })
    expect(ContentSchema.parse(legacy).eventRules).toBeUndefined()
    expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
    expect(MatchConfigSchema.parse(fixtureMatchConfig).events).toBeUndefined()
    expect(MatchStateSchema.parse(initial)).toEqual(initial)
    expect(OwnerMatchStateSchema.parse(owner)).toEqual(owner)
    expect(WeeklyReportSchema.parse(report)).toEqual({ ...report, marketNews: [] })
  })

  it('defaults event rules only when present, and accepts probability endpoints', () => {
    const defaults = { firstWeek: 4, gapWeeks: { min: 3, max: 5 }, warningAccuracyBps: 7000 }
    expect(EventRulesSchema.parse({})).toEqual(defaults)
    expect(EventRulesSchema.parse({ gapWeeks: { min: 1, max: 4_294_967_296 } }).gapWeeks.max).toBe(4_294_967_296)
    expect(ContentSchema.parse({ ...fixtureContentMini, eventRules: {} }).eventRules).toEqual(defaults)
    for (const warningAccuracyBps of [0, 10_000]) {
      const rules = { firstWeek: 1, gapWeeks: { min: 1, max: 1 }, warningAccuracyBps }
      expect(EventRulesSchema.parse(rules)).toEqual(rules)
    }
    expect(ModifierClampBpsSchema.parse({ min: 10_000, max: 10_000 })).toEqual({ min: 10_000, max: 10_000 })
  })

  it.each(EffectTargetSchema.options)('parses the %s multiplier at both bps bounds', target => {
    for (const bps of [1, 10_000, 100_000]) {
      expect(EffectSchema.parse({ target, bps })).toEqual({ target, bps })
      expect(ContentSchema.safeParse({ ...fixtureContentMini, seasons: [{ ...season, effects: [{ target, bps }] }], events: [{ ...event, phases: [{ weeks: 1, effects: [{ target, bps }] }] }] }).success).toBe(true)
    }
  })

  it.each([0, -1, 100_001, 1.5, null, '10000', NaN, Infinity])('rejects effect bps %s in both seasons and phases', bps => {
    const effects = [{ target: 'demand', bps }]
    expect(EffectSchema.safeParse(effects[0]).success).toBe(false)
    expect(ContentSchema.safeParse({ ...fixtureContentMini, seasons: [{ ...season, effects }] }).success).toBe(false)
    expect(ContentSchema.safeParse({ ...fixtureContentMini, events: [{ ...event, phases: [{ weeks: 1, effects }] }] }).success).toBe(false)
  })

  it.each([
    { target: 'unknown', bps: 10_000 }, { target: 'demand', bps: 10_000, extra: true },
  ])('rejects invalid effect shape %j', effect => {
    expect(ContentSchema.safeParse({ ...fixtureContentMini, seasons: [{ ...season, effects: [effect] }] }).success).toBe(false)
    expect(ContentSchema.safeParse({ ...fixtureContentMini, events: [{ ...event, phases: [{ weeks: 1, effects: [effect] }] }] }).success).toBe(false)
  })

  it.each([
    { fromWeek: 0 }, { fromWeek: 53 }, { toWeek: 53 }, { toWeek: 0 }, { fromWeek: 1.5 },
    { effects: [] }, { effects: Array(9).fill({ target: 'demand', bps: 10_000 }) },
    { name: '' }, { name: 'x'.repeat(121) }, { id: '../bad' }, { scope: { extra: true } },
  ])('rejects invalid season fields %j', patch => {
    expect(SeasonSchema.safeParse({ ...season, ...patch }).success).toBe(false)
  })

  it.each([
    { phases: [] }, { phases: Array(4).fill(event.phases[0]) },
    { phases: [{ weeks: 0, effects: season.effects }] }, { phases: [{ weeks: 4, effects: season.effects }] },
    { phases: [{ weeks: 1.5, effects: season.effects }] }, { phases: [{ weeks: 1, effects: [] }] },
    { phases: [{ weeks: 1, effects: Array(9).fill(season.effects[0]) }] },
    { weight: 0 }, { weight: 1.5 }, { name: 'x'.repeat(121) },
    { newsText: '' }, { newsText: 'x'.repeat(241) }, { id: '' },
  ])('rejects invalid event fields %j', patch => {
    expect(MarketEventSchema.safeParse({ ...event, ...patch }).success).toBe(false)
  })

  it('keeps phase and rule objects strict', () => {
    expect(EventPhaseSchema.safeParse({ ...event.phases[0], extra: true }).success).toBe(false)
    for (const patch of [
      { firstWeek: 0 }, { firstWeek: 1.5 }, { firstWeek: 13 }, { gapWeeks: { min: 5, max: 3 } },
      { gapWeeks: { min: 0, max: 3 } }, { gapWeeks: { min: 3, max: 3.5 } },
      { gapWeeks: { min: 1, max: 4_294_967_297 } },
      { warningAccuracyBps: -1 }, { warningAccuracyBps: 10_001 }, { warningAccuracyBps: 0.5 }, { extra: true },
    ]) expect(EventRulesSchema.safeParse(patch).success).toBe(false)
  })

  const invalidContent: [string, (content: Content) => void, string][] = [
    ['duplicate seasons', c => { c.seasons!.push(c.seasons![0]) }, 'Duplicate seasons'],
    ['duplicate events', c => { c.events!.push(c.events![0]) }, 'Duplicate events'],
    ['duplicate scenario starts', c => { c.scenarioStarts = [1, 1] }, 'Duplicate scenarioStarts'],
    ['unknown season region', c => { c.seasons![0].scope.regionIds = ['missing'] }, 'Unknown seasons region'],
    ['unknown event region', c => { c.events![0].scope.regionIds = ['missing'] }, 'Unknown events region'],
    ['unknown season category', c => { c.seasons![0].scope.categoryIds = ['C99'] }, 'Unknown seasons category'],
    ['unknown event category', c => { c.events![0].scope.categoryIds = ['C99'] }, 'Unknown events category'],
  ]
  it.each(invalidContent)('rejects %s in content refinement', (_name, mutate, message) => {
    const content = structuredClone(fixtureContentSeasonsEvents)
    mutate(content)
    const parsed = ContentSchema.safeParse(content)
    expect(parsed.success).toBe(false)
    if (!parsed.success) expect(parsed.error.issues).toContainEqual(expect.objectContaining({ message }))
  })

  it('bounds scenario starts and modifier clamp around neutral', () => {
    for (const scenarioStarts of [[0], [53], [1.5]]) expect(ContentSchema.safeParse({ ...fixtureContentMini, scenarioStarts }).success).toBe(false)
    for (const modifierClampBps of [{ min: 10_001, max: 20_000 }, { min: 5000, max: 9999 }, { min: 20_000, max: 5000 }, { min: 0, max: 20_000 }, { min: 5000.5, max: 20_000 }]) {
      expect(ContentSchema.safeParse({ ...fixtureContentMini, modifierClampBps }).success).toBe(false)
    }
  })

  it('strips event definitions and hidden demand from public schemas and the content helper', () => {
    const full = { ...fixtureContentSeasonsEvents, market: { categories: [], localSupply: [] } }
    for (const hidden of ['events', 'cohorts', 'market', 'eventRules']) expect(PublicContentSchema.shape).not.toHaveProperty(hidden)
    expect(PublicContentSchema.safeParse(full).success).toBe(false) // strict: a leak is an error, not silently dropped
    const helperProjection = publicContent(full)
    const projected = PublicContentSchema.parse(helperProjection)
    expect(projected).toEqual(helperProjection)
    expect(PublicContentSchema.safeParse({ ...helperProjection, eventRules: full.eventRules }).success).toBe(false)
    for (const value of [projected, helperProjection]) {
      for (const hidden of ['events', 'cohorts', 'market', 'eventRules']) expect(value).not.toHaveProperty(hidden)
      expect(value.seasons).toEqual(full.seasons)
      expect(JSON.stringify(value)).not.toContain(event.newsText)
    }
  })

  it('accepts An Phú public content but rejects leaked event rules', () => {
    const full = loadContent('an-phu-m1')
    const projected = publicContent(full)
    expect(full.eventRules).toBeDefined()
    expect(PublicContentSchema.parse(projected)).toEqual(projected)
    expect(PublicContentSchema.safeParse({ ...projected, eventRules: full.eventRules }).success).toBe(false)
  })

  it('parses match and tester flags without validating forceEventId against unrelated content', () => {
    for (const events of ['off', 'on'] as const) {
      for (const startWeekOfYear of [1, 52]) {
        const config = { ...fixtureMatchConfig, startWeekOfYear, events }
        expect(MatchConfigSchema.parse(config)).toEqual(config)
        const request = PlanRequestSchema.parse({ ...plan, startWeekOfYear, events, forceEventId: 'runner_checks_this' })
        expect(request).toMatchObject({ startWeekOfYear, events, forceEventId: 'runner_checks_this' })
      }
    }
    expect(PlanRequestSchema.parse(plan).events).toBe('off')
    expect(PlanRequestSchema.parse(plan).startWeekOfYear).toBeUndefined()
    expect(PlanRequestSchema.parse(plan).forceEventId).toBeUndefined()
    for (const patch of [{ startWeekOfYear: 0 }, { startWeekOfYear: 53 }, { startWeekOfYear: 1.5 }, { events: 'auto' }, { events: null }]) {
      expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, ...patch }).success).toBe(false)
      expect(PlanRequestSchema.safeParse({ ...plan, ...patch }).success).toBe(false)
    }
    for (const forceEventId of ['', '../event', 'x'.repeat(81), null]) expect(PlanRequestSchema.safeParse({ ...plan, forceEventId }).success).toBe(false)
  })

  it.each(['SEASON', 'EVENT', 'WARNING'] as const)('shares %s news between weekly reports and PREPARE projections', kind => {
    const news = { ...fixtureMarketNews, kind }
    expect(MarketNewsSchema.parse(news)).toEqual(news)
    expect(WeeklyReportSchema.parse({ ...report, marketNews: [news] }).marketNews).toEqual([news])
    expect(OwnerMatchStateSchema.parse({ ...owner, marketNews: [news] }).marketNews).toEqual([news])
    expect(OwnerMatchStateSchema.safeParse({ ...owner, marketNews: Array(8).fill(news) }).success).toBe(true)
    expect(OwnerMatchStateSchema.safeParse({ ...owner, marketNews: Array(9).fill(news) }).success).toBe(false)
  })

  it('bounds news fields and accepts the new actionable alert kind', () => {
    expect(AlertKindSchema.parse('MARKET_EVENT')).toBe('MARKET_EVENT')
    expect(WeeklyReportSchema.safeParse({ ...report, alerts: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', kind: 'MARKET_EVENT', message: fixtureMarketNews.text }] }).success).toBe(true)
    expect(MarketNewsSchema.safeParse({ ...fixtureMarketNews, weeksLeft: 0 }).success).toBe(true)
    for (const patch of [
      { kind: 'FUTURE' }, { id: '' }, { name: 'x'.repeat(121) }, { text: 'x'.repeat(241) },
      { regionIds: ['bad region'] }, { categoryIds: ['bad category'] }, { weeksLeft: -1 }, { weeksLeft: 1.5 }, { startRound: 8 },
    ]) {
      const news = { ...fixtureMarketNews, ...patch }
      expect(WeeklyReportSchema.safeParse({ ...report, marketNews: [news] }).success).toBe(false)
      expect(OwnerMatchStateSchema.safeParse({ ...owner, marketNews: [news] }).success).toBe(false)
    }
  })
})
