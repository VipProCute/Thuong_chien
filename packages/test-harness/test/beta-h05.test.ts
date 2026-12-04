import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadContent } from '@tc/content'
import type { Content, RankedCompany } from '@tc/contracts'
import * as core from '@tc/sim-core'
import { publicSeatContribution as v3Contribution } from '../../sim-core/src/npc/utility-v3-setup.ts'
import { seatAvailable } from '@tc/contracts'
import { createExperiment as strengthExperiment } from '../src/experiments/beta-npc-strength.ts'
import { createExperiment as balanceExperiment } from '../src/experiments/beta-balance.ts'
import { playerSeatSummary, runBetaExperiment, toBetaCsv, weeklyRows, type BetaRow } from '../src/experiments/beta-common.ts'
import { publicBestSeat } from '../src/experiments/beta-player-seat.ts'

const base = loadContent('an-phu-beta')
const metadata = { gitCommit: 'test', contractsVersion: 'test', startedAt: '2026-12-04T00:00:00.000Z' }

function ranking(companyId: string, rank: number, scoreBps: number): RankedCompany {
  return { companyId, rank, scoreBps, insolvent: false, equityVnd: 100, technologyLiquidationVnd: 0,
    cumulativeProfitVnd: 0, lastFourWeekShareBps: 0, mandatoryOpex4WeeksVnd: 0, operatingCashFlow4WeeksVnd: 0,
    debtServiceDue4WeeksVnd: 0, cashCoverageBps: 0, debtServiceBps: 0,
    componentsBps: { equity: 100, profit: 100, marketShare: 100, resilience: 100 },
    weightedPartsBps: { equity: 45, profit: 30, marketShare: 15, resilience: 10 }, tieBreakReason: null }
}

function stubWeek() {
  vi.spyOn(core, 'roundCommands').mockReturnValue([])
  return vi.spyOn(core, 'resolveWeek').mockImplementation(state => ({ state, ledger: [], stateHash: 'stub',
    report: { matchId: state.matchId, companyId: 'player', round: state.round,
      kpi: { cash: 100, profitLastWeek: 0, marketShareBps: 0 }, alerts: [], competitors: [], clusterSku: [],
      revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0,
      finalResult: { round: state.round, rankings: state.companies.map((company, index) =>
        ranking(company.id, [4, 2, 1, 3, 5, 6, 7, 8][index], [300, 500, 900, 400, 200, 100, 50, 0][index])) } } }))
}

function savedYear(rows: BetaRow[]): BetaRow[] {
  return rows.flatMap(row => Array.from({ length: 52 }, (_, index) => ({ ...row, week: index + 1,
    finalRank: index === 51 ? row.finalRank : '' as const })))
}

function tinyContent(): Content {
  return { ...base, startingOutletCount: 1, startingCashVnd: 1000, startingWarehouseCapacityUnits: 100,
    startingWorkforce: { sales: 0, warehouse: 0, admin: 0 }, logisticsPerPackVnd: 1,
    regions: ['b', 'a', 'closed'].map(id => ({ ...base.regions[0], id, open: id !== 'closed', households: 100, weeklyRentVnd: 10 })),
    categories: [{ ...base.categories[0], id: 'c', storage: 'ambient', publicProfile: undefined }],
    skus: [{ ...base.skus[0], id: 'sku', categoryId: 'c', wholesalePriceVnd: 10, pack: { label: 'pack', standardUnits: 1, capacityUnits: 1 } }],
    clusters: ['b', 'a', 'closed'].map(id => ({ ...base.clusters[0], id, regionId: id })),
    outlets: ['b', 'a', 'closed'].map(id => ({ ...base.outlets[0], id, clusterId: id, storage: 'ambient', storageCapabilities: undefined, shelfCapacityPacks: 100 })),
    suppliers: [{ ...base.suppliers[0], offers: [{ skuId: 'sku', unitCostVnd: 3, moq: 1, leadTimeDays: 1 }] }] }
}

beforeEach(() => { vi.stubEnv('TC_THREADS', '1'); vi.spyOn(console, 'log').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })

it('ERROR beta-public-score seed=none week=0: picks the top v3 public score across all Beta seats', () => {
  const scores = base.regions.filter(row => row.open).flatMap(region => base.categories.flatMap(category => {
    const score = v3Contribution(base, region.id, category.id)
    return score === null || !seatAvailable(base, region.id, category.id) ? [] : [{ id: `${region.id}-${category.id}`, score }]
  })).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  expect(publicBestSeat(base).id).toBe(scores[0].id)
})

