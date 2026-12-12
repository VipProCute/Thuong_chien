import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

// Source packages use emitted .js specifiers; plain Node runs their .ts sources here.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND'
        && specifier.startsWith('.') && specifier.endsWith('.js')) {
        return nextResolve(`${specifier.slice(0, -3)}.ts`, context)
      }
      throw error
    }
  },
})

if (process.argv[2] === 'beta-tune-profiles') await (await import('./experiments/beta-tune-profiles.ts')).runCli(); else
if (process.argv[2] === 'beta-sensitivity') await (await import('./experiments/beta-sensitivity.ts')).runCli(); else
if (process.argv[2] === 'beta-ablation') await (await import('./experiments/beta-ablation.ts')).runCli(); else
if (process.argv[2] === 'beta-channels') await (await import('./experiments/beta-channels.ts')).runCli(); else
if (process.argv[2] === 'beta-risk') await (await import('./experiments/beta-risk.ts')).runCli(); else
if (!await (await import('./experiments/beta-tech-timing.ts')).runCliIfSelected())
try {
  const { z } = await import('zod')
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { seeds: { type: 'string' }, weeks: { type: 'string' }, 'output-dir': { type: 'string' },
    'seed-from': { type: 'string' }, seats: { type: 'string' }, 'seat-from': { type: 'string' }, player: { type: 'string' },
    'npc-model': { type: 'string' }, 'holdout-from': { type: 'string' }, threads: { type: 'string' },
    events: { type: 'string' }, risks: { type: 'string' }, arms: { type: 'string' }, 'rotate-profiles': { type: 'boolean' }, 'player-seat': { type: 'string' }, weekly: { type: 'boolean' }, occupancy: { type: 'string' } } })
  const [name] = z.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)).length(1).parse(positionals)
  const seedCount = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive().safe()).optional().parse(values.seeds)
  const weeks = z.string().regex(/^\d+$/).transform(Number).optional().parse(values.weeks)
  if (values.threads !== undefined) {
    const threads = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive().safe()).safeParse(values.threads)
    if (!threads.success) throw new Error('--threads must be a positive integer')
    process.env.TC_THREADS = String(threads.data)
  // Local runs stay light on the owner's PC; Kaggle/Colab/Modal runners set TC_THREADS to all their cores.
  } else process.env.TC_THREADS ??= '2'
  const betaNames = ['beta-price-response', 'beta-balance', 'beta-npc-strength', 'beta-tech-value', 'beta-coverage', 'seat-par']
  const isBeta = betaNames.includes(name), isCoverage = name === 'beta-coverage', isSeatPar = name === 'seat-par'
  if (values.events !== undefined && name !== 'beta-npc-strength') throw new Error('--events applies to beta-npc-strength only')
  const events = z.enum(['on', 'off']).optional().parse(values.events)
  if (values.risks !== undefined && name !== 'beta-npc-strength') throw new Error('--risks applies to beta-npc-strength only')
  const risks = z.enum(['on', 'off']).optional().parse(values.risks)
  if (values.occupancy !== undefined && !isSeatPar) throw new Error('--occupancy applies to seat-par only')
  const occupancy = values.occupancy === undefined ? undefined : z.array(z.string().regex(/^[1-3]$/).transform(Number)).nonempty().parse(values.occupancy.split(','))
  if (values.weekly !== undefined && !isCoverage) throw new Error('--weekly applies to beta-coverage only')
  const selection = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative().safe()).optional()
  const seedFrom = selection.parse(values['seed-from']), seats = selection.parse(values.seats), seatFrom = selection.parse(values['seat-from'])
  if (!isBeta && [seedFrom, seats, seatFrom].some(value => value !== undefined)) throw new Error('--seed-from/--seats/--seat-from require a registered Beta experiment')
  if (values.player !== undefined && !['beta-balance', 'beta-npc-strength', 'beta-price-response'].includes(name)) throw new Error('--player applies to beta-balance, beta-npc-strength and beta-price-response only')
  if ((values.arms !== undefined || values['rotate-profiles'] !== undefined) && !['beta-balance', 'beta-npc-strength'].includes(name)) throw new Error('--arms/--rotate-profiles apply to beta-balance and beta-npc-strength only')
  if (values['player-seat'] !== undefined && !['beta-balance', 'beta-npc-strength'].includes(name)) throw new Error('--player-seat applies to beta-balance and beta-npc-strength only')
  const playerSeat = z.enum(['fixed', 'public-best']).optional().parse(values['player-seat'])
  const holdoutFrom = selection.parse(values['holdout-from'])
  if (holdoutFrom !== undefined && name !== 'beta-npc-strength') throw new Error('--holdout-from requires beta-npc-strength')
  if (values['npc-model'] !== undefined && !['beta-npc-strength', 'beta-price-response'].includes(name)) throw new Error('--npc-model applies to beta-npc-strength and beta-price-response only')
  if (isBeta && weeks !== undefined && weeks !== 52) throw new Error('Beta experiments require 52 weeks')
  const module = await import(`./experiments/${name}.ts`)
  const experiment = isBeta ? module.createExperiment({ seeds: seedCount, seedFrom, seats, seatFrom, ...(values.player === undefined ? {} : { player: values.player }),
    ...(values['npc-model'] === undefined ? {} : { npcModel: values['npc-model'] }), ...(holdoutFrom === undefined ? {} : { holdoutFrom }),
    ...(events === undefined ? {} : { events }),
    ...(risks === undefined ? {} : { risks }),
    ...(values.arms === undefined ? {} : { arms: values.arms.split(',') }),
    ...(occupancy === undefined ? {} : { occupancy }),
    ...(playerSeat === undefined ? {} : { playerSeat }),
    ...(values['rotate-profiles'] === undefined ? {} : { rotateProfiles: values['rotate-profiles'] }) }) as import('./experiments/beta-common.ts').BetaExperiment | import('./experiments/beta-coverage.ts').CoverageExperiment | import('./experiments/seat-par.ts').SeatParExperiment
    : { ...module.default, ...(weeks === undefined ? {} : { weeks }), seeds: seedCount === undefined ? module.default.seeds : module.default.seeds.slice(0, seedCount) } as import('./experiment.ts').Experiment
  const { loadContent } = await import('@tc/content')
  const { runExperiment, toCsv, medianTable } = await import('./experiment.ts')
  const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(
    await readFile(new URL('../../contracts/package.json', import.meta.url), 'utf8')))
  let gitCommit = 'unknown'
  try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim() } catch { /* A source archive may not have git metadata. */ }
  const metadata = { gitCommit, contractsVersion: version, startedAt: new Date().toISOString() }
  const result = isSeatPar ? await (async () => {
    const seatPar = await import('./experiments/seat-par.ts')
    const result = await seatPar.runSeatParExperiment(experiment as import('./experiments/seat-par.ts').SeatParExperiment,
      loadContent('an-phu-beta'), metadata)
    return { ...result, renderSummary: () => seatPar.summary(result.par, result.manifest.weeksExecuted) }
  })() : isCoverage ? await (async () => {
    const coverage = await import('./experiments/beta-coverage.ts')
    const result = await coverage.runCoverageExperiment(experiment as import('./experiments/beta-coverage.ts').CoverageExperiment,
      loadContent('an-phu-beta'), metadata, { weekly: values.weekly })
    return { ...result, csv: coverage.toCoverageCsv(result.rows), renderSummary: () => coverage.summary(result.rows) }
  })() : isBeta ? await (async () => {
    const { runBetaExperiment, toBetaCsv } = await import('./experiments/beta-common.ts')
    const beta = experiment as import('./experiments/beta-common.ts').BetaExperiment
    const result = runBetaExperiment(beta, loadContent('an-phu-beta'), metadata)
    return { ...result, csv: toBetaCsv(result.rows), renderSummary: () => beta.summary(result.rows) }
  })() : (() => {
    const legacy = experiment as import('./experiment.ts').Experiment
    const result = runExperiment(legacy, loadContent('an-phu-m1'), metadata)
    return { ...result, csv: toCsv(result.rows), renderSummary: () => (legacy.summary ?? medianTable)(result.rows) }
  })()
  const directory = values['output-dir'] ?? fileURLToPath(new URL(`../results/${name}/`, import.meta.url))
  const csv = result.csv
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'rows.csv'), csv)
  if ('parCsv' in result) await writeFile(join(directory, 'par.csv'), result.parCsv)
  if ('weeklyCsv' in result && result.weeklyCsv !== undefined) await writeFile(join(directory, 'weekly.csv'), result.weeklyCsv)
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n')
  console.log(result.renderSummary())
  console.log(`Results: ${directory} (${result.manifest.elapsedMs} ms)`)
} catch (error) {
  console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
