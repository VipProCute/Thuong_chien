import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import * as os from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { defineBetaExperiment, runBetaExperiment, toBetaCsv } from '../src/experiments/beta-common.ts'
import { publicBestSeat } from '../src/experiments/beta-player-seat.ts'

vi.mock('node:os', async importOriginal => ({
  ...await importOriginal<typeof import('node:os')>(), availableParallelism: vi.fn(() => 2),
}))

const base = loadContent('an-phu-beta')
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-02T00:00:00.000Z' }
const experiment = defineBetaExperiment('beta-threads', [
  { id: 'z-baseline', priceIndexBps: 10000, coverDays: 14 },
  { id: 'a-service-tech', priceIndexBps: 10000, coverDays: 14, player: 'service', buyTech: true },
], () => '', { seeds: 1, seats: 1 })

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('ERROR beta-threads-parity seed=1 week=1..2: preserves row bytes, input order and manifest with one and two threads', () => {
  const progress = vi.spyOn(console, 'log').mockImplementation(() => {})
  const saved = structuredClone(base)
  vi.stubEnv('TC_THREADS', '1')
  const serial = runBetaExperiment(experiment, base, metadata, { testWeeks: 2 })
  expect(progress).toHaveBeenCalledTimes(2)
  expect(progress.mock.calls.map(([line]) => line.replace(/ \d+ms$/, ''))).toEqual(experiment.arms.map((arm, index) =>
    `job ${index + 1}/2 seed=1 seat=${experiment.seats[0].id} arm=${arm.id}`))
  progress.mockClear()
  vi.stubEnv('TC_THREADS', '2')
  const parallel = runBetaExperiment(experiment, base, metadata, { testWeeks: 2 })
  expect(progress).toHaveBeenCalledTimes(2)
  const lines = progress.mock.calls.map(([line]) => String(line))
  expect(lines.every((line, index) => new RegExp(`^job ${index + 1}/2 seed=1 seat=${experiment.seats[0].id} arm=.+ \\d+ms$`).test(line))).toBe(true)
  expect(lines.map(line => line.match(/arm=([^ ]+)/)![1]).sort()).toEqual(experiment.arms.map(arm => arm.id).sort())
  expect(parallel.rows).toHaveLength(2 * 2 * 8)
  expect(JSON.stringify(parallel.rows)).toBe(JSON.stringify(serial.rows))
  expect(toBetaCsv(parallel.rows)).toBe(toBetaCsv(serial.rows))
  expect(JSON.stringify({ ...parallel.manifest, elapsedMs: 0 })).toBe(JSON.stringify({ ...serial.manifest, elapsedMs: 0 }))
  expect([...new Set(parallel.rows.map(row => row.arm))]).toEqual(experiment.arms.map(arm => arm.id))
  expect(base).toEqual(saved)
}, 120_000)

it('ERROR beta-threads-queue seed=2,1 week=1: queued jobs on 2 threads merge in seed/arm order; unset TC_THREADS stays in-process', () => {
  vi.stubEnv('TC_THREADS', '2')
  const progress = vi.spyOn(console, 'log').mockImplementation(() => {})
  const selected = { ...experiment, seeds: [2, 1],
    seats: defineBetaExperiment('beta-threads', experiment.arms, () => '', { seeds: 1, seats: 2 }).seats.reverse() }
  const { rows } = runBetaExperiment(selected, base, metadata, { testWeeks: 1 })
  expect(progress).toHaveBeenCalledTimes(8)
  expect(rows.filter(row => row.profile === 'PLAYER').map(row => [row.sampleSeat, row.seed, row.arm])).toEqual(
    selected.seats.flatMap(seat => selected.seeds.flatMap(seed => selected.arms.map(arm => [seat.id, seed, arm.id]))))
}, 120_000)

