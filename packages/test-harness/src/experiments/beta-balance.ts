import { z } from 'zod'
import { median } from '../experiment.ts'
import { BetaPlayerSchema, defineBetaExperiment, maybeMedian, playerRuns, priceCoverArms, profileSeatSummary, playerSeatSummary, selectedPriceCoverArms, type BetaOptions, type BetaPlayer, type BetaRow } from './beta-common.ts'

import { PlayerSeatSchema, type PlayerSeat } from './beta-player-seat.ts'

export function summary(rows: BetaRow[], expectedArms = priceCoverArms().map(arm => arm.id), expectedShifts?: number[]): string {
  const runs = playerRuns(rows, expectedArms, expectedShifts)
  const reference = expectedArms.includes('p100-c14') ? 'p100-c14' : expectedArms[0]
  return ['G2 Beta diagnostic: paired 52-week 95/100/105/110 × cover7/14/21; events/risks off.',
    ...(expectedArms.length === 12 ? [] : [`Frozen arms=${expectedArms.join(',')}; default/reference=${reference}; not a full-grid G2 claim.`]),
    'Seat | default profit VND | W4–52 fill | max plan median margin | W6–52 positive medians | default bankruptcies | G2 sample',
    ...[...new Set(runs.map(run => run.seat))].map(seat => {
      const selected = runs.filter(run => run.seat === seat), baseline = selected.filter(run => run.arm === reference)
      if (!baseline.length) throw new Error(`ERROR beta-G2-missing seat=${seat} seed=all week=1..52`)
      const weekly = Array.from({ length: 47 }, (_, index) => median(baseline.map(run => run.weeks.find(row => row.week === index + 6)!.profitVnd)))
      const margins = [...new Set(selected.map(run => run.arm))].map(arm => {
        const plans = selected.filter(run => run.arm === arm)
        return plans.every(run => run.margin !== null) ? median(plans.map(run => run.margin!)) : null
      })
      const fill = baseline.every(run => run.fill !== null) ? median(baseline.map(run => run.fill!)) : null
      const maxMargin = margins.every(value => value !== null) ? Math.max(...margins as number[]) : null
      const bankruptcies = baseline.every(run => run.bankrupt >= 0) ? baseline.filter(run => run.bankrupt === 1).length : null
      const pass = fill !== null && fill >= 0.6 && fill <= 0.9 && maxMargin !== null && maxMargin <= 0.25 && weekly.every(profit => profit > 0)
      return `${seat} | ${maybeMedian(baseline.map(run => run.profit))} | ${fill?.toFixed(4) ?? 'n/a'} | ${maxMargin?.toFixed(4) ?? 'n/a'} | ${weekly.every(profit => profit > 0)} | ${bankruptcies ?? 'n/a'}/${baseline.length} | ${pass ? 'PASS' : 'FAIL'}`
    }), 'Restates fill/margin/profit windows only; capacity, optimum price, NPC dominance and full-matrix acceptance remain separate gates.',
    ...playerSeatSummary(rows), ...profileSeatSummary(rows)].join('\n')
}

export type BetaBalanceOptions = BetaOptions & { player?: BetaPlayer; arms?: string[]; rotateProfiles?: boolean; playerSeat?: PlayerSeat }
export const createExperiment = (options: BetaBalanceOptions = {}) => {
  const { player: inputPlayer, arms: names, rotateProfiles: inputRotation, playerSeat: inputSeat, ...selection } = options
  const player = BetaPlayerSchema.default('baseline').parse(inputPlayer), rotateProfiles = z.boolean().optional().parse(inputRotation)
  const playerSeat = PlayerSeatSchema.default('fixed').parse(inputSeat)
  const arms = selectedPriceCoverArms(names).map(arm => player === 'baseline' ? arm : { ...arm, player })
  const experiment = defineBetaExperiment('beta-balance', arms,
    // Default runs keep the plain summary function, so the experiment object stays identical to before H04.
    names === undefined && !rotateProfiles ? summary : rows => summary(rows, arms.map(arm => arm.id), rotateProfiles ? [0, 1, 2, 3, 4, 5, 6] : [0]), selection)
  return { ...experiment, ...(rotateProfiles ? { rotateProfiles: true } : {}),
    ...(playerSeat === 'public-best' ? { playerSeat } : {}),
    ...(names !== undefined || rotateProfiles || player === 'service2' || playerSeat === 'public-best' ? { diagnostics: true } : {}) }
}
export default createExperiment()
