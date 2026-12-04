import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { seatAvailable } from '@tc/contracts'
import * as core from '@tc/sim-core'
import { BETA_PRESET } from '../src/match.ts'
import { experimentContent, profiles } from '../src/experiments/beta-common.ts'
import defaults, { aggregatePar, createExperiment, runSeatParExperiment, runSeatParJob, summary, toParCsv, toSeatParCsv, type SeatParRow } from '../src/experiments/seat-par.ts'

const base = loadContent('an-phu-beta'), content = experimentContent(base)
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-04T00:00:00.000Z' }
const selected = createExperiment({ seats: 2, occupancy: [1, 2] })

beforeEach(() => { vi.stubEnv('TC_THREADS', '1'); vi.spyOn(console, 'log').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('ERROR seat-par-definition seed=1 week=0: enumerates every offered seat and validates selection/occupancy', () => {
  const seats = base.regions.filter(region => region.open).flatMap(region => base.categories
    .filter(category => seatAvailable(base, region.id, category.id))
    .map(category => ({ id: `${region.id}-${category.id}`, regionId: region.id, categoryId: category.id })))
  expect(defaults).toEqual({ name: 'seat-par', weeks: 52, seeds: [1], seats, occupancy: [1, 2, 3] })
  expect(seats).toHaveLength(97)
  expect(createExperiment({ seeds: 2, seedFrom: 9, seats: 2, seatFrom: 4, occupancy: [3] })).toEqual({
    name: 'seat-par', weeks: 52, seeds: [9, 10], seats: seats.slice(4, 6), occupancy: [3],
  })
  expect(createExperiment({ seatFrom: seats.length - 1 }).seats).toEqual(seats.slice(-1))
  for (const options of [{ seeds: 0 }, { seeds: 2, seedFrom: 0xffff_ffff }, { seats: 0 }, { seats: 101 },
    { seats: 2, seatFrom: 96 }, { occupancy: [] }, { occupancy: [0] }, { occupancy: [4] }, { occupancy: [1, 1] }]) {
    expect(() => createExperiment(options)).toThrow()
  }
})

it('ERROR seat-par-parity seed=1 week=1: pins exact occupancy, rotates only NPCs, reconciles money and agrees with workers', async () => {
  const saved = structuredClone(base), start = vi.spyOn(core, 'startMatch'), commands = vi.spyOn(core, 'roundCommands')
  const resolve = vi.spyOn(core, 'resolveWeek')
  const serial = await runSeatParExperiment(selected, base, metadata, { testWeeks: 1 })
  expect(start).toHaveBeenCalledTimes(2 * 2)
  expect(serial.rows).toHaveLength(2 * (1 + 2))
  let cursor = 0
  for (const [index, [state, picks]] of start.mock.calls.entries()) {
    const seat = selected.seats[Math.floor(index / 2)], occupancy = index % 2 + 1
    expect(state.companies).toHaveLength(8)
    expect(picks).toHaveLength(8)
    expect(new Set(picks.map(pick => pick.companyId)).size).toBe(8)
    expect(picks.filter(pick => pick.regionId === seat.regionId && pick.categoryId === seat.categoryId)).toHaveLength(occupancy)
    expect(state.companies.map(company => company.profile)).toEqual(Array.from({ length: 8 }, (_, slot) => profiles[slot % profiles.length]  /* seed 1 → shift 0 */))
    expect(commands.mock.calls[index][0].companies.map(company => company.profile)).toEqual(state.companies.map(company => company.profile))
    const results = [resolve.mock.results[index].value as ReturnType<typeof core.resolveWeek>]
    const rows = serial.rows.slice(cursor, cursor += occupancy)
    for (const row of rows) {
      const lines = results.flatMap(result => result.ledger.filter(entry => entry.companyId === row.companyId).flatMap(entry => entry.lines))
      const accounts = new Set(['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance', 'interest', 'channel_fees', 'tech_fees', 'insurance'])
      expect(row.profit).toBe(lines.filter(line => accounts.has(line.account)).reduce((sum, line) => sum + line.credit - line.debit, 0))
      expect(row.revenue).toBe(lines.filter(line => line.account === 'revenue').reduce((sum, line) => sum + line.credit - line.debit, 0))
      expect(row.cash).toBe(results[0].state.companies.find(company => company.id === row.companyId)!.cash)
      expect(row.bankrupt).toBeNull()
    }
  }
  expect(commands.mock.calls.every(([state, config, content, player]) => state.companies.every(company => company.profile !== 'PLAYER')
    && config.npcModel === 'utility-v3' && config.weeks === 52 && config.events === 'off' && config.marketModel === BETA_PRESET.model
    && content.seasons?.length === 0 && content.events?.length === 0 && !content.risk && !content.riskSetup && Array.isArray(player) && player.length === 0)).toBe(true)
  expect(serial.par.map(row => row.n)).toEqual([1, 2, 1, 2])
  expect(serial.manifest).toMatchObject({ ...metadata, weeks: 52, weeksExecuted: 1, offeredSeats: 97,
    profileShifts: [0], effectiveConfig: { npcModel: 'utility-v3', events: 'off' } })
  expect(serial.manifest.contentSha256).toMatch(/^[a-f0-9]{64}$/)
  expect(runSeatParJob({ seed: 1, seat: selected.seats[0], occupancy: 1, shift: 0 }, content, 1)).toEqual(serial.rows.slice(0, 1))
  vi.stubEnv('TC_THREADS', '2')
  const parallel = await runSeatParExperiment(selected, base, metadata, { testWeeks: 1 })
  expect(parallel.rows).toEqual(serial.rows)
  expect(parallel.csv).toBe(serial.csv)
  expect(parallel.parCsv).toBe(serial.parCsv)
  expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
  expect(base).toEqual(saved)
}, 360_000)

it('ERROR seat-par-next-best seed=1 week=1: target picks retry the normal allocator with the target excluded and cumulative occupancy', () => {
  const seat = selected.seats[0], target = `${seat.regionId}|${seat.categoryId}`, pick = core.pickNpcSetup
  const takenCounts: Map<string, number>[] = []
  vi.spyOn(core, 'pickNpcSetup').mockImplementation((state, company, content, rng, model, taken) => {
    takenCounts.push(new Map(taken))
    return taken!.get(target) === Number.MAX_SAFE_INTEGER ? pick(state, company, content, rng, model, taken)
      : { regionId: seat.regionId, categoryId: seat.categoryId }
  })
  const start = vi.spyOn(core, 'startMatch')
  const rows = runSeatParJob({ seed: 1, seat, occupancy: 3, shift: 2 }, content, 1)
  expect(rows).toHaveLength(3)
  expect(takenCounts).toHaveLength(10)
  for (let index = 0; index < 5; index++) {
    expect(takenCounts[index * 2].get(target)).toBe(3)
    expect(takenCounts[index * 2 + 1].get(target)).toBe(Number.MAX_SAFE_INTEGER)
    expect([...takenCounts[index * 2].values()].reduce((sum, count) => sum + count, 0)).toBe(3 + index)
  }
  expect(start.mock.calls[0][1].filter(pick => pick.regionId === seat.regionId && pick.categoryId === seat.categoryId)).toHaveLength(3)
})

it('ERROR seat-par-report-adapter seed=1 week=1..2: report recipient does not affect NPC economics; bankruptcy is the first sticky week', () => {
  const job = { seed: 1, seat: selected.seats[0], occupancy: 2, shift: 0 }
  const expected = runSeatParJob(job, content, 2), resolve = core.resolveWeek
  vi.spyOn(core, 'resolveWeek').mockImplementation((state, ...args) => resolve({ ...state,
    companies: state.companies.map((company, index) => ({ ...company, profile: index === 7 ? 'PLAYER' : profiles[index % profiles.length] })),
  }, ...args))
  expect(runSeatParJob(job, content, 2)).toEqual(expected)
  vi.mocked(core.resolveWeek).mockImplementation((...args) => {
    const result = resolve(...args)
    result.state.scoring!.companies.find(row => row.companyId === 'npc-1')!.insolvent = true
    return result
  })
  expect(runSeatParJob(job, content, 2).map(row => row.bankrupt)).toEqual([null, 1])
  vi.mocked(core.resolveWeek).mockImplementation(() => { throw new Error('injected failure') })
  expect(() => runSeatParJob(job, content, 1)).toThrow('ERROR seat-par seed=1 week=1')
})

it('ERROR seat-par-summary seed=1 week=52: aggregates samples without clamping losses, computes sample sd and escapes CSV', () => {
  const row: SeatParRow = { seed: 1, seat: 'seat', occupancy: 1, companyId: 'npc-0', profile: profiles[0], profit: 10, revenue: 20, cash: 30, bankrupt: null }
  const par = aggregatePar([row, { ...row, profit: 30 }, { ...row, occupancy: 2, profit: -10 }, { ...row, seat: 'zero', profit: 0 }])
  expect(par[0]).toEqual({ seat: 'seat', occupancy: 1, n: 2, mean: 20, sd: Math.sqrt(200), min: 10, max: 30 })
  expect(par[1]).toEqual({ seat: 'seat', occupancy: 2, n: 1, mean: -10, sd: 0, min: -10, max: -10 })
  expect(summary(par)).toContain('Seats with mean profit <= 0: 2 (2 seat × occupancy groups); par must be positive.')
  expect(toSeatParCsv([row]).split('\n')[0]).toBe('seed,seat,occupancy,companyId,profile,profit,revenue,cash,bankrupt')
  expect(toParCsv(par).split('\n')[0]).toBe('seat,occupancy,n,mean,sd,min,max')
  expect(toSeatParCsv([{ ...row, seat: 'a,"b"\nc' }])).toContain('"a,""b""\nc"')
  expect(toParCsv([])).toBe('seat,occupancy,n,mean,sd,min,max\n')
})

it('ERROR seat-par-cli seed=1 week=1: a short two-seat occupancy 1/2 run writes both CSVs and its manifest', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'seat-par-'))
  const argv = process.argv, exitCode = process.exitCode
  const run = vi.fn((...args: Parameters<typeof runSeatParExperiment>) => runSeatParExperiment(args[0], args[1], args[2], { testWeeks: 1 }))
  vi.doMock('../src/experiments/seat-par.ts', async importOriginal => ({
    ...await importOriginal<typeof import('../src/experiments/seat-par.ts')>(), runSeatParExperiment: run,
  }))
  try {
    process.argv = [process.execPath, fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url)),
      'seat-par', '--seats', '2', '--occupancy', '1,2', '--threads', '1', '--output-dir', directory]
    await import('../src/experiment-cli.ts')
    expect(process.exitCode).toBe(exitCode)
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][0]).toEqual(selected)
    const result = await run.mock.results[0].value
    expect((await readdir(directory)).sort()).toEqual(['manifest.json', 'par.csv', 'rows.csv'])
    expect(await readFile(join(directory, 'rows.csv'), 'utf8')).toBe(toSeatParCsv(result.rows))
    expect(await readFile(join(directory, 'par.csv'), 'utf8')).toBe(toParCsv(result.par))
    expect(JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))).toMatchObject({ name: 'seat-par', weeksExecuted: 1, occupancy: [1, 2] })
  } finally {
    process.argv = argv; process.exitCode = exitCode
    vi.doUnmock('../src/experiments/seat-par.ts')
    await rm(directory, { recursive: true, force: true })
  }
}, 240_000)

