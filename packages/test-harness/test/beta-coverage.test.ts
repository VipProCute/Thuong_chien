import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import * as core from '@tc/sim-core'
import { SEAT_UNAVAILABLE_REASON } from '@tc/contracts'
import * as invariants from '../src/invariants.ts'
import { BETA_PRESET } from '../src/match.ts'
import coverage, { createExperiment, runCoverageExperiment, summary, toCoverageCsv, type CoverageRow } from '../src/experiments/beta-coverage.ts'

const base = loadContent('an-phu-beta')
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-04T00:00:00.000Z' }
const selected = createExperiment({ seats: 2 })

beforeEach(() => { vi.stubEnv('TC_THREADS', '1'); vi.spyOn(console, 'log').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('ERROR beta-coverage-matrix seed=1 week=0: defaults to every open region × industry, including C06/C14, without filtering seats', () => {
  const expected = base.regions.filter(region => region.open).flatMap(region => base.categories.map(category =>
    ({ id: `${region.id}-${category.id}`, regionId: region.id, categoryId: category.id })))
  expect(coverage).toEqual({ name: 'beta-coverage', weeks: 52, seeds: [1], seats: expected })
  expect(expected).toHaveLength(100)
  expect(new Set(expected.map(seat => seat.categoryId)).size).toBe(20)
  expect(new Set(expected.map(seat => seat.regionId)).size).toBe(5)
  expect(createExperiment({ seeds: 2, seedFrom: 10, seats: 2, seatFrom: 4 })).toEqual({
    name: 'beta-coverage', weeks: 52, seeds: [10, 11], seats: expected.slice(4, 6),
  })
  expect(createExperiment({ seatFrom: 98 }).seats).toEqual(expected.slice(98))
  for (const options of [{ seeds: 0 }, { seeds: 2, seedFrom: 0xffff_ffff }, { seats: 0 }, { seats: 101 }, { seats: 2, seatFrom: 99 }]) {
    expect(() => createExperiment(options)).toThrow()
  }
})

it('ERROR beta-coverage-parity seed=1 week=1: two real pinned seats reuse all invariants and produce identical serial/worker rows', async () => {
  const saved = structuredClone(base), resolve = vi.spyOn(core, 'resolveWeek')
  const checks = vi.spyOn(invariants, 'checkInvariants')
  const serial = await runCoverageExperiment(selected, base, metadata, { testWeeks: 1 })
  expect(checks).toHaveBeenCalledTimes(2)
  expect(checks.mock.results.map(result => result.value)).toEqual([[], []])
  expect(checks.mock.calls.map(([match]) => match.states[0].companies[0])).toMatchObject(selected.seats.map(seat =>
    ({ regionId: seat.regionId, categoryId: seat.categoryId, profile: 'PLAYER', policies: { priceIndexBps: 10000 } })))
  expect(resolve.mock.calls.every(([state, , config]) => state.companies.length === 8 && config.weeks === 52
    && config.marketModel === BETA_PRESET.model && config.npcModel === BETA_PRESET.npc)).toBe(true)
  expect(serial.rows).toHaveLength(2)
  for (const [index, row] of serial.rows.entries()) {
    const match = checks.mock.calls[index][0]
    expect(row).toMatchObject({ seat: selected.seats[index].id, seed: 1, weeksCompleted: 1, crash: '', invariantFailures: [], bankruptWeek: null })
    expect(row.revenueVnd).toBe(match.reports[0].revenue)
    expect(row.profitVnd).toBe(match.reports[0].kpi.profitLastWeek)
    expect(row.endingCashVnd).toBe(match.states[1].companies[0].cash)
    expect(row.packsSold).toBe(match.states[1].recentSales.filter(sale => sale.supplierCompanyId === 'player').reduce((sum, sale) => sum + sale.qty, 0))
    expect(row.stockoutDays).toBe(match.reports[0].ownStockoutDays)
    expect(row.packsSold).toBeGreaterThan(0)
    expect(row.stockoutDays).toBeLessThanOrEqual(7)
  }
  expect(serial.manifest).toMatchObject({ ...metadata, weeks: 52, weeksExecuted: 1, matrixSeats: 100, completeMatrix: false,
    arm: { id: 'p100-c14', player: 'service2', coverDays: 14, priceIndexBps: 10000 },
    effectiveConfig: { npcModel: BETA_PRESET.npc, marketModel: BETA_PRESET.model, events: 'off', stateRules: 'v2' } })
  expect(serial.manifest.contentSha256).toMatch(/^[a-f0-9]{64}$/)
  vi.stubEnv('TC_THREADS', '2')
  const parallel = await runCoverageExperiment(selected, base, metadata, { testWeeks: 1 })
  expect(parallel.rows).toEqual(serial.rows)
  expect(toCoverageCsv(parallel.rows)).toBe(toCoverageCsv(serial.rows))
  expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
  expect(summary(serial.rows)).toContain('FAIL')
  expect(summary(serial.rows, 1)).toContain('PASS')
  expect(base).toEqual(saved)
}, 600_000) // utility-v3 NPCs since T365 (beta-coverage uses BETA_PRESET)

it('ERROR beta-coverage-crash seed=1 week=1: records a crashed seat and continues, retaining invariant evidence for the next seat', async () => {
  const resolve = core.resolveWeek
  vi.spyOn(core, 'resolveWeek').mockImplementation((state, ...args) => {
    if (state.companies[0].categoryId === selected.seats[0].categoryId) throw new Error('injected crash')
    const resolved = resolve(state, ...args)
    resolved.state.scoring!.companies.find(row => row.companyId === 'player')!.insolvent = true
    return resolved
  })
  const error = 'ERROR injected-invariant seed=1 week=1'
  vi.spyOn(invariants, 'checkInvariants').mockImplementation(match => match.reports.length ? [error] : [])
  const { rows } = await runCoverageExperiment(selected, base, metadata, { testWeeks: 1 })
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatchObject({ weeksCompleted: 0, packsSold: 0 })
  expect(rows[0].crash).toContain('ERROR beta-coverage seed=1 week=1')
  expect(rows[0].crash).toContain('injected crash')
  expect(rows[1]).toMatchObject({ weeksCompleted: 1, crash: '', invariantFailures: [error], bankruptWeek: 1 })
  expect(summary(rows, 1)).toContain('2 failures')
  expect(summary(rows, 1)).toContain(error)
}, 30_000)

it('ERROR beta-coverage-weekly seed=1 week=1..2: --weekly writes two pinned seats and reconciles weekly money with annual totals', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'beta-coverage-weekly-'))
  const argv = process.argv, exitCode = process.exitCode
  const run = vi.fn((...args: Parameters<typeof runCoverageExperiment>) => runCoverageExperiment(args[0], args[1], args[2],
    { ...args[3], testWeeks: 2 }))
  vi.doMock('../src/experiments/beta-coverage.ts', async importOriginal => ({
    ...await importOriginal<typeof import('../src/experiments/beta-coverage.ts')>(), runCoverageExperiment: run,
  }))
  const checks = vi.spyOn(invariants, 'checkInvariants')
  try {
    process.argv = [process.execPath, fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url)),
      'beta-coverage', '--weekly', '--seats', '2', '--threads', '1', '--output-dir', directory]
    await import('../src/experiment-cli.ts')
    expect(process.exitCode).toBe(exitCode)
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][3]).toEqual({ weekly: true })
    expect((await readdir(directory)).sort()).toEqual(['manifest.json', 'rows.csv', 'weekly.csv'])
    const lines = (await readFile(join(directory, 'weekly.csv'), 'utf8')).trimEnd().split('\n')
    expect(lines[0]).toBe('seat,seed,week,cashVnd,warehousePacks,gtPacksDelivered,shelfPacks,packsSold,ownStockoutDays,revenueVnd,profitVnd')
    expect(lines).toHaveLength(1 + 2 * 2)
    const weekly = lines.slice(1).map(line => Object.fromEntries(line.split(',').map((value, index) =>
      [lines[0].split(',')[index], index === 0 ? JSON.parse(value) : Number(JSON.parse(value))])))
    const result = await run.mock.results[0].value
    expect(await readFile(join(directory, 'rows.csv'), 'utf8')).toBe(toCoverageCsv(result.rows))
    for (const [index, annual] of result.rows.entries()) {
      expect(annual.crash).toBe('')
      const weeks = weekly.filter(row => row.seat === annual.seat && row.seed === annual.seed)
      expect(weeks.map(row => row.week)).toEqual([1, 2])
      for (const key of ['revenueVnd', 'profitVnd'] as const) {
        expect(weeks.reduce((sum, row) => sum + row[key], 0)).toBe(annual[key])
      }
      const match = checks.mock.calls[index][0]
      for (const row of weeks) {
        const report = match.reports[row.week - 1], state = match.states[row.week]
        expect(row).toMatchObject({ cashVnd: report.kpi.cash, ownStockoutDays: report.ownStockoutDays,
          gtPacksDelivered: report.clusterSku.reduce((sum, row) => sum + row.delivered, 0),
          packsSold: report.clusterSku.reduce((sum, row) => sum + row.shelfSold, 0),
          warehousePacks: state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE'
            && lot.location.companyId === report.companyId).reduce((sum, lot) => sum + lot.qty, 0),
          shelfPacks: state.inventoryLots.filter(lot => lot.location.kind === 'SHELF'
            && lot.supplierCompanyId === report.companyId).reduce((sum, lot) => sum + lot.qty, 0) })
      }
    }
    vi.stubEnv('TC_THREADS', '2')
    const parallel = await runCoverageExperiment(selected, base, metadata, { weekly: true, testWeeks: 2 })
    expect(parallel.rows).toEqual(result.rows)
    expect(parallel.weeklyCsv).toBe(result.weeklyCsv)
    const invalid = spawnSync(process.execPath, [process.argv[1], 'beta-balance', '--weekly'], { encoding: 'utf8', timeout: 30_000 })
    expect(invalid.status).toBe(1)
    expect(invalid.stderr).toContain('--weekly applies to beta-coverage only')
  } finally {
    process.argv = argv; process.exitCode = exitCode
    vi.doUnmock('../src/experiments/beta-coverage.ts')
    await rm(directory, { recursive: true, force: true })
  }
}, 600_000)

