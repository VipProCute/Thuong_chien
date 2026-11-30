import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { armMedians, median, medianTable, runExperiment, toCsv, type Experiment, type Row } from '../src/experiment.ts'
import { runMatch } from '../src/match.ts'
import g2 from '../src/experiments/g2-balance.ts'
import priceResponse from '../src/experiments/price-response.ts'

const content = loadContent('an-phu-m1')
const tiny: Experiment = { name: 'tiny', seeds: [1, 2], weeks: 2, arms: [{ id: 'base' }, { id: 'same', content: base => base }] }
const metadata = { gitCommit: 'abc123', contractsVersion: '0.3.0', startedAt: '2026-11-27T00:00:00.000Z' }
const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
const runCli = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 60_000 })

function row(overrides: Partial<Row> = {}): Row {
  return { arm: 'base', seed: 1, week: 1, companyId: 'player', profile: 'PLAYER', events: 'off', packsSold: 10,
    shelfValueVnd: 100, marketShareBps: 1000, revenueVnd: 90, profitVnd: -10, cashVnd: 1000, delivered: 12, stockoutDays: 1,
    ...overrides }
}

describe('experiment runner', () => {
  it('preserves full G2 rows and manifest across serial and eight workers', () => {
    const previous = process.env.TC_THREADS
    try {
      const experiment = { ...g2, seeds: [1, 2, 3] }
      process.env.TC_THREADS = '1'
      const serial = runExperiment(experiment, content, metadata)
      process.env.TC_THREADS = '8'
      const parallel = runExperiment(experiment, content, metadata)
      expect(parallel.rows, 'ERROR g2-parallel seed=1..3 week=1..12').toEqual(serial.rows)
      expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
    } finally {
      if (previous === undefined) delete process.env.TC_THREADS
      else process.env.TC_THREADS = previous
    }
  }, 1_200_000)

  it('preserves order and results across thread counts, including closures', () => {
    const previous = process.env.TC_THREADS
    try {
      for (const experiment of [
        { ...tiny, seeds: [2, 1], arms: [{ id: 'z' }, { id: 'a' }] },
        { ...tiny, arms: [{ id: 'closure', playerForMatch: (seed: number) => ({ policy: () => seed ? [] : [] }) }] },
      ]) {
        process.env.TC_THREADS = '1'
        const serial = runExperiment(experiment, content, metadata)
        process.env.TC_THREADS = '4'
        const parallel = runExperiment(experiment, content, metadata)
        expect(parallel.rows, 'ERROR parallel-equivalence seed=1..2 week=1..2').toEqual(serial.rows)
        expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
      }
    } finally {
      if (previous === undefined) delete process.env.TC_THREADS
      else process.env.TC_THREADS = previous
    }
  }, 30_000)

  it('preserves transformed plan arms across thread counts', () => {
    const previous = process.env.TC_THREADS
    try {
      const arm = priceResponse.arms.find(arm => arm.id === 'households-div20-95')!
      const experiment = { ...priceResponse, arms: [arm], seeds: [1, 2], weeks: 2 }
      process.env.TC_THREADS = '1'
      const serial = runExperiment(experiment, content, metadata)
      process.env.TC_THREADS = '8'
      const parallel = runExperiment(experiment, content, metadata)
      expect(parallel.rows, 'ERROR transformed-plan seed=1..2 week=1..2').toEqual(serial.rows)
      expect({ ...parallel.manifest, elapsedMs: 0 }).toEqual({ ...serial.manifest, elapsedMs: 0 })
      expect(() => runExperiment({ ...experiment, arms: [{ ...arm, planId: 'missing' }] }, content)).toThrow('Unknown plan')
      expect(() => runExperiment({ ...experiment, arms: [{ ...arm, params: { priceIndexBps: 9500 } }] }, content)).toThrow()
    } finally {
      if (previous === undefined) delete process.env.TC_THREADS
      else process.env.TC_THREADS = previous
    }
  }, 30_000)

  it('runs custom plans serially even when a registered experiment name is reused', () => {
    const previous = process.env.TC_THREADS
    try {
      for (const name of ['custom', 'price-response']) {
        const run = (threads: string) => {
          const calls: number[] = []
          process.env.TC_THREADS = threads
          const experiment: Experiment = { name, seeds: [1, 2], weeks: 1,
            plans: { 'cover-price': () => { calls.push(calls.length); return () => [] } },
            arms: [{ id: 'custom', planId: 'cover-price' }] }
          return { rows: runExperiment(experiment, content).rows, calls }
        }
        const serial = run('1'), parallel = run('4')
        expect(serial.calls).toEqual([0, 1])
        expect(parallel, `ERROR custom-plan-${name} seed=1..2 week=1`).toEqual(serial)
      }
    } finally {
      if (previous === undefined) delete process.env.TC_THREADS
      else process.env.TC_THREADS = previous
    }
  }, 30_000)

  it('preserves the invocation order of stateful closures', () => {
    const previous = process.env.TC_THREADS
    try {
      const run = (threads: string) => {
        const calls: string[] = []
        process.env.TC_THREADS = threads
        const result = runExperiment({ ...tiny, seeds: [2, 1], arms: [{ id: 'closure',
          playerForMatch: seed => { calls.push(`match-${seed}`); return { policy: state => { calls.push(`week-${state.round}`); return [] } } },
        }] }, content, metadata)
        return { calls, rows: result.rows }
      }
      expect(run('4'), 'ERROR closure-order seed=1..2 week=1..2').toEqual(run('1'))
    } finally {
      if (previous === undefined) delete process.env.TC_THREADS
      else process.env.TC_THREADS = previous
    }
  }, 30_000)

  it('propagates worker failures', () => {
    const previous = process.env.TC_THREADS
    try {
      process.env.TC_THREADS = '4'
      expect(() => runExperiment({ ...tiny, arms: [{ id: 'bad', model: 'missing-model' }] }, content)).toThrow()
    } finally {
      if (previous === undefined) delete process.env.TC_THREADS
      else process.env.TC_THREADS = previous
    }
  }, 30_000)

  it('pairs seeds, reports every company/week and replays deterministically', () => {
    const first = runExperiment(tiny, content, metadata), second = runExperiment(tiny, content, metadata)
    expect(first.rows, 'ERROR row-count seed=1..2 week=1..2').toHaveLength(2 * 2 * 2 * 4)
    expect({ ...first, manifest: { ...first.manifest, elapsedMs: 0 } }, 'ERROR replay seed=1..2 week=1..2')
      .toEqual({ ...second, manifest: { ...second.manifest, elapsedMs: 0 } })
    expect(first.manifest).toEqual({ ...metadata, name: 'tiny', contentVersion: content.contentVersion,
      seeds: [1, 2], weeks: 2, arms: ['base', 'same'], models: ['logit-v2', 'logit-v2'], events: ['off', 'off'], node: process.version, elapsedMs: expect.any(Number) })
    for (const arm of tiny.arms) {
      expect([...new Set(first.rows.filter(row => row.arm === arm.id).map(row => row.seed))]).toEqual([1, 2])
      for (const seed of tiny.seeds) {
        const match = runMatch({ seed, weeks: tiny.weeks, content })
        match.reports.forEach((report, index) => {
          const week = index + 1, message = `ERROR weekly-rows seed=${seed} week=${week}`
          const rows = first.rows.filter(row => row.arm === arm.id && row.seed === seed && row.week === week)
          expect(rows, message).toHaveLength(4)
          for (const row of rows) {
            const state = match.states[week]
            expect(row.packsSold, message).toBe(state.recentSales.filter(sale => sale.supplierCompanyId === row.companyId
              && sale.day >= 7 * (week - 1) + 1 && sale.day <= 7 * week).reduce((sum, sale) => sum + sale.qty, 0))
            expect(row.marketShareBps, message).toBe(state.publicSignals.find(signal => signal.companyId === row.companyId)?.marketShareBps ?? '')
            if (row.profile === 'PLAYER') {
              expect(row.packsSold, message).toBe(report.clusterSku.reduce((sum, item) => sum + item.shelfSold, 0))
              expect(row.shelfValueVnd, message).toBe(report.shelfValueSold)
              expect(row.revenueVnd, message).toBe(report.revenue)
              expect(row.profitVnd, message).toBe(report.kpi.profitLastWeek)
              expect(row.cashVnd, message).toBe(report.kpi.cash)
              expect(row.delivered, message).toBe(report.clusterSku.reduce((sum, item) => sum + item.delivered, 0))
              expect(row.stockoutDays, message).toBe(report.clusterSku.reduce((sum, item) => sum + item.stockoutDays, 0))
            } else {
              for (const key of ['shelfValueVnd', 'revenueVnd', 'profitVnd', 'cashVnd', 'delivered', 'stockoutDays'] as const) {
                expect(row[key], message).toBe('')
              }
            }
          }
        })
      }
    }
    const csv = toCsv(first.rows).trimEnd().split('\n')
    expect(csv).toHaveLength(first.rows.length + 1)
    expect(csv[0]).toBe('arm,seed,week,companyId,profile,packsSold,shelfValueVnd,marketShareBps,revenueVnd,profitVnd,cashVnd,delivered,stockoutDays,events')
    expect(csv.every(line => line.split(',').length === 14)).toBe(true)
  }, 30_000)

  it('records effective event modes and start weeks and replays both arms', () => {
    const experiment: Experiment = { ...tiny, seeds: [1], events: 'on', startWeekOfYear: 12,
      arms: [{ id: 'on' }, { id: 'off', events: 'off', startWeekOfYear: 20 }] }
    const first = runExperiment(experiment, content), second = runExperiment(experiment, content)
    expect(first.manifest.events).toEqual(['on', 'off'])
    expect(first.manifest.startWeekOfYear).toEqual([12, 20])
    expect(first.rows, 'ERROR events-replay seed=1 week=1..2').toEqual(second.rows)
    for (const [index, arm] of experiment.arms.entries()) {
      const rows = first.rows.filter(row => row.arm === arm.id)
      expect(rows.every(row => row.events === first.manifest.events[index])).toBe(true)
      expect(toCsv(rows).trimEnd().split('\n').slice(1).every(line => line.endsWith(`,${first.manifest.events[index]}`))).toBe(true)
      const match = runMatch({ seed: 1, weeks: 2, content, events: first.manifest.events[index], startWeekOfYear: first.manifest.startWeekOfYear![index]! })
      expect(rows.filter(row => row.profile === 'PLAYER').map(row => row.profitVnd)).toEqual(match.reports.map(report => report.kpi.profitLastWeek))
    }
  })

  it('isolates mutating content transforms and validates their results', () => {
    const original = structuredClone(content)
    const result = runExperiment({ ...tiny, seeds: [1], weeks: 1, arms: [
      { id: 'mutated', content: base => { base.outlets[0].creditLimitVnd *= 2; return base } }, { id: 'base' },
    ] }, content)
    expect(content, 'ERROR isolated-content seed=1 week=1').toEqual(original)
    expect(result.rows.filter(row => row.arm === 'base'), 'ERROR isolated-arm seed=1 week=1')
      .toEqual(runExperiment({ ...tiny, seeds: [1], weeks: 1, arms: [{ id: 'base' }] }, content).rows)
    expect(() => runExperiment({ ...tiny, arms: [{ id: 'bad', content: base => ({ ...base, startingCashVnd: -1 }) }] }, content)).toThrow()
  })

  it.each([{ seeds: [] }, { seeds: [1, 1] }, { seeds: [-1] }, { weeks: 13 }, { arms: [] },
    { arms: [{ id: 'same' }, { id: 'same' }] }, { arms: [{ id: 'bad,id' }] },
    { events: 'invalid' }, { arms: [{ id: 'bad', events: 'invalid' }] }, { startWeekOfYear: 0 },
    { arms: [{ id: 'bad', startWeekOfYear: 54 }] }])('rejects invalid definitions %j', bad => {
    expect(() => runExperiment({ ...tiny, ...bad } as Experiment, content)).toThrow()
  })

  it('rejects CSV cells needing quoting and preserves empty cells', () => {
    for (const arm of ['bad,id', 'bad"id', 'bad\nid', 'bad\rid']) expect(() => toCsv([row({ arm })])).toThrow(/quoting/)
    expect(toCsv([row({ marketShareBps: '', cashVnd: '' })])).toContain('base,1,1,player,PLAYER,10,100,,90,-10,,12,1,off\n')
    expect(toCsv([]).split('\n')).toHaveLength(2)
  })

  it('takes medians of per-seed totals and uses the final week, not weekly medians', () => {
    const rows = [row({ seed: 2, week: 2, packsSold: 30, profitVnd: 40, marketShareBps: 3000 }),
      row(), row({ week: 2, packsSold: 20, profitVnd: -20, marketShareBps: 2000 }),
      row({ seed: 2, packsSold: 50, profitVnd: 60 }), row({ profile: 'COST_LEADER', packsSold: 999 })]
    expect(armMedians(rows)).toEqual([{ arm: 'base', packsSold: 55, profitVnd: 35, finalShareBps: 2500 }])
    expect(medianTable(rows)).toContain('base | 55 | 35 | 25.00')
    expect(armMedians([row({ marketShareBps: '' })])[0].finalShareBps).toBe('')
    expect(median([3, 1, 2])).toBe(2)
    expect(() => median([])).toThrow()
    expect(() => armMedians([row({ profitVnd: Number.MAX_SAFE_INTEGER }), row({ week: 2, profitVnd: 1 })])).toThrow()
  })
})

