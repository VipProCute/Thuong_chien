import { z } from 'zod'
import {
  MatchStateSchema, MoneyVndSchema, ScoringCompanySchema, ScoringTargetsSchema, ScoringV2Schema, ScoringWeekSchema,
  type MatchState, type RankedCompany, type ScoreParts, type ScoreV2Parts, type ScoringCompany, type ScoringTargets, type ScoringV2, type ScoringWeek, type TieBreakReason,
} from '@tc/contracts'

export const SCORING_WEIGHTS_BPS = Object.freeze({ equity: 4500, profit: 3000, marketShare: 1500, resilience: 1000 })
export const SCORING_V2_WEIGHTS_BPS = Object.freeze({ profitVsPar: 5000, seatShare: 2000, capital: 1500, resilience: 1500 })

export type FinalScoringInput = {
  state: MatchState
  targets: ScoringTargets
  companies: ScoringCompany[]
  /** Complete, explicit rows for every company/week, including zero-activity weeks. */
  weeks: ScoringWeek[]
  /** Missing = exact v1 scoring; v2 uses frozen content, never live opponents' profits. */
  scoringV2?: ScoringV2
  startingCashVnd?: number
}

const InputSchema = z.strictObject({
  state: MatchStateSchema, targets: ScoringTargetsSchema,
  companies: z.array(ScoringCompanySchema).min(1).max(8), weeks: z.array(ScoringWeekSchema).min(1).max(52),
  scoringV2: ScoringV2Schema.optional(), startingCashVnd: MoneyVndSchema.optional(),
}).refine(input => !input.scoringV2 || input.startingCashVnd !== undefined,
  { message: 'Scoring v2 requires starting cash' })

function checked(value: bigint): number {
  if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Scoring overflow')
  }
  return Number(value)
}

function sum(values: number[]): number {
  return checked(values.reduce((total, value) => total + BigInt(value), 0n))
}

function ratioBps(value: number | bigint, target: number | bigint): number {
  const ratio = BigInt(value) * 10000n / BigInt(target)
  return Number(ratio < 0n ? 0n : ratio > 20000n ? 20000n : ratio)
}

function differentialBps(value: bigint, par: bigint, startingCash: bigint): number {
  const absolutePar = par < 0n ? -par : par
  const scale = absolutePar > startingCash ? absolutePar : startingCash
  // With neither par nor starting capital, use the zero-scale limit (equality stays neutral).
  if (scale === 0n) return value === par ? 10000 : value > par ? 20000 : 0
  return ratioBps(scale + value - par, scale)
}

function requireCompanyRows(rows: { companyId: string }[], companyIds: Set<string>): void {
  if (rows.length !== companyIds.size || new Set(rows.map(row => row.companyId)).size !== companyIds.size
    || rows.some(row => !companyIds.has(row.companyId))) {
    throw new Error('Scoring requires exactly one row per match company')
  }
}

function v2Components(row: RankedCompany, weeks: ScoringWeek[], config: ScoringV2, startingCashVnd: number): NonNullable<RankedCompany['v2']> {
  let parAnnualSum = 0n, shareNumerator = 0n, shareDenominator = 1n, tradingWeeks = 0n
  const orderedWeeks = config.seatShareWeeks === undefined ? weeks : [...weeks].sort((a, b) => b.round - a.round)
  for (const week of orderedWeeks) {
    const own = week.companies.find(company => company.companyId === row.companyId)!
    if (!own.regionId || !own.categoryId) throw new Error(`Missing scoring v2 seat for ${row.companyId} week ${week.round}`)
    const seat = week.companies.filter(company => company.regionId === own.regionId && company.categoryId === own.categoryId)
    const occupancy = Math.min(seat.length, 3)
    const par = config.seatPar.find(par => par.regionId === own.regionId && par.categoryId === own.categoryId && par.occupancy === occupancy)
    if (!par) throw new Error(`Missing scoring v2 par for ${own.regionId}/${own.categoryId} occupancy ${occupancy}`)
    parAnnualSum += BigInt(par.profitVnd)
    const sold = seat.reduce((sum, company) => sum + BigInt(company.shelfValueSold), 0n)
    if (sold === 0n || (config.seatShareWeeks !== undefined && tradingWeeks >= BigInt(config.seatShareWeeks))) continue
    shareNumerator = shareNumerator * sold + BigInt(own.shelfValueSold) * BigInt(seat.length) * shareDenominator
    shareDenominator *= sold
    tradingWeeks++
  }
  const start = BigInt(startingCashVnd), costWeeks = BigInt(config.costOfCapitalBps) * BigInt(weeks.length)
  const profitVsParBps = differentialBps(BigInt(row.cumulativeProfitVnd) * 52n, parAnnualSum, start * 52n)
  const seatShareBps = tradingWeeks === 0n ? 0 : ratioBps(shareNumerator, shareDenominator * tradingWeeks)
  // Keep fractional par and average capital exact; truncate only displayed VND and final bps.
  const evaDenominator = 2n * 10000n * 52n
  const evaNumerator = BigInt(row.cumulativeProfitVnd) * evaDenominator - (start + BigInt(Math.max(0, row.equityVnd))) * costWeeks
  const parEvaNumerator = parAnnualSum * evaDenominator - (start * 104n + parAnnualSum) * costWeeks
  const componentsBps: ScoreV2Parts = {
    profitVsPar: profitVsParBps, seatShare: seatShareBps,
    capital: differentialBps(evaNumerator * 52n, parEvaNumerator, start * evaDenominator * 52n),
    resilience: row.componentsBps.resilience,
  }
  const weightedPartsBps = { ...componentsBps }
  for (const part of Object.keys(componentsBps) as (keyof ScoreV2Parts)[]) {
    weightedPartsBps[part] = Number(BigInt(componentsBps[part]) * BigInt(SCORING_V2_WEIGHTS_BPS[part]) / 10000n)
  }
  const tier = row.insolvent ? 'D' : profitVsParBps >= 11000 ? 'S' : profitVsParBps >= 10300 ? 'A'
    : profitVsParBps >= 9700 ? 'B' : profitVsParBps >= 9000 ? 'C' : 'D'
  return { tier, parProfitVnd: checked(parAnnualSum / 52n), profitVsParBps, seatShareBps,
    evaVnd: checked(evaNumerator / evaDenominator), componentsBps, weightedPartsBps }
}

/** Pure GDD §8.3 scorer; optional frozen v2 content opts into the PO-approved seat-par composite. */
export function scoreFinalMatch(input: FinalScoringInput): RankedCompany[] {
  const { state, targets, companies, weeks, scoringV2, startingCashVnd } = InputSchema.parse(input)
  if (state.phase !== 'FINISHED') throw new Error('Scoring requires a finished match')
  const companyIds = new Set(state.companies.map(company => company.id))
  if (companyIds.size !== state.companies.length) throw new Error('Duplicate match company')
  requireCompanyRows(companies, companyIds)
  if (weeks.length !== state.round || new Set(weeks.map(week => week.round)).size !== state.round
    || weeks.some(week => week.round > state.round)) {
    throw new Error('Scoring requires every completed week exactly once')
  }
  // ScoringWeekSchema already rejects company sell-out above the whole-map total.
  for (const week of weeks) requireCompanyRows(week.companies, companyIds)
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
  if (scoringV2) for (const row of ranked) {
    row.v2 = v2Components(row, weeks, scoringV2, startingCashVnd!)
    row.scoreBps = sum(Object.values(row.v2.weightedPartsBps))
  }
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
