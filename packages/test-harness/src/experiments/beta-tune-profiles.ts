import { createHash } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type Content } from '@tc/contracts'
import { createRng, seedFor } from '@tc/sim-core'
import { createExperiment, winnerShares } from './beta-npc-strength.ts'
import { experimentContent, profiles, runBetaExperiment, type BetaRow } from './beta-common.ts'
import { wilson } from './beta-risk.ts'

const participants = ['PLAYER', ...profiles] as const
const profileSchema = z.enum(profiles as [typeof profiles[number], ...typeof profiles[number][]])
const positive = z.number().int().min(1).max(1000)
const configSchema = z.strictObject({
  rngSeed: SeedSchema.default(363), candidates: positive.min(2).max(64).default(8),
  trainSeeds: z.array(SeedSchema).min(2).max(64), heldoutSeeds: z.array(SeedSchema).nonempty().max(64),
  seats: z.number().int().min(1).max(100).default(1), seatFrom: z.number().int().min(0).max(99).default(0),
  playerSeat: z.enum(['fixed', 'public-best']).default('public-best'),
}).superRefine((value, ctx) => {
  const all = [...value.trainSeeds, ...value.heldoutSeeds]
  if (new Set(all).size !== all.length) ctx.addIssue({ code: 'custom', message: 'Training and held-out seeds must be unique and disjoint' })
  if (value.playerSeat === 'public-best' && value.seats !== 1) ctx.addIssue({ code: 'custom', message: 'public-best requires one sample label (avoid duplicate matches)' })
})
export type TunerConfig = z.output<typeof configSchema>
export function tunerConfig(input: z.input<typeof configSchema>): TunerConfig { return configSchema.parse(input) }
export type Tuning = NonNullable<Content['npcV3ProfileTuning']>
const tuningSchema = ContentSchema.shape.npcV3ProfileTuning.unwrap()

// Discrete game-assumption search grid, not empirically calibrated economics.
export const parameterSpace = {
  carryingWeight: [0, 0.025, 0.05, 0.1], cashPenaltyWeight: [1, 2, 3, 5], safetyWeeks: [2, 3, 4, 5],
  shareWeight: [0, 200, 600, 1300], lowPriceWeight: [0, 500_000, 1_000_000],
  tau: [250_000, 800_000, 1_100_000], covers: [[7], [7, 10], [7, 10, 14], [7, 14, 21]],
} as const

export function sampleCandidate(seed: number, index: number, selected: typeof profiles, baseline: Tuning = {}): Tuning {
  SeedSchema.parse(seed); z.number().int().nonnegative().parse(index); z.array(profileSchema).parse(selected)
  const tuning = structuredClone(tuningSchema.parse(baseline))
  const rng = createRng(seedFor(seed, 'beta-tune-profiles', index))
  for (const profile of profiles.filter(profile => selected.includes(profile))) {
    const values = Object.fromEntries(Object.entries(parameterSpace).map(([key, choices]) => [key, structuredClone(choices[rng.nextInt(choices.length)])]))
    tuning[profile] = { ...tuning[profile], ...values }
  }
  return tuningSchema.parse(tuning)
}

const observationSchema = z.strictObject({ wins: z.number().nonnegative(), outright: z.number().int().nonnegative(),
  coWins: z.number().int().nonnegative(), appearances: z.number().int().min(1).max(1_000_000), bankrupt: z.number().int().nonnegative() })
