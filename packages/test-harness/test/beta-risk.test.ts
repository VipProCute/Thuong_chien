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
  const skipFields = { EARLY_PROTECTION: 'earlyProtectionSkips', ALREADY_RESOLVED: 'alreadyResolvedSkips', COOLDOWN: 'cooldownSkips',
    ACTIVE_INCIDENT: 'activeIncidentSkips', NO_VENDOR_APP: 'noVendorAppSkips' } as const
  for (const row of first.rows) {
    const skips: NonNullable<ReturnType<typeof core.resolveWeek>['hazardSkips']> = resolve.mock.results[row.week - 1].value.hazardSkips
    for (const [code, field] of Object.entries(skipFields)) {
      expect(row[field], `ERROR beta-risk-skips seed=${row.seed} week=${row.week} company=${row.companyId} code=${code}`)
        .toBe(skips.filter(skip => skip.companyId === row.companyId && skip.code === code).length)
    }
    expect(row.hazards + Object.values(skipFields).reduce((sum, field) => sum + row[field], 0)).toBe(row.scheduledHazards)
    expect(row.hazardDiagnosticErrors).toBe(0)
    expect(row.cooldownViolations).toBe(0)
  }
  expect(first.summary.n04.protection).toMatchObject({ diagnosticsComplete: true, diagnosticErrors: 0, earlyWindowExercised: false,
    earlyProtected: { companyEvents: 0, share: 0 } })
  expect(first.manifest.measurement.protection).toContain('valid schedules cannot exercise early protection')
  expect(first.manifest.limits.join(' ')).toContain('startsDay >= 21')
  expect(first.manifest.limits.join(' ')).not.toContain('hazard skip reasons')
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
  earlyProtectionSkips: 0, alreadyResolvedSkips: 0, cooldownSkips: 0, activeIncidentSkips: 0, noVendorAppSkips: 0,
  hazardDiagnosticErrors: 0, cooldownViolations: 0,
  unrealizedHazards: 0, earlyViolations: 0, majorEvents: 0, majorGaps: '', spacingViolations: 0, stateHash: 'test', ...overrides })

it('ERROR beta-risk-summary seed=1 week=26: distinguishes shared schedules, actual company events, refunds and spacing failures', () => {
  const rows = [1, 2].flatMap(seed => ['player', 'cost_leader'].flatMap(companyId => Array.from({ length: 26 }, (_, index) => row({ seed, companyId,
    profile: companyId === 'player' ? 'PLAYER' : 'COST_LEADER', week: index + 1,
    ...(index === 4 ? { hazardOpportunities: 1, declaredHazards: 0.7, scheduledHazards: 1, hazards: companyId === 'player' ? 1 : 0, unrealizedHazards: companyId === 'player' ? 0 : 1, noVendorAppSkips: companyId === 'player' ? 0 : 1 } : {}),
    ...(index === 7 ? { targets: 1, refunded: 1 } : {}),
    ...(index === 8 ? { majorEvents: 1, majorGaps: '3', spacingViolations: 1 } : {}),
  }))))
  const summary = summarizeRisk(rows, 26)
  expect(summary.a05).toMatchObject({ status: 'UNMEASURED', targets: 4, adjustedHumanVsNpcRatio: null })
  expect(summary.a05.perSeat.map(row => row.targetFrequency)).toEqual([0.5, 0.5])
  expect(summary.a05.perSeat.every(row => row.refunded === 2 && row.succeeded === 0)).toBe(true)
  expect(summary.n04).toMatchObject({ status: 'FAIL', all: { incidents: 2 }, protection: { scheduledExposedCompanyEvents: 4, unrealizedCompanyEvents: 2, diagnosticsComplete: true, blockedByProtectionShare: 0,
      realized: { companyEvents: 2, share: 0.5 }, noVendorApp: { companyEvents: 2, share: 0.5 } },
    majorSpacing: { minGap: 3, medianGap: 3, violations: 4 } })
  expect(() => summarizeRisk(rows.slice(1), 26)).toThrow('ERROR beta-risk-incomplete seed=1 week=26')
  expect(() => summarizeRisk([], 26)).toThrow('ERROR beta-risk-empty')
})

