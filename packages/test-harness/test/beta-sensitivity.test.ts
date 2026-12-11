import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as workerThreads from 'node:worker_threads'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { ContentSchema } from '@tc/contracts'
import * as engine from '@tc/sim-core'
import * as common from '../src/experiments/beta-common.ts'
import { arms, controlArms, checkpoints, compareShares, parseCli, runCli, runSensitivityArm, sensitivityContent, summarizeRatios, type SensitivityArm, type SensitivityRow } from '../src/experiments/beta-sensitivity.ts'

vi.mock('node:worker_threads', async importOriginal => ({
  ...await importOriginal<typeof import('node:worker_threads')>(), Worker: vi.fn(),
}))
vi.mock('node:fs/promises', { spy: true })

const base = common.experimentContent(loadContent('an-phu-beta'))
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })

function changes(before: unknown, after: unknown, path = ''): string[] {
  if (Object.is(before, after)) return []
  if (before !== null && after !== null && typeof before === 'object' && typeof after === 'object') {
    const left = before as Record<string, unknown>, right = after as Record<string, unknown>
    return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap(key => changes(left[key], right[key], path ? `${path}.${key}` : key))
  }
  return [path]
}

function fixture(weeks: number[] = [...checkpoints], selectedArms: readonly SensitivityArm[] = arms): SensitivityRow[] {
  return weeks.flatMap(week => selectedArms.flatMap(arm => [1000, 100, 99, 0].map((share, index) => ({
    arm, sampleSeat: 'industrial-C07', seed: 1, week, companyId: `company${index}`, profile: 'PLAYER',
    regionId: 'industrial', categoryId: index === 0 ? 'C07' : 'C01',
    marketShareBps: arm === 'base' || index > 0 ? share : arm.endsWith('-down') ? 500 : 2000, stateHash: 'hash',
  }))))
}

