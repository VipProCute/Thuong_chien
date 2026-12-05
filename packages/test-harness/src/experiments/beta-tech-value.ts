import { z } from 'zod'
import { MoneyVndSchema, RankedCompanySchema } from '@tc/contracts'
import { defineBetaExperiment, maybeMedian, playerRuns, safeSum, type BetaOptions, type BetaRow } from './beta-common.ts'
import { wilson } from './beta-risk.ts'

const techRow = z.object({
  techInvestmentVnd: MoneyVndSchema, techFeesVnd: MoneyVndSchema, cashVnd: MoneyVndSchema,
  ownedTech: z.number().int().min(0).max(76), equippedTech: z.number().int().min(0).max(15),
})
const scoreFields = ['scoreBps', 'v2ProfitScoreBps', 'v2SeatShareScoreBps', 'v2CapitalScoreBps', 'v2ResilienceScoreBps'] as const

export function summary(rows: BetaRow[]): string {
  const playerRows = rows.filter(row => row.profile === 'PLAYER')
  if (!playerRows.length) throw new Error('ERROR beta-empty seed=none week=1..52')
  const modern = playerRows.some(row => ['tech', 'tech1', 'none'].includes(row.arm))
  const [control, treatment] = modern ? ['none', 'tech'] : ['no-tech', 'buy-tech']
  const treatments = [treatment, ...(playerRows.some(row => row.arm === 'tech1') ? ['tech1'] : [])]
  for (const row of playerRows) {
    if (![control, ...treatments].includes(row.arm)) throw new Error(`ERROR beta-tech-arm seed=${row.seed} week=${row.week}`)
    if (!Number.isInteger(row.week) || row.week < 1 || row.week > 52) throw new Error(`ERROR beta-tech-weeks seed=${row.seed} week=1..52`)
    techRow.parse(row)
    if (row.techInvestmentVnd > 0 && row.ownedTech === 0) throw new Error(`ERROR beta-tech-no-purchase seed=${row.seed} week=${row.week}`)
    if (row.equippedTech > row.ownedTech) throw new Error(`ERROR beta-tech-purchase-state seed=${row.seed} week=${row.week}`)
  }
  const runs = playerRuns(rows, [control, ...treatments])
  const pairs = runs.filter(run => treatments.includes(run.arm)).map(run => {
    const baseline = runs.find(other => other.seat === run.seat && other.seed === run.seed && other.profileShift === run.profileShift && other.arm === control)!
    const weeks = [...run.weeks].sort((a, b) => a.week - b.week), baselineWeeks = [...baseline.weeks].sort((a, b) => a.week - b.week)
    const purchase = weeks.find(row => row.techInvestmentVnd > 0 && row.ownedTech > 0)
    let net = 0, payback: number | null = null
    for (const [index, row] of weeks.entries()) {
      net = safeSum([net, -row.techInvestmentVnd, ...(purchase && row.week >= purchase.week ? [row.profitVnd, -baselineWeeks[index].profitVnd] : [])])
      if (purchase && row.week >= purchase.week && payback === null && net >= 0) payback = row.week - purchase.week
    }
    const final = weeks[51], baselineFinal = baselineWeeks[51]
    const v2 = [final, baselineFinal].every(row => scoreFields.every(field => typeof row[field] === 'number'))
    const scores = scoreFields.map(field => {
      if (!v2) return null
      for (const row of [final, baselineFinal]) RankedCompanySchema.shape.scoreBps.parse(row[field])
      return safeSum([Number(final[field]), -Number(baselineFinal[field])])
    })
    const rank = [final, baselineFinal].every(row => row.finalRank !== '')
      ? z.number().int().min(1).max(8).parse(final.finalRank) - z.number().int().min(1).max(8).parse(baselineFinal.finalRank) : null
    const acquisition = safeSum(weeks.map(row => row.techInvestmentVnd)), fees = safeSum(weeks.map(row => row.techFeesVnd))
    return { arm: run.arm, seat: run.seat, profit: safeSum([run.profit, -baseline.profit]), payback, noPurchase: !purchase,
      cash: safeSum([final.cashVnd, -baselineFinal.cashVnd]), acquisition, fees, spend: safeSum([acquisition, fees]), scores, rank }
  })
  const table = (arm: string) => [
    `Seat | median paired profit delta VND | median paired terminal cash delta VND | median acquisition VND | median fees VND | profit wins n/N | profit win share | Wilson 95% CI | profit ties | paid back n/N | median ${arm === 'tech1' ? 'tier-1' : 'whole-plan'} payback elapsed weeks | censored n | no purchase n | median tech spend VND | total tech spend VND | median v2 score delta bps | median rank delta | median v2 profit vs par delta bps | median v2 seat share delta bps | median v2 capital delta bps | median v2 resilience delta bps`,
    ...[...[...new Set(pairs.map(pair => pair.seat))].sort(), 'ALL'].map(seat => {
      const selected = pairs.filter(pair => pair.arm === arm && (seat === 'ALL' || pair.seat === seat))
      const wins = selected.filter(pair => pair.profit > 0).length, ties = selected.filter(pair => pair.profit === 0).length
      const ci = wilson(wins, selected.length)!
      const paid = selected.flatMap(pair => pair.payback === null ? [] : [pair.payback]).sort((a, b) => a - b)
      const middle = Math.floor(selected.length / 2)
      // Censored runs follow observed paybacks; both middle order statistics must be observed for an even median.
      const paybackMedian = paid.length > middle ? maybeMedian(paid.slice(selected.length % 2 ? middle : middle - 1, middle + 1)) : 'n/a'
      const median = (values: (number | null)[]) => values.every(value => value !== null) ? maybeMedian(values as number[]) : 'n/a'
      return [seat, maybeMedian(selected.map(pair => pair.profit)), maybeMedian(selected.map(pair => pair.cash)),
        maybeMedian(selected.map(pair => pair.acquisition)), maybeMedian(selected.map(pair => pair.fees)),
        `${wins}/${selected.length}`, (wins / selected.length).toFixed(4), `[${ci.map(value => value.toFixed(4)).join(', ')}]`, ties,
        `${paid.length}/${selected.length}`, paybackMedian, selected.length - paid.length, selected.filter(pair => pair.noPurchase).length,
        maybeMedian(selected.map(pair => pair.spend)), safeSum(selected.map(pair => pair.spend)), median(selected.map(pair => pair.scores[0])),
        median(selected.map(pair => pair.rank)), ...[1, 2, 3, 4].map(index => median(selected.map(pair => pair.scores[index])))].join(' | ')
    })]
  return [modern
    ? 'Tech value Beta: tech versus none; paired service2 operations, seeds and seats, events/risks off.'
    : 'Tech value Beta (legacy holding fixture): buy-tech versus no-tech; identical 100/14 operations, paired seeds, events/risks off.',
    ...table(treatment),
    ...(treatments.includes('tech1') ? ['Isolated tier-1 trial: tech1 versus none (tier-1 families at 1 star only; no ERP or upgrades).', ...table('tech1')] : []),
    'Profit wins: strict total 52-week paired P&L delta > 0; ties stay in N. Pairs match seat, seed and profile shift. Wilson 95% CI is a descriptive per-seat/ALL diagnostic: repeated seats and shifts are not independent seeds.',
    'Whole-plan payback: first week with cumulative paired P&L since first acquired technology minus all cumulative actual capitalized tech investment >= 0, including ERP tier 2 and upgrades; acquisition week elapsed 0, next week 1. Fees are already in P&L, never subtracted twice. This is a gross return relative to capital, not fee-free profit. First crossing is retained even if later investment/profit reverses it.',
    'Never-paid and no-purchase runs remain in N, right-censored at week 52; median n/a if either required middle observation is censored. Tech spend = actual acquisition plus recurring fees, not a second deduction from profit.',
    'The isolated tech1 trial measures tier-1 portfolio payback directly with the same acquisition/P&L method, without tier-2 ERP or upgrade spend. Aggregate BetaRow cannot attribute individual family tier-1 ROI: whole-plan payback is a conservative diagnostic, not the B-2 tier-1 <=6-week gate or full B-2 acceptance. Holding technology without using unlocked controls does not prove full technology ROI.',
    'Deltas are treatment minus control: positive score/profit is better, negative rank is better. V2 uses canonical scoreBps and v2 weighted parts at week 52, never v1 parts; missing paired telemetry makes that cohort median n/a, not zero.'].join('\n')
}

export const createExperiment = (options: BetaOptions = {}) => defineBetaExperiment('beta-tech-value', [
  { id: 'none', priceIndexBps: 10000, coverDays: 14, player: 'service2' },
  { id: 'tech', priceIndexBps: 10000, coverDays: 14, player: 'tech' },
  { id: 'tech1', priceIndexBps: 10000, coverDays: 14, player: 'tech1' },
], summary, options)
export default createExperiment()
