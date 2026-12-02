import { registerHooks } from 'node:module'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

// Source packages use emitted .js specifiers; plain Node runs their .ts sources here.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND'
        && specifier.startsWith('.') && specifier.endsWith('.js')) return nextResolve(`${specifier.slice(0, -3)}.ts`, context)
      throw error
    }
  },
})

try {
  const { values } = parseArgs({ options: {
    content: { type: 'string', default: 'an-phu-beta' }, seed: { type: 'string', default: '1' },
    weeks: { type: 'string', default: '4' }, company: { type: 'string' },
  }, allowPositionals: false })
  const { SeedSchema, RoundSchema, CompanyIdSchema } = await import('@tc/contracts')
  const integer = (value: string) => {
    if (!/^\d+$/.test(value)) throw new Error(`Expected a nonnegative integer, got ${value}`)
    return Number(value)
  }
  const seed = SeedSchema.parse(integer(values.seed!)), weeks = RoundSchema.parse(integer(values.weeks!))
  const companyId = values.company === undefined ? undefined : CompanyIdSchema.parse(values.company)
  const { loadContent } = await import('@tc/content')
  const { runMatch, BETA_PRESET } = await import('./match.ts')
  const { analyzeEconomy, readSinkBands, flowMermaid, flowSummary } = await import('./economy-flow.ts')
  const content = loadContent(values.content!)
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  const bands = readSinkBands(await readFile(join(root, 'docs/beta-gates.md'), 'utf8'))
  const result = runMatch({ ...(content.contentVersion === 'an-phu-beta' ? BETA_PRESET : {}), seed, weeks, content })
  const flow = analyzeEconomy(result, bands, companyId)
  const base = join(root, 'results/economy-flow')
  await mkdir(base, { recursive: true })
  // A fresh suffix keeps earlier evidence intact instead of overwriting an existing run.
  const directory = await mkdtemp(join(base, `${content.contentVersion}-seed${seed}-w${weeks}-${companyId ?? 'all'}-`))
  await Promise.all([
    writeFile(join(directory, 'flow.json'), JSON.stringify(flow, null, 2) + '\n', { flag: 'wx' }),
    writeFile(join(directory, 'flow.mmd'), flowMermaid(flow), { flag: 'wx' }),
    writeFile(join(directory, 'summary.txt'), flowSummary(flow), { flag: 'wx' }),
  ])
  console.log(flowSummary(flow))
  console.log(`Written ${directory}`)
  if (flow.checks.conservation.length || flow.checks.positiveCycles.length || flow.checks.sinkShares.some(row => row.status === 'outside band')) process.exitCode = 1
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
