import {
  CompanyIdSchema, CompanyResearchStateSchema, ResearchContentSchema, ResearchHistoryRowSchema,
  ResearchMatchStateSchema, ResearchOwnerViewSchema, TechStarsSchema,
  type CompanyResearchState, type ResearchContent, type ResearchHistoryRow,
  type ResearchMatchState, type ResearchOwnerView, type ResearchSectorSales, type TechOwnedProduct,
} from '@tc/contracts'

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
  const windowWeeks = stars === null ? 0 : rules.historyWeeksByStar[stars - 1]
  return ResearchOwnerViewSchema.parse({
    matchId: match.matchId, companyId: ownerId, throughRound: match.throughRound, windowWeeks,
    history: owner.history.filter(row => row.round > match.throughRound - windowWeeks),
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
  if (own.windowWeeks === 0) blockers.push('DWH_INACTIVE')
  if (own.history.length < rules.forecastMinHistoryWeeks) blockers.push('INSUFFICIENT_HISTORY')
  return {
    eligible: blockers.length === 0, observedWeeks: own.history.length,
    requiredWeeks: rules.forecastMinHistoryWeeks, blockers,
  }
}
