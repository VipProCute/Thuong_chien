import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { ContentSchema, TechCompanyStateSchema, type RoundResult } from '@tc/contracts'
import * as core from '@tc/sim-core'
import { isTechCommand, lockTechCompany } from '../../sim-core/src/tech/lifecycle.ts'
import { experimentContent } from '../src/experiments/beta-common.ts'
import { createExperiment, runCliIfSelected, runTimingBuyer, summarizeTiming, type TimingRow } from '../src/experiments/beta-tech-timing.ts'

const content = experimentContent(loadContent('an-phu-beta'))
afterEach(() => vi.restoreAllMocks())

function shopOnly() {
  return vi.spyOn(core, 'resolveWeek').mockImplementation((state, commands, config, data) => {
    const company = state.companies[0]!
    const ctx = { seed: config.seed, content: data.tech!, durationWeeks: 52 as const, business: { company, content: data } }
    let tech = state.techState!.companies[0]!, cash = company.cash
    const ledger: RoundResult['ledger'] = []
    for (const { command } of commands) {
      if (!isTechCommand(command)) throw new Error('Unexpected operational command')
      const step = core.applyTechCommand(ctx, tech, command, cash)
      tech = step.company; cash = step.cashVnd
      step.postings.forEach((posting, index) => ledger.push({ ...posting, txId: `t_${ledger.length}_${index}`, companyId: company.id, week: state.round, day: (state.round - 1) * 7 + 1 }))
    }
    const locked = lockTechCompany(ctx, tech, cash)
    locked.postings.forEach((posting, index) => ledger.push({ ...posting, txId: `lock_${index}`, companyId: company.id, week: state.round, day: (state.round - 1) * 7 + 1 }))
    TechCompanyStateSchema.parse(locked.company)
    return { state: { ...state, techState: { ...state.techState!, companies: [locked.company] },
      companies: [{ ...company, cash: locked.cashVnd }] }, ledger, stateHash: 'test',
    } as RoundResult
  })
}

it('ERROR beta-tech-timing options seed=4294967295 week=0: validates families and seed range; covers four tiers with ACTIVE where present', () => {
  expect(createExperiment({ seeds: 2, seedFrom: 7 }).families.map(id => content.tech!.families.find(row => row.id === id)!.tier)).toEqual([1, 2, 3, 4])
  expect(createExperiment({ seeds: 2, seedFrom: 7 })).toMatchObject({ seeds: 2, seedFrom: 7, weeks: 52, catalogue: 'current' })
  expect(createExperiment({ catalogue: 'baseline' }).catalogue).toBe('baseline')
  expect(() => createExperiment({ catalogue: 't342' as never })).toThrow()
  expect(() => createExperiment({ catalogue: 'unknown' as never })).toThrow()
  for (const input of [{ seeds: 0 }, { seeds: 2, seedFrom: 0xffff_ffff }, { seedFrom: -1 }, { families: [] }, { families: ['dms', 'dms'] }]) {
    expect(() => createExperiment(input as Parameters<typeof createExperiment>[0])).toThrow()
  }
  expect(() => createExperiment({ families: ['bogus'] as never })).toThrow()
})

it('ERROR beta-tech-timing real commands seed=1 week=10: replay is deterministic and uses purchases, focus, paid rerolls and next-week shops', () => {
  const resolve = shopOnly(), apply = vi.spyOn(core, 'applyTechCommand')
  const saved = structuredClone(content)
  const focused = runTimingBuyer(content, 1, 'dms', 'focused')
  expect(runTimingBuyer(content, 1, 'dms', 'focused')).toEqual(focused)
  expect(focused).toMatchObject({ reachedWeek: 10, abandonedWeek: null, finalStars: 3, observedThroughWeek: 10 })
  expect(focused.rerollCount).toBeGreaterThan(0)
  expect(focused.rerollCostVnd).toBe(focused.rerollCount * content.tech!.rules.rerollCostVnd)
  const dms = content.tech!.families.find(row => row.id === 'dms')!
  expect(focused.purchaseCostVnd).toBeGreaterThanOrEqual(dms.basePriceVnd * content.tech!.rules.purchaseMultipliers.reduce((sum, value) => sum + value, 0))
  expect(apply.mock.calls.some(([, , command]) => command.type === 'SET_TECH_FOCUS')).toBe(true)
  const unfocused = runTimingBuyer(content, 1, 'dms', 'unfocused')
  expect(unfocused.finalStars).toBe(3)
  expect(resolve.mock.calls.every(([, commands, config]) => config.weeks === 52 && commands.every(row => row.companyId === 'player'))).toBe(true)
  const gated = resolve.mock.calls.filter(([state]) => state.round < 10 && state.techState!.companies[0]!.products.some(row => row.stars === 2))
  expect(gated.length).toBeGreaterThan(0)
  expect(gated.every(([, commands]) => commands.every(row => row.command.type !== 'REROLL_SHOP'))).toBe(true)
  const unfocusedCalls = resolve.mock.calls.slice(-unfocused.observedThroughWeek)
  expect(unfocusedCalls.flatMap(([, commands]) => commands).some(row => row.command.type === 'SET_TECH_FOCUS')).toBe(false)
  expect(content).toEqual(saved)
})

it('ERROR beta-tech-timing abandonment seed=1 week=1: real shared round stops on cash rule without paid rerolls or forged ownership', () => {
  const poor = ContentSchema.parse({ ...content, startingCashVnd: 1 })
  const result = runTimingBuyer(poor, 1, 'dms', 'focused')
  expect(result).toMatchObject({ reachedWeek: null, abandonedWeek: 1, observedThroughWeek: 1, finalStars: 0,
    rerollCount: 0, rerollCostVnd: 0, purchaseCostVnd: 0 })
})