const measurementSchema = z.record(z.enum(participants), observationSchema).superRefine((value, ctx) => {
  const counts = Object.values(value), n = value.PLAYER.appearances
  if (counts.some(row => row.appearances !== n || row.outright > row.wins || row.wins > row.coWins || row.coWins > n || row.bankrupt > n)
    || Math.abs(counts.reduce((sum, row) => sum + row.wins, 0) - n) > 1e-8) {
    ctx.addIssue({ code: 'custom', message: 'Invalid split-win totals' })
  }
})
export type Measurement = z.infer<typeof measurementSchema>
export function measure(rows: BetaRow[], seeds: number[], expectedMatches: number): Measurement {
  const result = Object.fromEntries(participants.map(profile => [profile, { wins: 0, outright: 0, coWins: 0, appearances: 0, bankrupt: 0 }])) as Measurement
  const matches = new Map<string, BetaRow[]>()
  for (const row of rows) {
    if (!seeds.includes(row.seed)) throw new Error(`ERROR tuner-seed seed=${row.seed} week=${row.week}`)
    const key = `${row.sampleSeat}|${row.seed}|${row.profileShift ?? 0}|${row.arm}`
    const group = matches.get(key) ?? []; group.push(row); matches.set(key, group)
  }
  if (matches.size !== expectedMatches) throw new Error('ERROR tuner-matches seed=fixture week=52')
  for (const group of matches.values()) {
    const finals = participants.map(profile => {
      const weekly = group.filter(row => row.profile === profile)
      if (weekly.length !== 52 || new Set(weekly.map(row => row.week)).size !== 52 || weekly.some(row => row.week < 1 || row.week > 52 || row.bankrupt === '')
        || new Set(weekly.map(row => row.companyId)).size !== 1) throw new Error(`ERROR tuner-incomplete seed=${group[0].seed} week=1..52`)
      return weekly.find(row => row.week === 52)!
    })
    if (group.length !== 8 * 52 || new Set(finals.map(row => row.companyId)).size !== 8) throw new Error(`ERROR tuner-participants seed=${group[0].seed} week=52`)
    const shares = winnerShares(finals.map(row => Number(row.finalRank)))
    for (const [index, profile] of participants.entries()) {
      const win = shares[index]!, row = result[profile]
      row.appearances++; row.wins += win; row.outright += Number(win === 1); row.coWins += Number(win > 0)
      row.bankrupt += Number(group.some(item => item.profile === profile && item.bankrupt === 1))
    }
  }
  return measurementSchema.parse(result)
}

export function objective(input: Measurement): number {
  const measurement = measurementSchema.parse(input)
  return participants.reduce((sum, profile) => {
    const row = measurement[profile], share = row.wins / row.appearances, min = profile === 'PLAYER' ? 0.2 : 0.05
    return sum + Math.max(0, min - share, share - 0.4)
  }, 0)
}
export function shareReport(input: Measurement) {
  const measurement = measurementSchema.parse(input)
  return Object.fromEntries(participants.map(profile => {
    const row = measurement[profile]
    // Split ties are fractional, so bracket their share using outright/co-win binomial Wilson limits.
    return [profile, { ...row, share: row.wins / row.appearances,
      wilson95: [wilson(row.outright, row.appearances)![0], wilson(row.coWins, row.appearances)![1]],
      bankruptcyShare: row.bankrupt / row.appearances }]
  }))
}

const headerSchema = z.strictObject({ kind: z.literal('header'), version: z.literal(1), config: configSchema,
  contentHash: z.string().regex(/^[a-f0-9]{64}$/), sourceHash: z.string().regex(/^[a-f0-9]{64}$/), parameterSpace: z.literal('t363-grid-v1') })
const recordSchema = z.strictObject({ kind: z.literal('evaluation'), phase: z.enum(['baseline', 'train', 'heldout']),
  stage: z.number().int().min(0).max(2), candidate: z.number().int().nonnegative(), tuning: tuningSchema,
  seeds: z.array(SeedSchema).nonempty(), measurement: measurementSchema })
export type EvaluationRecord = z.infer<typeof recordSchema>
type Header = z.infer<typeof headerSchema>
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function durableAppend(path: string, value: unknown, fresh = false) {
  const fd = openSync(path, fresh ? 'wx' : 'a')
  try { writeFileSync(fd, JSON.stringify(value) + '\n'); fsyncSync(fd) } finally { closeSync(fd) }
}
export function readJournal(path: string): { header: Header; records: EvaluationRecord[] } {
  const bytes = readFileSync(path), end = bytes.lastIndexOf(10)
  if (end < 0) throw new Error('No durable checkpoint header')
  const lines = bytes.subarray(0, end).toString('utf8').split('\n')
  const header = headerSchema.parse(JSON.parse(lines[0]!))
  const records = lines.slice(1).map(line => recordSchema.parse(JSON.parse(line)))
  // A process cut can leave only the last append incomplete; never ignore malformed complete records.
  if (end + 1 !== bytes.length) {
    truncateSync(path, end + 1)
    const fd = openSync(path, 'r+'); try { fsyncSync(fd) } finally { closeSync(fd) }
  }
  return { header, records }
}

