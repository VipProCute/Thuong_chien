import { median } from '../experiment.ts'
import { arcElasticity } from './price-response.ts'
import { defineBetaExperiment, playerRuns, type BetaOptions, type BetaRow } from './beta-common.ts'

export function summary(rows: BetaRow[]): string {
  const runs = playerRuns(rows, [95, 100, 105, 110].map(price => `p${price}`))
  return ['G1 Beta diagnostic: GT packs, 52 weeks, cover14, events/risks off; per sampled region × industry (not a pooled industry claim).',
    'Seat | packs@95/100/105/110 | arc elasticity | G1 sample',
    ...[...new Set(runs.map(run => run.seat))].map(seat => {
      const quantities = [95, 100, 105, 110].map(price => {
        const selected = runs.filter(run => run.seat === seat && run.arm === `p${price}`)
        if (!selected.length) throw new Error(`ERROR beta-G1-missing seat=${seat} seed=all week=1..52`)
        return median(selected.map(run => run.packs))
      })
      const elasticity = quantities[0] + quantities[3] ? arcElasticity(quantities[0], quantities[3]) : null
      const pass = quantities.slice(1).every((value, index) => value < quantities[index]) && elasticity !== null && elasticity >= -3.5 && elasticity <= -0.7
      return `${seat} | ${quantities.join('/')} | ${elasticity?.toFixed(4) ?? 'n/a'} | ${pass ? 'PASS' : 'FAIL'}`
    }), 'Thresholds restated from G1; full Beta acceptance also needs stock/capacity and channel ablations.'].join('\n')
}

export const createExperiment = (options: BetaOptions = {}) => defineBetaExperiment('beta-price-response',
  [95, 100, 105, 110].map(price => ({ id: `p${price}`, priceIndexBps: price * 100, coverDays: 14 })), summary, options)
export default createExperiment()