it('ERROR beta-risk-protection-summary seed=1 week=26: forced accounting fixture covers every outcome and Wilson denominator, not statistical proof', () => {
  const rows = Array.from({ length: 26 }, (_, index) => row({ week: index + 1,
    ...(index === 0 ? { scheduledHazards: 1, unrealizedHazards: 1, earlyProtectionSkips: 1 } : {}),
    ...(index === 4 ? { scheduledHazards: 9, hazards: 3, unrealizedHazards: 6, cooldownSkips: 2, activeIncidentSkips: 1, noVendorAppSkips: 1, alreadyResolvedSkips: 2 } : {}),
  }))
  const protection = summarizeRisk(rows, 26).n04.protection
  expect(protection).toMatchObject({ scheduledExposedCompanyEvents: 10, unrealizedCompanyEvents: 7, diagnosticsComplete: true,
    blockedByProtectionShare: 0.3, earlyWindowExercised: true })
  for (const [name, count] of [['realized', 3], ['earlyProtected', 1], ['cooldown', 2], ['activeIncident', 1], ['noVendorApp', 1], ['alreadyResolved', 2]] as const) {
    expect(protection[name]).toEqual({ companyEvents: count, share: count / 10, ci95: wilson(count, 10) })
  }
  expect(protection.blockedByProtectionCI95).toEqual(wilson(3, 10))
  expect(toRiskCsv(rows).split('\n')[0]).toContain('alreadyResolvedSkips')
})

it('ERROR beta-risk-zero-denominator seed=1 week=1: opportunities alone do not exercise protection; missing/unbalanced diagnostics stay unknown', () => {
  const empty = summarizeRisk([row({ hazardOpportunities: 1, earlyProtectedExpected: 0.7 })], 26, 1).n04
  expect(empty.status).toBe('UNMEASURED')
  expect(empty.protection).toMatchObject({ scheduledExposedCompanyEvents: 0, blockedByProtectionShare: null,
    blockedByProtectionCI95: null, earlyWindowExercised: false })
  for (const outcome of ['realized', 'earlyProtected', 'cooldown', 'activeIncident', 'noVendorApp', 'alreadyResolved'] as const) {
    expect(empty.protection[outcome]).toEqual({ companyEvents: 0, share: null, ci95: null })
  }
  for (const incomplete of [row({ scheduledHazards: 1, unrealizedHazards: 1 }), row({ scheduledHazards: 1, hazards: 1, cooldownSkips: 1 }),
    row({ cooldownSkips: undefined }), row({ hazardDiagnosticErrors: 1 })]) {
    const summary = summarizeRisk([incomplete], 26, 1).n04
    expect(summary.status).toBe('UNMEASURED')
    expect(summary.protection.diagnosticsComplete).toBe(false)
    expect(summary.protection.realized.share).toBeNull()
    expect(summary.protection.realized.ci95).toBeNull()
  }
  expect(summarizeRisk([row({ earlyViolations: 1 })], 26, 1).n04.status).toBe('FAIL')
  expect(summarizeRisk([row({ cooldownViolations: 1 })], 26, 1).n04.status).toBe('FAIL')
})

it('ERROR beta-risk-acceptance seed=1 week=26: incomplete diagnostics and unexercised early protection cannot pass even with forced gate-sized data', () => {
  // Forced rows test gate plumbing only; current contracts cannot produce the W1 schedule below.
  const rows = Array.from({ length: 2000 }, (_, index) => Array.from({ length: 26 }, (_, week) => row({ seed: index + 1, week: week + 1,
    ...(week === 0 ? { hazardOpportunities: 1, declaredHazards: 1, scheduledHazards: 1, earlyProtectionSkips: 1, unrealizedHazards: 1 } : {}),
    ...(week === 4 ? { hazardOpportunities: 1, declaredHazards: 1, scheduledHazards: 1, hazards: 1 } : {}),
    ...(week === 8 ? { majorEvents: 1, majorGaps: '4' } : {}),
  }))).flat()
  expect(summarizeRisk(rows, 26).n04.status).toBe('PASS')
  rows[0].hazardDiagnosticErrors = 1
  expect(summarizeRisk(rows, 26).n04.status).toBe('UNMEASURED')
  rows[0].hazardDiagnosticErrors = 0
  for (const selected of rows.filter(row => row.week === 1)) {
    selected.declaredHazards = 0; selected.scheduledHazards = 0; selected.earlyProtectionSkips = 0; selected.unrealizedHazards = 0
  }
  expect(summarizeRisk(rows, 26).n04).toMatchObject({ status: 'UNMEASURED', protection: { diagnosticsComplete: true, earlyWindowExercised: false } })
}, 30_000)