describe('T355 Beta demand sensitivity', () => {
  it('ERROR arms seed=1 week=0: has exactly nine independent treatments and leaves baseline immutable', () => {
    const snapshot = structuredClone(base)
    expect(arms).toEqual(['base', 'beta-down', 'beta-up', 'lambda-down', 'lambda-up', 'price-down', 'price-up', 'demand-down', 'demand-up'])
    expect(sensitivityContent(base, 'base')).toEqual(base)
    for (const arm of arms) {
      const content = sensitivityContent(base, arm), changed = changes(base, content)
      const factor = arm.endsWith('-down') ? 0.8 : 1.2
      if (arm.startsWith('beta-')) {
        expect(changed).toHaveLength(base.cohorts.length * base.categories.length + base.skus.filter(sku => sku.priceSensitivityBps !== undefined).length)
        expect(changed.every(path => /^cohorts\.\d+\.priceSensitivityByCategoryBps\.[^.]+$|^skus\.\d+\.priceSensitivityBps$/.test(path))).toBe(true)
        for (const cohort of content.cohorts) for (const category of base.categories) {
          const original = base.cohorts.find(row => row.id === cohort.id)!
          expect(cohort.priceSensitivityByCategoryBps![category.id]).toBe(Math.round(original.priceSensitivityByCategoryBps![category.id] * factor))
        }
        content.skus.forEach((sku, index) => {
          if (sku.priceSensitivityBps !== undefined) expect(sku.priceSensitivityBps).toBe(Math.round(base.skus[index].priceSensitivityBps! * factor))
        })
      } else if (arm.startsWith('lambda-')) {
        expect(changed).toEqual(base.market!.regions!.map((_, index) => `market.regions.${index}.storeChoiceLambdaBps`))
        content.market!.regions!.forEach((region, index) => expect(region.storeChoiceLambdaBps).toBe(Math.round(base.market!.regions![index].storeChoiceLambdaBps * factor)))
      } else if (arm.startsWith('price-')) {
        expect(changed).toHaveLength(base.skus.length * 2)
        expect(changed.every(path => /^skus\.\d+\.(wholesalePriceVnd|shelfPriceVnd)$/.test(path))).toBe(true)
        content.skus.forEach((sku, index) => {
          expect(sku.wholesalePriceVnd).toBe(Math.round(base.skus[index].wholesalePriceVnd * factor))
          expect(sku.shelfPriceVnd).toBe(Math.round(base.skus[index].shelfPriceVnd * factor))
        })
      } else if (arm.startsWith('demand-')) {
        expect(changed.length).toBeGreaterThan(0)
        expect(changed.every(path => /^cohorts\.\d+\.(weeklyDemandUnits|weeklyDemandByGroupMilliUnits)\.[^.]+$/.test(path))).toBe(true)
        content.cohorts.forEach((cohort, index) => {
          for (const field of ['weeklyDemandUnits', 'weeklyDemandByGroupMilliUnits'] as const) for (const [key, value] of Object.entries(base.cohorts[index][field]!)) {
            expect(cohort[field]![key]).toBe(Math.round(value * factor))
          }
        })
      } else expect(changed).toEqual([])
      expect(ContentSchema.safeParse(content).success).toBe(true)
      expect(content.suppliers).toEqual(base.suppliers)
      expect(content.startingInventory).toEqual(base.startingInventory)
    }
    expect(base).toEqual(snapshot)
  })

  it('ERROR rounding seed=1 week=0: rounds VND/bps/units to nearest integer, includes fallback beta and rejects overflow/invalid lambda', () => {
    const content = structuredClone(base)
    content.skus[0].wholesalePriceVnd += 1; content.skus[0].shelfPriceVnd += 2
    content.cohorts[0].weeklyDemandUnits.C01 = 3
    content.cohorts[0].weeklyDemandByGroupMilliUnits![Object.keys(content.cohorts[0].weeklyDemandByGroupMilliUnits!)[0]] = 7
    delete content.cohorts[0].priceSensitivityByCategoryBps!.C01
    for (const direction of ['down', 'up'] as const) {
      const factor = direction === 'down' ? 0.8 : 1.2
      const price = sensitivityContent(content, `price-${direction}`)
      expect(price.skus[0].wholesalePriceVnd).toBe(Math.round(content.skus[0].wholesalePriceVnd * factor))
      expect(price.skus[0].shelfPriceVnd).toBe(Math.round(content.skus[0].shelfPriceVnd * factor))
      const demand = sensitivityContent(content, `demand-${direction}`)
      expect(demand.cohorts[0].weeklyDemandUnits.C01).toBe(Math.round(3 * factor))
      expect(demand.cohorts[0].weeklyDemandByGroupMilliUnits![Object.keys(content.cohorts[0].weeklyDemandByGroupMilliUnits!)[0]]).toBe(Math.round(7 * factor))
      expect(sensitivityContent(content, `beta-${direction}`).cohorts[0].priceSensitivityByCategoryBps!.C01).toBe(Math.round(content.cohorts[0].priceSensitivityBps * factor))
    }
    content.skus[0].shelfPriceVnd = Number.MAX_SAFE_INTEGER
    expect(() => sensitivityContent(content, 'price-up')).toThrow('overflow')
    const noRegions = { ...base, market: { ...base.market!, regions: [] } }
    expect(() => sensitivityContent(noRegions, 'lambda-up')).toThrow('Missing regional')
    const highLambda = structuredClone(base)
    highLambda.market!.regions![0].storeChoiceLambdaBps = 10_000
    expect(() => sensitivityContent(highLambda, 'lambda-up')).toThrow()
    expect(() => sensitivityContent(base, 'unknown' as 'base')).toThrow()
  })

  it('ERROR ratios seed=1 week=13: pairs every checkpoint/company, symmetric ratios, inclusive threshold and base-share skips', () => {
    const ratios = compareShares(fixture())
    expect(ratios).toHaveLength(8 * 3 * 4)
    expect(ratios.filter(row => row.companyId === 'company0').map(row => row.ratio)).toEqual(expect.arrayContaining([0.5, 2]))
    expect(ratios.filter(row => row.companyId === 'company0').every(row => row.fold === 2)).toBe(true)
    expect(ratios.filter(row => row.companyId === 'company1').every(row => row.status === 'compared')).toBe(true)
    expect(ratios.filter(row => row.companyId === 'company2' || row.companyId === 'company3').every(row => row.status === 'skipped')).toBe(true)
    const groups = summarizeRatios(ratios)
    expect(groups).toHaveLength(8 * 3)
    expect(groups.filter(row => row.categoryId === 'ALL').every(row => row.max === 2 && row.p95 === 2 && row.compared === 6 && row.skipped === 6 && row.pass)).toBe(true)
    expect(groups.find(row => row.arm === 'beta-down' && row.categoryId === 'C01')).toMatchObject({ compared: 3, skipped: 6, max: 1, p95: 1, pass: true })
  })

  it('ERROR controls pairing seed=1 week=13: requires exactly the declared arms with or without controls', () => {
    const declared = [...arms, ...controlArms], rows = fixture([13], declared)
    expect(compareShares(fixture([13]), 13)).toHaveLength(8 * 4)
    expect(compareShares(rows, 13, declared)).toHaveLength(11 * 4)
    expect(() => compareShares(rows, 13)).toThrow('undeclared-jitter-1')
    expect(() => compareShares(fixture([13]), 13, declared)).toThrow('missing-jitter-1')
    expect(() => compareShares(rows.filter(row => row.arm !== 'jitter-3'), 13, declared)).toThrow('missing-jitter-3')
    expect(() => compareShares(rows.slice(1), 13, declared)).toThrow('missing-base')
    expect(() => compareShares([...rows, rows[0]], 13, declared)).toThrow('duplicate')
    expect(() => compareShares(rows, 52, declared)).toThrow('missing')
    expect(compareShares(rows.filter(row => row.arm === 'base' || row.arm === 'beta-down'), 13, ['base', 'beta-down'])).toHaveLength(4)
    for (const invalid of [[], ['beta-down'], ['base', 'base'], ['base', 'unknown']]) {
      expect(() => compareShares(rows, 13, invalid as SensitivityArm[])).toThrow()
    }
  })

  it('ERROR jitter noise seed=1 week=13: pools nearest-rank folds and preserves gates, exclusions and n/a fallback', () => {
    const declared = [...arms, ...controlArms]
    const rows: SensitivityRow[] = declared.flatMap(arm => Array.from({ length: 20 }, (_, index) => ({
      ...fixture([13])[0], arm, companyId: `company${index}`,
      marketShareBps: arm === 'beta-down' ? 3000 : arm === 'beta-up' ? 4000
        : arm === 'price-down' && index === 19 ? 10_000
        : arm === 'jitter-3' && index >= 16 ? index === 19 ? 10_000 : 3000 : 1000,
    })))
    for (const categoryId of ['C01', 'C02', 'C03']) for (const arm of declared) rows.push({
      ...fixture([13])[0], arm, companyId: categoryId, categoryId: categoryId === 'C02' && arm.startsWith('jitter-') ? 'C20' : categoryId,
      marketShareBps: categoryId === 'C03' ? 99 : arm === 'base' ? 1000 : arm.startsWith('jitter-') ? null : arm === 'beta-up' ? 3000 : 2000,
    })
    const groups = summarizeRatios(compareShares(rows, 13, declared))
    const group = (arm: SensitivityArm, categoryId = 'C07') => groups.find(row => row.arm === arm && row.categoryId === categoryId)!
    expect(group('beta-down')).toMatchObject({ jitterP95Fold: 3, p95: 3, pass: false, withinNoise: true })
    expect(group('beta-up')).toMatchObject({ jitterP95Fold: 3, p95: 4, pass: false, withinNoise: false })
    expect(group('price-down')).toMatchObject({ max: 10, p95: 1, pass: false, withinNoise: true })
    expect(group('jitter-3')).not.toHaveProperty('withinNoise')
    for (const category of ['C01', 'C02']) {
      expect(group('beta-down', category)).toMatchObject({ jitterP95Fold: null, p95: 2, pass: true, withinNoise: true })
      expect(group('beta-up', category)).toMatchObject({ jitterP95Fold: null, p95: 3, pass: false, withinNoise: false })
    }
    expect(group('jitter-1', 'C01')).toMatchObject({ compared: 0, unavailable: 1 })
    expect(group('jitter-1', 'C20')).toMatchObject({ compared: 0, moved: 1, jitterP95Fold: null })
    expect(group('beta-down', 'C03')).toMatchObject({ compared: 0, skipped: 1, jitterP95Fold: null, withinNoise: false })
    const missing = structuredClone(rows)
    missing.find(row => row.arm === 'beta-down' && row.companyId === 'company0')!.marketShareBps = null
    expect(summarizeRatios(compareShares(missing, 13, declared)).find(row => row.arm === 'beta-down' && row.categoryId === 'C07')).toMatchObject({ unavailable: 1, withinNoise: false })
    for (const row of rows) if (row.arm.startsWith('jitter-') && row.categoryId === 'C07') row.marketShareBps = 1000
    expect(summarizeRatios(compareShares(rows, 13, declared)).find(row => row.arm === 'beta-down' && row.categoryId === 'C07')).toMatchObject({ jitterP95Fold: 1, withinNoise: false })
    for (const row of rows) if (row.arm.startsWith('jitter-') && row.categoryId === 'C07') row.marketShareBps = 0
    expect(summarizeRatios(compareShares(rows, 13, declared)).find(row => row.arm === 'beta-up' && row.categoryId === 'C07')).toMatchObject({ jitterP95Fold: Infinity, withinNoise: true })
    for (const row of summarizeRatios(compareShares(fixture([13]), 13))) {
      expect(row).not.toHaveProperty('jitterP95Fold')
      expect(row).not.toHaveProperty('withinNoise')
    }
  })

  it('ERROR p95 seed=1 week=13: nearest-rank p95 cannot hide a maximum failure; zero sales is Infinity', () => {
    const rows: SensitivityRow[] = arms.flatMap(arm => Array.from({ length: 20 }, (_, index) => ({ ...fixture([13])[0], arm,
      companyId: `company${index}`, marketShareBps: arm === 'base' || index < 19 ? 1000 : 3000 })))
    let group = summarizeRatios(compareShares(rows, 13)).find(row => row.categoryId === 'ALL')!
    expect(group).toMatchObject({ compared: 20, max: 3, p95: 1, pass: false })
    rows.find(row => row.arm === 'beta-down')!.marketShareBps = 0
    const ratios = compareShares(rows, 13)
    expect(ratios.find(row => row.arm === 'beta-down')!).toMatchObject({ ratio: 0, fold: Infinity, status: 'compared' })
    group = summarizeRatios(ratios).find(row => row.arm === 'beta-down' && row.categoryId === 'ALL')!
    expect(group.max).toBe(Infinity)
    expect(group.pass).toBe(false)
  })

  it('ERROR pairing seed=2 week=26: joins by seed, sample seat and company rather than row order', () => {
    const first = fixture(), second = fixture().map(row => ({ ...row, seed: 2,
      marketShareBps: row.companyId === 'company0' ? row.arm === 'base' ? 200 : 300 : row.marketShareBps }))
    const otherSeat = first.map(row => ({ ...row, sampleSeat: 'residential-C07', regionId: 'residential',
      marketShareBps: row.companyId === 'company0' ? row.arm === 'base' ? 600 : 400 : row.marketShareBps }))
    const ratios = compareShares([...first, ...second, ...otherSeat].reverse())
    expect(ratios.filter(row => row.seed === 2 && row.companyId === 'company0').every(row => row.ratio === 1.5)).toBe(true)
    expect(ratios.filter(row => row.sampleSeat === 'residential-C07' && row.companyId === 'company0').every(row => row.fold === 1.5)).toBe(true)
    expect(summarizeRatios(ratios).find(row => row.arm === 'beta-down' && row.categoryId === 'ALL')).toMatchObject({ compared: 18, skipped: 18, max: 2, pass: true })
  })

  it('ERROR completeness seed=1 week=13: missing/duplicate/moved pairs and absent later checkpoints cannot pass', () => {
    const rows = fixture()
    expect(() => compareShares([])).toThrow('empty')
    expect(() => compareShares(rows.slice(1))).toThrow('missing')
    expect(() => compareShares([...rows, rows[0]])).toThrow('duplicate')
    expect(() => compareShares(fixture([13]))).toThrow('missing')
    expect(() => compareShares(fixture([13]), 13)).not.toThrow()
    const moved = structuredClone(rows); moved[4].categoryId = 'C20'
    const movedRatios = compareShares(moved)
    expect(movedRatios.filter(row => row.status === 'moved')).toHaveLength(moved[4].arm === 'base' ? arms.length - 1 : 1)
    expect(summarizeRatios(movedRatios).find(row => row.arm === moved[4].arm && row.categoryId === 'ALL')).toMatchObject({ moved: 1, pass: true })
    const unavailable = fixture([13]); unavailable[4].marketShareBps = null
    const groups = summarizeRatios(compareShares(unavailable, 13))
    expect(groups.find(row => row.arm === 'beta-down' && row.categoryId === 'ALL')).toMatchObject({ unavailable: 1, pass: false })
    const excluded = fixture([13]).map(row => ({ ...row, marketShareBps: 99 }))
    expect(summarizeRatios(compareShares(excluded, 13)).every(row => row.compared === 0 && row.max === null && !row.pass)).toBe(true)
  })

  it('ERROR CLI seed=1 week=0: validates flags, defaults to two threads, selects industries and preserves 52-week config', () => {
    const defaults = parseCli(['beta-sensitivity'], {})
    expect(defaults.threads).toBe(2)
    expect(defaults.weeks).toBe(52)
    expect(defaults.controls).toBe(false)
    expect(defaults.arms).toEqual(arms)
    expect(parseCli(['beta-sensitivity', '--controls'], {})).toMatchObject({ controls: true, arms: [...arms, ...controlArms] })
    expect(() => parseCli(['beta-sensitivity', '--controls=yes'], {})).toThrow()
    expect(defaults.experiment.seeds).toEqual([1])
    expect(new Set(defaults.experiment.seats.map(seat => seat.categoryId)).size).toBe(20)
    const selected = parseCli(['beta-sensitivity', '--seeds', '2', '--seed-from', '4', '--seats', '1', '--seat-from', '3', '--weeks', '13', '--threads', '3', '--output-dir', 'results/smoke'], {})
    expect(selected).toMatchObject({ weeks: 13, threads: 3, outputDir: 'results/smoke', experiment: { weeks: 52, seeds: [4, 5] } })
    expect(selected.experiment.seats).toHaveLength(1)
    expect(parseCli(['beta-sensitivity'], { TC_THREADS: '7' }).threads).toBe(7)
    expect(parseCli(['beta-sensitivity', '--threads', '2'], { TC_THREADS: '7' }).threads).toBe(2)
    for (const args of [['--seeds', '0'], ['--seeds', '2', '--seed-from', '4294967295'], ['--seats', '0'], ['--seat-from', '100'],
      ['--weeks', '12'], ['--weeks', '53'], ['--threads', '0'], ['--threads', '1.5'], ['--seeds', 'NaN'], ['--output-dir', ''], ['--unknown']]) {
      expect(() => parseCli(['beta-sensitivity', ...args], {})).toThrow()
    }
    expect(() => parseCli(['other'], {})).toThrow()
    const cli = readFileSync(new URL('../src/experiment-cli.ts', import.meta.url), 'utf8')
    // Split so server/test/imports.test.ts does not read this expected source line as an import of this file.
    expect(cli).toContain("if (process.argv[2] === 'beta-sensitivity') await (await import(" + "'./experiments/beta-sensitivity.ts')).runCli(); else")
  })

  it.each([false, true])('ERROR CLI artifacts controls=%s seed=1 week=13: writes selected arms, table, failure counts and salts without simulations', async controls => {
    const jobs: SensitivityArm[] = []
    vi.mocked(workerThreads.Worker).mockImplementation(function () {
      const worker = new EventEmitter()
      return Object.assign(worker, {
        postMessage(job: { arm: SensitivityArm; seat: common.Seat; seed: number }) {
          jobs.push(job.arm)
          const rows = fixture([13], [job.arm]).map(row => ({ ...row, sampleSeat: job.seat.id, seed: job.seed,
            marketShareBps: (row.arm === 'beta-down' || row.arm.startsWith('jitter-')) && row.companyId === 'company0' ? 3000
              : row.arm.startsWith('jitter-') && row.companyId === 'company1' ? null : row.marketShareBps }))
          queueMicrotask(() => worker.emit('message', { rows }))
        },
        async terminate() { return 0 },
      }) as workerThreads.Worker
    })
    vi.spyOn(fs, 'mkdir').mockResolvedValue(undefined)
    const write = vi.spyOn(fs, 'writeFile').mockResolvedValue(undefined)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const argv = process.argv, exitCode = process.exitCode
    try {
      process.argv = [...argv.slice(0, 2), 'beta-sensitivity', '--weeks', '13', '--seats', '1', '--output-dir', 'results/mock', ...(controls ? ['--controls'] : [])]
      await runCli()
      expect(error).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(exitCode)
    } finally { process.argv = argv; process.exitCode = exitCode }
    const artifact = (name: string) => String(write.mock.calls.find(([path]) => String(path).endsWith(name))![1])
    const manifest = JSON.parse(artifact('manifest.json'))
    expect(jobs).toEqual(controls ? [...arms, ...controlArms] : [...arms])
    expect(manifest.arms).toEqual(jobs)
    expect(Object.keys(manifest.contentSha256)).toEqual(jobs)
    expect(artifact('summary.txt')).toContain('beta-down | C07 | 1 | 0 | 0 | 0 | 3.0000 | 3.0000 | FAIL')
    if (controls) {
      expect(manifest.controls).toEqual(controlArms)
      expect(manifest.rngSalts).toEqual({ 'jitter-1': 'j1', 'jitter-2': 'j2', 'jitter-3': 'j3' })
      for (const arm of controlArms) expect(manifest.contentSha256[arm]).toBe(manifest.contentSha256.base)
      expect(artifact('summary.txt')).toContain('gate <=2x | within noise | jitter p95 fold')
      expect(artifact('summary.txt')).toContain('3.0000 | 3.0000 | FAIL | PASS | 3.0000')
      expect(artifact('summary.txt')).toContain('beta-down | C01 | 1 | 2 | 0 | 0 | 1.0000 | 1.0000 | PASS | PASS | n/a')
      expect(artifact('summary.txt')).toContain('beta-down: industry rows failing gate <=2x=1/2; failing within noise=0/2.')
      expect(artifact('summary.txt').match(/industry rows failing/g)).toHaveLength(8)
      expect(artifact('summary.csv').split('\n')[0]).toBe('arm,categoryId,compared,skipped,unavailable,moved,max,p95,pass,jitterP95Fold,withinNoise')
    } else {
      expect(manifest).not.toHaveProperty('controls')
      expect(manifest).not.toHaveProperty('rngSalts')
      expect(artifact('rows.csv')).not.toContain('jitter-')
      expect(artifact('summary.txt')).not.toMatch(/jitter|within noise|industry rows failing/)
      expect(artifact('summary.csv').split('\n')[0]).toBe('arm,categoryId,compared,skipped,unavailable,moved,max,p95,pass')
    }
  })

  it.each(['base', 'beta-up', ...controlArms] as const)('ERROR runner %s seed=1 week=52: preserves content, salt and fixed setup through every checkpoint', arm => {
    const initial = vi.spyOn(engine, 'createInitialState')
    const setup = vi.spyOn(engine, 'setupPicks')
    const policy = vi.spyOn(common, 'playerPolicy').mockReturnValue([])
    vi.spyOn(engine, 'roundCommands').mockReturnValue([])
    const resolve = vi.spyOn(engine, 'resolveWeek').mockImplementation((state, _commands, _config, _content) => ({
      state: { ...state, publicSignals: state.companies.map(company => ({ companyId: company.id, name: company.name,
        regionId: company.regionId, categoryId: company.categoryId, observedPrices: [], marketShareBps: 1000, activeOutletCount: 1 })) },
      report: { matchId: state.matchId, companyId: 'player', round: state.round,
        kpi: { cash: 0, profitLastWeek: 0, marketShareBps: 1000 }, alerts: [], clusterSku: [],
        revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] },
      ledger: [], stateHash: `hash${state.round}`,
    }))
    const seat = parseCli(['beta-sensitivity', '--seats', '1'], {}).experiment.seats[0]
    const snapshot = structuredClone(base)
    const rows = runSensitivityArm(base, seat, 1, arm)
    expect(rows).toHaveLength(24)
    expect(rows.filter(row => row.week === 13)).toHaveLength(8)
    expect(new Set(rows.map(row => row.week))).toEqual(new Set(checkpoints))
    expect(initial.mock.calls[0][0]).toMatchObject({ weeks: 52, marketModel: 'logit-v3', npcModel: 'utility-v3', events: 'off' })
    expect(initial.mock.calls[0][2].map(row => row.profile)).toEqual(['PLAYER', ...common.profiles])
    expect(setup.mock.calls[0][2]).toBe(base)
    expect(policy).toHaveBeenCalledTimes(52)
    expect(policy.mock.calls[0][0]).toMatchObject({ priceIndexBps: 10_000, coverDays: 14, player: 'service2' })
    expect(resolve.mock.calls[0][3]).toEqual(sensitivityContent(base, arm))
    const config = initial.mock.calls[0][0]
    if (arm.startsWith('jitter-')) {
      expect(config.rngSalt).toBe(`j${arm.slice('jitter-'.length)}`)
      expect(sensitivityContent(base, arm)).toEqual(base)
      expect(initial.mock.calls[0][1]).toEqual(base)
    } else expect(config).not.toHaveProperty('rngSalt')
    expect(initial.mock.calls.every(([value]) => value === config)).toBe(true)
    expect(setup.mock.calls[0][1]).toBe(config)
    expect(resolve.mock.calls.every(([, , value, content]) => value === config && content === initial.mock.calls[0][1])).toBe(true)
    expect(base).toEqual(snapshot)
    expect(() => runSensitivityArm(base, seat, 1, 'base', 12)).toThrow()
  })
})