type Evaluator = (tuning: Tuning, seeds: number[]) => Measurement | Promise<Measurement>
export async function tuneProfiles(input: { directory: string; config: TunerConfig; content: Content; sourceHash: string; resume?: boolean }, evaluate: Evaluator) {
  const config = configSchema.parse(input.config)
  const header = headerSchema.parse({ kind: 'header', version: 1, config, contentHash: hash(experimentContent(input.content)),
    sourceHash: input.sourceHash, parameterSpace: 't363-grid-v1' })
  mkdirSync(input.directory, { recursive: true })
  const path = join(input.directory, 'checkpoint.jsonl')
  let records: EvaluationRecord[] = []
  if (input.resume) {
    const saved = readJournal(path)
    if (hash(saved.header) !== hash(header)) throw new Error('Checkpoint config, content or source differs')
    records = saved.records
  } else durableAppend(path, header, true)
  let cursor = 0
  const run = async (phase: EvaluationRecord['phase'], stage: number, candidate: number, tuning: Tuning, seeds: number[]) => {
    const expected = { kind: 'evaluation' as const, phase, stage, candidate, tuning, seeds }
    let record = records[cursor]
    if (record) {
      const { measurement: _measurement, ...saved } = record
      if (hash(saved) !== hash(expected)) throw new Error(`Checkpoint evaluation ${cursor} differs`)
    } else {
      record = recordSchema.parse({ ...expected, measurement: await evaluate(structuredClone(tuning), [...seeds]) })
      durableAppend(path, record)
      console.log(`candidate=${candidate} phase=${phase} stage=${stage} seeds=${seeds.join(',')} objective=${objective(record.measurement).toFixed(6)}`)
    }
    cursor++
    return record
  }
  const baseline = tuningSchema.parse(input.content.npcV3ProfileTuning ?? {})
  const initial = await run('baseline', 0, 0, baseline, config.trainSeeds)
  const selected = profiles.filter(profile => {
    const row = initial.measurement[profile], share = row.wins / row.appearances
    return share < 0.05 || share > 0.4
  })
  let pool = Array.from({ length: selected.length ? config.candidates : 1 }, (_, candidate) => ({ candidate,
    tuning: candidate === 0 ? baseline : sampleCandidate(config.rngSeed, candidate, selected, baseline) }))
  let finalists = [initial]
  const stages = selected.length ? [1, Math.min(2, config.trainSeeds.length), config.trainSeeds.length] : []
  for (const [stage, count] of stages.entries()) {
    const seeds = config.trainSeeds.slice(0, count)
    finalists = []
    // Evaluations stay sequential: runBetaExperiment already fills the declared CPU pool.
    for (const item of pool) finalists.push(item.candidate === 0 && count === config.trainSeeds.length ? initial
      : await run('train', stage, item.candidate, item.tuning, seeds))
    finalists.sort((a, b) => objective(a.measurement) - objective(b.measurement) || a.candidate - b.candidate)
    if (stage < 2) pool = finalists.slice(0, Math.max(1, Math.ceil(finalists.length / 2))).map(({ candidate, tuning }) => ({ candidate, tuning }))
  }
  const best = finalists[0]!
  // The untouched baseline was evaluated on exactly the same full training set.
  const winner = objective(initial.measurement) <= objective(best.measurement) ? initial : best
  const heldout = await run('heldout', 2, winner.candidate, winner.tuning, config.heldoutSeeds)
  if (records.length > cursor) throw new Error('Unexpected checkpoint records after final evaluation')
  return { npcV3ProfileTuning: winner.tuning, candidate: winner.candidate, tunedProfiles: selected,
    objective: objective(winner.measurement), training: shareReport(winner.measurement), heldout: shareReport(heldout.measurement),
    config, contentHash: header.contentHash, sourceHash: header.sourceHash }
}

