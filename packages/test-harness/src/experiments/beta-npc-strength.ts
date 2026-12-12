import { z } from 'zod'
import { EventsModeSchema, IdSchema, SeedSchema } from '@tc/contracts'
import { createRng, seedFor } from '@tc/sim-core'
import { median } from '../experiment.ts'
import { BetaPlayerSchema, defineBetaExperiment, playerRuns, priceCoverArms, profiles, profileSeatSummary, playerSeatSummary, selectedPriceCoverArms, type BetaOptions, type BetaPlayer, type BetaRow } from './beta-common.ts'

import { PlayerSeatSchema, type PlayerSeat } from './beta-player-seat.ts'

export function winnerShares(ranks: number[]): number[] {
  if (ranks.length !== 8 || ranks.some(rank => !Number.isInteger(rank) || rank < 1 || rank > 8) || Math.min(...ranks) !== 1) throw new Error('Invalid canonical final ranks')
  const winners = ranks.filter(rank => rank === 1).length
  const shares = ranks.map(rank => rank === 1 ? 1 / winners : 0)
  if (Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) > 1e-12) throw new Error('Winner shares do not sum to one')
  return shares
}

export function averageRanks(values: number[]): number[] {
  if (!values.length || values.some(value => !Number.isFinite(value))) throw new Error('Invalid rank values')
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const ranks = new Array<number>(values.length)
  for (let start = 0; start < sorted.length;) {
    let end = start + 1
    while (end < sorted.length && sorted[end].value === sorted[start].value) end++
    for (let i = start; i < end; i++) ranks[sorted[i].index] = (start + 1 + end) / 2
    start = end
  }
  return ranks
}

export function spearman(left: number[], right: number[]): number | null {
  if (left.length !== right.length || !left.length) throw new Error('Mismatched rank observations')
  const x = averageRanks(left), y = averageRanks(right), mean = (left.length + 1) / 2
  let covariance = 0, varianceX = 0, varianceY = 0
  for (let i = 0; i < x.length; i++) {
    covariance += (x[i] - mean) * (y[i] - mean)
    varianceX += (x[i] - mean) ** 2; varianceY += (y[i] - mean) ** 2
  }
  return varianceX && varianceY ? Math.max(-1, Math.min(1, covariance / Math.sqrt(varianceX * varianceY))) : null
}

export function lastToTopTwo(traces: number[][]): boolean {
  if (!traces.length || traces.some(trace => trace.length !== 52 || trace.some(rank => !Number.isFinite(rank) || rank < 1 || rank > 8))) {
    throw new Error('Invalid weekly rank trace')
  }
  const last = Math.max(...traces.map(trace => trace[25]))
  return traces.some(trace => trace[25] === last && trace[51] <= 2)
}

type RankMatch = { seed: number; traces: number[][]; pivots: number }
const traceSchema = z.array(z.number().min(1).max(8)).length(52)

