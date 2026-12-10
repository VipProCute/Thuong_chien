import { expect, test } from 'vitest'
import { CompanyProfileSchema, ContentSchema, MatchStateSchema, fixtureMatchConfig, isBalanced, type MatchState } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch, type SetupPick, type SetupPlayer } from '../src/setup.ts'
import { setupPicks } from '../src/run-round.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'

// Resolve hazard weeks directly; cumulative match scoring is outside this regression.
const content = ContentSchema.parse({ ...anPhuBeta, scoringTargets: undefined, scoringV2: undefined, riskSetup: { ...anPhuBeta.riskSetup,
  settings: { disruptionEnabled: false, cyberEnabled: false, hazardsEnabled: true, peace: false },
  scheduleRules: [5, 31].map(round => ({ id: `scope_flood_${round}`, hazardId: 'warehouse_flood', round,
    durationDays: 1, occurrenceBps: 10000, scope: 'WAREHOUSE', regionId: 'industrial' })),
} })
const config = { ...fixtureMatchConfig, seed: 11, weeks: 52 as const, stateRules: 'v2' as const,
  npcModel: 'utility-v3', contentVersion: content.contentVersion }
const players: SetupPlayer[] = [{ id: 'player', name: 'Player', profile: 'PLAYER' },
  ...CompanyProfileSchema.options.filter(profile => profile !== 'PLAYER').map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))]
const resolve = makeResolveWeek({ 'logit-v1': { ...marketModels['logit-v1'], outletReorderDay: () => [] } })

function ready(picks?: SetupPick[], round = 5) {
  const initial = createInitialState(config, content, players)
  const state = startMatch(initial, picks ?? setupPicks(initial, config, content, { regionId: 'industrial', categoryId: 'C07' }), content, 30000)
  state.round = round
  state.phase = 'LOCKED'
  state.phaseDeadline = null
  state.gtOrders = []
  state.inventoryLots.forEach(lot => { lot.expiryDay = 365 })
  state.techState!.companies.forEach(row => { row.shop.week = round })
  state.researchState!.throughRound = round - 1
  state.researchState!.companies.forEach(row => { row.throughRound = round - 1 })
  state.riskState!.companies.forEach(row => { row.insurance.enabled = true; row.insurance.coveredRound = round - 1 })
  return state
}

function checkTargets(state: MatchState, owners: string[]) {
  const before = structuredClone(state)
  const result = resolve(state, [], config, content)
  const label = `ERROR risk-hazard-scope seed=11 week=${state.round}`
  expect(state, label).toEqual(before)
  expect(resolve(JSON.parse(JSON.stringify(state)), [], config, content), label).toEqual(result)
  expect(MatchStateSchema.parse(result.state), label).toEqual(result.state)
  expect(result.ledger.every(isBalanced), label).toBe(true)
  for (const company of result.state.riskState!.companies) {
    const hit = owners.includes(company.companyId)
    expect(company.incidents, label).toHaveLength(hit ? 1 : 0)
    expect(company.insurance.claims, label).toHaveLength(hit ? 1 : 0)
    const ledger = result.ledger.filter(row => row.companyId === company.companyId && row.cause.startsWith('risk.hazard.'))
    const report = result.reports!.find(row => row.companyId === company.companyId)
    const news = report?.marketNews ?? []
    if (hit) {
      expect(company.incidents[0].lostStockCostVnd, label).toBeGreaterThan(0)
      expect(ledger.some(row => row.cause === 'risk.hazard.stock'), label).toBe(true)
      if (report) expect(news.some(row => row.id === company.incidents[0].id), label).toBe(true)
    } else {
      expect(ledger, label).toEqual([])
      expect(news.filter(row => row.id.startsWith('hazard_')), label).toEqual([])
    }
  }
  expect(result.state.riskState!.hazardSchedule, label).toEqual(state.riskState!.hazardSchedule)
  return result
}

test('ERROR risk hazard week with freely chosen NPC regions hits only warehouse owners seed=11 week=5', () => {
  const state = ready()
  const owners = state.companies.filter(row => row.regionId === 'industrial').map(row => row.id)
  expect(owners.length, 'ERROR risk-hazard-owners seed=11 week=5').toBeGreaterThan(0)
  expect(state.companies.some(row => row.profile !== 'PLAYER' && row.regionId !== 'industrial'),
    'ERROR risk-hazard-npc-regions seed=11 week=5').toBe(true)
  expect(state.riskState!.hazardSchedule, 'ERROR risk-hazard-schedule seed=11 week=5').toHaveLength(players.length * 2)
  checkTargets(state, owners)
})

test('ERROR risk hazard with no matching warehouse has no incidents claims ledger or news seed=11 week=5', () => {
  const state = ready(players.map(row => ({ companyId: row.id, regionId: 'residential', categoryId: 'C07' })))
  checkTargets(state, [])
})

test('ERROR risk hazard uses current warehouse region rather than the original seat seed=11 week=31', () => {
  const state = ready(players.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), 31)
  const moved = state.companies[1]
  moved.regionId = 'residential'
  for (const lot of state.inventoryLots) {
    if (lot.owner.kind === 'COMPANY' && lot.owner.companyId === moved.id && lot.location.kind === 'WAREHOUSE') {
      lot.location.regionId = 'residential'
    }
  }
  checkTargets(state, players.filter(row => row.id !== moved.id).map(row => row.id))
})

test('ERROR risk hazard all targets present preserves the existing hash seed=11 week=5', () => {
  const state = ready(players.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })))
  const result = checkTargets(state, players.map(row => row.id))
  // Captured before the dispatch fix, with every scheduled warehouse present.
  // T306 adds research latestFreeRow to Beta state; T303's hazard filter itself kept 42ffa642 before that. T262d and T262e content move it again.
  // T388/T389 content
  expect(result.stateHash, 'ERROR risk-hazard-hash seed=11 week=5').toBe('edf4a88e')
})