it('ERROR seat-par-validation seed=1 week=0: rejects invalid definitions, unavailable seats and execution options', async () => {
  const unavailable = { id: 'industrial-C14', regionId: 'industrial', categoryId: 'C14' }
  for (const experiment of [{ ...selected, weeks: 12 }, { ...selected, seeds: [1, 1] }, { ...selected, occupancy: [1, 1] },
    { ...selected, seats: [selected.seats[0], selected.seats[0]] }, { ...selected, seats: [unavailable] },
    { ...selected, seats: [{ ...selected.seats[0], id: 'wrong' }] }]) {
    await expect(runSeatParExperiment(experiment as typeof selected, base, metadata, { testWeeks: 1 })).rejects.toThrow()
  }
  for (const testWeeks of [0, 53, 1.5]) await expect(runSeatParExperiment(selected, base, metadata, { testWeeks })).rejects.toThrow()
  for (const threads of ['0', '-1', 'bad', '1.5']) {
    vi.stubEnv('TC_THREADS', threads)
    await expect(runSeatParExperiment(selected, base, metadata, { testWeeks: 1 })).rejects.toThrow('TC_THREADS must be a positive integer')
  }
})

it('ERROR seat-par-cli-validation seed=1 week=0: enforces duration, occupancy and experiment-specific flags before simulation', () => {
  const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
  for (const [name, args, error] of [
    ['seat-par', ['--weeks', '1'], 'Beta experiments require 52 weeks'],
    ['seat-par', ['--occupancy', '1,1'], 'Duplicate occupancy'],
    ['seat-par', ['--occupancy', '4'], 'ERROR experiment:'],
    ['seat-par', ['--seats', '0'], 'ERROR experiment:'],
    ['seat-par', ['--seeds', '2', '--seed-from', String(0xffff_ffff)], 'Seed range exceeds uint32'],
    ['seat-par', ['--npc-model', 'utility-v2'], '--npc-model applies to'],
    ['seat-par', ['--player', 'baseline'], '--player applies to'],
    ['beta-coverage', ['--occupancy', '1'], '--occupancy applies to seat-par only'],
  ] as const) {
    const result = spawnSync(process.execPath, [cli, name, ...args], { encoding: 'utf8', timeout: 30_000 })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(error)
  }
}, 30_000)
