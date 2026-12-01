import { z } from 'zod'
import {
  BpsSchema, CompanyHistoryRowSchema, CompanyIdSchema, MatchStateSchema,
  MoneyVndSchema, SignedMoneyVndSchema,
  type Company, type MatchState, type WeeklyReport,
} from '@tc/contracts'

export const SCORING_WEIGHTS_BPS = Object.freeze({ equity: 4500, profit: 3000, marketShare: 1500, resilience: 1000 })

export type ScoringTargets = { equityVnd: number; cumulativeProfitVnd: number; marketShareBps: number }
export type ScoringCompany = {
  companyId: Company['id']
  /** Purchase + upgrade spend for currently owned technology; excludes recurring fees and rerolls. */
  technologyInvestmentVnd: number
  /** Non-tech assets at their final carrying value; excludes cash, inventory and receivables. */
  otherAssetsVnd: number
  /** All remaining liabilities, excluding the payables already in state. */
  otherLiabilitiesVnd: number
  /** Engine verdict (GDD §4.4); negative equity alone does not establish insolvency. */
  insolvent: boolean
}
export type ScoringWeek = {
  round: WeeklyReport['round']
  /** Whole-map consumer spend, including local supply and every channel exactly once. */
  totalMarketSellOutVnd: number
  companies: {
    companyId: WeeklyReport['companyId']
    shelfValueSold: WeeklyReport['shelfValueSold']
    /** Accrual net profit: tech purchases/upgrades are assets, not expenses; weekly fees are expenses. */
    netProfitVnd: WeeklyReport['kpi']['profitLastWeek']
    mandatoryOpexVnd: number
    operatingCashFlowVnd: number
    debtServiceDueVnd: number
  }[]
}
export type FinalScoringInput = {
  state: MatchState
  targets: ScoringTargets
  companies: ScoringCompany[]
  /** Complete, explicit rows for every company/week, including zero-activity weeks. */
  weeks: ScoringWeek[]
}
export type ScoreParts = { equity: number; profit: number; marketShare: number; resilience: number }
export type TieBreakReason = 'INSOLVENCY' | 'EQUITY' | 'CASH_COVERAGE' | 'COMPANY_ID'
export type RankedCompany = {
  rank: number
  companyId: Company['id']
  insolvent: boolean
  equityVnd: number
  technologyLiquidationVnd: number
  cumulativeProfitVnd: number
  lastFourWeekShareBps: number
  mandatoryOpex4WeeksVnd: number
  operatingCashFlow4WeeksVnd: number
  debtServiceDue4WeeksVnd: number
  /** Ratios are capped at 20000; 10000 represents the scenario target (100 points). */
  cashCoverageBps: number
  debtServiceBps: number
  componentsBps: ScoreParts
  weightedPartsBps: ScoreParts
  scoreBps: number
  /** Why this row outranks the next row when score alone does not decide; last row = null. */
  tieBreakReason: TieBreakReason | null
}

const RoundSchema = z.number().int().min(1).max(52)
// shortcut: local Beta duration validation until T201/T206 widen the shared state/history contracts.
const FinalStateSchema = MatchStateSchema.safeExtend({
  round: RoundSchema,
  companyHistory: z.record(CompanyIdSchema, z.array(CompanyHistoryRowSchema.extend({ round: RoundSchema })).max(52)).optional(),
})
const InputSchema = z.strictObject({
  state: FinalStateSchema,
  targets: z.strictObject({
    equityVnd: MoneyVndSchema.positive(), cumulativeProfitVnd: MoneyVndSchema.positive(),
    marketShareBps: BpsSchema.positive(),
  }),
  companies: z.array(z.strictObject({
    companyId: CompanyIdSchema, technologyInvestmentVnd: MoneyVndSchema,
    otherAssetsVnd: MoneyVndSchema, otherLiabilitiesVnd: MoneyVndSchema, insolvent: z.boolean(),
  })).min(1).max(8),
  weeks: z.array(z.strictObject({
    round: RoundSchema, totalMarketSellOutVnd: MoneyVndSchema,
    companies: z.array(z.strictObject({
      companyId: CompanyIdSchema, shelfValueSold: MoneyVndSchema, netProfitVnd: SignedMoneyVndSchema,
      mandatoryOpexVnd: MoneyVndSchema, operatingCashFlowVnd: SignedMoneyVndSchema, debtServiceDueVnd: MoneyVndSchema,
    })).min(1).max(8),
  })).min(1).max(52),
})

