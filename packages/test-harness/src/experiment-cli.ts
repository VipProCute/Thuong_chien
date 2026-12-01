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

try {
  const { z } = await import('zod')
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { seeds: { type: 'string' }, weeks: { type: 'string' }, 'output-dir': { type: 'string' } } })
  const [name] = z.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)).length(1).parse(positionals)
  const seedCount = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive().safe()).optional().parse(values.seeds)
  const weeks = z.string().regex(/^\d+$/).transform(Number).optional().parse(values.weeks)
  const { default: loaded } = await import(`./experiments/${name}.ts`) as { default: import('./experiment.ts').Experiment }
  const experiment = { ...loaded, ...(weeks === undefined ? {} : { weeks }), seeds: seedCount === undefined ? loaded.seeds : loaded.seeds.slice(0, seedCount) }
  const { loadContent } = await import('@tc/content')
  const { runExperiment, toCsv, medianTable } = await import('./experiment.ts')
  const { version } = z.object({ version: z.string().min(1) }).parse(JSON.parse(
    await readFile(new URL('../../contracts/package.json', import.meta.url), 'utf8')))
  let gitCommit = 'unknown'
  try { gitCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim() } catch { /* A source archive may not have git metadata. */ }
  const result = runExperiment(experiment, loadContent('an-phu-m1'), {
    gitCommit, contractsVersion: version, startedAt: new Date().toISOString(),
  })
  const directory = values['output-dir'] ?? fileURLToPath(new URL(`../results/${name}/`, import.meta.url))
  const csv = toCsv(result.rows)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'rows.csv'), csv)
  await writeFile(join(directory, 'manifest.json'), JSON.stringify(result.manifest, null, 2) + '\n')
  console.log((experiment.summary ?? medianTable)(result.rows))
  console.log(`Results: ${directory} (${result.manifest.elapsedMs} ms)`)
} catch (error) {
  console.error(`ERROR experiment: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
