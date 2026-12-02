import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import { type MatchState, type WeeklyReport } from '@tc/contracts'
import * as core from '@tc/sim-core'
import { checkInvariants } from '../src/invariants.ts'
import { BETA_PRESET, matchConfig, playerCommands, type MatchResult } from '../src/match.ts'
import { servicePlayer } from '../src/service-player.ts'
import { createExperiment } from '../src/experiments/beta-balance.ts'
import { eligibleSeats, experimentContent, playerPolicy, priceCoverArms, profiles, runBetaExperiment } from '../src/experiments/beta-common.ts'

// vi.spyOn mocks of @tc/sim-core do not reach worker threads; Modal sets TC_THREADS for the whole suite.
beforeEach(() => { vi.stubEnv('TC_THREADS', '1') })
afterEach(() => { vi.unstubAllEnvs() })

const base = loadContent('an-phu-beta'), content = experimentContent(base)
const seed = 1
const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', 'neutral', 'integer', 'v2', 52)
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-02T00:00:00.000Z' }
function initial(): MatchState {
  const state = core.createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
    ...profiles.map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
  return core.startMatch(state, core.setupPicks(state, config, content, { regionId: 'industrial', categoryId: 'C01' }), content, 30_000)
}

afterEach(() => vi.restoreAllMocks())

describe('T260a Beta integration', () => {
  it('ERROR service-beta-options seed=1 week=0: defaults to unchanged baseline and validates the opt-in player', () => {
    expect(createExperiment().arms).toEqual(priceCoverArms())
    expect(createExperiment({ player: 'baseline' })).toEqual(createExperiment())
    expect(createExperiment({ player: 'service' }).arms).toEqual(priceCoverArms().map(arm => ({ ...arm, player: 'service' })))
    expect(() => createExperiment({ player: 'unknown' as 'service' })).toThrow()
  })

  it('ERROR service-beta-dispatch seed=1 week=2: arm policy selects service without changing baseline commands', () => {
    const state = initial()
    state.round = 2
    state.inventoryLots = []
    state.purchaseOrders = []
    const previous: WeeklyReport = { matchId: state.matchId, companyId: 'player', round: 1,
      kpi: { cash: state.companies[0].cash, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [],
      revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
    const arm = priceCoverArms()[4]
    expect(playerPolicy(arm, state, content, config, previous)).toEqual(playerCommands(state, content, previous, arm.coverDays))
    const service = playerPolicy({ ...arm, player: 'service' }, state, content, config, previous)
    expect(service).toEqual(servicePlayer(state, content, previous, arm.coverDays))
    expect(service.length).toBeGreaterThan(0)
    expect(core.validateCommands(state, 'player', service, content, config).rejected).toEqual([])
  })

  it('ERROR service-beta-seats seed=1 week=0: real strict setup accepts every eligible seat through the experiment runner', () => {
    const experiment = createExperiment({ seeds: 1, seats: 1 })
    vi.spyOn(core, 'roundCommands').mockReturnValue([])
    // Stop at the first resolver call: exercise real setup for every seat, never run a full experiment.
    const resolve = vi.spyOn(core, 'resolveWeek').mockImplementation(() => { throw new Error('setup-accepted') })
    const seats = eligibleSeats(base)
    expect(seats.length).toBeGreaterThan(0)
    for (const seat of seats) {
      expect(() => runBetaExperiment({ ...experiment, seats: [seat], arms: [experiment.arms[0]] }, base, metadata),
        `ERROR service-beta-seat-${seat.id} seed=1 week=0`).toThrow('setup-accepted')
    }
    expect(resolve).toHaveBeenCalledTimes(seats.length)
  }, 120_000)

  it.each(['baseline', 'service'] as const)('ERROR service-beta-manifest-%s seed=1 week=1..52: records effective player with a stubbed resolver', player => {
    const experiment = createExperiment({ player, seeds: 1, seats: 1 })
    experiment.arms = [experiment.arms[4]]
    vi.spyOn(core, 'roundCommands').mockReturnValue([])
    vi.spyOn(core, 'resolveWeek').mockImplementation(state => ({ state, ledger: [], stateHash: 'stubbed',
      report: { matchId: state.matchId, companyId: 'player', round: state.round,
        kpi: { cash: state.companies[0].cash, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [],
        revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] } }))
    const { manifest } = runBetaExperiment(experiment, base, metadata)
    expect(manifest.playerPolicies).toEqual({ [experiment.arms[0].id]: player })
    expect(manifest.measurement.servicePlayer).toContain('no own lost-pack count')
    expect(() => runBetaExperiment({ ...experiment, arms: [{ ...experiment.arms[0], player: 'unknown' as 'service' }] }, base, metadata)).toThrow()
  })

  it('ERROR service-beta-smoke seed=1 week=1..2: all eight companies pass every weekly invariant and deterministic replay', () => {
    const arm = createExperiment({ player: 'service', seeds: 1, seats: 1 }).arms.find(arm => arm.id === 'p100-c14')!
    function runFourWeeks(): MatchResult {
      let state = initial()
      const result: MatchResult = { seed, weeks: 52, content, model: BETA_PRESET.model, npc: BETA_PRESET.npc,
        stateRules: 'v2', capacityRule: 'neutral', priceMath: 'integer', events: 'off',
        states: [state], reports: [], ledger: [], stateHashes: [], commands: [], rerun: runFourWeeks }
      for (let week = 1; week <= 2; week++) {
        state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
        const commands = playerPolicy(arm, state, content, config, result.reports.at(-1))
        expect(core.validateCommands(state, 'player', commands, content, config).rejected,
          `ERROR service-beta-command seed=1 week=${week}`).toEqual([])
        const validated = core.roundCommands(state, config, content, commands)
        let resolved
        try { resolved = core.resolveWeek(state, validated, config, content) }
        catch (cause) { throw new Error(`ERROR service-beta-resolve seed=1 week=${week}`, { cause }) }
        result.commands.push(validated)
        result.reports.push(resolved.report)
        result.states.push(resolved.state)
        result.ledger.push(...resolved.ledger)
        result.stateHashes.push(resolved.stateHash)
        state = resolved.state
      }
      return result
    }
    const result = runFourWeeks()
    expect(result.reports).toHaveLength(2)
    expect(result.states.every(state => state.companies.length === 8)).toBe(true)
    expect(checkInvariants(result), 'ERROR service-beta-invariants seed=1 week=1..2').toEqual([])
  }, 300_000)
})