export function rankSummary(rows: BetaRow[]): string[] {
  if (!rows.some(row => row.rankTrace)) return ['B-6a FAIL (unavailable weekly rank traces); B-6b FAIL (unavailable weekly rank traces)']
  const groups = new Map<string, BetaRow[]>()
  for (const row of rows) {
    const key = `${row.arm}|${row.sampleSeat}|${row.seed}|${row.profileShift ?? 0}`
    const group = groups.get(key) ?? []; group.push(row); groups.set(key, group)
  }
  const matches: RankMatch[] = [...groups.values()].map(group => {
    const ids = [...new Set(group.map(row => row.companyId))]
    const fail = () => new Error(`ERROR beta-strength-trace seed=${group[0].seed} week=1..52`)
    if (ids.length !== 8 || group.length !== 8 * 52) throw fail()
    let pivots = 0
    const traces = ids.map(id => {
      const weekly = group.filter(row => row.companyId === id).sort((a, b) => a.week - b.week)
      if (weekly.length !== 52 || weekly.some((row, index) => row.week !== index + 1 || (index < 51 && Boolean(row.rankTrace)))) throw fail()
      let trace: number[]
      try { trace = traceSchema.parse(JSON.parse(weekly[51].rankTrace ?? 'null')) } catch { throw fail() }
      if (trace[51] !== weekly[51].finalRank) throw fail()
      if (weekly.some(row => row.categoryId !== weekly[0].categoryId)) pivots++
      return trace
    })
    return { seed: group[0].seed, traces, pivots }
  })
  const correlation = (selected: RankMatch[], week: number) => {
    const traces = selected.flatMap(match => match.traces)
    return traces.length ? spearman(traces.map(trace => trace[week - 1]), traces.map(trace => trace[51])) : null
  }
  const comeback = (selected: RankMatch[]) => selected.length ? selected.filter(match => lastToTopTwo(match.traces)).length / selected.length : null
  const metrics = (selected: RankMatch[]) => [correlation(selected, 4), correlation(selected, 13), comeback(selected), comeback(selected.filter(match => !match.pivots))]
  const estimates = metrics(matches), seeds = [...new Set(matches.map(match => match.seed))]
  const clusters = seeds.map(seed => matches.filter(match => match.seed === seed))
  const samples: number[][] = estimates.map(() => [])
  if (seeds.length > 1) {
    const rng = createRng(seedFor(356, 'rank-bootstrap', 0))
    for (let sample = 0; sample < 2000; sample++) {
      const selected = clusters.flatMap(() => clusters[rng.nextInt(clusters.length)])
      metrics(selected).forEach((value, index) => { if (value !== null) samples[index].push(value) })
    }
  }
  const interval = (index: number) => {
    const values = samples[index].sort((a, b) => a - b)
    return values.length === 2000 ? `[${values[49].toFixed(4)}, ${values[1949].toFixed(4)}]` : 'n/a (fewer than 2 seeds or undefined resamples)'
  }
  const result = (label: string, index: number, min: number, max: number) => {
    const value = estimates[index]
    return `${label}=${value?.toFixed(4) ?? 'n/a'}; 95% CI=${interval(index)}; ${value !== null && value >= min && value <= max ? 'PASS' : 'FAIL'} (${min}–${max}; point estimate only)`
  }
  const noPivot = matches.filter(match => !match.pivots)
  return [
    'B-6 rank basis: weekly v2 canonical final scorer at each report horizon (all 8 companies; insolvency and canonical tie-breaks retained); rankTrace is a week-1..52 JSON array on final rows only.',
    `B-6 pooled all scheduled arms/seats/rotations, training + holdout: matches=${matches.length}; companies=${matches.length * 8}; seeds=${seeds.length}. Spearman uses average ranks for ties. 95% CIs: 2000 deterministic whole-seed percentile bootstrap resamples; paired observations stay together. Diagnostic, not acceptance evidence.`,
    result('B-6a week-4 vs final Spearman', 0, 0.5, 0.8),
    result('Week-13 vs final Spearman (same reference band, diagnostic)', 1, 0.5, 0.8),
    `B-6 pivots: switched-sector companies=${matches.reduce((sum, match) => sum + match.pivots, 0)}; matches with pivots=${matches.length - noPivot.length}. Sector = categoryId changed between weekly reports; pre-first-report switches and switch-backs within a week are not visible.`,
    `${result('B-6b week-26 last → final top-two (including pivots)', 2, 0.1, 0.25)}; matches=${matches.length}; comebacks=${matches.filter(match => lastToTopTwo(match.traces)).length}`,
    `${result('B-6b without pivot matches', 3, 0.1, 0.25)}; matches=${noPivot.length}; comebacks=${noPivot.filter(match => lastToTopTwo(match.traces)).length}. Tied-last counts once if any reaches rank ≤2.`,
  ]
}

export function componentSummary(rows: BetaRow[]): string {
  const schema = z.array(z.array(z.number().int().min(0).max(20_000)).length(4)).length(4)
  const finals = rows.filter(row => row.week === 52)
  const group = (player: boolean) => {
    const selected = finals.filter(row => (row.profile === 'PLAYER') === player)
    if (!selected.length || selected.some(row => !row.componentTrace)) return 'n/a (unavailable component traces)'
    const traces = selected.map(row => {
      try { return schema.parse(JSON.parse(row.componentTrace!)) }
      catch { throw new Error(`ERROR beta-strength-components seed=${row.seed} week=52`) }
    })
    const mean = (week: number) => Array.from({ length: 4 }, (_, part) =>
      (traces.reduce((sum, trace) => sum + trace[week][part], 0) / traces.length).toFixed(2)).join(',')
    return `[${mean(0)}] → [${mean(3)}]`
  }
  return `B-6 mean raw v2 parts (bps; profitVsPar, seatShare, capital, resilience), W4 → final W52; all scheduled appearances: PLAYER ${group(true)}; NPCs ${group(false)}`
}

