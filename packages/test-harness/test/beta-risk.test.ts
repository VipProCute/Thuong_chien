import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import * as core from '@tc/sim-core'
import type { Content, ValidatedCommand } from '@tc/contracts'
import { legalTargets } from '../../sim-core/src/risk/intelligence.ts'
import { riskOpening } from '../../sim-core/src/validate.ts'
import { matchConfig } from '../src/match.ts'
import { createExperiment, riskContent, runRiskExperiment, seedInterval, summarizeRisk, targetExpectations, toRiskCsv, wilson, type RiskRow } from '../src/experiments/beta-risk.ts'

const base = loadContent('an-phu-beta')
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-05T00:00:00.000Z' }
afterEach(() => vi.restoreAllMocks())

it('ERROR beta-risk-options seed=4294967295 week=0: validates duration, seats and disjoint-shard seed bounds', () => {
  expect(createExperiment()).toEqual({ seeds: 1, seedFrom: 1, weeks: 26, seats: 4, cards: 'on', cardFeeX: 1, securityCostBps: 10000 })
  expect(createExperiment({ seeds: 2, seedFrom: 22, weeks: 52, seats: 8, cards: 'off' })).toEqual({ seeds: 2, seedFrom: 22, weeks: 52, seats: 8, cards: 'off', cardFeeX: 1, securityCostBps: 10000 })
  for (const input of [{ seeds: 0 }, { seeds: 10001 }, { seedFrom: -1 }, { seeds: 2, seedFrom: 0xffffffff }, { weeks: 12 }, { seats: 5 }, { cards: 'invalid' }]) {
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

it('ERROR beta-risk-real seed=17 week=5: real Beta setup/risks, replay, schedules and histories, without mutating content', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const saved = structuredClone(base), resolve = vi.spyOn(core, 'resolveWeek')
  // Isolate hazard/replay accounting from the expensive production NPC planner.
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
  const first = runRiskExperiment({ seedFrom: 17, seats: 4, cards: 'off' }, base, metadata, { testWeeks: 5 })
  const second = runRiskExperiment({ seedFrom: 17, seats: 4, cards: 'off' }, base, metadata, { testWeeks: 5 })
  expect(first.rows).toEqual(second.rows)
  expect(first.summary).toEqual(second.summary)
  expect(first.rows).toHaveLength(4 * 5)
  expect(resolve.mock.calls.every(([state, , config]) => state.companies.length === 4 && config.weeks === 26
    && config.marketModel === 'logit-v3' && config.npcModel === 'utility-v3'
    && state.companies.every(company => company.regionId === 'industrial' && company.categoryId === 'C07'))).toBe(true)
  expect(resolve.mock.calls[0][0].riskState!.settings).toEqual({ disruptionEnabled: false, cyberEnabled: true, hazardsEnabled: true, peace: false })
  expect(first.rows.filter(row => row.week <= 3).every(row => !row.hazards && !row.majorEvents)).toBe(true)
  const end = resolve.mock.results[4].value.state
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
  expect(first.summary.a05).toMatchObject({ status: 'UNMEASURED', expectationsComplete: true })
  expect(first.summary.a05.targets).toBe(first.summary.a05.submissions)
  expect(first.summary.a05.expectedTargets).toBeCloseTo(first.summary.a05.submissions)
  expect(first.summary.n04.status).toBe('UNMEASURED')
  expect(first.summary.a05.perSeat.every(row => row.targetFrequencyCI95 === null)).toBe(first.summary.a05.submissions === 0)
  expect(first.summary.n04.majorSpacing.violations).toBe(0)
  expect(first.summary.companyWeeks).toBe(4 * 5)
  expect(first.summary.summaryArm).toBe('off')
  expect(first.summary.cards.profileShift).toMatchObject({ status: 'UNMEASURED', paired: false, finalRanksAvailable: false })
  expect(first.summary.cards.perMatch.find(row => row.arm === 'off')!.npcCards).toBe(0)
  expect(first.manifest).toMatchObject({ setup: 'same-sector', playerSeat: { regionId: 'industrial', categoryId: 'C07' },
    weeks: 26, weeksExecuted: 5, threads: 1, seeds: [17], arms: ['off'], effectiveConfig: { weeks: 26, npcModel: 'utility-v3' } })
  expect(first.manifest.measurement.setup).toContain('not general NPC strength')
  expect(first.manifest.contentSha256).toMatch(/^[a-f0-9]{64}$/)
  expect(base).toEqual(saved)
  const full = riskContent(base)
  expect(full.riskSetup!.scheduleRules).toEqual(base.riskSetup!.scheduleRules)
  expect(full.events).toEqual([])
  expect(() => riskContent({ ...base, riskSetup: undefined })).toThrow('required')
}, 120_000)

it('ERROR beta-risk-eight-seats seed=22 week=1: all seven NPC profiles use the same 52-week setup', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
  const result = runRiskExperiment({ seedFrom: 22, seats: 8, weeks: 52 }, base, metadata, { testWeeks: 1 })
  expect(result.rows).toHaveLength(16)
  expect(result.rows.every(row => row.regionId === 'industrial' && row.categoryId === 'C07')).toBe(true)
  expect(result.rows.every(row => row.overlappingNpcs === (row.profile === 'PLAYER' ? 7 : 6))).toBe(true)
  expect(new Set(result.rows.map(row => row.profile)).size).toBe(8)
  expect(result.manifest.effectiveConfig.weeks).toBe(52)
  expect(result.summary.n04.majorSpacing.minGap).toBeNull()
  const csv = toRiskCsv([{ ...result.rows[0], companyId: 'quoted,"seat' }])
  expect(csv).toContain('"quoted,""seat"')
  expect(toRiskCsv(result.rows).trimEnd().split('\n')).toHaveLength(17)
  expect(toRiskCsv(result.rows).split('\n')[0]).toContain('arm,seed')
  expect(new Set(result.rows.map(row => row.arm))).toEqual(new Set(['on', 'off']))
}, 120_000)

const row = (overrides: Partial<RiskRow> = {}): RiskRow => ({ arm: 'on', seed: 1, week: 1, companyId: 'player', profile: 'PLAYER', regionId: 'industrial', categoryId: 'C07',
  publicRank: 1, overlappingNpcs: 1, npcAttackWeeks: 0, targets: 0, succeeded: 0, failed: 0, refunded: 0,
  expectedTargets: 0, npcCardsSubmitted: 0, informativeTrials: 0, informativeHumanNpcTrials: 0, finalRank: '',
  hazardOpportunities: 0, declaredHazards: 0, scheduledHazards: 0, hazards: 0, earlyProtectedExpected: 0,
  earlyProtectionSkips: 0, alreadyResolvedSkips: 0, cooldownSkips: 0, activeIncidentSkips: 0, noVendorAppSkips: 0,
  hazardDiagnosticErrors: 0, cooldownViolations: 0,
  unrealizedHazards: 0, earlyViolations: 0, majorEvents: 0, majorGaps: '', spacingViolations: 0, stateHash: 'test', ...overrides })

it('ERROR beta-risk-summary seed=1 week=26: distinguishes shared schedules, actual company events, refunds and spacing failures', () => {
  const rows = [1, 2].flatMap(seed => ['player', 'cost_leader'].flatMap(companyId => Array.from({ length: 26 }, (_, index) => row({ seed, companyId,
    profile: companyId === 'player' ? 'PLAYER' : 'COST_LEADER', week: index + 1,
    ...(index === 4 ? { hazardOpportunities: 1, declaredHazards: 0.7, scheduledHazards: 1, hazards: companyId === 'player' ? 1 : 0, unrealizedHazards: companyId === 'player' ? 0 : 1, noVendorAppSkips: companyId === 'player' ? 0 : 1 } : {}),
    ...(index === 7 ? { targets: 1, refunded: 1, npcCardsSubmitted: companyId === 'player' ? 0 : 2 } : {}),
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
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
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
  const result = runRiskExperiment({ seedFrom: 17, cards: 'off' }, base, metadata, { testWeeks: 8 })
  const selected = result.rows.find(row => row.week === 8 && row.companyId === 'player')!
  expect(selected).toMatchObject({ hazards: 0, scheduledHazards: 9, unrealizedHazards: 9,
    cooldownSkips: 5, cooldownViolations: 3, alreadyResolvedSkips: 1, activeIncidentSkips: 1,
    noVendorAppSkips: 1, earlyProtectionSkips: 1, hazardDiagnosticErrors: 1 })
  expect(result.summary.n04).toMatchObject({ status: 'FAIL', protection: { earlyWindowExercised: false, diagnosticsComplete: false, cooldownViolations: 3 } })
}, 120_000)

it('ERROR beta-risk-missing-diagnostics seed=17 week=1: a missing required diagnostic array is not treated as proof of no skips', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
  const resolve = core.resolveWeek
  vi.spyOn(core, 'resolveWeek').mockImplementation((...args) => {
    const result = resolve(...args)
    Reflect.deleteProperty(result, 'hazardSkips')
    return result
  })
  const result = runRiskExperiment({ seedFrom: 17, cards: 'off' }, base, metadata, { testWeeks: 1 })
  expect(result.rows.every(row => row.hazardDiagnosticErrors === 1)).toBe(true)
  expect(result.summary.n04).toMatchObject({ status: 'UNMEASURED', protection: { diagnosticsComplete: false, diagnosticErrors: 4 } })
}, 120_000)

it('ERROR beta-risk-failure seed=5 week=1: aborts a crashed match with its seed/week instead of returning partial acceptance', () => {
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
  vi.spyOn(core, 'resolveWeek').mockImplementation(() => { throw new Error('injected resolve failure') })
  expect(() => runRiskExperiment({ seedFrom: 5 }, base, metadata, { testWeeks: 1 }))
    .toThrow('ERROR beta-risk seed=5 week=1: injected resolve failure')
})

const tuning: NonNullable<Content['npcCardTuning']> = {
  costThresholdBps: { COST_LEADER: 1, COVERAGE_BUILDER: 1, DIGITAL_OPTIMIZER: 1, SERVICE_CHAMPION: 1,
    BRAND_BUILDER: null, LEAN_OPERATOR: null, BALANCED: 1 },
  defenseDamageBps: { thin: 10000, medium: 7000, thick: 4000 },
  defenseBandThresholds: { mediumMinScore: 2, thickMinScore: 5 }, cashBufferWeeks: 2, tieBreak: 'seeded',
}
function targetingFixture() {
  const content = riskContent({ ...base, npcCardTuning: tuning })
  const config = matchConfig(17, content, 'logit-v3', 'utility-v3', 'off', 'neutral', 'integer', 'v2', 26)
  const players = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const },
    { id: 'attacker', name: 'Attacker', profile: 'COST_LEADER' as const },
    { id: 'rival', name: 'Rival', profile: 'LEAN_OPERATOR' as const },
    { id: 'other', name: 'Other', profile: 'BRAND_BUILDER' as const }]
  const initial = core.createInitialState(config, content, players)
  const state = core.startMatch(initial, players.map(player => ({ companyId: player.id, regionId: 'industrial', categoryId: 'C07' })), content, 30_000)
  state.round = 8
  state.techState!.companies.forEach(row => { row.products = []; row.shop.week = 8 })
  state.publicSignals = state.companies.map(company => ({ companyId: company.id, name: company.name, regionId: company.regionId,
    categoryId: company.categoryId, observedPrices: [], marketShareBps: 2500, activeOutletCount: 0 }))
  const commands: ValidatedCommand[] = [{ companyId: 'attacker', command: { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'player' } }]
  return { state, config, content, commands }
}

it('ERROR beta-risk-conditional-identical seed=17 week=8: all-identical legal strata split equally without human/profile/id preference', () => {
  const { state, config, content, commands } = targetingFixture(), saved = structuredClone(state)
  const expected = targetExpectations(state, config, content, commands)
  expect(state).toEqual(saved)
  expect(expected.get('attacker')).toEqual({ npcCardsSubmitted: 1, expectedTargets: 0, informativeTrials: 1, informativeHumanNpcTrials: 1 })
  for (const id of ['player', 'rival', 'other']) expect(expected.get(id)!.expectedTargets).toBeCloseTo(1 / 3)
  const moved = [{ ...commands[0], command: { ...commands[0].command, targetCompanyId: 'other' } }] as ValidatedCommand[]
  expect(targetExpectations(state, config, content, moved)).toEqual(expected)
  state.companies.find(row => row.id === 'player')!.profile = 'BALANCED'
  state.companies.find(row => row.id === 'other')!.profile = 'PLAYER'
  expect(targetExpectations(state, config, content, commands)).toEqual(expected)
  state.companies.forEach((company, index) => { company.cash += index * 1000 })
  expect([...targetExpectations(state, config, content, commands)].map(([id, row]) => [id, row.expectedTargets]))
    .toEqual([...expected].map(([id, row]) => [id, row.expectedTargets]))
  expect(saved.riskState!.companies.every(row => row.counterWindow.resolveRound === 1)).toBe(true)
})

it('ERROR beta-risk-conditional-strata seed=17 week=8: public share ties, exact overlap and actual opening defense bands control alternatives', () => {
  const { state, config, content, commands } = targetingFixture()
  // Private sell-out/equity cannot replace the authoritative public share ranks.
  state.companyHistory = { rival: [{ round: 7, priceIndexBps: 10000, packsSold: 1, revenueVnd: 999999, stockoutDays: 0 }] }
  state.publicSignals.find(row => row.companyId === 'other')!.marketShareBps = 3000
  let expected = targetExpectations(state, config, content, commands)
  expect(expected.get('player')!.expectedTargets).toBe(0.5)
  expect(expected.get('rival')!.expectedTargets).toBe(0.5)
  expect(expected.get('other')!.expectedTargets).toBe(0)
  state.publicSignals.find(row => row.companyId === 'other')!.marketShareBps = 2500
  state.companies.find(row => row.id === 'other')!.categoryId = 'C08'
  expect(targetExpectations(state, config, content, commands)).toEqual(expected)
  state.companies.find(row => row.id === 'other')!.categoryId = 'C07'
  const product = content.tech!.products.find(row => row.enabled && row.familyId === 'edr')!
  state.techState!.companies.find(row => row.companyId === 'other')!.products.push({ productId: product.id,
    familyId: product.familyId, vendorId: product.vendorId, stars: 2, purchasePaymentsVnd: [1, 1], equipped: true,
    lastUpkeepWeek: 7, suspendedFromWeek: null, arrears: [] })
  expect(targetExpectations(state, config, content, commands)).toEqual(expected)
  state.companies.find(row => row.id === 'rival')!.regionId = content.regions.find(row => row.id !== 'industrial')!.id
  expected = targetExpectations(state, config, content, commands)
  expect(expected.get('player')!.expectedTargets).toBe(1)
  expect(expected.get('attacker')!.informativeTrials).toBe(0)
  expect(expected.get('attacker')!.informativeHumanNpcTrials).toBe(0)
})

it('ERROR beta-risk-illegal seed=17 week=8: authoritative shields, cooldown, card exposure and unlock fail with seed/week', () => {
  for (const kind of ['shield', 'cooldown', 'exposure', 'unlock'] as const) {
    const { state, config, content, commands } = targetingFixture()
    if (kind === 'shield') state.riskState!.companies.find(row => row.companyId === 'player')!.shieldThroughRound = 8
    if (kind === 'cooldown') {
      state.round = 9
      state.riskState!.companies.find(row => row.companyId === 'attacker')!.lastCardRound = 8
    }
    if (kind === 'exposure') commands[0].command = { type: 'PLAY_DISRUPTION_CARD', cardId: 'web_break', targetCompanyId: 'player' }
    if (kind === 'unlock') state.round = 7
    expect(() => targetExpectations(state, config, content, commands)).toThrow(`ERROR beta-risk-illegal-target seed=17 week=${state.round}`)
  }
})

it('ERROR beta-risk-card-counts seed=17 week=8: real submitted cards bind expectations before resolve and include excess refunds', () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(core, 'roundCommands').mockImplementation((state, config, content) => {
    if (state.round !== 8 || !state.riskState!.settings.disruptionEnabled) return []
    const context = riskOpening(state, config, content)
    const attackers = state.companies.filter(row => row.profile !== 'PLAYER')
    const target = state.companies.find(target => attackers.filter(attacker =>
      legalTargets(context, attacker.id, 'malware', tuning.defenseBandThresholds).targets.some(row => row.companyId === target.id)).length >= 2)!
    const legal = attackers.filter(attacker => legalTargets(context, attacker.id, 'malware', tuning.defenseBandThresholds)
      .targets.some(row => row.companyId === target.id)).slice(0, 2)
    expect(legal).toHaveLength(2)
    return legal.map(attacker => ({ companyId: attacker.id,
      command: { type: 'PLAY_DISRUPTION_CARD' as const, cardId: 'malware' as const, targetCompanyId: target.id } }))
  })
  const result = runRiskExperiment({ seedFrom: 17 }, { ...base, npcCardTuning: tuning }, metadata, { testWeeks: 8 })
  expect(result.summary.a05).toMatchObject({ targets: 2, submissions: 2, expectedTargets: 2, expectationsComplete: true, status: 'UNMEASURED' })
  const on = result.summary.cards.perMatch.find(row => row.arm === 'on')!
  expect(on).toMatchObject({ npcCards: 2, refunded: 1 })
  expect(on.succeeded + on.failed).toBe(1)
  expect(result.summary.cards.perMatch.find(row => row.arm === 'off')).toMatchObject({ npcCards: 0, refunded: 0 })
}, 120_000)

it('ERROR beta-risk-paired-summary seed=1 week=26: arm groups preserve on hazards and canonical wins, shift, missing profiles and low-sample limits', () => {
  const rows = (['off', 'on'] as const).flatMap(arm => [1, 2].flatMap(seed => ['player', 'cost_leader'].flatMap(companyId =>
    Array.from({ length: 26 }, (_, index) => row({ arm, seed, companyId, profile: companyId === 'player' ? 'PLAYER' : 'COST_LEADER', week: index + 1,
      ...(index === 25 ? { finalRank: companyId === (arm === 'off' || seed === 1 ? 'player' : 'cost_leader') ? 1 : 2 } : {}),
      ...(index === 4 && arm === 'off' ? { scheduledHazards: 1, hazards: 1 } : {}),
      ...(index === 7 && arm === 'on' ? { targets: companyId === 'player' ? 1 : 0, failed: companyId === 'player' ? 1 : 0,
        expectedTargets: 0.5, npcCardsSubmitted: companyId === 'player' ? 0 : 1,
        informativeTrials: companyId === 'player' ? 0 : 1, informativeHumanNpcTrials: companyId === 'player' ? 0 : 1 } : {}),
    })))))
  const summary = summarizeRisk(rows, 26)
  expect(summary.n04.all.incidents).toBe(0)
  expect(summary.companyWeeks).toBe(2 * 2 * 26)
  expect(summary.a05).toMatchObject({ status: 'UNMEASURED', targets: 2, humanObserved: 2, humanExpected: 1,
    adjustedHumanVsNpcRatio: 2, informativeHumanNpcTrials: 2 })
  expect(summary.a05.human).toEqual({ targets: 2, expectedTargets: 1, targetFrequency: 1, expectedFrequency: 0.5, targetFrequencyCI95: wilson(2, 2) })
  expect(summary.a05.npc).toEqual({ targets: 0, expectedTargets: 1, targetFrequency: 0, expectedFrequency: 0.5, targetFrequencyCI95: wilson(0, 2) })
  expect(summary.a05.perSeat.every(row => row.expectedFrequency === 0.5)).toBe(true)
  expect(summary.a05.adjustedRatioCI95).toEqual(wilson(2, 2)!.map(value => value * 2))
  expect(summary.a05.adjustedRatioSeedCI95).toEqual([2, 2])
  const shift = summary.cards.profileShift
  expect(shift).toMatchObject({ status: 'UNMEASURED', paired: true, pairedSeeds: 2, finalRanksAvailable: true })
  expect(shift.perProfile.find(row => row.profile === 'PLAYER')).toMatchObject({ off: { wins: 2, appearances: 2, winShare: 1 },
    on: { wins: 1, appearances: 2, winShare: 0.5 }, shiftPp: -50, within10Pp: false, status: 'UNMEASURED' })
  expect(shift.perProfile.find(row => row.profile === 'COST_LEADER')).toMatchObject({ shiftPp: 50, within10Pp: false })
  expect(shift.perProfile.find(row => row.profile === 'SERVICE_CHAMPION')).toMatchObject({ off: { appearances: 0, winShare: null },
    on: { appearances: 0, winShare: null }, shiftPp: null, status: 'UNMEASURED' })
  expect(summarizeRisk(rows.filter(row => row.arm === 'off'), 26).cards.profileShift).toMatchObject({ status: 'UNMEASURED', paired: false, pairedSeeds: 0 })
  const partial = rows.filter(row => row.week === 1)
  expect(summarizeRisk(partial, 26, 1).cards.profileShift).toMatchObject({ status: 'UNMEASURED', finalRanksAvailable: false })
  const missing = rows.filter(row => !(row.arm === 'off' && row.seed === 2 && row.week === 26 && row.companyId === 'player'))
  expect(() => summarizeRisk(missing, 26)).toThrow('ERROR beta-risk-incomplete seed=2 week=26 arm=off')
})

it('ERROR beta-risk-singleton seed=1 week=26: gate-sized singleton strata cannot mark A05 PASS', () => {
  const rows = Array.from({ length: 2000 }, (_, index) => Array.from({ length: 26 }, (_, week) => row({ seed: index + 1, week: week + 1,
    ...(week === 7 ? { targets: 1, succeeded: 1, npcCardsSubmitted: 1, expectedTargets: 1 } : {}),
  }))).flat()
  expect(summarizeRisk(rows, 26).a05).toMatchObject({ status: 'UNMEASURED', adjustedHumanVsNpcRatio: 1, informativeTrials: 0, informativeHumanNpcTrials: 0 })
}, 30_000)

it('ERROR beta-risk-cli seed=1 week=0: registered dispatch rejects unsupported seat counts rather than using the legacy runner', () => {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url)), 'beta-risk', '--seats', '5'],
    { encoding: 'utf8', timeout: 30_000 })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('ERROR experiment:')
  expect(result.stderr).not.toContain('require a registered Beta experiment')
})