it('ERROR beta-public-unavailable seed=none week=0: never scores the three unavailable seats, even if their proxy would win', () => {
  const excluded = new Set(['industrial-C14', 'suburban-C06', 'suburban-C14'])
  const score = vi.spyOn(core, 'publicSeatContribution').mockImplementation((_content, regionId, categoryId) =>
    excluded.has(`${regionId}-${categoryId}`) ? Number.MAX_SAFE_INTEGER : 1)
  const expected = base.regions.filter(region => region.open).flatMap(region => base.categories
    .map(category => `${region.id}-${category.id}`)).filter(id => !excluded.has(id))
  expect(publicBestSeat(base).id).toBe([...expected].sort()[0])
  expect(score.mock.calls.map(([, regionId, categoryId]) => `${regionId}-${categoryId}`)).toEqual(expected)
  expect(score).toHaveBeenCalledTimes(97)
})

it('ERROR beta-public-poison seed=none week=0: ties by seat id, excludes closed/ineligible seats and never reads hidden fields', () => {
  const content = tinyContent()
  expect(v3Contribution(content, 'a', 'c')).toBe(590)
  const hidden = new Set(['cohorts', 'market', 'onlineReach', 'events', 'eventRules', 'scenarioStarts', 'risk', 'riskSetup'])
  const poisoned = new Proxy(content, { get(target, key, receiver) {
    if (hidden.has(String(key))) throw new Error(`Hidden field read: ${String(key)}`)
    return Reflect.get(target, key, receiver)
  } })
  expect(publicBestSeat(poisoned)).toEqual({ id: 'a-c', regionId: 'a', categoryId: 'c' })
  content.regions.find(row => row.id === 'b')!.weeklyRentVnd = 0
  expect(publicBestSeat(poisoned).id).toBe('b-c')
  content.regions.find(row => row.id === 'closed')!.households = 1_000_000
  content.outlets.find(row => row.id === 'b')!.storage = 'frozen'
  expect(publicBestSeat(poisoned).id).toBe('a-c')
  content.startingOutletCount = 2
  expect(() => publicBestSeat(poisoned)).toThrow('No eligible public player seat')
  expect(v3Contribution(content, 'missing', 'c')).toBeNull()
  expect(v3Contribution({ ...content, skus: [] }, 'a', 'c')).toBeNull()
})

it.each([strengthExperiment, balanceExperiment])('ERROR beta-fixed-bytes seed=1 week=1: omitted and explicit fixed retain setup, CSV, manifest and summary', createExperiment => {
  stubWeek()
  const setup = vi.spyOn(core, 'setupPicks')
  const options = { seeds: 1, seats: 1, player: 'service' as const }
  const omitted = createExperiment(options), fixed = createExperiment({ ...options, playerSeat: 'fixed' })
  const before = runBetaExperiment(omitted, base, metadata, { testWeeks: 1 })
  const after = runBetaExperiment(fixed, base, metadata, { testWeeks: 1 })
  expect(toBetaCsv(after.rows)).toBe(toBetaCsv(before.rows))
  expect({ ...after.manifest, elapsedMs: 0 }).toEqual({ ...before.manifest, elapsedMs: 0 })
  expect(setup.mock.calls.every(call => JSON.stringify(call[3]) === JSON.stringify({ regionId: omitted.seats[0].regionId, categoryId: omitted.seats[0].categoryId }))).toBe(true)
  expect(before.rows.every(row => row.chosenSeat === undefined && row.inSeatRank === undefined)).toBe(true)
  expect(before.manifest).not.toHaveProperty('playerSeat')
  expect(before.manifest.measurement).not.toHaveProperty('playerSeatDiagnostics')
  expect(fixed.summary(savedYear(after.rows))).toBe(omitted.summary(savedYear(before.rows)))
})

