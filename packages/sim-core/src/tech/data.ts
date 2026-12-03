import { z } from 'zod'
import {
  BpsSchema, CompanyIdSchema, CompanyResearchStateSchema, ResearchContentSchema, ResearchHistoryRowSchema,
  ResearchMatchStateSchema, ResearchOwnerViewSchema, SeedSchema, TechMatchStateSchema, TechStarsSchema,
  type CompanyResearchState, type ResearchContent, type ResearchHistoryRow, type TechMatchState,
  type ResearchMatchState, type ResearchOwnerView, type ResearchSectorSales, type TechOwnedProduct,
} from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'

// Active stars come from the authoritative effect resolver, after timing, upkeep and prerequisite checks; null = inactive.
type ActiveStars = TechOwnedProduct['stars'] | null

function checked(value: bigint): number {
  if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Research arithmetic overflow')
  }
  return Number(value)
}

function sum(values: number[]): number {
  return checked(values.reduce((total, value) => total + BigInt(value), 0n))
}

/** The report is an own-accounting snapshot, not market demand or GT sell-out revenue counted a second time. */
export function collectOwnResearchReport(
  state: CompanyResearchState,
  report: ResearchHistoryRow,
  activeDwhStars: ActiveStars,
): CompanyResearchState {
  const current = CompanyResearchStateSchema.parse(state)
  const own = ResearchHistoryRowSchema.parse(report)
  const stars = TechStarsSchema.nullable().parse(activeDwhStars)
  if (own.companyId !== current.companyId || own.round !== current.throughRound + 1) {
    throw new Error('Research collection requires the owner report for the next resolved round')
  }
  return CompanyResearchStateSchema.parse({
    ...current,
    throughRound: own.round,
    latestFreeRow: own,
    history: stars === null ? current.history : [...current.history, own],
  })
}

/** Select an authenticated owner's slice; an unequip/downgrade changes the view, never the stored history. */
export function getResearchOwnerView(
  state: ResearchMatchState,
  companyId: ResearchOwnerView['companyId'],
  activeDwhStars: ActiveStars,
  content: ResearchContent,
): ResearchOwnerView {
  const match = ResearchMatchStateSchema.parse(state)
  const ownerId = CompanyIdSchema.parse(companyId)
  const stars = TechStarsSchema.nullable().parse(activeDwhStars)
  const rules = ResearchContentSchema.parse(content)
  const owner = match.companies.find(company => company.companyId === ownerId)
  if (!owner) throw new Error('Unknown research owner')
  // Absent snapshots retain the legacy engine view; collection opts the state into the free week.
  const windowWeeks = stars === null ? (owner.latestFreeRow ? 1 : 0) : rules.historyWeeksByStar[stars - 1]
  return ResearchOwnerViewSchema.parse({
    matchId: match.matchId, companyId: ownerId, throughRound: match.throughRound, windowWeeks,
    history: stars === null && owner.latestFreeRow ? [owner.latestFreeRow]
      : owner.history.filter(row => row.round > match.throughRound - windowWeeks),
  })
}

export type BiDiagnosis = {
  kind: 'NET_LOSS' | 'CASH_BELOW_PAYABLES' | 'NEGATIVE_SECTOR_CONTRIBUTION' | 'WAGES_EXCEED_CONTRIBUTION'
  round: ResearchHistoryRow['round']
  categoryId: ResearchSectorSales['categoryId'] | null
  observedVnd: number
  comparisonVnd: number
}

export type BiHistoryView = {
  level: 0 | TechOwnedProduct['stars']
  observedWeeks: number
  summary: {
    packsSold: number
    revenueVnd: number
    contributionVnd: number
    wagesVnd: number
    profitVnd: number
    closing: Pick<ResearchHistoryRow, 'round' | 'cashVnd' | 'inventoryCostVnd' | 'receivablesVnd' | 'payablesVnd'>
  } | null
  diagnoses: BiDiagnosis[]
  sectors: ResearchSectorSales[]
}