export function summary(rows: BetaRow[], holdoutSeeds: number[] = [], expectedArms = priceCoverArms().map(arm => arm.id), expectedShifts?: number[], events: 'on' | 'off' = 'off', risks: 'on' | 'off' = 'off'): string {
  const runs = playerRuns(rows, expectedArms, expectedShifts)
  const reference = expectedArms.includes('p100-c14') ? 'p100-c14' : expectedArms[0]
  const holdout = new Set(holdoutSeeds), training = runs.filter(run => !holdout.has(run.seed))
  if (!training.length || (holdout.size && [...holdout].some(seed => !runs.some(run => run.seed === seed)))) throw new Error('Invalid training or holdout seeds')
  const plans = [...new Set(training.map(run => run.seat))].map(seat => {
    const selected = training.filter(run => run.seat === seat)
    const ranked = expectedArms.map(id => ({ arm: id, profit: median(selected.filter(run => run.arm === id).map(run => run.profit)) }))
    return { seat, best: ranked.reduce((best, plan) => plan.profit > best.profit ? plan : best).arm }
  })
  const observations = (arm: string, seat: string, seed: number, shift: number) => {
    const selected = rows.filter(row => row.arm === arm && row.sampleSeat === seat && row.seed === seed && (row.profileShift ?? 0) === shift)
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
  const baseline = evaluation.filter(run => run.arm === reference).flatMap(run => observations(run.arm, run.seat, run.seed, run.profileShift))
  const planWins = (source: typeof runs) => source.filter(run => plans.some(plan => plan.seat === run.seat && plan.best === run.arm))
    .flatMap(run => observations(run.arm, run.seat, run.seed, run.profileShift)).filter(row => row.profile === 'PLAYER')
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const inSample = planWins(training), held = holdout.size ? planWins(evaluation) : []
  const player = baseline.filter(row => row.profile === 'PLAYER'), npc = baseline.filter(row => row.profile !== 'PLAYER')
  const gate = (value: number | null, min: number, max: number) => value === null ? 'FAIL (unavailable)' : value >= min && value <= max ? 'PASS' : 'FAIL'
  const playerShare = mean(player.map(row => row.win)), heldShare = held.length ? mean(held.map(row => row.win)) : null
  const bankruptcy = npc.some(row => row.bankrupt === null) ? null : mean(npc.map(row => row.bankrupt!))
  return [
    events === 'on'
      ? `NPC strength Beta: canonical final ranks, split ties; events/seasons on; risks ${risks}. Point estimates are not acceptance evidence.`
      : 'NPC strength Beta: canonical final ranks, split ties; events/risks off. Point estimates are not acceptance evidence.',
    ...(expectedArms.length === 12 ? [] : [`Frozen arms=${expectedArms.join(',')}; sensible/reference=${reference}; best plan is restricted to these arms.`]),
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
    }), ...plans.map(plan => `${plan.seat} training best ${expectedArms.length === 12 ? 'grid' : 'frozen'}=${plan.best}`),
    ...playerSeatSummary(rows), ...profileSeatSummary(rows), ...rankSummary(rows), componentSummary(rows),
  ].join('\n')
}

export type BetaStrengthOptions = BetaOptions & { player?: BetaPlayer; npcModel?: string; holdoutFrom?: number; arms?: string[]; rotateProfiles?: boolean; playerSeat?: PlayerSeat; events?: 'on' | 'off'; risks?: 'on' | 'off' }
export const createExperiment = (options: BetaStrengthOptions = {}) => {
  const { player: inputPlayer, npcModel: inputModel, holdoutFrom, arms: names, rotateProfiles: inputRotation, playerSeat: inputSeat, events: inputEvents, risks: inputRisks, ...selection } = options
  const events = EventsModeSchema.default('off').parse(inputEvents), risks = EventsModeSchema.default('off').parse(inputRisks)
  if (risks === 'on' && events !== 'on') throw new Error('Risks on requires events on')
  const player = BetaPlayerSchema.default('baseline').parse(inputPlayer), npcModel = IdSchema.default('utility-v2').parse(inputModel)
  const rotateProfiles = z.boolean().optional().parse(inputRotation), playerSeat = PlayerSeatSchema.default('fixed').parse(inputSeat)
  const arms = selectedPriceCoverArms(names).map(arm => player === 'baseline' ? arm : { ...arm, player })
  const experiment = defineBetaExperiment('beta-npc-strength', arms, summary, selection)
  const trainingSeeds = [...experiment.seeds]
  const holdoutSeeds = holdoutFrom === undefined ? [] : Array.from({ length: trainingSeeds.length }, (_, index) => SeedSchema.parse(SeedSchema.parse(holdoutFrom) + index))
  if (holdoutSeeds.some(seed => trainingSeeds.includes(seed))) throw new Error('Training and holdout seeds must be disjoint')
  return { ...experiment, events, risks, npcModel, trainingSeeds, holdoutSeeds, seeds: [...trainingSeeds, ...holdoutSeeds],
    ...(playerSeat === 'public-best' ? { playerSeat } : {}),
    ...(rotateProfiles ? { rotateProfiles: true } : {}), ...(names !== undefined || rotateProfiles || player === 'service2' || playerSeat === 'public-best' ? { diagnostics: true } : {}),
    summary: (rows: BetaRow[]) => summary(rows, holdoutSeeds, arms.map(arm => arm.id), rotateProfiles ? profiles.map((_, index) => index) : [0], events, risks) }
}
export default createExperiment()
