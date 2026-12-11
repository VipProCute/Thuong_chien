import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { CompanyProfileSchema, ContentSchema, RankedCompanySchema, SeedSchema, SignedMoneyVndSchema, TechCommandSchema, type Content } from '@tc/contracts'
import { createRng } from '@tc/sim-core'
import { median } from '../experiment.ts'
import {
  experimentContent, playerRuns, runBetaExperiment, safeSum, toBetaCsv,
  type BetaMetadata, type BetaOptions, type BetaRow,
} from './beta-common.ts'
import { createExperiment as techExperiment } from './beta-tech-value.ts'
import { wilson } from './beta-risk.ts'
import { b4RunKey, type B4Schedule } from '../b4-equipped-player.ts'

export const arms = ['base', 'no-wms', 'no-tms', 'no-synergy', 'no-pantry', 'no-reallocation'] as const
export const controlArms = ['null', 'jitter-1', 'jitter-2', 'jitter-3'] as const
const allArms = [...arms, ...controlArms] as const
export type AblationArm = typeof allArms[number]
export const contentHash = (content: Content) => createHash('sha256').update(JSON.stringify(content)).digest('hex')

export function ablateContent(base: Content, arm: AblationArm): Content {
  z.enum(allArms).parse(arm)
  const content = structuredClone(base)
  const missing = (field: string): never => { throw new Error(`Missing ablation content switch: ${arm}: ${field}`) }
  if (arm === 'no-wms' || arm === 'no-tms') {
    const family = content.tech?.families.find(row => row.id === (arm === 'no-wms' ? 'wms' : 'tms'))
    if (!family || family.kind !== 'PASSIVE' || !family.stars.some(star => star.effects.some(effect => effect.value > 0))) {
      missing('tech.families[].stars[].effects[].value')
    }
    // Keep catalogue, prices and shop eligibility fixed; zero is neutral for both WMS/TMS effect operations.
    if (family?.kind === 'PASSIVE') for (const star of family.stars) for (const effect of star.effects) effect.value = 0
  } else if (arm === 'no-synergy') {
    if (!content.tech?.vendors.some(vendor => vendor.thresholds.some(tier => tier.effects.some(effect => effect.value > 0)))) {
      missing('tech.vendors[].thresholds[].effects[].value')
    }
    for (const vendor of content.tech!.vendors) for (const tier of vendor.thresholds) for (const effect of tier.effects) effect.value = 0
  } else if (arm === 'no-pantry') {
    if (!content.market?.categories.some(row => row.pantry && row.pantry.maxWeeks > 0)) missing('market.categories[].pantry.maxWeeks')
    for (const row of content.market!.categories) if (row.pantry) row.pantry.maxWeeks = 0
  } else if (arm === 'no-reallocation') {
    if (!content.market?.categories.some(row => row.substitution && row.substitution.sameOutletBps + row.substitution.otherOutletBps > 0)) {
      missing('market.categories[].substitution.{sameOutletBps,otherOutletBps,abandonBps}')
    }
    // V3's sole immediate retry uses these branches; keep next-day deferral unchanged.
    for (const row of content.market!.categories) if (row.substitution) {
      row.substitution.abandonBps += row.substitution.sameOutletBps + row.substitution.otherOutletBps
      row.substitution.sameOutletBps = 0
      row.substitution.otherOutletBps = 0
    }
  }
  return ContentSchema.parse(content)
}

export function createExperiment(input: BetaOptions & { player?: 'tech' | 'b4-equipped'; controls?: boolean } = {}) {
  const { player, controls, ...options } = input
  z.enum(['tech', 'b4-equipped']).optional().parse(player)
  z.boolean().optional().parse(controls)
  const tech = techExperiment(options), policy = tech.arms.find(arm => arm.id === 'tech')!
  return { ...tech, name: 'beta-ablation', arms: (controls ? allArms : arms).map(id => ({ ...policy, id,
    ...(id.startsWith('jitter-') ? { rngSalt: `j${id.slice('jitter-'.length)}` } : {}),
    ...(player === 'b4-equipped' ? { player: 'service2' as const, b4Equipped: true } : {}) })), summary }
}

const mean = (values: number[]) => [...values].sort((a, b) => a - b).reduce((sum, value) => sum + value / values.length, 0)
function distribution(values: number[]) {
  return { median: values.length ? median(values) : null, mean: values.length ? mean(values) : null }
}
function signedDistribution(values: number[]) {
  const positive = values.filter(value => value > 0).length
  const negative = values.filter(value => value < 0).length, ties = values.filter(value => value === 0).length
  return { ...distribution(values), positive, negative, ties, positiveShare: values.length ? positive / values.length : null,
    negativeShare: values.length ? negative / values.length : null, tieShare: values.length ? ties / values.length : null,
    signWilson95: wilson(positive, values.length) }
}

