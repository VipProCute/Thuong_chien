import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import { z } from 'zod'
import { loadContent } from '@tc/content'
import { ContentSchema, SeedSchema, type Content, type WeeklyReport } from '@tc/contracts'
import { createInitialState, resolveWeek, roundCommands, setupPicks, startMatch } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from '../match.ts'
import { defineBetaExperiment, experimentContent, playerPolicy, profiles, type Seat } from './beta-common.ts'

export const arms = ['base', 'beta-down', 'beta-up', 'lambda-down', 'lambda-up', 'price-down', 'price-up', 'demand-down', 'demand-up'] as const
export const controlArms = ['jitter-1', 'jitter-2', 'jitter-3'] as const
const allArms = [...arms, ...controlArms] as const
export type SensitivityArm = typeof allArms[number]
const controlSalts: Partial<Record<SensitivityArm, string>> = { 'jitter-1': 'j1', 'jitter-2': 'j2', 'jitter-3': 'j3' }
export const checkpoints = [13, 26, 52] as const
const ArmSchema = z.enum(allArms)
const player = { id: 'service2', priceIndexBps: 10_000, coverDays: 14, player: 'service2' as const }

export function sensitivityContent(input: Content, treatment: SensitivityArm): Content {
  const arm = ArmSchema.parse(treatment), content = structuredClone(input)
  const scale = (value: number) => {
    const numerator = BigInt(value) * (arm.endsWith('-down') ? 4n : 6n)
    // Nearest integer, half up; the same rule keeps VND, bps and demand units integral without clamping.
    const result = Number((numerator + 2n) / 5n)
    if (!Number.isSafeInteger(result)) throw new RangeError('Sensitivity scaling overflow')
    return result
  }
  const scaleRecord = (values: Record<string, number>) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, scale(value)]))
  if (arm.startsWith('beta-')) {
    for (const cohort of content.cohorts) {
      cohort.priceSensitivityByCategoryBps = Object.fromEntries(content.categories.map(category => [category.id,
        scale(cohort.priceSensitivityByCategoryBps?.[category.id] ?? cohort.priceSensitivityBps),
      ]))
    }
    for (const sku of content.skus) if (sku.priceSensitivityBps !== undefined) sku.priceSensitivityBps = scale(sku.priceSensitivityBps)
  } else if (arm.startsWith('lambda-')) {
    if (!content.market?.regions?.length) throw new Error('Missing regional storeChoiceLambdaBps')
    for (const region of content.market.regions) region.storeChoiceLambdaBps = scale(region.storeChoiceLambdaBps)
  } else if (arm.startsWith('price-')) {
    for (const sku of content.skus) {
      sku.wholesalePriceVnd = scale(sku.wholesalePriceVnd)
      sku.shelfPriceVnd = scale(sku.shelfPriceVnd)
    }
  } else if (arm.startsWith('demand-')) {
    for (const cohort of content.cohorts) {
      cohort.weeklyDemandUnits = scaleRecord(cohort.weeklyDemandUnits)
      if (cohort.weeklyDemandByGroupMilliUnits) cohort.weeklyDemandByGroupMilliUnits = scaleRecord(cohort.weeklyDemandByGroupMilliUnits)
    }
  }
  return ContentSchema.parse(content)
}

const RowSchema = z.strictObject({
  arm: ArmSchema, sampleSeat: z.string().min(1), seed: SeedSchema, week: z.number().int().min(1).max(52),
  companyId: z.string().min(1), profile: z.string().min(1), regionId: z.string().min(1), categoryId: z.string().min(1),
  marketShareBps: z.number().int().min(0).max(10_000).nullable(), stateHash: z.string().min(1),
})
export type SensitivityRow = z.infer<typeof RowSchema>
export type ShareRatio = SensitivityRow & {
  baseShareBps: number | null; ratio: number | null; fold: number | null; status: 'compared' | 'skipped' | 'unavailable' | 'moved'
}