function checked(value: bigint): number {
  if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Scoring overflow')
  }
  return Number(value)
}

function sum(values: number[]): number {
  return checked(values.reduce((total, value) => total + BigInt(value), 0n))
}

function ratioBps(value: number, target: number): number {
  const ratio = BigInt(value) * 10000n / BigInt(target)
  return Number(ratio < 0n ? 0n : ratio > 20000n ? 20000n : ratio)
}

function requireCompanyRows(rows: { companyId: string }[], companyIds: Set<string>): void {
  if (rows.length !== companyIds.size || new Set(rows.map(row => row.companyId)).size !== companyIds.size
    || rows.some(row => !companyIds.has(row.companyId))) {
    throw new Error('Scoring requires exactly one row per match company')
  }
}

/** Pure GDD §8.3 scorer. Targets are mandatory frozen scenario data, never inferred from opponents. */
export function scoreFinalMatch(input: FinalScoringInput): RankedCompany[] {
  const { state, targets, companies, weeks } = InputSchema.parse(input)
  if (state.phase !== 'FINISHED') throw new Error('Scoring requires a finished match')
  const companyIds = new Set(state.companies.map(company => company.id))
  if (companyIds.size !== state.companies.length) throw new Error('Duplicate match company')
  requireCompanyRows(companies, companyIds)
  if (weeks.length !== state.round || new Set(weeks.map(week => week.round)).size !== state.round
    || weeks.some(week => week.round > state.round)) {
    throw new Error('Scoring requires every completed week exactly once')
  }
  for (const week of weeks) {
    requireCompanyRows(week.companies, companyIds)
    if (sum(week.companies.map(company => company.shelfValueSold)) > week.totalMarketSellOutVnd) {
      throw new Error('Company sell-out exceeds whole-map sell-out')
    }
  }
  for (const owner of [...state.receivables, ...state.payables]) {
    if (!companyIds.has(owner.companyId)) throw new Error('Unknown scoring invoice company')
  }
  for (const lot of state.inventoryLots) {
    if (lot.owner.kind === 'COMPANY' && !companyIds.has(lot.owner.companyId)) throw new Error('Unknown scoring inventory company')
  }

  const lastFour = weeks.filter(week => week.round > state.round - 4).sort((a, b) => a.round - b.round)
  const ranked: RankedCompany[] = state.companies.map(company => {
    const extra = companies.find(row => row.companyId === company.id)!
    const technologyLiquidationVnd = checked(BigInt(extra.technologyInvestmentVnd) * 4000n / 10000n)
    const inventoryVnd = sum(state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id)
      .map(lot => checked(BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd))))
    const assetsVnd = sum([company.cash, inventoryVnd, technologyLiquidationVnd, extra.otherAssetsVnd,
      ...state.receivables.filter(row => row.companyId === company.id).map(row => row.outstandingVnd)])
    const liabilitiesVnd = sum([extra.otherLiabilitiesVnd,
      ...state.payables.filter(row => row.companyId === company.id).map(row => row.outstandingVnd)])
    const equityVnd = checked(BigInt(assetsVnd) - BigInt(liabilitiesVnd))
    const cumulativeProfitVnd = sum(weeks.map(week => week.companies.find(row => row.companyId === company.id)!.netProfitVnd))
    const recent = lastFour.map(week => week.companies.find(row => row.companyId === company.id)!)
    const mandatoryOpex4WeeksVnd = sum(recent.map(row => row.mandatoryOpexVnd))
    const operatingCashFlow4WeeksVnd = sum(recent.map(row => row.operatingCashFlowVnd))
    const debtServiceDue4WeeksVnd = sum(recent.map(row => row.debtServiceDueVnd))
    const cashCoverageBps = mandatoryOpex4WeeksVnd === 0 ? 10000 : ratioBps(company.cash, mandatoryOpex4WeeksVnd)
    const debtServiceBps = debtServiceDue4WeeksVnd === 0 ? 10000 : ratioBps(operatingCashFlow4WeeksVnd, debtServiceDue4WeeksVnd)

    let numerator = 0n, denominator = 1n, tradingWeeks = 0n
    for (const week of lastFour) {
      if (week.totalMarketSellOutVnd === 0) continue
      const sold = week.companies.find(row => row.companyId === company.id)!.shelfValueSold
      // Average weekly shares, not pooled revenue; keep fractions exact until the final bps floor.
      numerator = numerator * BigInt(week.totalMarketSellOutVnd) + BigInt(sold) * denominator
      denominator *= BigInt(week.totalMarketSellOutVnd)
      tradingWeeks++
    }
    const lastFourWeekShareBps = tradingWeeks === 0n ? 0 : Number(numerator * 10000n / (denominator * tradingWeeks))
    const componentsBps: ScoreParts = {
      equity: ratioBps(equityVnd, targets.equityVnd), profit: ratioBps(cumulativeProfitVnd, targets.cumulativeProfitVnd),
      marketShare: ratioBps(lastFourWeekShareBps, targets.marketShareBps),
      resilience: Number((BigInt(cashCoverageBps) + BigInt(debtServiceBps)) / 2n),
    }
    const weightedPartsBps = { ...componentsBps }
    for (const part of Object.keys(componentsBps) as (keyof ScoreParts)[]) {
      weightedPartsBps[part] = Number(BigInt(componentsBps[part]) * BigInt(SCORING_WEIGHTS_BPS[part]) / 10000n)
    }
    return {
      rank: 0, companyId: company.id, insolvent: extra.insolvent, equityVnd, technologyLiquidationVnd,
      cumulativeProfitVnd, lastFourWeekShareBps, mandatoryOpex4WeeksVnd, operatingCashFlow4WeeksVnd,
      debtServiceDue4WeeksVnd, cashCoverageBps, debtServiceBps, componentsBps, weightedPartsBps,
      scoreBps: sum(Object.values(weightedPartsBps)), tieBreakReason: null,
    }
  })
  function compare(a: RankedCompany, b: RankedCompany): { order: number; reason: TieBreakReason | null } {
    if (a.insolvent !== b.insolvent) return { order: a.insolvent ? 1 : -1, reason: 'INSOLVENCY' }
    if (a.scoreBps !== b.scoreBps) return { order: a.scoreBps > b.scoreBps ? -1 : 1, reason: null }
    if (a.equityVnd !== b.equityVnd) return { order: a.equityVnd > b.equityVnd ? -1 : 1, reason: 'EQUITY' }
    const cashA = state.companies.find(company => company.id === a.companyId)!.cash
    const cashB = state.companies.find(company => company.id === b.companyId)!.cash
    // Compare uncapped, unrounded coverage; a zero-opex company's neutral ratio is exactly one.
    const left = BigInt(a.mandatoryOpex4WeeksVnd === 0 ? 1 : cashA) * BigInt(b.mandatoryOpex4WeeksVnd || 1)
    const right = BigInt(b.mandatoryOpex4WeeksVnd === 0 ? 1 : cashB) * BigInt(a.mandatoryOpex4WeeksVnd || 1)
    if (left !== right) return { order: left > right ? -1 : 1, reason: 'CASH_COVERAGE' }
    return { order: a.companyId < b.companyId ? -1 : a.companyId > b.companyId ? 1 : 0, reason: 'COMPANY_ID' }
  }
  ranked.sort((a, b) => compare(a, b).order)
  for (const [index, company] of ranked.entries()) {
    company.rank = index + 1
    company.tieBreakReason = index + 1 < ranked.length ? compare(company, ranked[index + 1]).reason : null
  }
  return ranked
}
