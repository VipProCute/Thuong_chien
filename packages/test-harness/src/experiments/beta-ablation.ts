import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, RankedCompanySchema, TechCommandSchema, type Content } from '@tc/contracts'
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
  return { ...distribution(values), positive, negative: values.filter(value => value < 0).length,
    ties: values.filter(value => value === 0).length, positiveShare: values.length ? positive / values.length : null,
    signWilson95: wilson(positive, values.length) }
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
      profitDeltaVnd: safeSum([row.profitVnd, -base.profitVnd]),
      absoluteScoreChangePct: base.scoreBps ? Math.abs(scoreDeltaBps) / base.scoreBps * 100 : null }
  })
  const noise: { seat: string; jitterPairs: number; noisePct: number | null }[] = []
  const groups = ['ALL', ...[...new Set(pairs.map(row => row.seat))].sort()].flatMap(seat => {
    const selected = pairs.filter(row => (seat === 'ALL' || row.seat === seat)
      && (!equipped || cohorts.find(cohort => cohort.key === b4RunKey(row.seat, row.seed, row.profileShift))?.eligible))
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
  return { pairs, groups, ...(controls ? { noise } : {}), ...(exposure ? { exposure } : {}), scoreRule: tested.some(row => row.scoreRule === 'UNMEASURED') ? 'UNMEASURED'
    : tested.every(row => row.scoreRule === 'PASS') ? 'PASS' : 'FAIL',
    dominanceRule: tested.some(row => row.dominanceRule === 'UNMEASURED') ? 'UNMEASURED'
      : tested.every(row => row.dominanceRule === 'PASS') ? 'PASS' : 'FAIL' }
}

export function summary(rows: BetaRow[]): string {
  const result = summarizeAblation(rows)
  const number = (value: number | null) => value === null ? 'n/a' : value.toFixed(4)
  const sign = (value: ReturnType<typeof signedDistribution>) => `${value.positive}/${value.positive + value.negative + value.ties}; ties=${value.ties}; [${value.signWilson95?.map(number).join(', ') ?? 'n/a'}]`
  return [result.exposure ? 'B-4 ablation: paired 52-week b4-equipped, events/risks off; deltas = arm minus base.'
    : 'B-4 ablation: paired 52-week techPlayer, events/risks off; deltas = arm minus base.',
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
          `B-4 ${row.seat} ${group.arm} above noise: ${number(group.absoluteScoreChangePct?.median ?? null)}% > max(2 %, ${number(row.noisePct)}%): ${group.aboveNoiseRule}.`),
      ]),
    ] : []),
    'Wilson intervals describe P(delta > 0), with zero ties retained in N; negative counts are also in summary.json. ALL pools correlated seats/shifts and is descriptive, not an independent-seed confidence claim. Point-estimate PASS/FAIL is diagnostic, not full Beta acceptance.',
    result.exposure
      ? 'All companies see the ablated content, not only the player. Base-derived paid tech commands are replayed on identical weeks; unfunded/illegal replay is incomplete, never replaced by an adaptive buyer. Service2 operations remain adaptive. Reallocation disables immediate retries, not next-day deferral.'
      : 'All companies see the ablated content, not only the player. The same adaptive policy may change purchases as benefits vanish. Reallocation means the immediate same/other-outlet retry branches; disabled mass abandons, next-day deferral remains unchanged.'].join('\n')
}

export function parseCli(args: string[]) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    seeds: { type: 'string' }, 'seed-from': { type: 'string' }, seats: { type: 'string' }, 'seat-from': { type: 'string' },
    threads: { type: 'string' }, weeks: { type: 'string' }, 'output-dir': { type: 'string' }, player: { type: 'string' },
    controls: { type: 'boolean' },
  } })
  z.tuple([z.literal('beta-ablation')]).parse(positionals)
  const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe()).optional()
  const options = { seeds: integer.parse(values.seeds), seedFrom: integer.parse(values['seed-from']),
    seats: integer.parse(values.seats), seatFrom: integer.parse(values['seat-from']) }
  const weeks = integer.parse(values.weeks)
  if (weeks !== undefined && weeks !== 52) throw new Error('Beta experiments require 52 weeks')
  const threads = z.number().int().positive().safe().parse(integer.parse(values.threads) ?? Number(process.env.TC_THREADS ?? 2))
  return { experiment: createExperiment({ ...options, controls: values.controls, player: z.enum(['tech', 'b4-equipped']).optional().parse(values.player) }), threads, outputDir: z.string().min(1).optional().parse(values['output-dir']) }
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
    const { experiment, threads, outputDir } = parseCli(process.argv.slice(2))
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