it('ERROR beta-tech-timing history gate seed=1 week=52: buys the real DWH prerequisite and censors a run without recorded history', () => {
  const resolve = shopOnly()
  const result = runTimingBuyer(content, 1, 'ai_forecast', 'focused')
  expect(result).toMatchObject({ reachedWeek: null, abandonedWeek: null, observedThroughWeek: 52, finalStars: 0 })
  expect(result.purchaseCostVnd).toBe(content.tech!.families.find(row => row.id === 'dwh')!.basePriceVnd)
  const afterDwh = resolve.mock.calls.filter(([state]) => state.techState!.companies[0]!.products.some(row => row.familyId === 'dwh'))
  expect(afterDwh.length).toBeGreaterThan(0)
  expect(afterDwh.every(([, commands]) => commands.every(row => row.command.type !== 'REROLL_SHOP'))).toBe(true)
})

it('ERROR beta-tech-timing exposure seed=1 week=1: rejects impossible target exposure before spending or resolving weeks', () => {
  const resolve = vi.spyOn(core, 'resolveWeek')
  for (const family of ['cloud', 'waf', 'anti_ddos'] as const) {
    expect(() => runTimingBuyer(content, 1, family, 'focused')).toThrow(`unsupported family=${family}`)
  }
  expect(resolve).not.toHaveBeenCalled()
})

it('ERROR beta-tech-timing censored summaries seed=1 week=52: percentiles exclude failures, shares retain them and spend includes them', () => {
  const row: TimingRow = { family: 'dms', tier: 1, productId: 'fpt_dms', arm: 'focused', seed: 1,
    reachedWeek: 10, abandonedWeek: null, observedThroughWeek: 10, finalStars: 3,
    rerollCount: 2, rerollCostVnd: 10_000_000, purchaseCostVnd: 90_000_000, upkeepCostVnd: 0, endingCashVnd: 100 }
  const rows = ([10, 20, null, null] as const).flatMap((week, index) => (['focused', 'unfocused'] as const).map(arm => ({ ...row,
    arm, seed: index + 1, reachedWeek: week, abandonedWeek: index === 2 ? 12 : null,
    observedThroughWeek: week ?? (index === 2 ? 12 : 52), finalStars: week === null ? 2 : 3,
    rerollCount: index + 1, rerollCostVnd: (index + 1) * 5_000_000 })))
  expect(summarizeTiming(rows)[0]).toMatchObject({ runs: 4, reached: 2, reachedWeekAmongSuccesses: { median: 15, p90: 20 },
    neverReachedShare: 0.5, abandonmentShare: 0.25, rerollCountUntilOutcome: { median: 2.5, p90: 4 },
    rerollCostVndUntilThreeStars: { median: 7_500_000, p90: 10_000_000 } })
  expect(summarizeTiming(rows.map(row => ({ ...row, reachedWeek: null })))[0]!.reachedWeekAmongSuccesses).toEqual({ median: null, p90: null })
  expect(() => summarizeTiming([row])).toThrow('missing arm')
})

it('ERROR beta-tech-timing CLI seed=9 week=52: emits CSV, summary JSON and provenance through the one-line CLI dispatch', async () => {
  shopOnly()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const directory = await mkdtemp(join(tmpdir(), 'beta-tech-timing-'))
  const argv = process.argv
  try {
    process.argv = [argv[0]!, 'experiment-cli.ts', '--seeds', '1', '--seed-from', '9', '--families', 'dms', 'beta-tech-timing', '--output-dir', directory]
    expect(await runCliIfSelected()).toBe(true)
    const rows = await readFile(join(directory, 'rows.csv'), 'utf8')
    expect(rows.trimEnd().split('\n')).toHaveLength(3)
    expect(rows).toContain('focused,9,')
    const summary = JSON.parse(await readFile(join(directory, 'summary.json'), 'utf8'))
    expect(summary.groups).toHaveLength(2)
    expect(summary.experiment).toMatchObject({ seeds: 1, seedFrom: 9, families: ['dms'] })
    expect(summary.extrapolated500SeedMs).toBe(summary.elapsedMs * 500)
    expect(JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))).toMatchObject({ seeds: [9], weeks: 52, contentVersion: content.contentVersion, catalogue: 'current',
      contentSha256: createHash('sha256').update(JSON.stringify(ContentSchema.parse(content))).digest('hex') })
    process.argv = [argv[0]!, 'experiment-cli.ts', 'beta-tech-timing', '--seeds', '1', '--families', 'dms', '--catalogue', 'baseline', '--output-dir', directory]
    expect(await runCliIfSelected()).toBe(true)
    expect(JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))).toMatchObject({ catalogue: 'baseline' })
    process.argv = [argv[0]!, 'experiment-cli.ts', '--output-dir', 'beta-tech-timing', 'beta-price-response']
    expect(await runCliIfSelected()).toBe(false)
  } finally { process.argv = argv; await rm(directory, { recursive: true, force: true }) }
  const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
  for (const args of [['--seeds', '0'], ['--families', 'dms,dms'], ['--families', 'unknown'], ['--seed-from', '4294967295', '--seeds', '2'], ['--weeks', '12']]) {
    const result = spawnSync(process.execPath, [cli, 'beta-tech-timing', ...args], { encoding: 'utf8', timeout: 30_000 })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('ERROR experiment:')
  }
  const flagsFirst = spawnSync(process.execPath, [cli, '--seeds', '1', '--families', 'cloud', 'beta-tech-timing'], { encoding: 'utf8', timeout: 30_000 })
  expect(flagsFirst.error).toBeUndefined()
  expect(flagsFirst.status).toBe(1)
  expect(flagsFirst.stderr).toContain('unsupported family=cloud')
}, 60_000)
