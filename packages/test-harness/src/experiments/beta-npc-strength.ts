import { median } from '../experiment.ts'
import { defineBetaExperiment, maybeMedian, playerRuns, priceCoverArms, profiles, safeSum, type BetaOptions, type BetaRow } from './beta-common.ts'

export function summary(rows: BetaRow[]): string {
  const runs = playerRuns(rows, priceCoverArms().map(arm => arm.id))
  const defaults = runs.filter(run => run.arm === 'p100-c14')
  const plans = [...new Set(runs.map(run => run.seat))].map(seat => {
    const selected = runs.filter(run => run.seat === seat)
    const ranked = [...new Set(selected.map(run => run.arm))].map(arm => ({ arm,
      profit: median(selected.filter(run => run.arm === arm).map(run => run.profit)) }))
    return { seat, best: ranked.reduce((best, plan) => plan.profit > best.profit ? plan : best).arm }
  })
  const observations = (arm: string, seat: string, seed: number) => {
    const selected = rows.filter(row => row.arm === arm && row.sampleSeat === seat && row.seed === seed)
    const totals = ['PLAYER', ...profiles].map(profile => {
      const weekly = selected.filter(row => row.profile === profile)
      if (weekly.length !== 52 || new Set(weekly.map(row => row.week)).size !== 52) throw new Error(`ERROR beta-strength-missing-${profile} seed=${seed} week=1..52`)
      return { profile, profit: safeSum(weekly.map(row => row.profitVnd)),
        bankrupt: Math.max(...weekly.map(row => row.bankrupt === '' ? -1 : row.bankrupt)),
        price: median(weekly.map(row => row.priceIndexBps)),
        seat: `${weekly[0].regionId}-${weekly[0].categoryId}` }
    })
    const best = Math.max(...totals.map(row => row.profit)), winners = totals.filter(row => row.profit === best).length
    return totals.map(row => ({ ...row, win: row.profit === best ? 1 / winners : 0 }))
  }
  const baseline = defaults.flatMap(run => observations(run.arm, run.seat, run.seed))
  const best = runs.filter(run => plans.some(plan => plan.seat === run.seat && plan.best === run.arm))
    .flatMap(run => observations(run.arm, run.seat, run.seed)).filter(row => row.profile === 'PLAYER')
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  return ['NPC strength Beta: cumulative-profit wins split ties; seven unchanged utility-v2 profiles, events/risks off.',
    `Player sensible wins=${mean(baseline.filter(row => row.profile === 'PLAYER').map(row => row.win)).toFixed(4)}; in-sample best-grid wins=${mean(best.map(row => row.win)).toFixed(4)}`,
    'Profile | sensible-opponent win rate | bankrupt share | median price bps | setup seats',
    ...profiles.map(profile => {
      const selected = baseline.filter(row => row.profile === profile)
      return `${profile} | ${mean(selected.map(row => row.win)).toFixed(4)} | ${selected.every(row => row.bankrupt >= 0) ? mean(selected.map(row => row.bankrupt)).toFixed(4) : 'n/a'} | ${maybeMedian(selected.map(row => row.price))} | ${[...new Set(selected.map(row => row.seat))].join(';')}`
    }), ...plans.map(plan => `${plan.seat} best grid=${plan.best}`),
    'Seven-profile target bands are to measure. Best-grid selection is diagnostic/in-sample, not a policy frozen before held-out evaluation.'].join('\n')
}

export const createExperiment = (options: BetaOptions = {}) => defineBetaExperiment('beta-npc-strength', priceCoverArms(), summary, options)
export default createExperiment()