const good: CoverageRow = { seat: 'industrial-C01', regionId: 'industrial', categoryId: 'C01', seed: 1, status: 'offered', reason: '', weeksCompleted: 52,
  crash: '', invariantFailures: [], bankruptWeek: null, revenueVnd: 100, profitVnd: -10, endingCashVnd: 90, packsSold: 5, stockoutDays: 7 }

it('ERROR beta-coverage-summary seed=1 week=1..52: each required failure blocks PASS and CSV retains quoted evidence', () => {
  expect(summary([good])).toContain('PASS')
  expect(summary([])).toContain('FAIL')
  for (const change of [{ crash: 'crashed' }, { weeksCompleted: 51 }, { invariantFailures: ['ERROR bad seed=1 week=2'] }, { bankruptWeek: 3 }, { packsSold: 0 }]) {
    expect(summary([{ ...good, ...change }])).toContain('FAIL')
  }
  const csv = toCoverageCsv([{ ...good, crash: 'ERROR "quoted", crash\nseed=1 week=1', invariantFailures: ['ERROR test seed=1 week=1'] }])
  expect(csv).toContain('"ERROR ""quoted"", crash\nseed=1 week=1"')
  expect(csv).toContain('"[""ERROR test seed=1 week=1""]"')
  expect(() => toCoverageCsv([])).toThrow('No coverage rows')
})

