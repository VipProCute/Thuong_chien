import { expect, it } from 'vitest'
import { ContentSchema, StorageSchema } from '../src/content.ts'
import { CompanyProfileSchema, CompanySchema, MarketMemorySchema, MatchConfigSchema, MatchStateSchema, ScoringCompanySchema, ScoringWeekSchema } from '../src/state.ts'
import { DraftSchema, RoundSchema } from '../src/commands.ts'
import { LedgerEntrySchema } from '../src/ledger.ts'
import { FinalRankedResultSchema, RankedCompanySchema, WeeklyReportSchema } from '../src/report.ts'
import { CreateMatchRequestSchema, CreateRoomRequestSchema, GetReportResponseSchema, OwnerMatchStateSchema, PublicContentSchema, ReadyResponseSchema, ReportAckRequestSchema, RoomViewSchema, RoundParamsSchema } from '../src/api.ts'
import { PlanRequestSchema, PlanWeekSchema } from '../src/plan.ts'
import { fixtureBetaMarketMemory, fixtureBetaScoring, fixtureContentMini, fixtureContentSeasonsEvents, fixtureFinalRankedResult, fixtureInventoryCase, fixtureMatchConfig } from '../src/fixtures.ts'
import { publicContent } from '../../content/src/public.ts'

const initial = fixtureInventoryCase.state
const company = initial.companies[0]
const owner = {
  matchId: initial.matchId, contentVersion: initial.contentVersion, round: 1, phase: 'REPORT', phaseDeadline: null, version: 1,
  company, competitors: [], inventoryLots: initial.inventoryLots, purchaseOrders: [], gtOrders: initial.gtOrders,
  receivables: [], payables: [], ledgerBalances: initial.ledgerBalances[0],
}
const report = {
  matchId: initial.matchId, companyId: company.id, round: 1,
  kpi: { cash: company.cash, profitLastWeek: -10_000, marketShareBps: 8000 }, alerts: [], clusterSku: [],
  revenue: 600_000, shelfValueSold: 480_000, cashCollected: 0, receivablesOpen: 600_000, wages: 20_000, competitors: [], marketNews: [],
}
const metrics = fixtureBetaScoring.weeks[0].companies[0]
const plan = { contentVersion: initial.contentVersion, regionId: 'industrial', categoryId: 'C07' }

it('legacy fixtures parse unchanged without mutation or Beta defaults seed=1 week=1', () => {
  for (const [schema, fixture] of [
    [ContentSchema, fixtureContentMini], [ContentSchema, fixtureContentSeasonsEvents],
    [MatchConfigSchema, fixtureMatchConfig], [MatchStateSchema, initial],
    [OwnerMatchStateSchema, owner], [WeeklyReportSchema, report],
  ] as const) {
    const saved = JSON.stringify(fixture)
    expect(schema.parse(fixture)).toEqual(fixture)
    expect(JSON.stringify(fixture)).toBe(saved)
  }
})