export function compareShares(input: SensitivityRow[], weeks: number = 52, expectedArms: readonly SensitivityArm[] = arms): ShareRatio[] {
  const declared = z.array(ArmSchema).nonempty().parse(expectedArms)
  if (!declared.includes('base') || new Set(declared).size !== declared.length) throw new Error('Invalid sensitivity arms')
  const expectedWeeks = checkpoints.filter(week => week <= z.number().int().min(1).max(52).parse(weeks))
  if (!expectedWeeks.length || !input.length) throw new Error(`ERROR beta-sensitivity-empty seed=none week=${weeks}`)
  const rows = z.array(RowSchema).parse(input), index = new Map<string, SensitivityRow>()
  const key = (row: SensitivityRow, arm = row.arm, week = row.week) => `${row.sampleSeat}|${row.seed}|${week}|${row.companyId}|${arm}`
  for (const row of rows) {
    if (!declared.includes(row.arm)) throw new Error(`ERROR beta-sensitivity-undeclared-${row.arm} seed=${row.seed} week=${row.week}`)
    if (!expectedWeeks.includes(row.week as typeof checkpoints[number]) || index.has(key(row))) throw new Error(`ERROR beta-sensitivity-duplicate-or-week seed=${row.seed} week=${row.week}`)
    index.set(key(row), row)
  }
  for (const row of rows) for (const week of expectedWeeks) for (const arm of declared) {
    if (!index.has(key(row, arm, week))) throw new Error(`ERROR beta-sensitivity-missing-${arm} seed=${row.seed} week=${week}`)
  }
  return rows.filter(row => row.arm !== 'base').map(row => {
    const peer = index.get(key(row, 'base'))!, base = peer.marketShareBps
    // An NPC pivot in one arm puts the company in another market: its share is not comparable, so the pair is reported, not failed.
    const moved = peer.regionId !== row.regionId || peer.categoryId !== row.categoryId || peer.profile !== row.profile
    const status = moved ? 'moved' : base !== null && base < 100 ? 'skipped' : base === null || row.marketShareBps === null ? 'unavailable' : 'compared'
    const ratio = status === 'compared' ? row.marketShareBps! / base! : null
    return { ...row, baseShareBps: base, ratio, fold: ratio === null ? null : ratio === 0 ? Infinity : Math.max(ratio, 1 / ratio), status }
  })
}

export function summarizeRatios(rows: ShareRatio[]) {
  const controls = rows.some(row => row.arm.startsWith('jitter-'))
  const groups = new Map<string, ShareRatio[]>(), jitter = new Map<string, number[]>()
  for (const row of rows) for (const category of ['ALL', row.categoryId]) {
    const key = `${row.arm}|${category}`, group = groups.get(key) ?? []
    group.push(row); groups.set(key, group)
    if (row.arm.startsWith('jitter-') && row.fold !== null) {
      const folds = jitter.get(category) ?? []
      folds.push(row.fold); jitter.set(category, folds)
    }
  }
  const noise = new Map([...jitter].map(([category, folds]) => [category, folds.sort((a, b) => a - b)[Math.ceil(folds.length * 0.95) - 1]]))
  return [...groups].map(([key, group]) => {
    const [arm, categoryId] = key.split('|'), folds = group.flatMap(row => row.fold === null ? [] : [row.fold]).sort((a, b) => a - b)
    const max = folds.at(-1) ?? null, p95 = folds[Math.ceil(folds.length * 0.95) - 1] ?? null
    const unavailable = group.filter(row => row.status === 'unavailable').length
    return { arm, categoryId, compared: folds.length, skipped: group.filter(row => row.status === 'skipped').length,
      unavailable, moved: group.filter(row => row.status === 'moved').length, max, p95, pass: max !== null && max <= 2 && unavailable === 0,
      ...(controls ? { jitterP95Fold: noise.get(categoryId) ?? null,
        ...(!arm.startsWith('jitter-') ? { withinNoise: p95 !== null && p95 <= Math.max(2, noise.get(categoryId) ?? 2) && unavailable === 0 } : {}) } : {}) }
  })
}