/** BI 1: totals; BI 2: observed accounting warnings; BI 3: sector contribution detail, never inferred hidden causes. */
export function diagnoseResearchHistory(view: ResearchOwnerView, activeBiStars: ActiveStars): BiHistoryView {
  const own = ResearchOwnerViewSchema.parse(view)
  const stars = TechStarsSchema.nullable().parse(activeBiStars)
  const result: BiHistoryView = {
    level: stars ?? 0, observedWeeks: own.history.length, summary: null, diagnoses: [], sectors: [],
  }
  if (stars === null || own.history.length === 0) return result
  const latest = own.history[own.history.length - 1]
  const sales = own.history.flatMap(row => row.sectors)
  result.summary = {
    packsSold: sum(sales.map(sector => sector.packsSold)),
    revenueVnd: sum(sales.map(sector => sector.revenueVnd)),
    contributionVnd: sum(sales.map(sector => sector.contributionVnd)),
    wagesVnd: sum(own.history.map(row => row.wagesVnd)),
    profitVnd: sum(own.history.map(row => row.profitVnd)),
    closing: {
      round: latest.round, cashVnd: latest.cashVnd, inventoryCostVnd: latest.inventoryCostVnd,
      receivablesVnd: latest.receivablesVnd, payablesVnd: latest.payablesVnd,
    },
  }
  if (stars >= 2) {
    if (latest.profitVnd < 0) result.diagnoses.push({
      kind: 'NET_LOSS', round: latest.round, categoryId: null, observedVnd: latest.profitVnd, comparisonVnd: 0,
    })
    // Outstanding payables are not necessarily due now; this is a balance comparison, not an insolvency verdict.
    if (latest.cashVnd < latest.payablesVnd) result.diagnoses.push({
      kind: 'CASH_BELOW_PAYABLES', round: latest.round, categoryId: null,
      observedVnd: latest.cashVnd, comparisonVnd: latest.payablesVnd,
    })
  }
  if (stars === 3) {
    const byCategory = new Map<string, ResearchSectorSales[]>()
    for (const sector of sales) {
      const rows = byCategory.get(sector.categoryId) ?? []
      rows.push(sector)
      byCategory.set(sector.categoryId, rows)
    }
    result.sectors = [...byCategory].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([categoryId, rows]) => ({
      categoryId, packsSold: sum(rows.map(row => row.packsSold)), revenueVnd: sum(rows.map(row => row.revenueVnd)),
      contributionVnd: sum(rows.map(row => row.contributionVnd)),
    }))
    for (const sector of [...latest.sectors].sort((a, b) => a.categoryId < b.categoryId ? -1 : a.categoryId > b.categoryId ? 1 : 0)) {
      if (sector.contributionVnd < 0) result.diagnoses.push({
        kind: 'NEGATIVE_SECTOR_CONTRIBUTION', round: latest.round, categoryId: sector.categoryId,
        observedVnd: sector.contributionVnd, comparisonVnd: 0,
      })
    }
    const contributionVnd = sum(latest.sectors.map(sector => sector.contributionVnd))
    if (latest.wagesVnd > 0 && latest.wagesVnd > contributionVnd) result.diagnoses.push({
      kind: 'WAGES_EXCEED_CONTRIBUTION', round: latest.round, categoryId: null,
      observedVnd: latest.wagesVnd, comparisonVnd: contributionVnd,
    })
  }
  return result
}

/** Four distinct observed rows in the active DWH window; gaps are not filled and continuity is not assumed. */
export function checkForecastPrerequisites(view: ResearchOwnerView, content: ResearchContent): {
  eligible: boolean
  observedWeeks: number
  requiredWeeks: number
  blockers: ('DWH_INACTIVE' | 'INSUFFICIENT_HISTORY')[]
} {
  const own = ResearchOwnerViewSchema.parse(view)
  const rules = ResearchContentSchema.parse(content)
  const blockers: ('DWH_INACTIVE' | 'INSUFFICIENT_HISTORY')[] = []
  if (own.windowWeeks <= 1) blockers.push('DWH_INACTIVE')
  if (own.history.length < rules.forecastMinHistoryWeeks) blockers.push('INSUFFICIENT_HISTORY')
  return {
    eligible: blockers.length === 0, observedWeeks: own.history.length,
    requiredWeeks: rules.forecastMinHistoryWeeks, blockers,
  }
}