const bootstrapSeed = 403, bootstrapResamples = 2000
const quantile = (sorted: number[], probability: number) => sorted[Math.ceil(probability * sorted.length) - 1]
function blockStatistics(observations: { seed: number; value: number }[]) {
  const blocks = new Map<number, number[]>()
  for (const { seed, value } of observations) {
    const block = blocks.get(seed) ?? []; block.push(value); blocks.set(seed, block)
  }
  const statistics = (values: number[]) => {
    values.sort((a, b) => a - b)
    return { mean: mean(values), median: median(values), q90: quantile(values, 0.9), q95: quantile(values, 0.95) }
  }
  const samples = { mean: [] as number[], median: [] as number[], q90: [] as number[], q95: [] as number[] }
  const keys = Object.keys(samples) as (keyof typeof samples)[]
  const seeds = [...blocks.keys()].sort((a, b) => a - b), rng = createRng(bootstrapSeed)
  for (let i = 0; seeds.length && i < bootstrapResamples; i++) {
    const values: number[] = []
    // Seats, shifts and salts sharing a seed travel together, including repeated copies of a sampled block.
    for (let j = 0; j < seeds.length; j++) for (const value of blocks.get(seeds[rng.nextInt(seeds.length)])!) values.push(value)
    const result = statistics(values)
    for (const key of keys) samples[key].push(result[key])
  }
  return { seedBlocks: seeds.length,
    bootstrap95: Object.fromEntries(keys.map(key => {
      const sorted = samples[key].sort((a, b) => a - b)
      return [key, sorted.length ? [quantile(sorted, 0.025), quantile(sorted, 0.975)] : null]
    })) as Record<keyof typeof samples, number[] | null> }
}

function jitterRankChanges(rows: BetaRow[], eligible: Set<string>) {
  const finals = rows.filter(row => row.week === 52)
  const key = (row: BetaRow) => `${b4RunKey(row.sampleSeat, row.seed, row.profileShift)}|${row.companyId}`
  const base = new Map(finals.filter(row => row.arm === 'base').map(row => [key(row), row]))
  const pairs = finals.filter(row => row.arm.startsWith('jitter-')).map(row => {
    const peer = base.get(key(row))
    if (!peer || peer.profile !== row.profile) throw new Error(`ERROR ablation-rank-pair seed=${row.seed} week=52`)
    const measured = row.finalRank !== '' && peer.finalRank !== ''
    if (measured) { RankedCompanySchema.shape.rank.parse(row.finalRank); RankedCompanySchema.shape.rank.parse(peer.finalRank) }
    return { seat: row.sampleSeat, player: row.profile === 'PLAYER', eligible: eligible.has(b4RunKey(row.sampleSeat, row.seed, row.profileShift)),
      measured, changed: measured && row.finalRank !== peer.finalRank }
  })
  return ['scheduled', 'eligible'].flatMap(cohort => ['ALL', ...[...new Set(rows.map(row => row.sampleSeat))].sort()].flatMap(seat =>
    ['PLAYER', 'NPC'].map(role => {
      const selected = pairs.filter(row => (cohort === 'scheduled' || row.eligible) && (seat === 'ALL' || row.seat === seat) && row.player === (role === 'PLAYER'))
      const measuredPairs = selected.filter(row => row.measured).length, changed = selected.filter(row => row.changed).length
      return { cohort, seat, role, pairs: selected.length, measuredPairs, changed,
        changeShare: selected.length && measuredPairs === selected.length ? changed / selected.length : null }
    })))
}

function assertNullEqualsBase(rows: BetaRow[]) {
  const key = (row: BetaRow) => `${b4RunKey(row.sampleSeat, row.seed, row.profileShift)}|${row.week}|${row.companyId}`
  const base = new Map(rows.filter(row => row.arm === 'base').map(row => [key(row), row]))
  const identity = new Map<string, BetaRow>()
  const scores = ['scoreBps', 'equityScoreBps', 'profitScoreBps', 'marketShareScoreBps', 'resilienceScoreBps',
    'v2ProfitScoreBps', 'v2SeatShareScoreBps', 'v2CapitalScoreBps', 'v2ResilienceScoreBps'] as const
  for (const row of rows.filter(row => row.arm === 'null')) {
    const peer = base.get(key(row))
    if (!peer || identity.has(key(row)) || row.stateHash !== peer.stateHash || scores.some(field => row[field] !== peer[field])) {
      throw new Error(`ERROR b4-null-differs seed=${row.seed} week=${row.week}`)
    }
    identity.set(key(row), row)
  }
  for (const [id, row] of base) if (!identity.has(id)) throw new Error(`ERROR b4-null-differs seed=${row.seed} week=${row.week}`)
}