it('ERROR beta-coverage-not-offered seed=1 week=0: retains all three unavailable seats without simulation, invariants or failures in serial and workers', async () => {
  const unavailable = new Set(['industrial-C14', 'suburban-C06', 'suburban-C14'])
  const experiment = { ...coverage, seats: coverage.seats.filter(seat => unavailable.has(seat.id)) }
  const initialize = vi.spyOn(core, 'createInitialState'), resolve = vi.spyOn(core, 'resolveWeek')
  const checks = vi.spyOn(invariants, 'checkInvariants')
  const serial = await runCoverageExperiment(experiment, base, metadata, { testWeeks: 1 })
  expect(serial.rows.map(row => row.seat)).toEqual([...unavailable])
  for (const row of serial.rows) expect(row).toMatchObject({ status: 'not offered', reason: SEAT_UNAVAILABLE_REASON,
    weeksCompleted: 0, crash: '', invariantFailures: [], bankruptWeek: null, packsSold: 0 })
  expect(initialize).not.toHaveBeenCalled()
  expect(resolve).not.toHaveBeenCalled()
  expect(checks).not.toHaveBeenCalled()
  const text = summary([good, ...serial.rows])
  expect(text).toContain('PASS (4 seat-seed jobs; 3 not offered; 0 failures')
  for (const id of unavailable) expect(text).toContain(`${id} | 1 | not offered | ${SEAT_UNAVAILABLE_REASON}`)
  expect(summary(serial.rows)).toContain('NOT OFFERED (3 seat-seed jobs; 3 not offered; 0 failures')
  expect(summary(serial.rows)).not.toContain('FAIL')
  expect(summary([{ ...good, packsSold: 0 }, ...serial.rows])).toContain('1 failures')
  const csv = toCoverageCsv([good, ...serial.rows])
  expect(csv.split('\n')[0]).toContain('status,reason')
  expect(csv).toContain(`"not offered","${SEAT_UNAVAILABLE_REASON}"`)
  expect(serial.manifest).toMatchObject({ matrixSeats: 100, seats: experiment.seats })
  vi.stubEnv('TC_THREADS', '2')
  const parallel = await runCoverageExperiment(experiment, base, metadata, { testWeeks: 1 })
  expect(parallel.rows).toEqual(serial.rows)
  expect(toCoverageCsv(parallel.rows)).toBe(toCoverageCsv(serial.rows))
}, 30_000)