it('ERROR beta-public-setup seed=1 week=1: picks before NPCs with sample labels intact across arms and rotations', () => {
  const resolve = stubWeek(), setup = vi.spyOn(core, 'setupPicks')
  const experiment = strengthExperiment({ seeds: 1, seats: 2, arms: ['p100-c14', 'p110-c21'], rotateProfiles: true,
    npcModel: 'utility-v3', player: 'service2', playerSeat: 'public-best' })
  const result = runBetaExperiment(experiment, base, metadata, { testWeeks: 1 })
  const chosen = publicBestSeat(base)
  expect(resolve).toHaveBeenCalledTimes(28)
  expect(setup.mock.calls.every(call => JSON.stringify(call[3]) === JSON.stringify({ regionId: chosen.regionId, categoryId: chosen.categoryId }))).toBe(true)
  expect(new Set(result.rows.map(row => row.sampleSeat))).toEqual(new Set(experiment.seats.map(row => row.id)))
  expect(result.rows.every(row => row.chosenSeat === chosen.id)).toBe(true)
  const players = result.rows.filter(row => row.profile === 'PLAYER')
  expect(players.every(row => row.assignedSeat === chosen.id && row.inSeatRank === 2 && row.scoreBps === 300
    && row.bestSeatNpcScoreBps === 500 && row.seatScoreGapBps === -200)).toBe(true)
  expect(result.rows.filter(row => row.setupSlot === 1).every(row => row.assignedSeat === chosen.id)).toBe(true)
  expect(result.rows.filter(row => row.profile !== 'PLAYER').every(row => row.inSeatRank === '' && row.seatScoreGapBps === '')).toBe(true)
  expect(toBetaCsv(result.rows).split('\n')[0]).toContain('chosenSeat,inSeatRank,bestSeatNpcScoreBps,seatScoreGapBps')
  expect(result.manifest).toMatchObject({ playerSeat: 'public-best', rotateProfiles: true, diagnostics: true })
  expect(result.manifest.measurement.playerSeat).toContain('not independent observations')
  const year = savedYear(result.rows)
  for (const row of year) if (row.week === 52 && row.setupSlot === 0) row.finalRank = 1
  const text = experiment.summary(year)
  expect(text).toContain('ALL | ALL | 14.0000 | 28 | 0.5000')
  expect(text).toContain(`ALL | ${chosen.id} | 14.0000 | 28 | 0.5000`)
  expect(text).toContain(`p100-c14 | ${chosen.id} | 7.0000 | 14 | 0.5000`)
  expect(text).toContain(`p110-c21 | ${chosen.id} | 7.0000 | 14 | 0.5000`)
})

it('ERROR beta-seat-diagnostics seed=1 week=1: absent final ranks/no same-seat NPC stay blank, solo player rank is one', () => {
  const resolve = stubWeek()
  const experiment = strengthExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'], npcModel: 'utility-v3' })
  runBetaExperiment(experiment, base, metadata, { testWeeks: 1 })
  const state = resolve.mock.calls[0][0], resolved = resolve.mock.results[0].value!
  const player = state.companies[0]
  const solo = { ...state, companies: state.companies.map((company, index) => index === 0 ? company : { ...company, categoryId: 'other' }) }
  const measured = weeklyRows(experiment.arms[0], experiment.seats[0], 1, state, { ...resolved, state: solo }, 0)[0]
  expect(measured).toMatchObject({ chosenSeat: `${player.regionId}-${player.categoryId}`, inSeatRank: 1, scoreBps: 300, bestSeatNpcScoreBps: '', seatScoreGapBps: '' })
  const interim = weeklyRows(experiment.arms[0], experiment.seats[0], 1, state, { ...resolved, report: { ...resolved.report, finalResult: undefined } }, 0)[0]
  expect(interim).toMatchObject({ inSeatRank: '', scoreBps: '', bestSeatNpcScoreBps: '', seatScoreGapBps: '' })
})

it('ERROR beta-chosen-seat-summary seed=1 week=52: separates actual seats, not scheduled sample labels', () => {
  stubWeek()
  const experiment = strengthExperiment({ seeds: 1, seats: 2, arms: ['p100-c14'], npcModel: 'utility-v3' })
  const year = savedYear(runBetaExperiment(experiment, base, metadata, { testWeeks: 1 }).rows)
  expect(playerSeatSummary(year).join('\n')).toContain(`ALL | ${experiment.seats[0].id} | 0.0000 | 1 | 0.0000`)
  expect(playerSeatSummary(year).join('\n')).toContain(`ALL | ${experiment.seats[1].id} | 0.0000 | 1 | 0.0000`)
  expect(() => playerSeatSummary(year.filter(row => row.profile !== 'BALANCED'))).toThrow(/beta-player-seat-ranks/)
})

it('ERROR beta-player-seat-cli seed=invalid week=0: validates modes and applicability without scheduling', () => {
  const cli = fileURLToPath(new URL('../src/experiment-cli.ts', import.meta.url))
  for (const args of [
    ['beta-npc-strength', '--player-seat', 'unknown'], ['beta-balance', '--player-seat', ''],
    ['beta-price-response', '--player-seat', 'public-best'], ['price-response', '--player-seat', 'fixed'],
    ['beta-tech-value', '--player-seat', 'public-best'],
  ]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 30_000 })
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('ERROR experiment:')
    expect(result.stderr).not.toContain('Unknown option')
  }
  const result = spawnSync(process.execPath, [cli, 'beta-npc-strength', '--player', 'service2', '--arms', 'p100-c14',
    '--rotate-profiles', '--player-seat', 'public-best', '--seats', '0'], { encoding: 'utf8', timeout: 30_000 })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Too small')
  for (const create of [strengthExperiment, balanceExperiment]) expect(() => create({ playerSeat: 'bad' as never })).toThrow()
  const experiment = strengthExperiment({ seeds: 1, seats: 1, arms: ['p100-c14'] })
  expect(() => runBetaExperiment({ ...experiment, playerSeat: 'bad' as never }, base, metadata, { testWeeks: 1 })).toThrow()
})
