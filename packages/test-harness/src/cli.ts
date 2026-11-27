import { registerHooks } from 'node:module'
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
  const { values } = parseArgs({ options: { seed: { type: 'string', default: '1' }, weeks: { type: 'string', default: '12' }, seeds: { type: 'string', default: '1' } }, allowPositionals: false })
  const { SeedSchema, RoundSchema } = await import('@tc/contracts')
  const integer = (value: string) => {
    if (!/^\d+$/.test(value)) throw new Error(`Expected a nonnegative integer, got ${value}`)
    return Number(value)
  }
  const seed = SeedSchema.parse(integer(values.seed!))
  const weeks = RoundSchema.parse(integer(values.weeks!))
  const seeds = integer(values.seeds!)
  if (!Number.isSafeInteger(seeds) || seeds < 1) throw new Error('--seeds must be a positive safe integer')
  SeedSchema.parse(seed + seeds - 1)
  const { loadContent } = await import('@tc/content')
  const { runMatch } = await import('./match.ts')
  const { checkInvariants } = await import('./invariants.ts')
  const content = loadContent('an-phu-m1')
  let violations = 0
  for (let current = seed; current < seed + seeds; current++) {
    const result = runMatch({ seed: current, weeks, content })
    for (const report of result.reports) {
      console.log(`${seeds > 1 ? `seed=${current} ` : ''}W${String(report.round).padStart(2, '0')} cash=${report.kpi.cash} profit=${report.kpi.profitLastWeek} share=${report.kpi.marketShareBps ?? 'null'}bps alerts=${report.alerts.length}`)
    }
    const errors = checkInvariants(result)
    for (const error of errors) console.error(error)
    violations += errors.length
  }
  if (violations) process.exitCode = 1
  else console.log(seeds > 1 ? `OK seeds=${seeds} weeks=${weeks}` : 'OK')
} catch (error) {
  console.error(error)
  process.exitCode = 1
}