it('ERROR beta-coverage-validation seed=1 week=0: rejects invalid runtime definitions and thread counts before running', async () => {
  for (const experiment of [{ ...selected, seeds: [1, 1] }, { ...selected, seats: [...selected.seats, selected.seats[0]] },
    { ...selected, seats: [{ ...selected.seats[0], categoryId: 'C99' }] }, { ...selected, weeks: 12 }]) {
    await expect(runCoverageExperiment(experiment as typeof selected, base, metadata, { testWeeks: 1 })).rejects.toThrow()
  }
  for (const testWeeks of [0, 53, 1.5]) {
    await expect(runCoverageExperiment(selected, base, metadata, { testWeeks })).rejects.toThrow()
  }
  for (const threads of ['0', '-1', 'bad', '1.5']) {
    vi.stubEnv('TC_THREADS', threads)
    await expect(runCoverageExperiment(selected, base, metadata, { testWeeks: 1 })).rejects.toThrow('TC_THREADS must be a positive integer')
  }
})

it('ERROR beta-coverage-cli seed=1 week=0: registration enforces full duration and coverage options before simulation', () => {
  const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
  for (const [args, error] of [
    [['--weeks', '1'], 'Beta experiments require 52 weeks'],
    [['--seats', '0'], 'ERROR experiment:'], [['--seeds', '2', '--seed-from', String(0xffff_ffff)], 'Seed range exceeds uint32'],
    [['--player', 'baseline'], '--player applies to'], [['--player-seat', 'public-best'], '--player-seat applies to'],
  ] as const) {
    const result = spawnSync(process.execPath, [cli, 'beta-coverage', ...args], { encoding: 'utf8', timeout: 30_000 })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(error)
  }
})