export function createEvaluator(config: TunerConfig, content: Content): Evaluator {
  if (!content.scoringV2) throw new Error('Profile tuning requires scoring v2')
  const experiment = createExperiment({ seeds: config.trainSeeds.length, seedFrom: 1, seats: config.seats, seatFrom: config.seatFrom,
    npcModel: 'utility-v3', player: 'service2', arms: ['p100-c14'], rotateProfiles: true, playerSeat: config.playerSeat })
  return (tuning, seeds) => {
    const { rows } = runBetaExperiment({ ...experiment, name: 'beta-tune-profiles', seeds }, ContentSchema.parse({ ...content, npcV3ProfileTuning: tuning }),
      { gitCommit: 'see-sourceHash', contractsVersion: 'see-sourceHash', startedAt: new Date().toISOString() })
    return measure(rows, seeds, seeds.length * config.seats * profiles.length)
  }
}

function sourceHash(): string {
  const root = fileURLToPath(new URL('../../../../', import.meta.url)), digest = createHash('sha256')
  const visit = (path: string) => {
    for (const entry of readdirSync(join(root, path), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = `${path}/${entry.name}`
      if (entry.isDirectory()) visit(relative)
      else if (entry.isFile()) { digest.update(relative); digest.update(readFileSync(join(root, relative))) }
    }
  }
  for (const pkg of ['contracts', 'content', 'sim-core', 'test-harness']) visit(`packages/${pkg}/src`)
  digest.update(readFileSync(join(root, 'packages/contracts/package.json')))
  digest.update(readFileSync(join(root, 'package-lock.json')))
  return digest.digest('hex')
}

export async function runCli(args = process.argv.slice(2)) {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
      candidates: { type: 'string' }, 'rng-seed': { type: 'string' }, 'train-seeds': { type: 'string' }, 'heldout-seeds': { type: 'string' },
      seats: { type: 'string' }, 'seat-from': { type: 'string' }, 'player-seat': { type: 'string' }, threads: { type: 'string' },
      'output-dir': { type: 'string' }, resume: { type: 'string' },
    } })
    z.tuple([z.literal('beta-tune-profiles')]).parse(positionals)
    const integer = (value: string) => z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().safe()).parse(value)
    const threads = positive.max(4).parse(integer(values.threads ?? process.env.TC_THREADS ?? '4'))
    const directory = values.resume ?? values['output-dir'] ?? fileURLToPath(new URL('../../results/beta-tune-profiles/', import.meta.url))
    if (values.resume && Object.keys(values).some(key => !['resume', 'threads'].includes(key))) throw new Error('--resume restores all saved options; only --threads may accompany it')
    const config = values.resume ? readJournal(join(directory, 'checkpoint.jsonl')).header.config : configSchema.parse({
      trainSeeds: (values['train-seeds'] ?? '1,2,3,4').split(',').map(integer), heldoutSeeds: (values['heldout-seeds'] ?? '1001,1002,1003,1004').split(',').map(integer),
      ...(values.candidates === undefined ? {} : { candidates: integer(values.candidates) }),
      ...(values['rng-seed'] === undefined ? {} : { rngSeed: integer(values['rng-seed']) }),
      ...(values.seats === undefined ? {} : { seats: integer(values.seats) }),
      ...(values['seat-from'] === undefined ? {} : { seatFrom: integer(values['seat-from']) }),
      ...(values['player-seat'] === undefined ? {} : { playerSeat: values['player-seat'] }),
    })
    if (!values.resume && existsSync(join(directory, 'result.json'))) throw new Error('Output directory already contains results')
    process.env.TC_THREADS = String(threads)
    const content = loadContent('an-phu-beta')
    const result = await tuneProfiles({ directory, config, content, sourceHash: sourceHash(), resume: Boolean(values.resume) }, createEvaluator(config, content))
    writeFileSync(join(directory, 'result.json'), JSON.stringify(result, null, 2) + '\n')
    console.log(JSON.stringify({ npcV3ProfileTuning: result.npcV3ProfileTuning }, null, 2))
    console.log(`Train objective=${result.objective}; shares and Wilson intervals: ${join(directory, 'result.json')}`)
  } catch (error) {
    console.error(`ERROR beta-tune-profiles: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