export function runSensitivityArm(base: Content, seat: Seat, seed: number, arm: SensitivityArm, weeks = 52): SensitivityRow[] {
  SeedSchema.parse(seed); ArmSchema.parse(arm)
  z.number().int().min(13).max(52).parse(weeks)
  const content = sensitivityContent(base, arm)
  const config = { ...matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52),
    ...(controlSalts[arm] ? { rngSalt: controlSalts[arm] } : {}) }
  let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
    ...profiles.map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
  // Freeze baseline setup picks so a price perturbation cannot change who competes in each paired market.
  const picks = setupPicks(createInitialState(config, base, state.companies.map(({ id, name, profile }) => ({ id, name, profile }))), config, base,
    { regionId: seat.regionId, categoryId: seat.categoryId })
  state = startMatch(state, picks, content, 30_000)
  const rows: SensitivityRow[] = []
  let previous: WeeklyReport | undefined, week = 0
  try {
    for (week = 1; week <= weeks; week++) {
      state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
      const resolved = resolveWeek(state, roundCommands(state, config, content, playerPolicy(player, state, content, config, previous)), config, content)
      state = resolved.state; previous = resolved.report
      if (checkpoints.includes(week as typeof checkpoints[number])) {
        for (const company of state.companies) {
          const signal = state.publicSignals.find(row => row.companyId === company.id)
          if (!signal || !company.regionId || !company.categoryId) throw new Error('Missing company share signal')
          rows.push({ arm, sampleSeat: seat.id, seed, week, companyId: company.id, profile: company.profile,
            regionId: company.regionId, categoryId: company.categoryId, marketShareBps: signal.marketShareBps, stateHash: resolved.stateHash })
        }
        console.log(`beta-sensitivity seed=${seed} seat=${seat.id} arm=${arm} week=${week}/52`)
      }
    }
  } catch (cause) {
    throw new Error(`ERROR beta-sensitivity arm=${arm} seat=${seat.id} seed=${seed} week=${week}: ${String(cause)}`, { cause })
  }
  return rows
}

export function parseCli(args: string[], environment: NodeJS.ProcessEnv = process.env) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    seeds: { type: 'string' }, 'seed-from': { type: 'string' }, seats: { type: 'string' }, 'seat-from': { type: 'string' },
    weeks: { type: 'string' }, threads: { type: 'string' }, 'output-dir': { type: 'string' }, controls: { type: 'boolean' },
  } })
  z.tuple([z.literal('beta-sensitivity')]).parse(positionals)
  const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe()).optional()
  const selection = { seeds: integer.parse(values.seeds) ?? 1, seedFrom: integer.parse(values['seed-from']),
    seats: integer.parse(values.seats) ?? 20, seatFrom: integer.parse(values['seat-from']) }
  const experiment = defineBetaExperiment('beta-sensitivity', [player], () => '', selection)
  const weeks = z.number().int().min(13).max(52).parse(integer.parse(values.weeks) ?? 52)
  const threads = z.number().int().positive().safe().parse(Number(values.threads ?? environment.TC_THREADS ?? 2))
  const outputDir = z.string().min(1).parse(values['output-dir'] ?? fileURLToPath(new URL('../../results/beta-sensitivity/', import.meta.url)))
  return { experiment, weeks, threads, outputDir, controls: values.controls ?? false, arms: values.controls ? allArms : arms }
}

type Job = { seat: Seat; seed: number; arm: SensitivityArm }
const workerSource = `
const { parentPort, workerData } = require('node:worker_threads');
require('node:module').registerHooks({ resolve(specifier, context, nextResolve) {
  try { return nextResolve(specifier, context); }
  catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND' && specifier.startsWith('.') && specifier.endsWith('.js'))
      return nextResolve(specifier.slice(0, -3) + '.ts', context);
    throw error;
  }
}});
import(workerData.url).then(module => {
  parentPort.on('message', job => {
    try { parentPort.postMessage({ rows: module.runSensitivityArm(workerData.content, job.seat, job.seed, job.arm, workerData.weeks) }); }
    catch (error) { parentPort.postMessage({ error: String(error) }); }
  });
}).catch(error => { throw error; });
`

