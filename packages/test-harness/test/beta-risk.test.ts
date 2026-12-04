import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import * as core from '@tc/sim-core'
import { createExperiment, riskContent, runRiskExperiment, seedInterval, summarizeRisk, toRiskCsv, wilson, type RiskRow } from '../src/experiments/beta-risk.ts'

const base = loadContent('an-phu-beta')
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-05T00:00:00.000Z' }
afterEach(() => vi.restoreAllMocks())

it('ERROR beta-risk-options seed=4294967295 week=0: validates duration, seats and disjoint-shard seed bounds', () => {
  expect(createExperiment()).toEqual({ seeds: 1, seedFrom: 1, weeks: 26, seats: 4 })
  expect(createExperiment({ seeds: 2, seedFrom: 22, weeks: 52, seats: 8 })).toEqual({ seeds: 2, seedFrom: 22, weeks: 52, seats: 8 })
  for (const input of [{ seeds: 0 }, { seeds: 10001 }, { seedFrom: -1 }, { seeds: 2, seedFrom: 0xffffffff }, { weeks: 12 }, { seats: 5 }]) {
    expect(() => createExperiment(input as Parameters<typeof createExperiment>[0])).toThrow()
  }
})

it('ERROR beta-risk-ci seed=336 week=0: Wilson and seed-cluster intervals handle sparse data without zero-denominator PASS', () => {
  expect(wilson(0, 0)).toBeNull()
  expect(wilson(0, 20)![0]).toBe(0)
  expect(wilson(0, 20)![1]).toBeGreaterThan(0)
  expect(wilson(10, 20)![0]).toBeCloseTo(0.2993, 4)
  expect(wilson(10, 20)![1]).toBeCloseTo(0.7007, 4)
  expect(() => wilson(2, 1)).toThrow()
  expect(seedInterval([1], 'test')).toBeNull()
  expect(seedInterval([2, 2], 'test')).toEqual([2, 2])
  expect(seedInterval([1, 10], 'test', [2, 20])).toEqual([0.5, 0.5])
  expect(() => seedInterval([1, 2], 'test', [1])).toThrow('denominators')
  const interval = seedInterval([0, 1, 2, 3], 'test')!
  expect(interval).toEqual(seedInterval([0, 1, 2, 3], 'test'))
  expect(interval[0]).toBeLessThan(1.5)
  expect(interval[1]).toBeGreaterThan(1.5)
})

it('ERROR beta-risk-real seed=17 week=9: real Beta setup/risks, replay, schedules and histories, without mutating content', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const saved = structuredClone(base), resolve = vi.spyOn(core, 'resolveWeek')
  const first = runRiskExperiment({ seedFrom: 17, seats: 4 }, base, metadata, { testWeeks: 9 })
  const second = runRiskExperiment({ seedFrom: 17, seats: 4 }, base, metadata, { testWeeks: 9 })
  expect(first.rows).toEqual(second.rows)
  expect(first.summary).toEqual(second.summary)
  expect(first.rows).toHaveLength(4 * 9)
  expect(resolve.mock.calls.every(([state, , config]) => state.companies.length === 4 && config.weeks === 26
    && config.marketModel === 'logit-v3' && config.npcModel === 'utility-v2')).toBe(true)
  expect(resolve.mock.calls[0][0].riskState!.settings).toEqual({ disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false })
  expect(first.rows.filter(row => row.week <= 3).every(row => !row.hazards && !row.majorEvents)).toBe(true)
  const end = resolve.mock.results[8].value.state
  const hazards = end.riskState.companies.flatMap((row: { incidents: { source: { kind: string } }[] }) => row.incidents.filter(incident => incident.source.kind === 'HAZARD'))
  expect(first.rows.reduce((sum, row) => sum + row.hazards, 0)).toBe(hazards.length)
  expect(first.rows.filter(row => row.week === 5 && row.regionId === 'industrial').every(row => row.hazardOpportunities === 1 && row.declaredHazards === 0.7)).toBe(true)
  expect(first.summary.a05).toMatchObject({ status: 'UNMEASURED', targets: 0, adjustedHumanVsNpcRatio: null, adjustedRatioCI95: null })
  expect(first.summary.n04.status).toBe('UNMEASURED')
  expect(first.summary.a05.perSeat.every(row => row.targetFrequencyCI95 === null)).toBe(true)
  expect(first.summary.n04.majorSpacing.violations).toBe(0)
  expect(first.manifest).toMatchObject({ weeks: 26, weeksExecuted: 9, threads: 1, seeds: [17], effectiveConfig: { weeks: 26, npcModel: 'utility-v2' } })
  expect(first.manifest.contentSha256).toMatch(/^[a-f0-9]{64}$/)
  expect(base).toEqual(saved)
  const full = riskContent(base)
  expect(full.riskSetup!.scheduleRules).toEqual(base.riskSetup!.scheduleRules)
  expect(full.events).toEqual([])
  expect(() => riskContent({ ...base, riskSetup: undefined })).toThrow('required')
}, 120_000)