it('ERROR beta-risk-forced-diagnostics seed=17 week=8: counts skip codes and checks authoritative cooldown deltas including same-round reservations', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const resolve = core.resolveWeek
  vi.spyOn(core, 'resolveWeek').mockImplementation((...args) => {
    const result = resolve(...args), [state] = args
    if (state.round !== 8) return result
    const companyId = 'player'
    const forced: NonNullable<typeof result.hazardSkips> = [
      ...[9, 8, 5, 4, undefined].map((lastMajorIncidentRound, index) => ({ eventId: `forced-cooldown-${index}`, companyId,
        code: 'COOLDOWN' as const, ...(lastMajorIncidentRound === undefined ? {} : { lastMajorIncidentRound }) })),
      ...(['ALREADY_RESOLVED', 'ACTIVE_INCIDENT', 'NO_VENDOR_APP', 'EARLY_PROTECTION'] as const)
        .map(code => ({ eventId: `forced-${code}`, companyId, code })),
    ]
    // Inject after the real resolve: diagnostic plumbing only, not valid engine outcomes or protection evidence.
    state.riskState!.hazardSchedule.push(...forced.map(skip => ({ id: skip.eventId, hazardId: 'datacenter_outage' as const,
      scope: { kind: 'COMPANY' as const, companyId }, startsDay: 49, durationDays: 1 })))
    const priorIncident = { id: 'forced-prior', source: { kind: 'HAZARD' as const, hazardId: 'datacenter_outage' as const, eventId: 'forced-ALREADY_RESOLVED' },
      scope: { kind: 'COMPANY' as const, companyId }, startedDay: 49, endsDayExclusive: 50,
      affectedWeeklyVolumePacks: 0, lostVolumePacks: 0, lostStockPacks: 0, exposedStockCostVnd: 0, lostStockCostVnd: 0, recoveryFeeVnd: 0, directLossCapVnd: 0 }
    for (const risk of [state.riskState!, result.state.riskState!]) {
      const incidents = risk.companies.find(row => row.companyId === companyId)!.incidents
      if (!incidents.some(row => row.id === priorIncident.id)) incidents.push(priorIncident)
    }
    return { ...result, hazardSkips: [...(result.hazardSkips ?? []), ...forced] }
  })
  const result = runRiskExperiment({ seedFrom: 17 }, base, metadata, { testWeeks: 8 })
  const selected = result.rows.find(row => row.week === 8 && row.companyId === 'player')!
  expect(selected).toMatchObject({ hazards: 0, scheduledHazards: 9, unrealizedHazards: 9,
    cooldownSkips: 5, cooldownViolations: 3, alreadyResolvedSkips: 1, activeIncidentSkips: 1,
    noVendorAppSkips: 1, earlyProtectionSkips: 1, hazardDiagnosticErrors: 1 })
  expect(result.summary.n04).toMatchObject({ status: 'FAIL', protection: { earlyWindowExercised: false, diagnosticsComplete: false, cooldownViolations: 3 } })
}, 120_000)

it('ERROR beta-risk-missing-diagnostics seed=17 week=1: a missing required diagnostic array is not treated as proof of no skips', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const resolve = core.resolveWeek
  vi.spyOn(core, 'resolveWeek').mockImplementation((...args) => {
    const result = resolve(...args)
    Reflect.deleteProperty(result, 'hazardSkips')
    return result
  })
  const result = runRiskExperiment({ seedFrom: 17 }, base, metadata, { testWeeks: 1 })
  expect(result.rows.every(row => row.hazardDiagnosticErrors === 1)).toBe(true)
  expect(result.summary.n04).toMatchObject({ status: 'UNMEASURED', protection: { diagnosticsComplete: false, diagnosticErrors: 4 } })
}, 120_000)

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