async function runJobs(jobs: Job[], content: Content, weeks: number, threads: number) {
  const workers: Worker[] = [], results = new Array<SensitivityRow[]>(jobs.length)
  let cursor = 0, completed = 0
  try {
    await new Promise<void>((resolve, reject) => {
      for (let lane = 0; lane < Math.min(threads, jobs.length); lane++) {
        let index = cursor++
        const worker = new Worker(workerSource, { eval: true, workerData: { url: import.meta.url, content, weeks } })
        workers.push(worker)
        worker.on('error', reject)
        worker.on('exit', code => { if (completed !== jobs.length) reject(new Error(`Sensitivity worker exited ${code}`)) })
        worker.on('message', (message: { rows?: SensitivityRow[]; error?: string }) => {
          if (!message.rows) return reject(new Error(message.error ?? 'Sensitivity worker returned no rows'))
          results[index] = message.rows
          const job = jobs[index]
          console.log(`beta-sensitivity job=${++completed}/${jobs.length} seed=${job.seed} seat=${job.seat.id} arm=${job.arm}`)
          if (completed === jobs.length) return resolve()
          if (cursor < jobs.length) worker.postMessage(jobs[index = cursor++])
        })
        worker.postMessage(jobs[index])
      }
    })
    return results.flat()
  } finally { await Promise.all(workers.map(worker => worker.terminate())) }
}

function csv<T extends object>(rows: T[]) {
  if (!rows.length) throw new Error('No sensitivity rows')
  const columns = Object.keys(rows[0]) as (keyof T)[]
  const cell = (value: unknown) => JSON.stringify(String(value ?? ''))
  return [columns.join(','), ...rows.map(row => columns.map(column => cell(row[column])).join(','))].join('\n') + '\n'
}

