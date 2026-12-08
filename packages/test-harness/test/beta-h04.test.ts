import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import type { RankedCompany } from '@tc/contracts'
import * as core from '@tc/sim-core'
import { createExperiment as balanceExperiment } from '../src/experiments/beta-balance.ts'
import { createExperiment as strengthExperiment } from '../src/experiments/beta-npc-strength.ts'
import { playerPolicy, playerRuns, profiles, profileSeatSummary, runBetaExperiment, toBetaCsv, weeklyRows, type BetaRow } from '../src/experiments/beta-common.ts'
import { servicePlayer } from '../src/service-player.ts'
import { service2Player } from '../src/service2-player.ts'

const base = loadContent('an-phu-beta')
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-04T00:00:00.000Z' }

function rank(companyId: string, index: number): RankedCompany {
  return { companyId, rank: index + 1, insolvent: false, equityVnd: 100, technologyLiquidationVnd: 0,
    cumulativeProfitVnd: 0, lastFourWeekShareBps: 0, mandatoryOpex4WeeksVnd: 0, operatingCashFlow4WeeksVnd: 0,
    debtServiceDue4WeeksVnd: 0, cashCoverageBps: 0, debtServiceBps: 0,
    componentsBps: { equity: 100, profit: 100, marketShare: 100, resilience: 100 },
    weightedPartsBps: { equity: 45, profit: 30, marketShare: 15, resilience: 10 }, scoreBps: 100,
    tieBreakReason: index === 7 ? null : 'COMPANY_ID' }
}

function stubWeek() {
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
  return vi.spyOn(core, 'resolveWeek').mockImplementation(state => ({ state, ledger: state.companies.flatMap(company => [
    { companyId: company.id, txId: `revenue-${company.id}`, week: state.round, day: 1, cause: 'test',
      lines: [{ account: 'cash', debit: 200, credit: 0 }, { account: 'revenue', debit: 0, credit: 200 }] },
    { companyId: company.id, txId: `expense-${company.id}`, week: state.round, day: 1, cause: 'test',
      lines: [{ account: 'wages', debit: 50, credit: 0 }, { account: 'cash', debit: 0, credit: 50 }] },
  ]), stateHash: 'stub', report: { matchId: state.matchId, companyId: 'player', round: state.round,
    kpi: { cash: 100, profitLastWeek: 150, marketShareBps: 0 }, alerts: [], competitors: [], clusterSku: [],
    revenue: 200, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 50,
    finalResult: { round: state.round, rankings: state.companies.map((company, index) => rank(company.id, index)) } } }))
}

function savedYear(rows: BetaRow[]): BetaRow[] {
  return rows.flatMap(row => Array.from({ length: 52 }, (_, index) => ({ ...row, week: index + 1,
    finalRank: index === 51 ? row.finalRank : '' as const })))
}

