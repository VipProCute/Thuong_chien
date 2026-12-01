import { defineBetaExperiment, maybeMedian, playerRuns, safeSum, type BetaOptions, type BetaRow } from './beta-common.ts'

export function summary(rows: BetaRow[]): string {
  const runs = playerRuns(rows, ['no-tech', 'buy-tech'])
  return ['Tech value Beta: week-1 direct DMS1 buy/equip versus no player tech; identical 100/14 operations, paired seeds, events/risks off.',
    'Seat | median paired profit delta VND | median paired terminal cash delta VND | median purchase VND | median fees VND',
    ...[...new Set(runs.map(run => run.seat))].map(seat => {
      const bought = runs.filter(run => run.seat === seat && run.arm === 'buy-tech')
      const pairs = bought.map(run => {
        const baseline = runs.find(other => other.seat === seat && other.seed === run.seed && other.arm === 'no-tech')
        if (!baseline) throw new Error(`ERROR beta-tech-pair seed=${run.seed} week=1..52`)
        if (!run.weeks.some(row => row.techInvestmentVnd > 0 && row.ownedTech > 0 && row.equippedTech > 0)) throw new Error(`ERROR beta-tech-no-purchase seed=${run.seed} week=1`)
        return { profit: safeSum([run.profit, -baseline.profit]),
          cash: safeSum([run.weeks.find(row => row.week === 52)!.cashVnd, -baseline.weeks.find(row => row.week === 52)!.cashVnd]),
          purchase: safeSum(run.weeks.map(row => row.techInvestmentVnd)), fees: safeSum(run.weeks.map(row => row.techFeesVnd)) }
      })
      return `${seat} | ${maybeMedian(pairs.map(pair => pair.profit))} | ${maybeMedian(pairs.map(pair => pair.cash))} | ${maybeMedian(pairs.map(pair => pair.purchase))} | ${maybeMedian(pairs.map(pair => pair.fees))}`
    }), 'Purchase is capitalized, not a P&L expense. Holding DMS1 without using unlocked controls does not prove full technology ROI.'].join('\n')
}

export const createExperiment = (options: BetaOptions = {}) => defineBetaExperiment('beta-tech-value', [
  { id: 'no-tech', priceIndexBps: 10000, coverDays: 14 },
  { id: 'buy-tech', priceIndexBps: 10000, coverDays: 14, buyTech: true },
], summary, options)
export default createExperiment()
