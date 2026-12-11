import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { ContentSchema } from '@tc/contracts'
import * as engine from '@tc/sim-core'
import * as common from '../src/experiments/beta-common.ts'
import { arms, checkpoints, compareShares, parseCli, runSensitivityArm, sensitivityContent, summarizeRatios, type SensitivityRow } from '../src/experiments/beta-sensitivity.ts'

const base = common.experimentContent(loadContent('an-phu-beta'))
afterEach(() => vi.restoreAllMocks())

function changes(before: unknown, after: unknown, path = ''): string[] {
  if (Object.is(before, after)) return []
  if (before !== null && after !== null && typeof before === 'object' && typeof after === 'object') {
    const left = before as Record<string, unknown>, right = after as Record<string, unknown>
    return [...new Set([...Object.keys(left), ...Object.keys(right)])].flatMap(key => changes(left[key], right[key], path ? `${path}.${key}` : key))
  }
  return [path]
}

function fixture(weeks: number[] = [...checkpoints]): SensitivityRow[] {
  return weeks.flatMap(week => arms.flatMap(arm => [1000, 100, 99, 0].map((share, index) => ({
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

  it('ERROR runner seed=1 week=52: all checkpoints include all standard companies and use only the perturbed content', () => {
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
    const rows = runSensitivityArm(base, seat, 1, 'beta-up')
    expect(rows).toHaveLength(24)
    expect(rows.filter(row => row.week === 13)).toHaveLength(8)
    expect(new Set(rows.map(row => row.week))).toEqual(new Set(checkpoints))
    expect(initial.mock.calls[0][0]).toMatchObject({ weeks: 52, marketModel: 'logit-v3', npcModel: 'utility-v3', events: 'off' })
    expect(initial.mock.calls[0][2].map(row => row.profile)).toEqual(['PLAYER', ...common.profiles])
    expect(setup.mock.calls[0][2]).toBe(base)
    expect(policy).toHaveBeenCalledTimes(52)
    expect(policy.mock.calls[0][0]).toMatchObject({ priceIndexBps: 10_000, coverDays: 14, player: 'service2' })
    expect(resolve.mock.calls[0][3]).toEqual(sensitivityContent(base, 'beta-up'))
    expect(() => runSensitivityArm(base, seat, 1, 'base', 12)).toThrow()
  })
})