for (const weeks of [12, 26, 52]) {
  it(`duration ${weeks} reaches config, API, reports, history, plans and ledger seed=1 week=${weeks}`, () => {
    expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, weeks }).weeks).toBe(weeks)
    expect(CreateMatchRequestSchema.parse({ contentVersion: initial.contentVersion, weeks }).weeks).toBe(weeks)
    expect(CreateRoomRequestSchema.parse({ contentVersion: initial.contentVersion, displayName: 'Player', weeks }).weeks).toBe(weeks)
    expect(RoomViewSchema.parse({ matchId: initial.matchId, status: 'ACTIVE', isHost: false, weeks, seats: [{ name: 'Player', ready: true, connected: true, you: true }] }).weeks).toBe(weeks)
    expect(OwnerMatchStateSchema.parse({ ...owner, round: weeks, weeks }).round).toBe(weeks)
    const history = Array.from({ length: weeks }, (_, i) => ({ round: i + 1, priceIndexBps: 10_000, packsSold: 0, revenueVnd: 0, stockoutDays: 0 }))
    expect(MatchStateSchema.parse({ ...initial, round: weeks, companyHistory: { [company.id]: history } }).companyHistory?.[company.id]).toHaveLength(weeks)
    expect(RoundParamsSchema.parse({ id: initial.matchId, n: String(weeks) }).n).toBe(weeks)
    expect(ReportAckRequestSchema.parse({ round: weeks }).round).toBe(weeks)
    expect(DraftSchema.parse({ round: weeks, expectedVersion: 0, idempotencyKey: 'beta_draft', commands: [] }).round).toBe(weeks)
    expect(WeeklyReportSchema.parse({ ...report, round: weeks }).round).toBe(weeks)
    expect(PlanRequestSchema.parse({ ...plan, weeks }).weeks).toBe(weeks)
    const stat = { p10: 0, median: 0, p90: 0 }
    expect(PlanWeekSchema.parse({ week: weeks, profit: stat, cash: stat, revenue: stat, shareBps: stat, alerts: stat, stockoutDays: stat, npcShareBps: {} }).week).toBe(weeks)
    expect(ContentSchema.parse({ ...fixtureContentSeasonsEvents, eventRules: { firstWeek: weeks } }).eventRules?.firstWeek).toBe(weeks)
    expect(LedgerEntrySchema.parse({ txId: 'beta_tx', companyId: company.id, week: weeks, day: 7, cause: 'Beta', lines: [{ account: 'cash', debit: 1, credit: 0 }, { account: 'equity', debit: 0, credit: 1 }] }).week).toBe(weeks)
  })
}
it('duration defaults stay legacy and invalid weeks/routes are rejected seed=1 week=52', () => {
  const { weeks: _weeks, ...legacy } = fixtureMatchConfig
  expect(MatchConfigSchema.parse(legacy).weeks).toBe(12)
  expect(PlanRequestSchema.parse(plan).weeks).toBe(12)
  expect(PlanRequestSchema.parse({ ...plan, weeks: 13 }).weeks).toBe(13) // partial tester runs remain valid
  expect(CreateMatchRequestSchema.parse({ contentVersion: initial.contentVersion })).not.toHaveProperty('weeks')
  expect(OwnerMatchStateSchema.parse(owner)).not.toHaveProperty('weeks')
  for (const weeks of [0, 13, 25, 27, 51, 53, 52.5, '52', null]) {
    expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, weeks }).success).toBe(false)
    expect(CreateMatchRequestSchema.safeParse({ contentVersion: initial.contentVersion, weeks }).success).toBe(false)
    expect(CreateRoomRequestSchema.safeParse({ contentVersion: initial.contentVersion, displayName: 'Player', weeks }).success).toBe(false)
  }
  for (const round of [0, 53, 1.5, '52']) expect(RoundSchema.safeParse(round).success).toBe(false)
  for (const n of ['0', '53', '052', '52.0', ' 52', '52\n']) expect(RoundParamsSchema.safeParse({ id: initial.matchId, n }).success).toBe(false)
  expect(MatchStateSchema.safeParse({ ...initial, round: 53 }).success).toBe(false)
  expect(WeeklyReportSchema.safeParse({ ...report, round: 53 }).success).toBe(false)
  expect(PlanRequestSchema.safeParse({ ...plan, weeks: 53 }).success).toBe(false)
  expect(ContentSchema.safeParse({ ...fixtureContentMini, eventRules: { firstWeek: 53 } }).success).toBe(false)
  expect(OwnerMatchStateSchema.safeParse({ ...owner, weeks: 12, round: 13 }).success).toBe(false)
})

