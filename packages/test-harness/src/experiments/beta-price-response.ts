import { z } from 'zod'
import { median } from '../experiment.ts'
import { BETA_PRESET } from '../match.ts'
import { arcElasticity } from './price-response.ts'
import { BetaPlayerSchema, defineBetaExperiment, playerRuns, type BetaOptions, type BetaPlayer, type BetaRow } from './beta-common.ts'

export type BetaPriceOptions = BetaOptions & { player?: BetaPlayer; npcModel?: 'utility-v2' | 'utility-v3' }

export function summary(rows: BetaRow[], selection?: Pick<BetaPriceOptions, 'player' | 'npcModel'>): string {
  const runs = playerRuns(rows, [95, 100, 105, 110].map(price => `p${price}`))
  return [`G1 Beta diagnostic: GT packs, 52 weeks, cover14, events/risks off; per sampled region × industry (not a pooled industry claim).${selection ? ` Player=${selection.player}; NPC model=${selection.npcModel}.` : ''}`,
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

export const createExperiment = (options: BetaPriceOptions = {}) => {
  const { player: inputPlayer, npcModel: inputModel, ...selection } = options
  const player = BetaPlayerSchema.default('baseline').parse(inputPlayer)
  const npcModel = z.enum(['utility-v2', 'utility-v3']).default(BETA_PRESET.npc).parse(inputModel)
  const arms = [95, 100, 105, 110].map(price => ({ id: `p${price}`, priceIndexBps: price * 100, coverDays: 14,
    ...(player === 'baseline' ? {} : { player }) }))
  // Keep the legacy definition and header byte-identical unless a policy/model is explicitly selected.
  const experiment = defineBetaExperiment('beta-price-response', arms,
    inputPlayer === undefined && inputModel === undefined ? summary : rows => summary(rows, { player, npcModel }), selection)
  return { ...experiment, ...(inputModel === undefined ? {} : { npcModel }) }
}
export default createExperiment()
