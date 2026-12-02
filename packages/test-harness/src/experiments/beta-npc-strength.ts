import { IdSchema, SeedSchema } from '@tc/contracts'
import { median } from '../experiment.ts'
import { BetaPlayerSchema, defineBetaExperiment, playerRuns, priceCoverArms, profiles, type BetaOptions, type BetaPlayer, type BetaRow } from './beta-common.ts'

export function winnerShares(ranks: number[]): number[] {
  if (ranks.length !== 8 || ranks.some(rank => !Number.isInteger(rank) || rank < 1 || rank > 8) || Math.min(...ranks) !== 1) throw new Error('Invalid canonical final ranks')
  const winners = ranks.filter(rank => rank === 1).length
  const shares = ranks.map(rank => rank === 1 ? 1 / winners : 0)
  if (Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) > 1e-12) throw new Error('Winner shares do not sum to one')
  return shares
}

export function summary(rows: BetaRow[], holdoutSeeds: number[] = []): string {
  const runs = playerRuns(rows, priceCoverArms().map(arm => arm.id))
  const holdout = new Set(holdoutSeeds), training = runs.filter(run => !holdout.has(run.seed))
  if (!training.length || (holdout.size && [...holdout].some(seed => !runs.some(run => run.seed === seed)))) throw new Error('Invalid training or holdout seeds')
  const plans = [...new Set(training.map(run => run.seat))].map(seat => {
    const selected = training.filter(run => run.seat === seat)
    const ranked = priceCoverArms().map(({ id }) => ({ arm: id, profit: median(selected.filter(run => run.arm === id).map(run => run.profit)) }))
    return { seat, best: ranked.reduce((best, plan) => plan.profit > best.profit ? plan : best).arm }
  })
  const observations = (arm: string, seat: string, seed: number) => {
    const selected = rows.filter(row => row.arm === arm && row.sampleSeat === seat && row.seed === seed)
    const totals = ['PLAYER', ...profiles].map(profile => {
      const weekly = selected.filter(row => row.profile === profile)
      if (weekly.length !== 52 || new Set(weekly.map(row => row.week)).size !== 52 || weekly.some(row => row.week < 1 || row.week > 52) || new Set(weekly.map(row => row.companyId)).size !== 1) throw new Error(`ERROR beta-strength-missing-${profile} seed=${seed} week=1..52`)
      const final = weekly.find(row => row.week === 52)!
      if (final.finalRank === '') throw new Error(`ERROR beta-strength-rank-${profile} seed=${seed} week=52`)
      return { profile, rank: final.finalRank, bankrupt: weekly.some(row => row.bankrupt === '') ? null : Math.max(...weekly.map(row => Number(row.bankrupt))) }
    })
    if (selected.length !== 52 * 8 || new Set(totals.map(row => selected.find(item => item.profile === row.profile)!.companyId)).size !== 8) throw new Error(`ERROR beta-strength-participants seed=${seed} week=1..52`)
    const shares = winnerShares(totals.map(row => row.rank))
    return totals.map((row, index) => ({ ...row, win: shares[index] }))
  }
  const evaluation = holdout.size ? runs.filter(run => holdout.has(run.seed)) : training
  const baseline = evaluation.filter(run => run.arm === 'p100-c14').flatMap(run => observations(run.arm, run.seat, run.seed))
  const planWins = (source: typeof runs) => source.filter(run => plans.some(plan => plan.seat === run.seat && plan.best === run.arm))
    .flatMap(run => observations(run.arm, run.seat, run.seed)).filter(row => row.profile === 'PLAYER')
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const inSample = planWins(training), held = holdout.size ? planWins(evaluation) : []
  const player = baseline.filter(row => row.profile === 'PLAYER'), npc = baseline.filter(row => row.profile !== 'PLAYER')
  const gate = (value: number | null, min: number, max: number) => value === null ? 'FAIL (unavailable)' : value >= min && value <= max ? 'PASS' : 'FAIL'
  const playerShare = mean(player.map(row => row.win)), heldShare = held.length ? mean(held.map(row => row.win)) : null
  const bankruptcy = npc.some(row => row.bankrupt === null) ? null : mean(npc.map(row => row.bankrupt!))
  return [
    'NPC strength Beta: canonical final ranks, split ties; events/risks off. Point estimates are not acceptance evidence.',
    `Sensible matches=${player.length} (${holdout.size ? 'held-out' : 'training'})${player.length < 40 ? ' — too small' : ''}; training matches=${inSample.length}; held-out matches=${held.length}${held.length < 40 ? ' — too small' : ''}`,
    `Sensible player win share=${playerShare.toFixed(4)} ${gate(playerShare, 0.2, 0.4)} (20–40%)`,
    `In-sample best plan win share=${mean(inSample.map(row => row.win)).toFixed(4)}`,
    `Held-out best plan win share=${heldShare?.toFixed(4) ?? 'n/a'} ${gate(heldShare, 0, 0.6)} (≤60%)`,
    `NPC bankruptcy share=${bankruptcy?.toFixed(4) ?? 'n/a'} ${gate(bankruptcy, 0, 0.02)} (≤2%; per profile below)`,
    'Profile | wins | appearances | win share | target 5–40% | bankruptcy share | target ≤2%',
    ...profiles.map(profile => {
      const selected = baseline.filter(row => row.profile === profile), wins = selected.reduce((sum, row) => sum + row.win, 0), share = wins / selected.length
      const bankrupt = selected.some(row => row.bankrupt === null) ? null : mean(selected.map(row => row.bankrupt!))
      return `${profile} | ${wins.toFixed(4)} | ${selected.length} | ${share.toFixed(4)} | ${gate(share, 0.05, 0.4)} | ${bankrupt?.toFixed(4) ?? 'n/a'} | ${gate(bankrupt, 0, 0.02)}`
    }), ...plans.map(plan => `${plan.seat} training best grid=${plan.best}`),
  ].join('\n')
}

export type BetaStrengthOptions = BetaOptions & { player?: BetaPlayer; npcModel?: string; holdoutFrom?: number }
export const createExperiment = (options: BetaStrengthOptions = {}) => {
  const { player: inputPlayer, npcModel: inputModel, holdoutFrom, ...selection } = options
  const player = BetaPlayerSchema.default('baseline').parse(inputPlayer), npcModel = IdSchema.default('utility-v2').parse(inputModel)
  const arms = priceCoverArms().map(arm => player === 'baseline' ? arm : { ...arm, player })
  const experiment = defineBetaExperiment('beta-npc-strength', arms, summary, selection)
  const trainingSeeds = [...experiment.seeds]
  const holdoutSeeds = holdoutFrom === undefined ? [] : Array.from({ length: trainingSeeds.length }, (_, index) => SeedSchema.parse(SeedSchema.parse(holdoutFrom) + index))
  if (holdoutSeeds.some(seed => trainingSeeds.includes(seed))) throw new Error('Training and holdout seeds must be disjoint')
  return { ...experiment, npcModel, trainingSeeds, holdoutSeeds, seeds: [...trainingSeeds, ...holdoutSeeds], summary: (rows: BetaRow[]) => summary(rows, holdoutSeeds) }
}
export default createExperiment()