export function summarizeAblation(rows: BetaRow[]) {
  const controls = rows.some(row => (controlArms as readonly string[]).includes(row.arm))
  if (controls) assertNullEqualsBase(rows)
  const selectedArms = controls ? allArms : arms
  const players = rows.filter(row => row.profile === 'PLAYER')
  for (const row of players) {
    z.enum(allArms).parse(row.arm)
    if (!Number.isInteger(row.week) || row.week < 1 || row.week > 52) throw new Error(`ERROR ablation-week seed=${row.seed} week=${row.week}`)
  }
  const runs = playerRuns(rows, [...selectedArms])
  const equipped = players.some(row => row.exposure !== undefined)
  const liveFields = ['wmsLive', 'tmsLive', 'synergyLive', 'pantryLive', 'reallocationLive'] as const
  const cohorts = equipped ? runs.filter(run => run.arm === 'base').map(base => {
    const peers = runs.filter(run => run.seat === base.seat && run.seed === base.seed && run.profileShift === base.profileShift)
    const incomplete = peers.some(run => run.weeks.some(row => row.exposure !== 'complete'))
    const common = (week: number, field: typeof liveFields[number]) => peers.every(run => run.weeks.find(row => row.week === week)?.[field] === 1)
    const commonWeeks = liveFields.map(field => base.weeks.filter(row => common(row.week, field)).length)
    const commonPortfolioWeeks = base.weeks.filter(row => liveFields.slice(0, 3).every(field => common(row.week, field))).length
    return { key: b4RunKey(base.seat, base.seed, base.profileShift), incomplete, commonWeeks,
      eligible: !incomplete && commonPortfolioWeeks >= 26 }
  }) : []
  const exposure = equipped ? { cohorts: cohorts.length, incomplete: cohorts.filter(row => row.incomplete).length,
    incompleteRuns: runs.filter(run => run.weeks.some(row => row.exposure !== 'complete')).length,
    insufficient: cohorts.filter(row => !row.incomplete && !row.eligible).length, included: cohorts.filter(row => row.eligible).length,
    mechanisms: Object.fromEntries(liveFields.map((field, index) => [field.replace('Live', ''), {
      runs: runs.filter(run => run.weeks.filter(row => row[field] === 1).length >= 26).length,
      totalRuns: runs.length,
      baseRuns: runs.filter(run => run.arm === 'base' && run.weeks.filter(row => row[field] === 1).length >= 26).length,
      commonCohorts: cohorts.filter(row => row.commonWeeks[index] >= 26).length,
    }])) } : undefined
  const observations = runs.map(run => {
    const final = run.weeks.find(row => row.week === 52)!
    const parts = [final.v2ProfitScoreBps, final.v2SeatShareScoreBps, final.v2CapitalScoreBps, final.v2ResilienceScoreBps]
    if (!final.tier || parts.some(part => typeof part !== 'number') || typeof final.scoreBps !== 'number'
      || parts.reduce<number>((sum, part) => sum + Number(part), 0) !== final.scoreBps) {
      throw new Error(`ERROR ablation-v2 seed=${run.seed} week=52`)
    }
    for (const part of parts) RankedCompanySchema.shape.scoreBps.parse(part)
    return { arm: z.enum(allArms).parse(run.arm), seat: run.seat, seed: run.seed, profileShift: run.profileShift,
      scoreBps: RankedCompanySchema.shape.scoreBps.parse(final.scoreBps), profitVnd: run.profit }
  })
  const pairs = observations.map(row => {
    const base = observations.find(peer => peer.arm === 'base' && peer.seat === row.seat && peer.seed === row.seed && peer.profileShift === row.profileShift)!
    const scoreDeltaBps = row.scoreBps - base.scoreBps
    return { ...row, baseScoreBps: base.scoreBps, baseProfitVnd: base.profitVnd, scoreDeltaBps,
      eligible: !equipped || cohorts.find(cohort => cohort.key === b4RunKey(row.seat, row.seed, row.profileShift))!.eligible,
      profitDeltaVnd: safeSum([row.profitVnd, -base.profitVnd]),
      absoluteScoreChangePct: base.scoreBps ? Math.abs(scoreDeltaBps) / base.scoreBps * 100 : null }
  })
  const noise: { seat: string; jitterPairs: number; noisePct: number | null }[] = []
  const groups = ['ALL', ...[...new Set(pairs.map(row => row.seat))].sort()].flatMap(seat => {
    const selected = pairs.filter(row => (seat === 'ALL' || row.seat === seat) && row.eligible)
    const jitter = selected.filter(row => row.arm.startsWith('jitter-'))
    const pct = jitter.flatMap(row => row.absoluteScoreChangePct === null ? [] : [row.absoluteScoreChangePct]).sort((a, b) => a - b)
    const noisePct = jitter.length && pct.length === jitter.length ? pct[Math.ceil(0.95 * pct.length) - 1] : null
    if (controls) noise.push({ seat, jitterPairs: jitter.length, noisePct })
    const mechanism = (arm: string) => (arms as readonly string[]).includes(arm) && arm !== 'base'
    const totalAbsoluteDelta = safeSum(selected.filter(row => mechanism(row.arm)).map(row => Math.abs(row.scoreDeltaBps)))
    return selectedArms.map(arm => {
      const cohort = selected.filter(row => row.arm === arm)
      const pct = cohort.flatMap(row => row.absoluteScoreChangePct === null ? [] : [row.absoluteScoreChangePct])
      const absoluteScoreChangePct = cohort.length && pct.length === cohort.length ? distribution(pct) : null
      const shareOfSummedAbsoluteDelta = totalAbsoluteDelta ? safeSum(cohort.map(row => Math.abs(row.scoreDeltaBps))) / totalAbsoluteDelta : null
      return { seat, arm, pairs: cohort.length, scoreBps: distribution(cohort.map(row => row.scoreBps)),
        profitVnd: distribution(cohort.map(row => row.profitVnd)),
        scoreDeltaBps: signedDistribution(cohort.map(row => row.scoreDeltaBps)),
        profitDeltaVnd: signedDistribution(cohort.map(row => row.profitDeltaVnd)), absoluteScoreChangePct, shareOfSummedAbsoluteDelta,
        scoreRule: !mechanism(arm) ? 'CONTROL' : absoluteScoreChangePct === null ? 'UNMEASURED' : absoluteScoreChangePct.median! > 2 ? 'PASS' : 'FAIL',
        dominanceRule: !mechanism(arm) ? 'CONTROL' : !cohort.length ? 'UNMEASURED' : shareOfSummedAbsoluteDelta !== null && shareOfSummedAbsoluteDelta <= 0.5 ? 'PASS' : 'FAIL',
        ...(controls && mechanism(arm) ? { aboveNoiseRule: absoluteScoreChangePct === null || noisePct === null ? 'UNMEASURED'
          : absoluteScoreChangePct.median! > Math.max(2, noisePct) ? 'PASS' : 'FAIL' } : {}) }
    })
  })
  const tested = groups.filter(row => row.seat === 'ALL' && (arms as readonly string[]).includes(row.arm) && row.arm !== 'base')
  const effects = groups.filter(row => row.arm !== 'base' && (arms as readonly string[]).includes(row.arm)).map(group => {
    const selected = pairs.filter(row => row.eligible && row.arm === group.arm && (group.seat === 'ALL' || row.seat === group.seat))
    const score = selected.filter(row => row.baseScoreBps > 0).map(row => ({ seed: row.seed, value: row.scoreDeltaBps / row.baseScoreBps * 100 }))
    const profit = selected.map(row => ({ seed: row.seed, value: row.profitDeltaVnd }))
    return { seat: group.seat, arm: group.arm, pairs: selected.length, seedBlocks: new Set(selected.map(row => row.seed)).size,
      scoreDeltaPct: score.length === selected.length && score.length ? {
        ...signedDistribution(score.map(row => row.value)), ...blockStatistics(score),
      } : null,
      profitDeltaVnd: { ...signedDistribution(profit.map(row => row.value)), ...blockStatistics(profit) },
      absoluteScoreChangePct: group.absoluteScoreChangePct }
  })
  const jitter = noise.map(group => {
    const selected = pairs.filter(row => row.eligible && row.arm.startsWith('jitter-') && (group.seat === 'ALL' || row.seat === group.seat))
    const values = selected.filter(row => row.absoluteScoreChangePct !== null).map(row => ({ seed: row.seed, value: row.absoluteScoreChangePct! }))
    const sorted = values.map(row => row.value).sort((a, b) => a - b)
    return { seat: group.seat, pairs: selected.length, seedBlocks: new Set(selected.map(row => row.seed)).size,
      absoluteScoreChangePct: sorted.length && sorted.length === selected.length ? {
        ...distribution(sorted), q90: quantile(sorted, 0.9), q95: quantile(sorted, 0.95), ...blockStatistics(values),
      } : null }
  })
  const scheduled = pairs.filter(row => row.arm === 'base'), eligible = scheduled.filter(row => row.eligible)
  const sampling = { seeds: [...new Set(rows.map(row => row.seed))].sort((a, b) => a - b),
    seedBlocks: new Set(eligible.map(row => row.seed)).size, scheduledCohorts: scheduled.length, eligibleCohorts: eligible.length,
    pairsPerArm: Object.fromEntries(selectedArms.map(arm => [arm, pairs.filter(row => row.arm === arm && row.eligible).length])),
    bootstrapSeed, bootstrapResamples }
  return { pairs, groups, effects, sampling, ...(controls ? { noise, jitter,
    rankChanges: jitterRankChanges(rows, new Set(eligible.map(row => b4RunKey(row.seat, row.seed, row.profileShift)))) } : {}),
    ...(exposure ? { exposure } : {}), scoreRule: tested.some(row => row.scoreRule === 'UNMEASURED') ? 'UNMEASURED'
    : tested.every(row => row.scoreRule === 'PASS') ? 'PASS' : 'FAIL',
    dominanceRule: tested.some(row => row.dominanceRule === 'UNMEASURED') ? 'UNMEASURED'
      : tested.every(row => row.dominanceRule === 'PASS') ? 'PASS' : 'FAIL' }
}

