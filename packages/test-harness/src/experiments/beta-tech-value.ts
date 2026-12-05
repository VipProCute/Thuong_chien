import { defineBetaExperiment, maybeMedian, playerRuns, safeSum, type BetaOptions, type BetaRow } from './beta-common.ts'
import { wilson } from './beta-risk.ts'

export function summary(rows: BetaRow[]): string {
  const runs = playerRuns(rows, ['no-tech', 'buy-tech'])
  return ['Tech value Beta: week-1 direct DMS1 buy/equip versus no player tech; identical 100/14 operations, paired seeds, events/risks off.',
    'Seat | median paired profit delta VND | median paired terminal cash delta VND | median purchase VND | median fees VND | profit wins n/N | profit win share | Wilson 95% CI | profit ties | paid back n/N | median tier-1 payback elapsed weeks | censored n',
    ...[...new Set(runs.map(run => run.seat))].sort().map(seat => {
      const bought = runs.filter(run => run.seat === seat && run.arm === 'buy-tech')
      const pairs = bought.map(run => {
        const baseline = runs.find(other => other.seat === seat && other.seed === run.seed && other.profileShift === run.profileShift && other.arm === 'no-tech')
        if (!baseline) throw new Error(`ERROR beta-tech-pair seed=${run.seed} week=1..52`)
        const weeks = [...run.weeks].sort((a, b) => a.week - b.week), baselineWeeks = [...baseline.weeks].sort((a, b) => a.week - b.week)
        if (weeks.some((row, index) => !Number.isInteger(row.week) || row.week !== baselineWeeks[index].week)) {
          throw new Error(`ERROR beta-tech-weeks seed=${run.seed} week=1..52`)
        }
        const purchase = weeks.find(row => row.techInvestmentVnd > 0 && row.ownedTech > 0 && row.equippedTech > 0)
        if (!purchase) throw new Error(`ERROR beta-tech-no-purchase seed=${run.seed} week=1`)
        let net = 0, payback: number | null = null
        for (const [index, row] of weeks.entries()) {
          if (row.week < purchase.week) continue
          net = safeSum([net, row.profitVnd, -baselineWeeks[index].profitVnd, -row.techInvestmentVnd])
          if (payback === null && net >= 0) payback = row.week - purchase.week
        }
        return { profit: safeSum([run.profit, -baseline.profit]), payback,
          cash: safeSum([weeks[51].cashVnd, -baselineWeeks[51].cashVnd]),
          purchase: safeSum(weeks.map(row => row.techInvestmentVnd)), fees: safeSum(weeks.map(row => row.techFeesVnd)) }
      })
      const wins = pairs.filter(pair => pair.profit > 0).length, ties = pairs.filter(pair => pair.profit === 0).length
      const ci = wilson(wins, pairs.length)!
      const paid = pairs.flatMap(pair => pair.payback === null ? [] : [pair.payback]).sort((a, b) => a - b)
      const middle = Math.floor(pairs.length / 2)
      // Censored runs follow all observed paybacks; both middle order statistics must be observed for an even median.
      const paybackMedian = paid.length > middle ? maybeMedian(paid.slice(pairs.length % 2 ? middle : middle - 1, middle + 1)) : 'n/a'
      return `${seat} | ${maybeMedian(pairs.map(pair => pair.profit))} | ${maybeMedian(pairs.map(pair => pair.cash))} | ${maybeMedian(pairs.map(pair => pair.purchase))} | ${maybeMedian(pairs.map(pair => pair.fees))} | ${wins}/${pairs.length} | ${(wins / pairs.length).toFixed(4)} | [${ci.map(value => value.toFixed(4)).join(', ')}] | ${ties} | ${paid.length}/${pairs.length} | ${paybackMedian} | ${pairs.length - paid.length}`
    }),
    'Profit wins: strict total 52-week paired P&L delta > 0; ties stay in N. Pairs match seat, seed and profile shift; Wilson 95% CI is a per-seat diagnostic (shifts are not independent seeds).',
    'Tier-1 payback: first week with cumulative paired P&L since purchase minus cumulative actual capitalized investment >= 0; acquisition week elapsed 0, next week 1. Fees are already in P&L, never subtracted twice. Never-paid runs are right-censored at week 52 and remain in N; median n/a if either required middle observation is censored.',
    'Purchase is capitalized, not a P&L expense. Holding DMS1 without using unlocked controls does not prove full technology ROI or full B-2 acceptance.'].join('\n')
}

export const createExperiment = (options: BetaOptions = {}) => defineBetaExperiment('beta-tech-value', [
  { id: 'no-tech', priceIndexBps: 10000, coverDays: 14 },
  { id: 'buy-tech', priceIndexBps: 10000, coverDays: 14, buyTech: true },
], summary, options)
export default createExperiment()