export type ForecastInput = {
  view: ResearchOwnerView
  activeForecastStars: ActiveStars
  content: ResearchContent
  seed: number
  durationWeeks: TechMatchState['durationWeeks']
  /** To measure: symmetric uniform residual magnitude, supplied by pinned authoritative content, never a client. */
  baselineErrorBps: number
}

export type ForecastHistoryView = {
  level: 0 | TechOwnedProduct['stars']
  observedWeeks: number
  blockers: ('FORECAST_INACTIVE' | 'DWH_INACTIVE' | 'INSUFFICIENT_HISTORY')[]
  horizonWeeks: number
  errorReductionBps: number
  sectors: {
    categoryId: ResearchSectorSales['categoryId']
    observedWeeks: number
    weeks: {
      round: ResearchHistoryRow['round']
      packsSold: ResearchSectorSales['packsSold']
      lowerPacks: ResearchSectorSales['packsSold']
      upperPacks: ResearchSectorSales['packsSold']
    }[]
  }[]
}

const ForecastInputSchema = z.strictObject({
  view: ResearchOwnerViewSchema, activeForecastStars: TechStarsSchema.nullable(), content: ResearchContentSchema,
  seed: SeedSchema, durationWeeks: TechMatchStateSchema.shape.durationWeeks, baselineErrorBps: BpsSchema,
})

/** Own observed sales, not market demand; bounds describe simulated residual support, not calibrated confidence. */
export function forecastResearchHistory(input: ForecastInput): ForecastHistoryView {
  const { view, activeForecastStars: stars, content, seed, durationWeeks, baselineErrorBps } = ForecastInputSchema.parse(input)
  if (view.throughRound > durationWeeks) throw new Error('Research round exceeds match duration')
  const prerequisites = checkForecastPrerequisites(view, content)
  const result: ForecastHistoryView = {
    level: stars ?? 0, observedWeeks: prerequisites.observedWeeks,
    blockers: [...(stars === null ? ['FORECAST_INACTIVE' as const] : []), ...prerequisites.blockers],
    horizonWeeks: 0, errorReductionBps: 0, sectors: [],
  }
  if (stars === null || !prerequisites.eligible) return result
  // GDD §§5.2, 15: each star replaces, rather than adds to, the previous reduction.
  result.errorReductionBps = [1000, 3000, 6000][stars - 1]
  result.horizonWeeks = Math.min(3, durationWeeks - view.throughRound)
  if (result.horizonWeeks === 0) return result
  const byCategory = new Map<ResearchSectorSales['categoryId'], { total: bigint; weeks: number }>()
  for (const row of view.history) {
    for (const sector of row.sectors) {
      const observed = byCategory.get(sector.categoryId) ?? { total: 0n, weeks: 0 }
      observed.total += BigInt(sector.packsSold)
      observed.weeks++
      byCategory.set(sector.categoryId, observed)
    }
  }
  const remaining = BigInt(10_000 - result.errorReductionBps)
  for (const [categoryId, observed] of [...byCategory].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    // shortcut: observed mean + uniform residual; replace with a calibrated history-only model when measured.
    const packsAt = (errorBps: number): number => checked(
      observed.total * (100_000_000n + BigInt(errorBps) * remaining) / (BigInt(observed.weeks) * 100_000_000n),
    )
    const lowerPacks = packsAt(-baselineErrorBps)
    const upperPacks = packsAt(baselineErrorBps)
    const weeks: ForecastHistoryView['sectors'][number]['weeks'] = []
    for (let offset = 1; offset <= result.horizonWeeks; offset++) {
      const rng = createRng(seedFor(seed, `research-forecast:${view.companyId}:${categoryId}:horizon:${offset}`, view.throughRound))
      const residual = rng.nextInt(2 * baselineErrorBps + 1) - baselineErrorBps
      weeks.push({ round: view.throughRound + offset, packsSold: packsAt(residual), lowerPacks, upperPacks })
    }
    result.sectors.push({ categoryId, observedWeeks: observed.weeks, weeks })
  }
  return result
}