it('ERROR beta-risk-eight-seats seed=22 week=1: all seven NPC profiles use the same 52-week setup', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const result = runRiskExperiment({ seedFrom: 22, seats: 8, weeks: 52 }, base, metadata, { testWeeks: 1 })
  expect(result.rows).toHaveLength(8)
  expect(new Set(result.rows.map(row => row.profile)).size).toBe(8)
  expect(result.manifest.effectiveConfig.weeks).toBe(52)
  expect(result.summary.n04.majorSpacing.minGap).toBeNull()
  const csv = toRiskCsv([{ ...result.rows[0], companyId: 'quoted,"seat' }])
  expect(csv).toContain('"quoted,""seat"')
  expect(toRiskCsv(result.rows).trimEnd().split('\n')).toHaveLength(9)
}, 120_000)

const row = (overrides: Partial<RiskRow> = {}): RiskRow => ({ seed: 1, week: 1, companyId: 'player', profile: 'PLAYER', regionId: 'industrial', categoryId: 'C07',
  publicRank: 1, overlappingNpcs: 1, npcAttackWeeks: 0, targets: 0, succeeded: 0, failed: 0, refunded: 0,
  hazardOpportunities: 0, declaredHazards: 0, scheduledHazards: 0, hazards: 0, earlyProtectedExpected: 0,
  unrealizedHazards: 0, earlyViolations: 0, majorEvents: 0, majorGaps: '', spacingViolations: 0, stateHash: 'test', ...overrides })

it('ERROR beta-risk-summary seed=1 week=26: distinguishes shared schedules, actual company events, refunds and spacing failures', () => {
  const rows = [1, 2].flatMap(seed => ['player', 'cost_leader'].flatMap(companyId => Array.from({ length: 26 }, (_, index) => row({ seed, companyId,
    profile: companyId === 'player' ? 'PLAYER' : 'COST_LEADER', week: index + 1,
    ...(index === 4 ? { hazardOpportunities: 1, declaredHazards: 0.7, scheduledHazards: 1, hazards: companyId === 'player' ? 1 : 0, unrealizedHazards: companyId === 'player' ? 0 : 1 } : {}),
    ...(index === 7 ? { targets: 1, refunded: 1 } : {}),
    ...(index === 8 ? { majorEvents: 1, majorGaps: '3', spacingViolations: 1 } : {}),
  }))))
  const summary = summarizeRisk(rows, 26)
  expect(summary.a05).toMatchObject({ status: 'UNMEASURED', targets: 4, adjustedHumanVsNpcRatio: null })
  expect(summary.a05.perSeat.map(row => row.targetFrequency)).toEqual([0.5, 0.5])
  expect(summary.a05.perSeat.every(row => row.refunded === 2 && row.succeeded === 0)).toBe(true)
  expect(summary.n04).toMatchObject({ status: 'FAIL', all: { incidents: 2 }, protection: { scheduledExposedCompanyEvents: 4, unrealizedCompanyEvents: 2, blockedByProtectionShare: null },
    majorSpacing: { minGap: 3, medianGap: 3, violations: 4 } })
  expect(() => summarizeRisk(rows.slice(1), 26)).toThrow('ERROR beta-risk-incomplete seed=1 week=26')
  expect(() => summarizeRisk([], 26)).toThrow('ERROR beta-risk-empty')
})

it('ERROR beta-risk-failure seed=5 week=1: aborts a crashed match with its seed/week instead of returning partial acceptance', () => {
  vi.spyOn(core, 'resolveWeek').mockImplementation(() => { throw new Error('injected resolve failure') })
  expect(() => runRiskExperiment({ seedFrom: 5 }, base, metadata, { testWeeks: 1 }))
    .toThrow('ERROR beta-risk seed=5 week=1: injected resolve failure')
})

it('ERROR beta-risk-cli seed=1 week=0: registered dispatch rejects unsupported seat counts rather than using the legacy runner', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url)), 'beta-risk', '--seats', '5'],
    { encoding: 'utf8', timeout: 30_000 })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('ERROR experiment:')
  expect(result.stderr).not.toContain('require a registered Beta experiment')
})