export async function runCli() {
  try {
    const { experiment, weeks, threads, outputDir, controls, arms: selectedArms } = parseCli(process.argv.slice(2))
    const startedAt = new Date().toISOString(), started = performance.now()
    const content = experimentContent(loadContent('an-phu-beta'))
    const contentSha256 = Object.fromEntries(selectedArms.map(arm => [arm, createHash('sha256').update(JSON.stringify(sensitivityContent(content, arm))).digest('hex')]))
    const jobs = experiment.seats.flatMap(seat => experiment.seeds.flatMap(seed => selectedArms.map(arm => ({ seat, seed, arm }))))
    const rows = await runJobs(jobs, content, weeks, threads), ratios = compareShares(rows, weeks, selectedArms), groups = summarizeRatios(ratios)
    const format = (value: number | null) => value === null ? 'n/a' : value.toFixed(4)
    const summary = [
      `B-5 beta-sensitivity: seeds=${experiment.seeds.length}, sample seats=${experiment.seats.length}, weeks executed=${weeks}/52, checkpoints=${checkpoints.filter(week => week <= weeks).join(',')}; events/seasons/risks off; service2 p100-c14; NPC=${BETA_PRESET.npc}.`,
      'Canonical weekly value share (integer bps), per company region/category, including local supply in denominator. Paired by sample seat, seed, week and company; baseline setup picks fixed in every arm.',
      'beta: effective cohort/category consumer sensitivity and SKU overrides; supplierBetaBps unchanged. lambda: every regional storeChoiceLambdaBps (shared by all categories). price: SKU wholesale/shelf references only, not supplier costs. demand: category units and v3 cohort-total use-group milli-units, not wallets/population/local supply.',
      'All scaled fields use nearest-integer rounding (VND to 1 dong). Ratios = arm/base; fold = max(ratio, 1/ratio), zero arm = Infinity. Base <100 bps excluded, including zero. Missing share is unavailable, never a PASS. A company in a different region/category than its base pair (NPC pivot) is moved: counted, not compared. p95 = nearest rank; pooled across executed checkpoints and regions within each industry.',
      'Arm | industry | compared | skipped base<1% | unavailable | moved (pivot) | max fold | p95 fold | gate <=2x' + (controls ? ' | within noise | jitter p95 fold' : ''),
      ...groups.map(row => `${row.arm} | ${row.categoryId} | ${row.compared} | ${row.skipped} | ${row.unavailable} | ${row.moved} | ${format(row.max)} | ${format(row.p95)} | ${row.pass ? 'PASS' : 'FAIL'}`
        + (controls ? ` | ${row.withinNoise === undefined ? 'CONTROL' : row.withinNoise ? 'PASS' : 'FAIL'} | ${format(row.jitterP95Fold ?? null)}` : '')),
      ...(controls ? [
        'Noise n = nearest-rank q95 of pooled jitter folds per industry, with the same skipped/unavailable/moved exclusions. Within noise: p95 fold <= max(2, n); n/a noise falls back to 2x. Missing treatment shares or no compared pairs never PASS. The original gate <=2x still uses max fold.',
        ...arms.filter(arm => arm !== 'base').map(arm => {
          const tested = groups.filter(row => row.arm === arm && row.categoryId !== 'ALL')
          return `${arm}: industry rows failing gate <=2x=${tested.filter(row => !row.pass).length}/${tested.length}; failing within noise=${tested.filter(row => !row.withinNoise).length}/${tested.length}.`
        }),
      ] : []),
      `${weeks === 52 ? 'Full-horizon sample' : 'PARTIAL smoke only: later checkpoints NOT RUN'}; unobserved industries are not covered. Skipped counts are company-checkpoint pairs per arm, not distinct companies. This run does not establish the full Beta release gate.`,
    ].join('\n') + '\n'
    let gitCommit = 'unknown'
    try { gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() } catch { /* Source archive. */ }
    const { version: contractsVersion } = z.object({ version: z.string() }).parse(JSON.parse(await readFile(new URL('../../../contracts/package.json', import.meta.url), 'utf8')))
    const sources = ['./beta-sensitivity.ts', './beta-common.ts', '../service2-player.ts', '../service-player.ts', '../match.ts']
    const sourceSha256 = Object.fromEntries(await Promise.all(sources.map(async path => [path, createHash('sha256').update(await readFile(new URL(path, import.meta.url))).digest('hex')])))
    const manifest = { name: experiment.name, gitCommit, contractsVersion, contentVersion: content.contentVersion, contentSha256, sourceSha256,
      node: process.version, startedAt, elapsedMs: Math.round(performance.now() - started), seeds: experiment.seeds, seats: experiment.seats,
      arms: selectedArms, ...(controls ? { controls: controlArms, rngSalts: controlSalts } : {}),
      player, config: { ...BETA_PRESET, npc: BETA_PRESET.npc, events: 'off' }, weeksExecuted: weeks, checkpoints: checkpoints.filter(week => week <= weeks), threads,
      events: 'off', seasons: 'off', risks: 'off', measurement: summary.split('\n').slice(1, 4),
      limits: ['Canonical market shares are floored to integer bps, not unrounded sales ratios.', 'No inference for unsampled seeds/seats/industries or unrun checkpoints; parameters remain game assumptions.'] }
    await mkdir(outputDir, { recursive: true })
    await writeFile(join(outputDir, 'rows.csv'), csv(rows))
    await writeFile(join(outputDir, 'ratios.csv'), csv(ratios))
    await writeFile(join(outputDir, 'summary.csv'), csv(groups))
    await writeFile(join(outputDir, 'summary.txt'), summary)
    await writeFile(join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    console.log(summary)
    console.log(`Results: ${outputDir} (${manifest.elapsedMs} ms)`)
  } catch (error) {
    console.error(`ERROR beta-sensitivity: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
