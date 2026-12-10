import { describe, expect, it } from 'vitest'
import {
  ContentSchema, FinalRankedResultSchema, MatchScoringSchema, MatchStateSchema, RankedCompanySchema,
  RankedCompanyV2Schema, ScoreV2PartsSchema, ScoringV2Schema, ScoringWeekSchema, seatAvailable,
  fixtureBetaScoring, fixtureContentMini, fixtureFinalRankedResult, fixtureInventoryCase,
  type Content, type RankedCompanyV2, type ScoreV2Parts, type ScoringV2,
} from '../src/index.ts'

const seatPar: ScoringV2['seatPar'] = ([1, 2, 3] as const).map(occupancy => ({
  regionId: 'industrial', categoryId: 'C07', occupancy, profitVnd: 520_000_000,
}))
const scoringV2: ScoringV2 = { costOfCapitalBps: 1000, seatPar }
const content: Content = { ...fixtureContentMini,
  scoringTargets: { equityVnd: 1_000_000_000, cumulativeProfitVnd: 500_000_000, marketShareBps: 1250 }, scoringV2 }
const componentsBps: ScoreV2Parts = { profitVsPar: 11_000, seatShare: 10_000, capital: 12_000, resilience: 10_000 }
const v2: RankedCompanyV2 = { tier: 'S', parProfitVnd: 520_000_000, profitVsParBps: 11_000, seatShareBps: 10_000,
  evaVnd: -1, componentsBps, weightedPartsBps: { profitVsPar: 5500, seatShare: 2000, capital: 1800, resilience: 1500 } }
const rank = fixtureFinalRankedResult.rankings[0]
const week = fixtureBetaScoring.weeks[0]
const metrics = week.companies[0]

function twoCategoryContent(): Content {
  return { ...content,
    categories: [...content.categories, { ...content.categories[0], id: 'C08', storage: 'chilled' }],
    skus: [...content.skus, { ...content.skus[0], id: 'chilled_sku', categoryId: 'C08' }],
    cohorts: content.cohorts.map(cohort => ({ ...cohort,
      weeklyEnvelopeVnd: { ...cohort.weeklyEnvelopeVnd, C08: 0 }, weeklyDemandUnits: { ...cohort.weeklyDemandUnits, C08: 0 } })),
  }
}