export function summary(rows: BetaRow[], result = summarizeAblation(rows)): string {
  const number = (value: number | null) => value === null ? 'n/a' : value.toFixed(4)
  const sign = (value: ReturnType<typeof signedDistribution>) => `${value.positive}/${value.positive + value.negative + value.ties}; ties=${value.ties}; [${value.signWilson95?.map(number).join(', ') ?? 'n/a'}]`
  return [result.exposure ? 'B-4 ablation: paired 52-week b4-equipped, events/risks off; deltas = arm minus base.'
    : 'B-4 ablation: paired 52-week techPlayer, events/risks off; deltas = arm minus base.',
    `Sampling: seeds=${result.sampling.seeds.length}; eligible seed blocks=${result.sampling.seedBlocks}; eligible/scheduled cohorts=${result.sampling.eligibleCohorts}/${result.sampling.scheduledCohorts}; eligible pairs per arm=${Object.entries(result.sampling.pairsPerArm).map(([arm, n]) => `${arm}:${n}`).join(', ')}.`,
    ...(result.exposure ? [`Exposure: ${result.exposure.included}/${result.exposure.cohorts} cohorts included; incomplete=${result.exposure.incomplete} cohorts (${result.exposure.incompleteRuns} runs); insufficient common exposure=${result.exposure.insufficient}.`,
      ...Object.entries(result.exposure.mechanisms).map(([name, counts]) => `B-4 ${name} exposure >=26 weeks: runs=${counts.runs}/${counts.totalRuns}; base runs=${counts.baseRuns}/${result.exposure!.cohorts}; common paired cohorts=${counts.commonCohorts}.`),
      `Gate retains only complete ${result.noise ? 'ten' : 'six'}-arm cohorts with >=26 common active weeks of WMS2, TMS2 and Vin-4. Counts mean eligible equipment, including neutralized variants, not proof of binding capacity or monetized benefit. Pantry counts require eligible content and a below-list policy; reallocation counts configured retry eligibility, not observed retries.`] : []),
    '| Seat | Arm | N | score median/mean bps | profit median/mean VND | score delta median/mean bps | score positive/N; ties; Wilson 95% | profit delta median/mean VND | profit positive/N; ties; Wilson 95% | median absolute score change % | absolute delta share | >2% | <=50% |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...result.groups.map(row => `| ${[row.seat, row.arm, row.pairs,
      ...[row.scoreBps, row.profitVnd, row.scoreDeltaBps].map(value => `${number(value.median)}/${number(value.mean)}`),
      sign(row.scoreDeltaBps), `${number(row.profitDeltaVnd.median)}/${number(row.profitDeltaVnd.mean)}`, sign(row.profitDeltaVnd),
      number(row.absoluteScoreChangePct?.median ?? null), number(row.shareOfSummedAbsoluteDelta), row.scoreRule, row.dominanceRule].join(' | ')} |`),
    `B-4 >2% score rule: ${result.scoreRule}; no mechanism >50% of summed absolute score delta: ${result.dominanceRule}.`,
    'Score rule uses median paired |arm score - base score| / base score, strictly >2%; zero base score is UNMEASURED, not an invented denominator. Dominance uses sum of absolute paired score deltas / sum across all five mechanisms; exactly 50% passes, zero total gap fails.',
    ...(result.noise ? [
      'Null identity: exact weekly stateHashes and scores match base. Noise n is nearest-rank q95 of jitter |score - base| / base, pooled over all three jitter arms within the same eligible cohorts; zero base or no eligible pairs is UNMEASURED. Controls are excluded from mechanism dominance.',
      ...result.noise.flatMap(row => [
        `B-4 ${row.seat} noise n: ${number(row.noisePct)}% (jitter pairs=${row.jitterPairs}).`,
        ...result.groups.filter(group => group.seat === row.seat && group.aboveNoiseRule).map(group =>
          `B-4 ${row.seat} ${group.arm} above noise: ${number(group.absoluteScoreChangePct?.median ?? null)}% > max(2 %, ${number(row.noisePct)}%): ${group.aboveNoiseRule}. (diagnostic, not a gate)`),
      ]),
    ] : []),
    `Seed-block bootstrap: ${bootstrapResamples} resamples; createRng seed=${bootstrapSeed}; percentile 95% intervals (nearest rank). Resample observed eligible seeds with replacement, retaining every seat/shift/salt within each seed. Equal weight per eligible pair, not equal weight per seed; ALL is a pooled player-company estimate. Eligibility is post-intervention selection, not the scheduled-game estimand. Small block counts and tail intervals remain exploratory.`,
    ...result.effects.flatMap(row => [
      `B-4 ${row.seat} ${row.arm} signed effects: pairs=${row.pairs}; seed blocks=${row.seedBlocks}.`,
      ...(['scoreDeltaPct', 'profitDeltaVnd'] as const).map(field => {
        const value = row[field]
        return `${field === 'scoreDeltaPct' ? 'Signed score delta %' : 'Signed annual profit delta VND'}: mean=${number(value?.mean ?? null)}; median=${number(value?.median ?? null)}; arm > base / < base / equal shares=${[value?.positiveShare, value?.negativeShare, value?.tieShare].map(v => number(v ?? null)).join(' / ')}; seed-block 95% mean=[${value?.bootstrap95.mean?.map(number).join(', ') ?? 'n/a'}]; median=[${value?.bootstrap95.median?.map(number).join(', ') ?? 'n/a'}].`
      }),
    ]),
    ...(result.jitter?.map(row => {
      const value = row.absoluteScoreChangePct
      return `B-4 ${row.seat} pooled jitter |score delta %|: pairs=${row.pairs}; seed blocks=${row.seedBlocks}; ${(['median', 'q90', 'q95'] as const).map(stat => `${stat}=${number(value?.[stat] ?? null)} [${value?.bootstrap95[stat]?.map(number).join(', ') ?? 'n/a'}]`).join('; ')} (seed-block 95%).`
    }) ?? []),
    ...(result.rankChanges?.map(row => `B-4 ${row.seat} ${row.cohort} ${row.role} jitter finalRank changes: ${row.changed}/${row.pairs}; measured=${row.measuredPairs}; share=${number(row.changeShare)}.`) ?? []),
    'Wilson intervals describe P(delta > 0), with zero ties retained in N; negative counts are also in summary.json. ALL pools correlated seats/shifts and is descriptive, not an independent-seed confidence claim. Point-estimate PASS/FAIL is diagnostic, not full Beta acceptance.',
    result.exposure
      ? 'All companies see the ablated content, not only the player. Base-derived paid tech commands are replayed on identical weeks; unfunded/illegal replay is incomplete, never replaced by an adaptive buyer. Service2 operations remain adaptive. Reallocation disables immediate retries, not next-day deferral.'
      : 'All companies see the ablated content, not only the player. The same adaptive policy may change purchases as benefits vanish. Reallocation means the immediate same/other-outlet retry branches; disabled mass abandons, next-day deferral remains unchanged.'].join('\n')
}

const csvNumber = z.string().regex(/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i).transform(Number).pipe(z.number().finite())
const csvInteger = csvNumber.pipe(z.number().int().safe())
const csvMoney = csvNumber.pipe(SignedMoneyVndSchema)
const csvScore = z.union([z.literal(''), csvNumber.pipe(RankedCompanySchema.shape.scoreBps)])
const csvOptionalNumber = z.union([z.literal(''), csvNumber])
const csvRowSchema = z.object({
  arm: z.enum(allArms), seed: csvInteger.pipe(SeedSchema), week: csvInteger.pipe(z.number().min(1).max(52)),
  sampleSeat: z.string().min(1), companyId: z.string().min(1), profile: CompanyProfileSchema,
  regionId: z.string().min(1), categoryId: z.string().min(1), priceIndexBps: csvInteger,
  gtPacksSold: csvInteger.pipe(z.number().nonnegative()), revenueVnd: csvMoney, profitVnd: csvMoney, cashVnd: csvMoney,
  marginBps: csvOptionalNumber, fillBps: csvOptionalNumber, fillWeightPacks: csvInteger.pipe(z.number().nonnegative()),
  bankrupt: z.union([z.literal(''), csvInteger.pipe(z.number().min(0).max(1))]), unpaidWages: csvInteger.pipe(z.number().min(0).max(1)),
  techInvestmentVnd: csvMoney, techFeesVnd: csvMoney, ownedTech: csvInteger, equippedTech: csvInteger,
  marketplaceRevenueVnd: z.union([z.literal(''), csvMoney]), d2cRevenueVnd: z.union([z.literal(''), csvMoney]), ownedStoreRevenueVnd: z.literal(''),
  finalRank: z.union([z.literal(''), csvNumber.pipe(RankedCompanySchema.shape.rank)]), stateHash: z.string().min(1),
  profileShift: z.preprocess(value => value === '' ? undefined : value, csvInteger.pipe(z.number().min(0).max(6)).optional()),
  setupSlot: z.preprocess(value => value === '' ? undefined : value, csvInteger.pipe(z.number().min(0).max(7)).optional()),
  exposure: z.enum(['complete', 'incomplete']).optional(),
  wmsLive: csvInteger.pipe(z.number().min(0).max(1)).optional(), tmsLive: csvInteger.pipe(z.number().min(0).max(1)).optional(),
  synergyLive: csvInteger.pipe(z.number().min(0).max(1)).optional(), pantryLive: csvInteger.pipe(z.number().min(0).max(1)).optional(),
  reallocationLive: csvInteger.pipe(z.number().min(0).max(1)).optional(),
  tier: z.enum(['', 'S', 'A', 'B', 'C', 'D']).optional(),
  parProfitVnd: z.union([z.literal(''), csvMoney]).optional(), evaVnd: z.union([z.literal(''), csvMoney]).optional(),
  profitVsParBps: csvScore.optional(), seatShareBps: csvScore.optional(),
  inSeatRank: z.union([z.literal(''), csvNumber.pipe(RankedCompanySchema.shape.rank)]).optional(),
  bestSeatNpcScoreBps: csvScore.optional(), seatScoreGapBps: z.union([z.literal(''), csvInteger]).optional(),
  scoreBps: csvScore.optional(), equityScoreBps: csvScore.optional(), profitScoreBps: csvScore.optional(),
  marketShareScoreBps: csvScore.optional(), resilienceScoreBps: csvScore.optional(),
  v2ProfitScoreBps: csvScore.optional(), v2SeatShareScoreBps: csvScore.optional(),
  v2CapitalScoreBps: csvScore.optional(), v2ResilienceScoreBps: csvScore.optional(),
}).passthrough()

function readAblationCsv(text: string): BetaRow[] {
  const records: string[][] = [], fields: string[] = []
  let value = '', quoted = false, closed = false
  const field = () => { fields.push(value); value = ''; closed = false }
  const record = () => { field(); records.push(fields.splice(0)) }
  text = text.replace(/^﻿/, '')
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') value += char
      else if (text[i + 1] === '"') { value += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (char === ',') field()
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      record()
    } else if (char === '"' && !value && !closed) quoted = true
    else {
      if (closed || char === '"') throw new Error('ERROR ablation-csv: malformed quote')
      value += char
    }
  }
  if (quoted) throw new Error('ERROR ablation-csv: unterminated quote')
  if (value || fields.length || closed) record()
  const columns = records.shift() ?? []
  if (!columns.length || new Set(columns).size !== columns.length) throw new Error('ERROR ablation-csv: invalid header')
  return records.map(cells => {
    if (cells.length !== columns.length) throw new Error('ERROR ablation-csv: invalid row width')
    return csvRowSchema.parse(Object.fromEntries(columns.map((column, i) => [column, cells[i]]))) as BetaRow
  })
}

const shardManifestSchema = z.object({
  name: z.literal('beta-ablation'), gitCommit: z.string().min(1), contractsVersion: z.string().min(1), weeks: z.literal(52),
  seeds: z.array(SeedSchema).nonempty(), seats: z.array(z.object({ id: z.string().min(1) })).nonempty(),
  arms: z.array(z.object({ id: z.enum(allArms), b4Equipped: z.boolean().optional() }).passthrough()).nonempty(),
  armManifests: z.array(z.object({ arm: z.enum(allArms), gitCommit: z.string().min(1), contractsVersion: z.string().min(1),
    contentSha256: z.string().regex(/^[a-f0-9]{64}$/), effectiveConfig: z.record(z.string(), z.unknown()).optional(),
    preset: z.record(z.string(), z.unknown()).optional(), playerPolicies: z.record(z.string(), z.string()).optional(),
    rotateProfiles: z.boolean().optional(), npcModel: z.string().optional(),
  })).nonempty(),
  sourceSha256: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)).optional(),
})
const canonicalJson = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item)

export async function summarizeAblationDirectories(directories: string[], output: string) {
  z.array(z.string().min(1)).nonempty().parse(directories)
  z.string().min(1).parse(output)
  const rows: BetaRow[] = [], identities = new Set<string>()
  let fingerprint: string | undefined
  for (const directory of directories) {
    const manifest = shardManifestSchema.parse(JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8')))
    const selectedArms = manifest.arms.some(arm => arm.id === 'null') ? allArms : arms
    if (manifest.arms.length !== selectedArms.length || new Set(manifest.arms.map(arm => arm.id)).size !== selectedArms.length
      || selectedArms.some(arm => !manifest.arms.some(row => row.id === arm))
      || manifest.armManifests.length !== selectedArms.length || new Set(manifest.armManifests.map(row => row.arm)).size !== selectedArms.length
      || selectedArms.some(arm => !manifest.armManifests.some(row => row.arm === arm))
      || manifest.armManifests.some(row => row.gitCommit !== manifest.gitCommit || row.contractsVersion !== manifest.contractsVersion)
      || new Set(manifest.seeds).size !== manifest.seeds.length || new Set(manifest.seats.map(row => row.id)).size !== manifest.seats.length) {
      throw new Error('ERROR ablation-manifest: inconsistent arms, provenance or schedule')
    }
    const current = canonicalJson({ gitCommit: manifest.gitCommit, contractsVersion: manifest.contractsVersion,
      sourceSha256: manifest.sourceSha256, arms: [...manifest.arms].sort((a, b) => a.id.localeCompare(b.id)),
      armManifests: [...manifest.armManifests].sort((a, b) => a.arm.localeCompare(b.arm)) })
    if (fingerprint !== undefined && fingerprint !== current) throw new Error('ERROR ablation-manifest: incompatible shard commits, content hashes, arms or config')
    fingerprint = current
    const shardRows = readAblationCsv(await readFile(join(directory, 'rows.csv'), 'utf8'))
    const runs = playerRuns(shardRows, [...selectedArms])
    const shifts = manifest.armManifests.some(row => row.rotateProfiles) ? [0, 1, 2, 3, 4, 5, 6] : [0]
    for (const seed of manifest.seeds) for (const seat of manifest.seats) {
      for (const shift of shifts) for (const arm of selectedArms) {
        if (!runs.some(run => run.seed === seed && run.seat === seat.id && run.profileShift === shift && run.arm === arm)) {
          throw new Error(`ERROR ablation-schedule seed=${seed} week=1..52`)
        }
      }
    }
    const weekly = new Map<string, Set<number>>()
    for (const row of shardRows) {
      if (!manifest.seeds.includes(row.seed) || !manifest.seats.some(seat => seat.id === row.sampleSeat)
        || !shifts.includes(row.profileShift ?? 0) || !(selectedArms as readonly string[]).includes(row.arm)) throw new Error(`ERROR ablation-schedule seed=${row.seed} week=${row.week}`)
      if (manifest.arms.find(arm => arm.id === row.arm)?.b4Equipped === true
        && (row.exposure === undefined || [row.wmsLive, row.tmsLive, row.synergyLive, row.pantryLive, row.reallocationLive].some(value => value === undefined))) {
        throw new Error(`ERROR ablation-exposure seed=${row.seed} week=${row.week}`)
      }
      const key = `${row.seed}|${row.sampleSeat}|${row.profileShift ?? 0}|${row.arm}|${row.companyId}`
      const identity = `${key}|${row.week}`
      if (identities.has(identity)) throw new Error(`ERROR ablation-duplicate seed=${row.seed} week=${row.week}`)
      identities.add(identity)
      const weeks = weekly.get(key) ?? new Set<number>(); weeks.add(row.week); weekly.set(key, weeks)
      if (row.week === 52) RankedCompanySchema.shape.rank.parse(row.finalRank)
      rows.push(row)
    }
    for (const [key, weeks] of weekly) if (weeks.size !== 52) throw new Error(`ERROR ablation-incomplete ${key} week=1..52`)
    const finals = new Map<string, BetaRow[]>()
    for (const row of shardRows.filter(row => row.week === 52)) {
      const key = `${b4RunKey(row.sampleSeat, row.seed, row.profileShift)}|${row.arm}`, companies = finals.get(key) ?? []
      companies.push(row); finals.set(key, companies)
    }
    for (const run of runs) {
      const key = b4RunKey(run.seat, run.seed, run.profileShift), companies = finals.get(`${key}|${run.arm}`)!
      const base = finals.get(`${key}|base`)!
      if (companies.length !== 8 || new Set(companies.map(row => row.finalRank)).size !== 8
        || new Set(companies.map(row => row.profile)).size !== 8
        || companies.some(row => !base.some(peer => peer.companyId === row.companyId && peer.profile === row.profile))) {
        throw new Error(`ERROR ablation-company-pair seed=${run.seed} week=1..52`)
      }
    }
  }
  rows.sort((a, b) => a.seed - b.seed || a.sampleSeat.localeCompare(b.sampleSeat) || (a.profileShift ?? 0) - (b.profileShift ?? 0)
    || a.arm.localeCompare(b.arm) || a.week - b.week || a.companyId.localeCompare(b.companyId))
  const result = summarizeAblation(rows)
  await mkdir(output, { recursive: true })
  await writeFile(join(output, 'summary.json'), JSON.stringify(result, null, 2) + '\n')
  await writeFile(join(output, 'summary.md'), summary(rows, result) + '\n')
  return result
}

export function parseCli(args: string[]) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    seeds: { type: 'string' }, 'seed-from': { type: 'string' }, seats: { type: 'string' }, 'seat-from': { type: 'string' },
    threads: { type: 'string' }, weeks: { type: 'string' }, 'output-dir': { type: 'string' }, player: { type: 'string' },
    controls: { type: 'boolean' }, summarize: { type: 'string', multiple: true },
  } })
  z.literal('beta-ablation').parse(positionals[0])
  const summarizeDirs = values.summarize ? z.array(z.string().min(1)).nonempty().parse([...values.summarize, ...positionals.slice(1)]) : undefined
  if (!summarizeDirs) z.tuple([z.literal('beta-ablation')]).parse(positionals)
  if (summarizeDirs && (!values['output-dir'] || Object.keys(values).some(key => key !== 'summarize' && key !== 'output-dir'))) {
    throw new Error('Summarize requires --output-dir and cannot use experiment flags')
  }
  const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe()).optional()
  const options = { seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
    seats: integer.parse(values.seats), seatFrom: integer.parse(values['seat-from']) }
  const weeks = integer.parse(values.weeks)
  if (weeks !== undefined && weeks !== 52) throw new Error('Beta experiments require 52 weeks')
  const threads = z.number().int().positive().safe().parse(integer.parse(values.threads) ?? Number(process.env.TC_THREADS ?? 2))
  return { experiment: createExperiment({ ...options, controls: values.controls, player: z.enum(['tech', 'b4-equipped']).optional().parse(values.player) }),
    threads, outputDir: z.string().min(1).optional().parse(values['output-dir']), summarizeDirs }
}

export function runAblationExperiment(experiment: ReturnType<typeof createExperiment>, base: Content, metadata: BetaMetadata,
  options: { testWeeks?: number } = {}) {
  const content = experimentContent(base), manifests = [], rows: BetaRow[] = []
  const started = performance.now()
  const equipped = experiment.arms.some(arm => arm.b4Equipped)
  const replay: Record<string, B4Schedule> = {}
  if (equipped && experiment.arms[0]?.id !== 'base') throw new Error('b4-equipped requires base first')
  // Reuse the canonical worker pool and telemetry without adding content hooks to the shared runner.
  for (const arm of experiment.arms) {
    const variant = ablateContent(content, z.enum(allArms).parse(arm.id))
    const result = runBetaExperiment({ ...experiment, arms: [arm] }, variant, metadata,
      equipped && arm.id !== 'base' ? { ...options, b4Replay: replay } : options)
    for (const row of result.rows) {
      if (equipped && arm.id === 'base' && row.profile === 'PLAYER') {
        const key = b4RunKey(row.sampleSeat, row.seed, row.profileShift)
        const schedule = replay[key] ??= {}
        schedule[row.week] = z.array(TechCommandSchema).parse(JSON.parse(row.techSchedule!))
      }
      rows.push(row)
    }
    if (arm.id === 'null') assertNullEqualsBase(rows)
    manifests.push({ arm: arm.id, ...result.manifest })
  }
  return { rows, manifest: { ...metadata, name: experiment.name, node: process.version,
    elapsedMs: Math.round(performance.now() - started), seeds: experiment.seeds, seats: experiment.seats, weeks: 52,
    arms: experiment.arms, armManifests: manifests, measurement: {
      policy: equipped
        ? 'b4-equipped: service2 10000/14 operations and protected reserves; fixed Vin DMS1, ERP1, WMS2, TMS2 order through paid direct ACTIVE buys/offers/focus/max three rerolls per week. Base commands replayed on exact weeks in all variants; replay failures excluded, no fallback. Purchases become active next week.'
        : 'Unchanged beta-tech-value tech arm; price index 10000, cover 14, same sampled seats/seeds/profiles and BETA_PRESET. Events and risks off.',
      switches: 'WMS/TMS passive star effect values=0; all vendor threshold effect values=0; pantry maxWeeks=0; same/other outlet substitution bps=0 with their mass moved to abandon, defer unchanged.',
      score: 'Canonical v2 final scoreBps at week 52 with v2 weighted parts required. Profit is total 52-week ledger P&L, including tech upkeep but not capitalized purchases.',
      gates: 'Median paired absolute relative score change >2%; each mechanism sum(|paired score delta|) / all mechanisms sum(|paired score delta|) <=50%. Zero base score makes relative change unavailable; zero total gap fails dominance.',
      sign: 'Wilson 95% interval for strict positive delta probability, ties retained in denominator; ALL seats are correlated diagnostics.',
    }, limits: ['Small smoke is not B-4 acceptance; all companies receive each content variant and adaptive policy decisions may differ.',
      'Per-arm canonical manifests include content hashes and effective config; source hashes include local policy/runner changes. No engine flags or production content edits.'] } }
}

export async function runCli() {
  try {
    const { experiment, threads, outputDir, summarizeDirs } = parseCli(process.argv.slice(2))
    if (summarizeDirs) {
      await summarizeAblationDirectories(summarizeDirs, outputDir!)
      console.log(`Results: ${outputDir} (pooled summary only)`)
      return
    }
    process.env.TC_THREADS = String(threads)
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
    catch { /* Source archives need not contain git metadata. */ }
    const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const paths = ['./beta-ablation.ts', './beta-tech-value.ts', './beta-common.ts', '../tech-player.ts', '../service2-player.ts', '../service-player.ts', '../match.ts',
      ...(experiment.arms.some(arm => arm.b4Equipped) ? ['../b4-equipped-player.ts'] : [])]
    const sourceSha256 = Object.fromEntries(await Promise.all(paths.map(async path => [path,
      createHash('sha256').update(await readFile(new URL(path, import.meta.url))).digest('hex')])))
    const result = runAblationExperiment(experiment, ContentSchema.parse(loadContent('an-phu-beta')),
      { gitCommit, contractsVersion: version, startedAt: new Date().toISOString() })
    const directory = outputDir ?? fileURLToPath(new URL('../../results/beta-ablation/', import.meta.url))
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'rows.csv'), toBetaCsv(result.rows))
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ ...result.manifest, threads, sourceSha256 }, null, 2) + '\n')
    await writeFile(join(directory, 'summary.json'), JSON.stringify(summarizeAblation(result.rows), null, 2) + '\n')
    const report = summary(result.rows)
    await writeFile(join(directory, 'summary.md'), report + '\n')
    console.log(report)
    console.log(`Results: ${directory} (${result.manifest.elapsedMs} ms)`)
  } catch (error) {
    console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