it('five regions support twelve opening outlets for all eight companies seed=1 week=1', () => {
  const content = structuredClone(fixtureContentMini)
  content.startingOutletCount = 12
  content.regions = Array.from({ length: 5 }, (_, i) => ({ ...content.regions[0], id: `region_${i}`, publicProfile: undefined, outletCount: 96,
    baseWeeklyWageVndByRole: { sales: 1_000_000, warehouse: 800_000, admin: 900_000 } }))
  content.clusters = content.regions.map(region => ({ id: `cluster_${region.id}`, regionId: region.id, name: region.name, position: { x: 100, y: 100 } }))
  content.outlets = content.clusters.flatMap(cluster => Array.from({ length: 96 }, (_, i) => ({ ...fixtureContentMini.outlets[0], id: `${cluster.id}_${i}`, clusterId: cluster.id })))
  content.cohorts = content.clusters.map(cluster => ({ ...fixtureContentMini.cohorts[0], id: `cohort_${cluster.id}`, clusterId: cluster.id, regionId: cluster.regionId }))
  content.categories[0].publicProfile = undefined
  const parsed = ContentSchema.parse(content)
  expect(parsed.regions).toHaveLength(5)
  expect(parsed.outlets).toHaveLength(480)
  expect(parsed.startingOutletCount).toBe(12)
  expect(ContentSchema.safeParse({ ...content, regions: [{ ...content.regions[0], baseWeeklyWageVndByRole: { sales: -1, warehouse: 0, admin: 0 } }, ...content.regions.slice(1)] }).success).toBe(false)
  expect(ContentSchema.safeParse({ ...fixtureContentMini, clusters: [{ ...fixtureContentMini.clusters[0], position: { x: 1001, y: 0 } }] }).success).toBe(false)
})
it('storage flags and all seven NPC profile ids parse without changing old ids seed=1 week=1', () => {
  for (const storage of StorageSchema.options) {
    const content = { ...fixtureContentMini, categories: [{ ...fixtureContentMini.categories[0], storage }],
      outlets: fixtureContentMini.outlets.map(outlet => ({ ...outlet, storage, storageCapabilities: { ambient: true, chilled: true, frozen: true, fresh: true } })) }
    expect(ContentSchema.parse(content).categories[0].storage).toBe(storage)
    expect(ContentSchema.safeParse({ ...content, outlets: [{ ...content.outlets[0], storageCapabilities: { ...content.outlets[0].storageCapabilities, [storage]: false } }, ...content.outlets.slice(1)] }).success).toBe(false)
  }
  expect(ContentSchema.safeParse({ ...fixtureContentMini, outlets: [{ ...fixtureContentMini.outlets[0], storageCapabilities: { ambient: true, chilled: true } }] }).success).toBe(false)
  for (const profile of ['PLAYER', 'COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED']) {
    expect(CompanySchema.parse({ ...company, profile }).profile).toBe(profile)
  }
  expect(CompanyProfileSchema.options).toHaveLength(8)
  expect(CompanySchema.safeParse({ ...company, profile: 'UNKNOWN' }).success).toBe(false)
})