it.each([[], ['../price-response'], ['price-response', 'extra'], ['price-response', '--seeds', '0'],
  ['price-response', '--seeds', '1.5'], ['price-response', '--seeds', '9007199254740992'], ['price-response', '--unknown']])(
  'experiment CLI rejects invalid arguments %j', (...args) => {
    const result = runCli(...args)
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('ERROR experiment:')
    expect(result.stdout).not.toContain('Results:')
  })

it('experiment CLI runs under Node, truncates paired seeds and writes research artifacts', () => {
  const temp = mkdtempSync(join(tmpdir(), 'experiment-test-'))
  try {
    const directory = join(temp, 'output')
    const existing = ['rows.csv', 'manifest.json'].map(name => fileURLToPath(new URL(`../results/price-response/${name}`, import.meta.url)))
    const snapshot = () => existing.map(path => existsSync(path) ? readFileSync(path) : null)
    const before = snapshot()
    const result = runCli('price-response', '--seeds', '1', '--output-dir', directory)
    expect(snapshot()).toEqual(before)
    expect(result.stderr, 'ERROR experiment-cli seed=1 week=1..12').toBe('')
    expect(result.status, 'ERROR experiment-cli seed=1 week=1..12').toBe(0)
    expect(result.stdout).toContain('Arc elasticity 95→110')
    const manifest = JSON.parse(readFileSync(join(directory, 'manifest.json'), 'utf8'))
    expect(manifest).toMatchObject({ name: 'price-response', seeds: [1], weeks: 12,
      contractsVersion: JSON.parse(readFileSync(new URL('../../contracts/package.json', import.meta.url), 'utf8')).version,
      contentVersion: 'an-phu-m1', node: process.version })
    expect(manifest.gitCommit).toMatch(/^[a-f0-9]+$|^unknown$/)
    expect(new Date(manifest.startedAt).toISOString()).toBe(manifest.startedAt)
    const lines = readFileSync(join(directory, 'rows.csv'), 'utf8').trimEnd().split('\n')
    expect(lines).toHaveLength(manifest.arms.length * 12 * 4 + 1)
    expect(lines.slice(1).every(line => line.split(',')[1] === '1')).toBe(true)
  } finally { rmSync(temp, { recursive: true, force: true }) }
}, 90_000)