it('ERROR beta-threads-rotation seed=1 week=1: workers preserve the seven-shift schedule and diagnostic CSV bytes', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const rotated = { ...experiment, arms: [experiment.arms[0]], npcModel: 'utility-v3', rotateProfiles: true }
  vi.stubEnv('TC_THREADS', '1')
  const serial = runBetaExperiment(rotated, base, metadata, { testWeeks: 1 })
  vi.stubEnv('TC_THREADS', '2')
  const parallel = runBetaExperiment(rotated, base, metadata, { testWeeks: 1 })
  expect(serial.rows).toHaveLength(7 * 8)
  expect(toBetaCsv(parallel.rows)).toBe(toBetaCsv(serial.rows))
  expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
  expect(parallel.rows.filter(row => row.profile === 'PLAYER').map(row => row.profileShift)).toEqual([0, 1, 2, 3, 4, 5, 6])
}, 120_000)

it('ERROR beta-threads-public-seat seed=1 week=1: worker jobs receive public-best and retain serial CSV bytes', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const selected = { ...experiment, playerSeat: 'public-best' as const }
  vi.stubEnv('TC_THREADS', '1')
  const serial = runBetaExperiment(selected, base, metadata, { testWeeks: 1 })
  vi.stubEnv('TC_THREADS', '2')
  const parallel = runBetaExperiment(selected, base, metadata, { testWeeks: 1 })
  expect(toBetaCsv(parallel.rows)).toBe(toBetaCsv(serial.rows))
  expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
  expect(parallel.rows.every(row => row.chosenSeat === publicBestSeat(base).id)).toBe(true)
  expect(parallel.rows.filter(row => row.profile === 'PLAYER').every(row => row.assignedSeat === row.chosenSeat)).toBe(true)
}, 120_000)

it.each(['1', '2'])('ERROR beta-threads-failure seed=1 week=0: %s threads fail the whole run with job identity', threads => {
  vi.stubEnv('TC_THREADS', threads)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  expect(() => runBetaExperiment({ ...experiment, npcModel: 'missing-npc-model' }, base, metadata, { testWeeks: 1 }))
    .toThrow(new RegExp(`seed=1 seat=${experiment.seats[0].id} arm=(z-baseline|a-service-tech)`))
}, 30_000)

it('ERROR beta-threads-arm-failure seed=1 week=1: a failing arm never returns partial results', () => {
  vi.stubEnv('TC_THREADS', '2')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const noTech = { ...base, tech: { ...base.tech!, products: base.tech!.products.map(product => ({ ...product, enabled: false })) } }
  expect(() => runBetaExperiment(experiment, noTech, metadata, { testWeeks: 1 }))
    .toThrow(`seed=1 seat=${experiment.seats[0].id} arm=a-service-tech`)
}, 30_000)

it.each(['0', '-1', '1.5', 'bad', '', '9007199254740992'])('ERROR beta-threads-env seed=1 week=0: rejects invalid TC_THREADS=%s', value => {
  vi.stubEnv('TC_THREADS', value)
  expect(() => runBetaExperiment(experiment, base, metadata, { testWeeks: 1 })).toThrow('TC_THREADS must be a positive integer')
})

it.each([0, -1, 1.5, 53])('ERROR beta-threads-test-weeks seed=1 week=0: rejects testWeeks=%s', testWeeks => {
  vi.stubEnv('TC_THREADS', '1')
  expect(() => runBetaExperiment(experiment, base, metadata, { testWeeks })).toThrow()
})

it('ERROR beta-threads-cli seed=none week=0: validates --threads and accepts its override of TC_THREADS', () => {
  const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
  for (const threads of ['0', '-1', '1.5', 'bad', '9007199254740992']) {
    const result = spawnSync(process.execPath, [cli, 'beta-price-response', `--threads=${threads}`], { encoding: 'utf8', timeout: 30_000 })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('--threads must be a positive integer')
  }
  // Invalid duration stops before any match, after the thread flag has been accepted.
  const accepted = spawnSync(process.execPath, [cli, 'beta-price-response', '--threads', '1', '--weeks', '2'], {
    encoding: 'utf8', timeout: 30_000, env: { ...process.env, TC_THREADS: 'bad' },
  })
  expect(accepted.error).toBeUndefined()
  expect(accepted.status).toBe(1)
  expect(accepted.stderr).toContain('Beta experiments require 52 weeks')
})