describe('T316a scoring v2 contracts', () => {
  it('ERROR v1 shapes remain unchanged and optional fields insert no defaults seed=1 week=1', () => {
    const legacyWeek = { round: week.round, totalMarketSellOutVnd: week.totalMarketSellOutVnd,
      companies: [{ netProfitVnd: metrics.netProfitVnd, mandatoryOpexVnd: metrics.mandatoryOpexVnd,
        operatingCashFlowVnd: metrics.operatingCashFlowVnd, debtServiceDueVnd: metrics.debtServiceDueVnd,
        companyId: metrics.companyId, shelfValueSold: metrics.shelfValueSold }] }
    for (const [schema, fixture] of [
      [ContentSchema, fixtureContentMini], [ScoringWeekSchema, legacyWeek], [RankedCompanySchema, rank],
      [FinalRankedResultSchema, fixtureFinalRankedResult],
    ] as const) {
      const before = JSON.stringify(fixture)
      expect(JSON.stringify(schema.parse(fixture))).toBe(before)
      expect(JSON.stringify(fixture)).toBe(before)
    }
    const state = { ...fixtureInventoryCase.state, phase: 'REPORT' as const, phaseDeadline: null, scoring: fixtureBetaScoring }
    expect(MatchScoringSchema.parse(fixtureBetaScoring)).toEqual(fixtureBetaScoring)
    expect(MatchStateSchema.parse(state)).toEqual(state)
    expect(ContentSchema.parse(fixtureContentMini)).not.toHaveProperty('scoringV2')
    expect(RankedCompanySchema.parse(rank)).not.toHaveProperty('v2')
    expect(ScoringWeekSchema.parse(week).companies[0]).not.toHaveProperty('regionId')
    expect(ScoringWeekSchema.parse(week).companies[0]).not.toHaveProperty('categoryId')
  })

  it('ERROR scoring v2 accepts all occupancy buckets and bounded capital costs', () => {
    for (const costOfCapitalBps of [0, 1000, 5000]) {
      const value = { ...scoringV2, costOfCapitalBps }
      expect(ScoringV2Schema.parse(value)).toEqual(value)
      expect(ContentSchema.parse({ ...content, scoringV2: value }).scoringV2).toEqual(value)
    }
    for (const profitVnd of [Number.MIN_SAFE_INTEGER, -600_000_000, -1, 0, 1, Number.MAX_SAFE_INTEGER]) {
      const value = { ...scoringV2, seatPar: seatPar.map(row => ({ ...row, profitVnd })) }
      expect(ScoringV2Schema.parse(value)).toEqual(value)
      expect(ContentSchema.parse({ ...content, scoringV2: value }).scoringV2).toEqual(value)
    }
  })

  it('ERROR scoring v2 accepts an optional bounded seat-share window without inserting a default', () => {
    expect(JSON.stringify(ScoringV2Schema.parse(scoringV2))).toBe(JSON.stringify(scoringV2))
    expect(ScoringV2Schema.parse(scoringV2)).not.toHaveProperty('seatShareWeeks')
    for (const seatShareWeeks of [1, 4, 52]) {
      const value = { ...scoringV2, seatShareWeeks }
      expect(ScoringV2Schema.parse(value)).toEqual(value)
      expect(ContentSchema.parse({ ...content, scoringV2: value }).scoringV2).toEqual(value)
    }
    for (const seatShareWeeks of [0, 53, 1.5, '4', null, NaN, Infinity]) {
      expect(ScoringV2Schema.safeParse({ ...scoringV2, seatShareWeeks }).success).toBe(false)
    }
  })

  it('ERROR scoring v2 rejects malformed config and annual par overflow', () => {
    for (const costOfCapitalBps of [-1, 5001, 0.5, '1000', null, NaN, Infinity]) {
      expect(ScoringV2Schema.safeParse({ ...scoringV2, costOfCapitalBps }).success).toBe(false)
    }
    for (const patch of [
      { occupancy: 0 }, { occupancy: 4 }, { occupancy: 1.5 }, { occupancy: '1' },
      ...[1.5, -1.5, Number.MIN_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER + 1, Infinity, -Infinity, NaN, '1'].map(profitVnd => ({ profitVnd })),
      { regionId: '../invalid' }, { categoryId: '' }, { extra: true },
    ]) expect(ScoringV2Schema.safeParse({ ...scoringV2, seatPar: [{ ...seatPar[0], ...patch }] }).success).toBe(false)
    for (const value of [{ ...scoringV2, extra: true }, { seatPar }, { ...scoringV2, seatPar: null },
      { ...scoringV2, seatPar: [...seatPar, seatPar[0]] }]) {
      expect(ScoringV2Schema.safeParse(value).success).toBe(false)
    }
  })

  it('ERROR content rejects missing targets, foreign IDs, duplicates and every missing occupancy', () => {
    const { scoringTargets: _targets, ...withoutTargets } = content
    expect(ContentSchema.safeParse(withoutTargets).success).toBe(false)
    for (const row of [{ ...seatPar[0], regionId: 'missing' }, { ...seatPar[0], categoryId: 'missing' }, seatPar[0]]) {
      expect(ContentSchema.safeParse({ ...content, scoringV2: { ...scoringV2, seatPar: [...seatPar, row] } }).success).toBe(false)
    }
    for (const missing of [1, 2, 3]) {
      const value = { ...content, scoringV2: { ...scoringV2, seatPar: seatPar.filter(row => row.occupancy !== missing) } }
      const result = ContentSchema.safeParse(value)
      expect(result.success).toBe(false)
      if (!result.success) expect(result.error.issues.some(issue => issue.message.includes(`industrial/C07/${missing}`))).toBe(true)
    }
    expect(ContentSchema.safeParse({ ...content, scoringV2: { ...scoringV2, seatPar: [] } }).success).toBe(false)
  })

  it('ERROR par coverage includes wholly omitted playable categories but skips incompatible seats', () => {
    const value = twoCategoryContent()
    expect(seatAvailable(value, 'industrial', 'C08')).toBe(false)
    expect(ContentSchema.parse(value)).toEqual(value)
    value.outlets = value.outlets.map(outlet => ({ ...outlet,
      storageCapabilities: { ambient: true, chilled: true, frozen: false, fresh: false } }))
    expect(seatAvailable(value, 'industrial', 'C08')).toBe(true)
    expect(ContentSchema.safeParse(value).success).toBe(false)
    value.scoringV2 = { ...scoringV2, seatPar: [...seatPar, ...seatPar.map(row => ({ ...row, categoryId: 'C08' }))] }
    expect(ContentSchema.parse(value)).toEqual(value)
  })

  it('ERROR par coverage includes wholly omitted playable regions but skips closed regions', () => {
    const value = structuredClone(content)
    value.regions.push({ ...value.regions[0], id: 'second_region', open: false })
    value.clusters.push({ ...value.clusters[0], id: 'second_cluster', regionId: 'second_region' })
    value.outlets.push(...content.outlets.map(outlet => ({ ...outlet, id: `second_${outlet.id}`, clusterId: 'second_cluster' })))
    value.cohorts.push({ ...value.cohorts[0], id: 'second_cohort', regionId: 'second_region', clusterId: 'second_cluster' })
    expect(seatAvailable(value, 'second_region', 'C07')).toBe(false)
    expect(ContentSchema.parse(value)).toEqual(value)
    value.regions[1].open = true
    expect(seatAvailable(value, 'second_region', 'C07')).toBe(true)
    expect(ContentSchema.safeParse(value).success).toBe(false)
    value.scoringV2 = { ...scoringV2, seatPar: [...seatPar, ...seatPar.map(row => ({ ...row, regionId: 'second_region' }))] }
    expect(ContentSchema.parse(value)).toEqual(value)
  })

  it('ERROR weekly scoring accepts paired seats and rejects partial or invalid IDs seed=1 week=1', () => {
    const companies = [{ ...metrics, regionId: 'industrial', categoryId: 'C07' }]
    const value = { ...week, companies }
    expect(ScoringWeekSchema.parse(value)).toEqual(value)
    const state = { ...fixtureInventoryCase.state, phase: 'REPORT' as const, phaseDeadline: null,
      scoring: { ...fixtureBetaScoring, weeks: [value] } }
    expect(MatchStateSchema.parse(state)).toEqual(state)
    for (const patch of [{ regionId: 'industrial' }, { categoryId: 'C07' },
      { regionId: null, categoryId: 'C07' }, { regionId: '', categoryId: 'C07' },
      { regionId: 'industrial', categoryId: '../bad' }]) {
      expect(ScoringWeekSchema.safeParse({ ...week, companies: [{ ...metrics, ...patch }] }).success).toBe(false)
    }
  })

  it('ERROR v2 parts accept endpoints and reject out-of-range, missing or extra components', () => {
    for (const key of Object.keys(componentsBps) as (keyof ScoreV2Parts)[]) {
      for (const value of [0, 20_000]) expect(ScoreV2PartsSchema.safeParse({ ...componentsBps, [key]: value }).success).toBe(true)
      for (const value of [-1, 20_001, 0.5, Infinity, NaN, '10000', null, undefined]) {
        const parts = { ...componentsBps, [key]: value }
        expect(ScoreV2PartsSchema.safeParse(parts).success).toBe(false)
        expect(RankedCompanyV2Schema.safeParse({ ...v2, componentsBps: parts }).success).toBe(false)
        expect(RankedCompanyV2Schema.safeParse({ ...v2, weightedPartsBps: parts }).success).toBe(false)
      }
    }
    expect(ScoreV2PartsSchema.safeParse({ ...componentsBps, equity: 1 }).success).toBe(false)
    expect(ScoreV2PartsSchema.safeParse({ equity: 0, profit: 0, marketShare: 0, resilience: 0 }).success).toBe(false)
  })

  it('ERROR v2 rank accepts tiers, zero displayed par and signed safe EVA; rejects overflow seed=1 week=52', () => {
    for (const tier of ['S', 'A', 'B', 'C', 'D']) expect(RankedCompanyV2Schema.safeParse({ ...v2, tier }).success).toBe(true)
    for (const parProfitVnd of [-600_000_000, 0, 1, Number.MAX_SAFE_INTEGER]) {
      for (const evaVnd of [Number.MIN_SAFE_INTEGER, -1, 0, Number.MAX_SAFE_INTEGER]) {
        expect(RankedCompanyV2Schema.safeParse({ ...v2, parProfitVnd, evaVnd }).success).toBe(true)
      }
    }
    for (const patch of [{ tier: 'E' }, { tier: null }, { parProfitVnd: 0.5 },
      { parProfitVnd: Number.MAX_SAFE_INTEGER + 1 }, { evaVnd: Number.MIN_SAFE_INTEGER - 1 },
      { evaVnd: Number.MAX_SAFE_INTEGER + 1 }, { evaVnd: 0.5 }, { evaVnd: Infinity },
      { profitVsParBps: -1 }, { profitVsParBps: 20_001 }, { seatShareBps: -1 }, { seatShareBps: 20_001 },
      { componentsBps: undefined }, { weightedPartsBps: undefined }, { extra: true }]) {
      expect(RankedCompanyV2Schema.safeParse({ ...v2, ...patch }).success).toBe(false)
    }
  })

  it('ERROR v2 weighted sum takes precedence while legacy transparency fields stay required seed=1 week=52', () => {
    const value = { ...rank, v2, scoreBps: 10_800 }
    expect(RankedCompanySchema.parse(value)).toEqual(value)
    expect(FinalRankedResultSchema.parse({ round: 52, rankings: [value] }).rankings[0]).toEqual(value)
    expect(RankedCompanySchema.safeParse({ ...rank, v2 }).success).toBe(false)
    expect(RankedCompanySchema.safeParse({ ...value, scoreBps: 10_801 }).success).toBe(false)
    expect(RankedCompanySchema.safeParse({ ...value, componentsBps: undefined }).success).toBe(false)
    expect(RankedCompanySchema.safeParse({ ...value, weightedPartsBps: undefined }).success).toBe(false)
    expect(RankedCompanySchema.safeParse({ ...value, v2: null }).success).toBe(false)
    expect(RankedCompanySchema.safeParse({ ...rank, scoreBps: 10_800 }).success).toBe(false)
    expect(RankedCompanySchema.safeParse({ ...value, v2: { ...v2,
      weightedPartsBps: { profitVsPar: 20_000, seatShare: 20_000, capital: 20_000, resilience: 20_000 } }, scoreBps: 80_000 }).success).toBe(false)
  })
})