beforeEach(() => {
  vi.stubEnv('TC_THREADS', '1')
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

describe('H04 frozen arms and profile-slot diagnostics', () => {
  it.each([balanceExperiment, strengthExperiment])('ERROR beta-frozen-options seed=1 week=1: filters before scheduling and rejects unknown/duplicate/empty arms', createExperiment => {
    const resolve = stubWeek()
    const experiment = createExperiment({ seeds: 1, seats: 1, arms: ['p110-c21', 'p100-c14'], player: 'service2' })
    expect(experiment.arms.map(arm => arm.id)).toEqual(['p110-c21', 'p100-c14'])
    expect(experiment.arms.every(arm => arm.player === 'service2')).toBe(true)
    const result = runBetaExperiment(experiment, base, metadata, { testWeeks: 1 })
    expect(resolve).toHaveBeenCalledTimes(2)
    expect(result.rows).toHaveLength(16)
    expect(result.manifest.playerPolicies).toEqual({ 'p110-c21': 'service2', 'p100-c14': 'service2' })
    for (const arms of [[], ['unknown'], ['p100-c14', 'unknown'], ['p100-c14', 'p100-c14'], ['']]) {
      expect(() => createExperiment({ arms })).toThrow()
    }
    expect(createExperiment().arms).toHaveLength(12)
    expect(() => createExperiment({ rotateProfiles: 'true' as never })).toThrow()
  })

  it('ERROR beta-profile-rotation seed=1,2 week=1: cycles seven labels over stable IDs/streams and preserves lonely-first setup', () => {
    const resolve = stubWeek(), setup = vi.spyOn(core, 'setupPicks'), initial = vi.spyOn(core, 'createInitialState')
    const experiment = strengthExperiment({ seeds: 2, seats: 2, arms: ['p100-c14'], player: 'service', npcModel: 'utility-v3', rotateProfiles: true })
    const result = runBetaExperiment(experiment, base, metadata, { testWeeks: 1 })
    expect(resolve).toHaveBeenCalledTimes(2 * 2 * 7)
    expect(result.rows).toHaveLength(2 * 2 * 7 * 8)
    expect(result.manifest).toMatchObject({ rotateProfiles: true, diagnostics: true })
    expect(result.manifest.measurement.profileSlots).toContain('per-company RNG')
    for (const seat of experiment.seats) for (const seed of experiment.seeds) {
      const rows = result.rows.filter(row => row.sampleSeat === seat.id && row.seed === seed)
      for (let slot = 1; slot <= 7; slot++) {
        const assigned = rows.filter(row => row.setupSlot === slot)
        expect(assigned).toHaveLength(7)
        expect(assigned.map(row => row.profile)).toEqual(profiles.map((_, shift) => profiles[(slot - 1 + shift) % 7]))
        expect(new Set(assigned.map(row => row.companyId))).toEqual(new Set([profiles[slot - 1].toLowerCase()]))
        expect(new Set(assigned.map(row => row.assignedSeat)).size).toBe(1)
      }
      expect(rows.filter(row => row.setupSlot === 1).every(row => row.assignedSeat === seat.id)).toBe(true)
      expect(rows.filter(row => row.profile === 'PLAYER').every(row => row.setupSlot === 0 && row.assignedSeat === seat.id)).toBe(true)
    }
    for (const [state, config] of setup.mock.calls) {
      expect(config.seed).toBe(result.rows.find(row => row.seed === config.seed)!.seed)
      expect(state.companies.map(company => company.id)).toEqual(['player', ...profiles.map(profile => profile.toLowerCase())])
      expect(config.npcModel).toBe('utility-v3')
    }
    expect(initial.mock.calls.every(([config]) => config.weeks === 52 && [1, 2].includes(config.seed))).toBe(true)
  })

  it('ERROR beta-default-bytes seed=1 week=1: omitted and false rotation retain historical rows, columns and manifest', () => {
    stubWeek()
    const old = strengthExperiment({ seeds: 1, seats: 1, player: 'service' })
    const explicit = strengthExperiment({ seeds: 1, seats: 1, player: 'service', rotateProfiles: false })
    const before = runBetaExperiment(old, base, metadata, { testWeeks: 1 })
    const after = runBetaExperiment(explicit, base, metadata, { testWeeks: 1 })
    expect(toBetaCsv(before.rows)).toBe(toBetaCsv(after.rows))
    expect({ ...before.manifest, elapsedMs: 0 }).toEqual({ ...after.manifest, elapsedMs: 0 })
    expect(before.rows.every(row => row.profileShift === undefined && row.scoreBps === undefined)).toBe(true)
    expect(toBetaCsv(before.rows).split('\n')[0]).not.toContain('setupSlot')
    expect(before.manifest).not.toHaveProperty('rotateProfiles')
    expect(before.manifest).not.toHaveProperty('diagnostics')
    expect(before.manifest.measurement).not.toHaveProperty('profileSlots')
    const frozen = runBetaExperiment(strengthExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], player: 'service' }), base, metadata, { testWeeks: 1 })
    const stripped = frozen.rows.map(({ profileShift, setupSlot, assignedSeat, chosenSeat, inSeatRank, bestSeatNpcScoreBps, seatScoreGapBps, scoreBps, equityScoreBps, profitScoreBps, marketShareScoreBps, resilienceScoreBps,
      tier, parProfitVnd, profitVsParBps, seatShareBps, evaVnd, v2ProfitScoreBps, v2SeatShareScoreBps, v2CapitalScoreBps, v2ResilienceScoreBps, ...row }) => row)
    expect(toBetaCsv(stripped)).toBe(toBetaCsv(before.rows.filter(row => row.arm === 'p100-c14')))
  })

  it('ERROR beta-rank-unavailable seed=1 week=1..52: content without scoring v2 runs and reports unavailable B-6 traces', () => {
    stubWeek()
    const { scoringV2: _scoringV2, scoringTargets: _scoringTargets, ...legacy } = base
    const experiment = strengthExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'] })
    const { rows } = runBetaExperiment(experiment, legacy, metadata)
    expect(rows).toHaveLength(52 * 8)
    expect(rows.every(row => row.rankTrace === undefined)).toBe(true)
    expect(toBetaCsv(rows).split('\n')[0]).not.toContain('rankTrace')
    expect(experiment.summary(rows)).toContain('B-6a FAIL (unavailable weekly rank traces); B-6b FAIL (unavailable weekly rank traces)')
  })

  it('ERROR beta-service2-wiring seed=1 week=1: service2 selects the new owner-only policy while service remains the control', () => {
    stubWeek()
    const round = vi.spyOn(core, 'roundCommands')
    const experiment = strengthExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], player: 'service2' })
    runBetaExperiment(experiment, base, metadata, { testWeeks: 1 })
    const [state, config, content, commands] = round.mock.calls[0]
    expect(commands).toEqual([{ type: 'SET_PRICE_INDEX', indexBps: 10000 }, ...service2Player(state, content, undefined, 14)])
    expect(playerPolicy({ ...experiment.arms[0], player: 'service' }, state, content, config)).toEqual([
      { type: 'SET_PRICE_INDEX', indexBps: 10000 }, ...servicePlayer(state, content, undefined, 14),
    ])
  })

  it.each([balanceExperiment, strengthExperiment])('ERROR beta-frozen-summary seed=1 week=52: accepts single arms without baseline, shows profile/seat financials and scores', createExperiment => {
    stubWeek()
    const experiment = createExperiment({ seeds: 1, seats: 1, arms: ['p110-c21'], rotateProfiles: true })
    const year = savedYear(runBetaExperiment(experiment, base, metadata, { testWeeks: 1 }).rows)
    const text = experiment.summary(year)
    expect(text).toContain('Frozen arms=p110-c21')
    expect(text).not.toContain('NaN')
    expect(text).toContain('Profile × assigned seat')
    expect(text).toContain(`p110-c21 | PLAYER | ${experiment.seats[0].id} | 7.0000 | 7 | 100.0000 | 45.0000 | 30.0000 | 15.0000 | 10.0000 | 10400.0000 | 7800.0000 |`)
    expect(playerRuns(year, ['p110-c21'])).toHaveLength(7)
    expect(() => experiment.summary(year.filter(row => row.profileShift !== 6))).toThrow(/beta-missing-pair/)
    expect(() => experiment.summary(year.filter(row => row.profile !== 'BALANCED'))).toThrow()
  })

  it('ERROR beta-v2-parts seed=1 week=52: exports v2 scores and summarizes tiers, with blanks for v1 or missing ranks', () => {
    expect(base.scoringV2).toBeDefined()
    const resolve = stubWeek()
    const experiment = strengthExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], rotateProfiles: true })
    const legacy = runBetaExperiment(experiment, base, metadata, { testWeeks: 1 }).rows
    const fields = ['tier', 'parProfitVnd', 'profitVsParBps', 'seatShareBps', 'evaVnd', 'v2ProfitScoreBps', 'v2SeatShareScoreBps', 'v2CapitalScoreBps', 'v2ResilienceScoreBps'] as const
    expect(legacy.every(row => fields.every(field => row[field] === ''))).toBe(true)
    const state = resolve.mock.calls[0][0], resolved = resolve.mock.results[0].value!
    const parts = { profitVsPar: 50, seatShare: 20, capital: 15, resilience: 15 }
    const rankings = resolved.report.finalResult!.rankings.map((row: RankedCompany) => ({ ...row, v2: {
      tier: 'S' as const, parProfitVnd: -10, profitVsParBps: 11000, seatShareBps: 10000, evaVnd: -5,
      componentsBps: parts, weightedPartsBps: parts,
    } }))
    const report = { ...resolved.report, finalResult: { round: 1, rankings } }
    const rows = weeklyRows(experiment.arms[0], experiment.seats[0], 1, state, { ...resolved, report }, 0)
    expect(toBetaCsv(rows).split('\n')[0]).toContain(`resilienceScoreBps,${fields.join(',')}`)
    for (const row of rows) {
      expect(row).toMatchObject({ tier: 'S', parProfitVnd: -10, profitVsParBps: 11000, seatShareBps: 10000, evaVnd: -5 })
      expect(Number(row.v2ProfitScoreBps) + Number(row.v2SeatShareScoreBps) + Number(row.v2CapitalScoreBps) + Number(row.v2ResilienceScoreBps)).toBe(row.scoreBps)
    }
    const interim = weeklyRows(experiment.arms[0], experiment.seats[0], 1, state, { ...resolved, report: { ...report, finalResult: undefined } }, 0)
    expect(interim.every(row => fields.every(field => row[field] === ''))).toBe(true)
    const year = savedYear(rows)
    const summary = profileSeatSummary(year).join('\n')
    expect(summary).toContain('score | v2 profit vs par | v2 seat share | v2 capital | v2 resilience | tiers')
    expect(summary).toContain('100.0000 | 50.0000 | 20.0000 | 15.0000 | 15.0000 | S1 A0 B0 C0 D0')
    const mixed = [...year, ...savedYear(legacy.filter(row => row.profileShift === 1))]
    expect(profileSeatSummary(mixed).join('\n')).toContain('(v1 parts)')
  })

  it('ERROR beta-profile-seat-ties seed=1 week=52: splits wins by match and keeps distinct seats separate', () => {
    stubWeek()
    const experiment = strengthExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], rotateProfiles: true, npcModel: 'utility-v3' })
    const year = savedYear(runBetaExperiment(experiment, base, metadata, { testWeeks: 1 }).rows)
    for (const row of year) if (row.week === 52 && row.setupSlot === 1) row.finalRank = 1
    const text = profileSeatSummary(year).join('\n')
    expect(text).toContain(`p100-c14 | PLAYER | ${experiment.seats[0].id} | 3.5000 | 7 |`)
    expect(text).toContain(`p100-c14 | COST_LEADER | ${experiment.seats[0].id} | 0.5000 | 1 |`)
    const noScores = year.map(row => ({ ...row, scoreBps: '' as const }))
    expect(profileSeatSummary(noScores).join('\n')).toContain(' | n/a | 45.0000 |')
    expect(() => profileSeatSummary(year.slice(1))).toThrow(/incomplete/)
    const strength = experiment.summary(year)
    expect(strength).toContain('Sensible matches=7')
    expect(strength).toContain('Sensible player win share=0.5000')
    expect(strength).toContain('COST_LEADER | 0.5000 | 7 |')
  })

  it('ERROR beta-frozen-holdout seed=1,10 week=52: rotated training selection stays frozen on held-out seeds', () => {
    stubWeek()
    const experiment = strengthExperiment({ seeds: 1, seats: 1, holdoutFrom: 10, arms: ['p100-c14', 'p110-c21'], rotateProfiles: true })
    const year = savedYear(runBetaExperiment(experiment, base, metadata, { testWeeks: 1 }).rows).map(row => ({ ...row,
      profitVnd: row.arm === (row.seed === 1 ? 'p110-c21' : 'p100-c14') ? 10 : 0 }))
    const text = experiment.summary(year)
    expect(text).toContain('training best frozen=p110-c21')
    expect(text).toContain('training matches=7; held-out matches=7')
    expect(text).toContain('Held-out best plan win share=1.0000')
  })

  it('ERROR beta-h04-cli seed=invalid week=0: validates flags, named arms and experiment applicability before scheduling', () => {
    const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
    for (const args of [
      ['beta-npc-strength', '--arms', 'no-such-arm'], ['beta-balance', '--arms', 'p100-c14,no-such-arm'],
      ['beta-npc-strength', '--arms', ''], ['beta-balance', '--arms', 'p100-c14,p100-c14'],
      ['beta-price-response', '--rotate-profiles'], ['beta-tech-value', '--arms', 'p100-c14'],
      ['price-response', '--rotate-profiles'],
    ]) {
      const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 30_000 })
      expect(result.error).toBeUndefined()
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('ERROR experiment:')
    }
    const parsed = spawnSync(process.execPath, [cli, 'beta-npc-strength', '--arms', 'p100-c14', '--rotate-profiles', '--player', 'service2', '--seats', '0'], { encoding: 'utf8', timeout: 30_000 })
    expect(parsed.status).toBe(1)
    expect(parsed.stderr).not.toContain('Unknown option')
    expect(parsed.stderr).not.toContain('Invalid option')
  })
})