const choiceContent = {
  ...fixtureContentMini,
  cohorts: [{ ...fixtureContentMini.cohorts[0], weeklyWalletVnd: 15_000, maxTransactionVnd: 12_000 }],
  skus: [{ ...fixtureContentMini.skus[0], choice: { comparisonGroupId: 'meal', brandId: 'brand_mini', mixWeight: 1, qualityBps: 5000 } },
    { ...fixtureContentMini.skus[0], id: 'other_meal', choice: { comparisonGroupId: 'other_meal', brandId: 'brand_mini', mixWeight: 1, qualityBps: 5000 } }],
  market: { categories: [{ categoryId: 'C07', noBuyWeightBps: 1000, supplierBetaBps: 10_000,
    brandWeightBps: 2000, serviceWeightBps: 1000,
    substitution: { sameOutletBps: 4500, otherOutletBps: 3100, deferBps: 1500, abandonBps: 900, maxDeferralDays: 7 },
    pantry: { maxWeeks: 4, capacityUnitsPerHousehold: 10, weeklyDecayBps: 0 } }],
    regions: [{ regionId: 'industrial', storeChoiceLambdaBps: 8000, distancePenaltyBps: 1000 }],
    substitutions: [{ fromGroupId: 'meal', toGroupId: 'other_meal', weightBps: 5000 }], localSupply: [] },
}
it('Beta choice inputs are validated and calibration remains hidden seed=1 week=1', () => {
  expect(ContentSchema.parse(choiceContent)).toEqual(choiceContent)
  const projected = publicContent(choiceContent)
  expect(PublicContentSchema.parse(projected)).toEqual(projected)
  for (const field of ['cohorts', 'market']) {
    expect(projected).not.toHaveProperty(field)
    expect(PublicContentSchema.safeParse({ ...projected, [field]: choiceContent[field as 'cohorts' | 'market'] }).success).toBe(false)
  }
  const category = choiceContent.market.categories[0]
  for (const patch of [
    { substitution: { ...category.substitution, deferBps: 1501 } },
    { substitution: { ...category.substitution, sameOutletBps: -1 } },
    { substitution: { ...category.substitution, maxDeferralDays: 0 } },
    { pantry: { ...category.pantry, maxWeeks: 53 } }, { pantry: { ...category.pantry, weeklyDecayBps: 10_001 } },
    { pantry: { ...category.pantry, capacityUnitsPerHousehold: 1.5 } }, { brandWeightBps: Number.MAX_SAFE_INTEGER + 1 },
  ]) expect(ContentSchema.safeParse({ ...choiceContent, market: { ...choiceContent.market, categories: [{ ...category, ...patch }] } }).success).toBe(false)
  for (const regions of [[{ regionId: 'missing', storeChoiceLambdaBps: 8000, distancePenaltyBps: 0 }],
    [{ ...choiceContent.market.regions[0], storeChoiceLambdaBps: 0 }], [{ ...choiceContent.market.regions[0], storeChoiceLambdaBps: 10_001 }],
    [...choiceContent.market.regions, ...choiceContent.market.regions]]) {
    expect(ContentSchema.safeParse({ ...choiceContent, market: { ...choiceContent.market, regions } }).success).toBe(false)
  }
  for (const substitutions of [[{ fromGroupId: 'meal', toGroupId: 'missing', weightBps: 1 }],
    [{ fromGroupId: 'meal', toGroupId: 'meal', weightBps: 1 }], [...choiceContent.market.substitutions, ...choiceContent.market.substitutions]]) {
    expect(ContentSchema.safeParse({ ...choiceContent, market: { ...choiceContent.market, substitutions } }).success).toBe(false)
  }
  for (const weeklyWalletVnd of [11_999, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(ContentSchema.safeParse({ ...choiceContent, cohorts: [{ ...choiceContent.cohorts[0], weeklyWalletVnd }] }).success).toBe(false)
  }
  for (const choice of [{ ...choiceContent.skus[0].choice, mixWeight: 0 }, { ...choiceContent.skus[0].choice, comparisonGroupId: '../bad' },
    { ...choiceContent.skus[0].choice, qualityBps: 10_001 }, { ...choiceContent.skus[0].choice, secret: true }]) {
    expect(ContentSchema.safeParse({ ...choiceContent, skus: [{ ...choiceContent.skus[0], choice }] }).success).toBe(false)
  }
})
it('typed pantry, deferral, debits and loyalty are private and reject malformed memory seed=1 week=1', () => {
  expect(MatchStateSchema.parse({ ...initial, marketMemory: fixtureBetaMarketMemory }).marketMemory).toEqual(fixtureBetaMarketMemory)
  const memory = fixtureBetaMarketMemory
  for (const patch of [
    { pantry: [{ ...memory.pantry[0], qty: 0 }] }, { pantry: [{ ...memory.pantry[0], qty: 1.5 }] },
    { pantry: [{ ...memory.pantry[0], expiryDay: 0 }] }, { pantry: [...memory.pantry, ...memory.pantry] },
    { futureDemandDebits: [{ ...memory.futureDemandDebits[0], units: -1 }] },
    { futureDemandDebits: [...memory.futureDemandDebits, ...memory.futureDemandDebits] },
    { deferredNeeds: [{ ...memory.deferredNeeds[0], expiryDay: 6 }] }, { deferredNeeds: [...memory.deferredNeeds, ...memory.deferredNeeds] },
    { loyalty: [{ ...memory.loyalty[0], affinityBps: 10_001 }] }, { loyalty: [...memory.loyalty, ...memory.loyalty] },
    { oracle: true },
  ]) expect(MarketMemorySchema.safeParse({ ...memory, ...patch }).success).toBe(false)
  for (const patch of [{ marketMemory: memory }, { marketCarry: { hidden: 1 } }, { companyHistory: {} }, { scoring: fixtureBetaScoring }]) {
    expect(OwnerMatchStateSchema.safeParse({ ...owner, ...patch }).success).toBe(false)
    expect(ReadyResponseSchema.safeParse({ state: { ...owner, ...patch }, report: null }).success).toBe(false)
  }
})

it('scoring inputs cover every week and company, with local-supply denominator seed=1 week=52', () => {
  const completed = { ...initial, phase: 'REPORT' as const, phaseDeadline: null }
  expect(MatchStateSchema.parse({ ...completed, scoring: fixtureBetaScoring }).scoring).toEqual(fixtureBetaScoring)
  const weeks = Array.from({ length: 52 }, (_, i) => ({ ...fixtureBetaScoring.weeks[0], round: i + 1 }))
  expect(MatchStateSchema.parse({ ...completed, round: 52, scoring: { ...fixtureBetaScoring, weeks } }).scoring?.weeks).toHaveLength(52)
  for (const patch of [
    { companies: [] }, { companies: [...fixtureBetaScoring.companies, ...fixtureBetaScoring.companies] },
    { companies: [{ ...fixtureBetaScoring.companies[0], companyId: 'missing' }] }, { weeks: [] },
    { weeks: [{ ...fixtureBetaScoring.weeks[0], round: 2 }] }, { weeks: [fixtureBetaScoring.weeks[0], fixtureBetaScoring.weeks[0]] },
  ]) expect(MatchStateSchema.safeParse({ ...completed, scoring: { ...fixtureBetaScoring, ...patch } }).success).toBe(false)
  for (const patch of [
    { totalMarketSellOutVnd: 479_999 }, { companies: [{ ...metrics, mandatoryOpexVnd: -1 }] },
    { companies: [{ ...metrics, operatingCashFlowVnd: 0.5 }] }, { companies: [{ ...metrics, debtServiceDueVnd: Number.MAX_SAFE_INTEGER + 1 }] },
    { companies: [metrics, metrics] }, { companies: [{ ...metrics, hidden: 1 }] },
  ]) expect(ScoringWeekSchema.safeParse({ ...fixtureBetaScoring.weeks[0], ...patch }).success).toBe(false)
  expect(ScoringWeekSchema.safeParse({ round: 1, totalMarketSellOutVnd: Number.MAX_SAFE_INTEGER,
    companies: [metrics, { ...metrics, companyId: 'npc', shelfValueSold: Number.MAX_SAFE_INTEGER }] }).success).toBe(false)
  const stateWithRival = { ...completed, companies: [company, { ...company, id: 'npc' }], scoring: fixtureBetaScoring }
  expect(MatchStateSchema.safeParse(stateWithRival).success).toBe(false)
  expect(MatchStateSchema.safeParse({ ...completed, companies: [company, company], scoring: fixtureBetaScoring }).success).toBe(false)
  expect(MatchStateSchema.safeParse({ ...completed, scoring: { ...fixtureBetaScoring, weeks: [{ ...fixtureBetaScoring.weeks[0], companies: [{ ...metrics, companyId: 'npc' }] }] } }).success).toBe(false)
  for (const patch of [{ insolvent: 'yes' }, { otherLiabilitiesVnd: -1 }, { technologyInvestmentVnd: 1.5 }]) {
    expect(ScoringCompanySchema.safeParse({ ...fixtureBetaScoring.companies[0], ...patch }).success).toBe(false)
  }
  const scoringTargets = { equityVnd: 500_000_000, cumulativeProfitVnd: 100_000_000, marketShareBps: 1000 }
  expect(ContentSchema.parse({ ...fixtureContentMini, scoringTargets }).scoringTargets).toEqual(scoringTargets)
  expect(ContentSchema.safeParse({ ...fixtureContentMini, scoringTargets: { ...scoringTargets, equityVnd: 0 } }).success).toBe(false)
})
it('owner reports expose only own scoring metrics and final ranked DTO seed=1 week=52', () => {
  const scoring = { netProfitVnd: metrics.netProfitVnd, mandatoryOpexVnd: metrics.mandatoryOpexVnd,
    operatingCashFlowVnd: metrics.operatingCashFlowVnd, debtServiceDueVnd: metrics.debtServiceDueVnd, totalMarketSellOutVnd: 600_000 }
  expect(WeeklyReportSchema.parse({ ...report, scoring }).scoring).toEqual(scoring)
  for (const patch of [{ netProfitVnd: 0 }, { totalMarketSellOutVnd: 479_999 }, { companies: fixtureBetaScoring.companies }, { marketMemory: fixtureBetaMarketMemory }]) {
    expect(WeeklyReportSchema.safeParse({ ...report, scoring: { ...scoring, ...patch } }).success).toBe(false)
  }
  const finalResult = fixtureFinalRankedResult
  const finalReport = { ...report, round: 52, scoring, finalResult }
  expect(GetReportResponseSchema.parse({ report: finalReport }).report.finalResult).toEqual(finalResult)
  expect(OwnerMatchStateSchema.parse({ ...owner, round: 52, phase: 'FINISHED', weeks: 52, finalResult }).finalResult).toEqual(finalResult)
  expect(OwnerMatchStateSchema.safeParse({ ...owner, finalResult }).success).toBe(false)
  expect(OwnerMatchStateSchema.safeParse({ ...owner, round: 52, phase: 'FINISHED', finalResult: { ...finalResult, round: 51 } }).success).toBe(false)
  expect(WeeklyReportSchema.safeParse({ ...finalReport, finalResult: { ...finalResult, round: 51 } }).success).toBe(false)
  const rank = finalResult.rankings[0]
  for (const tieBreakReason of ['INSOLVENCY', 'EQUITY', 'CASH_COVERAGE', 'COMPANY_ID']) {
    expect(FinalRankedResultSchema.safeParse({ ...finalResult, rankings: [{ ...rank, tieBreakReason }, { ...rank, companyId: 'npc', rank: 2 }] }).success).toBe(true)
  }
  for (const patch of [{ scoreBps: 7001 }, { scoreBps: 20_001 }, { equityVnd: Number.MAX_SAFE_INTEGER + 1 },
    { componentsBps: { ...rank.componentsBps, equity: -1 } }, { componentsBps: { ...rank.componentsBps, equity: 20_001 } },
    { tieBreakReason: 'RANDOM' }, { seed: 1 }]) expect(RankedCompanySchema.safeParse({ ...rank, ...patch }).success).toBe(false)
  expect(RankedCompanySchema.safeParse({ ...rank, insolvent: true, equityVnd: -1, cumulativeProfitVnd: -1, operatingCashFlow4WeeksVnd: -1 }).success).toBe(true)
  for (const rankings of [[], [rank, { ...rank, rank: 2 }], [{ ...rank, rank: 2 }], [{ ...rank, tieBreakReason: 'EQUITY' }]]) {
    expect(FinalRankedResultSchema.safeParse({ ...finalResult, rankings }).success).toBe(false)
  }
  const foreignResult = { ...finalResult, rankings: [{ ...rank, companyId: 'npc' }] }
  expect(WeeklyReportSchema.safeParse({ ...finalReport, finalResult: foreignResult }).success).toBe(false)
  expect(OwnerMatchStateSchema.safeParse({ ...owner, round: 52, phase: 'FINISHED', finalResult: foreignResult }).success).toBe(false)
})

it('owner DTO carries only the own advanced-operations rows (0.11.2)', async () => {
  const { fixtureDmsState, fixtureErpState, fixtureHrmsState } = await import('./operations-fixtures.ts')
  const rows = { dms: fixtureDmsState, erp: fixtureErpState, hrms: fixtureHrmsState }
  for (const [key, row] of Object.entries(rows)) {
    expect(OwnerMatchStateSchema.safeParse({ ...owner, [key]: { ...row, companyId: company.id } }).success).toBe(true)
    expect(OwnerMatchStateSchema.safeParse({ ...owner, [key]: { ...row, companyId: 'company_rival' } }).success).toBe(false)
  }
})
