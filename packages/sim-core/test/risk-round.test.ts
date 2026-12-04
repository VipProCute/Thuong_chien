import { afterEach, describe, expect, test, vi } from 'vitest'
import { ContentSchema, MatchStateSchema, WeeklyReportSchema, fixtureBetaContent, fixtureContentMini, fixtureMatchConfig, isBalanced, type Command, type MatchState } from '@tc/contracts'
import { betaRisk } from '../../content/src/beta-risk.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { createRng, seedFor } from '../src/rng/index.ts'
import { makeResolveWeek } from '../src/round.ts'
import * as hazards from '../src/risk/hazards.ts'
import { marketModels } from '../src/market/index.ts'
import { createInitialState, startMatch, type RiskSetup } from '../src/setup.ts'
import { riskOpening, validateCommands, type RoundOperations } from '../src/validate.ts'

afterEach(() => vi.restoreAllMocks())

const config = { ...fixtureMatchConfig, seed: 11, stateRules: 'v2' as const }
const content = ContentSchema.parse({ ...fixtureContentMini, risk: betaRisk, tech: betaTech })
const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }, { id: 'b', name: 'B', profile: 'PLAYER' as const }]
const settings = { disruptionEnabled: true, cyberEnabled: false, hazardsEnabled: true, peace: false }
const setup: RiskSetup = { settings, candidates: [{ occurrenceBps: 10000, event: { id: 'flood', hazardId: 'warehouse_flood',
  startsDay: 28, durationDays: 1, scope: { kind: 'WAREHOUSE', companyId: 'a', warehouseId: 'warehouse_a', regionId: 'industrial' } } }] }
const operations: RoundOperations = { risk: { hazards: { warehouse_flood: { inventoryLossBps: 1500, recoveryFeeVnd: 0, storeHoursCutBps: 0 } },
  inventoryAverages: Array.from({ length: 12 }, (_, index) => seats.map(seat => ({ companyId: seat.id, round: index + 1, averageInventoryCostVnd: 1_000_000 }))).flat() } }
const models = { 'logit-v1': { ...marketModels['logit-v1'], outletReorderDay: () => [] } }
const resolve = makeResolveWeek(models, operations)
function opening(options: RiskSetup | undefined = setup) {
  const initial = createInitialState(config, content, seats, options)
  const state = startMatch(initial, seats.map(seat => ({ companyId: seat.id, regionId: 'industrial', categoryId: 'C07' })), content, 30000)
  state.gtOrders = []
  state.inventoryLots.forEach(lot => { lot.expiryDay = 100 })
  return state
}
function play(input: MatchState, round: number, drafts: Record<string, Command[]> = {}) {
  const ready: MatchState = structuredClone({ ...input, round, phase: 'PREPARE', phaseDeadline: 30000 })
  ready.techState!.companies.forEach(row => { row.shop.week = round })
  const accepted = seats.flatMap(seat => {
    const validation = validateCommands(ready, seat.id, drafts[seat.id] ?? [], content, config, operations)
    expect(validation.rejected, `ERROR risk-draft seed=11 week=${round}`).toEqual([])
    return validation.accepted
  })
  const locked: MatchState = { ...ready, phase: 'LOCKED', phaseDeadline: null }
  const result = resolve(locked, accepted, config, content)
  const saved = MatchStateSchema.parse(JSON.parse(JSON.stringify(locked)))
  const replay = resolve(saved, accepted, config, content)
  expect(replay, `ERROR risk-replay seed=11 week=${round}`).toEqual(result)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state))), `ERROR risk-schema seed=11 week=${round}`).toEqual(result.state)
  expect(result.ledger.every(isBalanced), `ERROR risk-ledger seed=11 week=${round}`).toBe(true)
  for (const seat of seats) {
    const balances = result.state.ledgerBalances.find(row => row.companyId === seat.id)!.balances
    expect(balances.cash, `ERROR risk-cash seed=11 week=${round}`).toBe(result.state.companies.find(row => row.id === seat.id)!.cash)
    expect(Math.abs(balances.payable), `ERROR risk-AP seed=11 week=${round}`).toBe(result.state.payables.filter(row => row.companyId === seat.id).reduce((sum, row) => sum + row.outstandingVnd, 0))
    const stock = result.state.inventoryLots.filter(row => row.owner.kind === 'COMPANY' && row.owner.companyId === seat.id)
      .reduce((sum, row) => sum + row.qty * row.unitCostVnd + row.costRemainderVnd, 0)
    expect(balances.inventory, `ERROR risk-inventory seed=11 week=${round}`).toBe(stock)
  }
  result.reports!.forEach(report => WeeklyReportSchema.parse(report))
  return result
}
const malware: Command = { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'b' }

describe('T241 shared risk round', () => {
  test('ERROR hazard skips aggregate across days without changing saves reports ledger or hash seed=11 week=5', () => {
    const state = opening()
    const flood = state.riskState!.hazardSchedule[0]
    state.riskState!.hazardSchedule.push({ ...flood, id: 'later-flood', startsDay: 30 })
    state.riskState!.companies[0].lastMajorIncidentRound = 4
    const result = play(state, 5)
    expect(result.hazardSkips).toEqual(['flood', 'later-flood'].map(eventId => ({
      eventId, companyId: 'a', code: 'COOLDOWN', lastMajorIncidentRound: 4,
    })))
    const original = hazards.resolveHazards
    vi.spyOn(hazards, 'resolveHazards').mockImplementation(input => ({ ...original(input), skipped: [] }))
    const withoutDiagnostics = play(state, 5)
    const { hazardSkips: _skips, ...persisted } = result
    const { hazardSkips: empty, ...baseline } = withoutDiagnostics
    expect(empty).toEqual([])
    expect(JSON.stringify(persisted)).toBe(JSON.stringify(baseline))
    expect(result.state).not.toHaveProperty('hazardSkips')
    expect(result.report).not.toHaveProperty('hazardSkips')
    expect(play(opening(), 4).hazardSkips).toEqual([])
  })

  test('ERROR cooldown diagnostics stop at exact spacing and include same-week reservations seed=11 week=8', () => {
    const state = opening()
    const flood = state.riskState!.hazardSchedule[0]
    flood.startsDay = 49
    state.riskState!.hazardSchedule.push({ ...flood, id: 'later-flood', startsDay: 51 })
    state.riskState!.companies[0].lastMajorIncidentRound = 4
    const result = play(state, 8)
    expect(result.state.riskState!.companies[0].incidents.map(row => row.source)).toEqual([
      { kind: 'HAZARD', hazardId: 'warehouse_flood', eventId: 'flood' },
    ])
    expect(result.hazardSkips).toEqual([
      { eventId: 'later-flood', companyId: 'a', code: 'COOLDOWN', lastMajorIncidentRound: 8 },
    ])
  })
  test('ERROR risk-setup-opt-in-and-seeded-schedule seed=11 week=0', () => {
    const absent = createInitialState(config, content, seats)
    expect(absent.riskState).toBeUndefined()
    expect(createInitialState(config, content, seats, setup).riskState).toEqual(createInitialState(config, content, seats, setup).riskState)
    expect(opening().riskState!.hazardSchedule).toHaveLength(1)
    expect(opening({ settings: { ...settings, hazardsEnabled: false } }).riskState!.hazardSchedule).toEqual([])
    expect(() => createInitialState(config, fixtureContentMini, seats, setup)).toThrow('Risk setup requires risk content')
    const long = createInitialState({ ...config, weeks: 26 }, content, seats, { settings })
    expect(long.riskState!.companies).toHaveLength(2)
  })
  test('ERROR risk-card-boundary-targets-cooldown-and-shared-cash seed=11 week=8', () => {
    const state = opening()
    state.round = 7
    expect(validateCommands(state, 'a', [malware], content, config).rejected[0].reason).toContain('NOT_UNLOCKED')
    state.round = 8
    expect(validateCommands(state, 'a', [malware, malware], content, config).rejected[0].reason).toContain('DUPLICATE_CARD')
    expect(validateCommands(state, 'a', [{ ...malware, targetCompanyId: 'a' }], content, config).rejected[0].reason).toContain('SELF_TARGET')
    expect(validateCommands(state, 'a', [{ ...malware, cardId: 'web_break' }], content, config).rejected[0].reason).toContain('MISSING_EXPOSURE')
    const poor = structuredClone(state)
    poor.companies[0].cash = 70_000_000
    expect(validateCommands(poor, 'a', [malware], content, config).rejected[0].reason).toContain('SPEND_CAP')
    const offer = content.suppliers[0].offers[0]
    const po: Command = { type: 'PLACE_PO', supplierId: content.suppliers[0].id, skuId: offer.skuId, qty: Math.floor((state.companies[0].cash - 7_000_000) / offer.unitCostVnd) }
    const reserve = validateCommands(state, 'a', [malware, po], content, config)
    expect(reserve.accepted.map(row => row.command)).toContainEqual(malware)
    expect(reserve.rejected.map(row => row.command)).toContainEqual(po)
    const result = play(state, 8, { a: [malware] })
    const next = { ...result.state, round: 9, phase: 'PREPARE' as const }
    expect(validateCommands(next, 'a', [malware], content, config).rejected[0].reason).toMatch(/COOLDOWN|TARGET_SHIELDED/)
  })
  test('ERROR risk-twelve-week-loss-claim-counter-and-frozen-private-reports seed=11 week=12', () => {
    let state = opening()
    let frozen = ''
    let frozenReport: unknown
    for (let round = 1; round <= 12; round++) {
      if (round === 7) {
        const gear = state.techState!.companies.find(row => row.companyId === 'b')!
        const product = betaTech.products.find(row => row.enabled && row.familyId === 'edr')!
        const family = betaTech.families.find(row => row.id === 'edr')!
        gear.shop.offers[1] = { offerId: 'edr_offer', slot: 2, generatedWeek: 7, refreshIndex: 0, status: 'AVAILABLE',
          productId: product.id, targetStars: 1, priceVnd: family.basePriceVnd }
      }
      const result = play(state, round, round === 1 ? { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }] }
        : round === 7 ? { b: [{ type: 'BUY_OFFER', offerId: 'edr_offer', equip: true }] }
          : round === 8 ? { a: [malware] } : {})
      state = result.state
      if (round === 2) expect(result.ledger.filter(row => row.cause === 'risk.insurance.premium').flatMap(row => row.lines)
        .filter(row => row.account === 'insurance').reduce((sum, row) => sum + row.debit, 0)).toBe(3000)
      if (round === 5) {
        const own = state.riskState!.companies.find(row => row.companyId === 'a')!
        expect(own.incidents[0].lostStockCostVnd).toBeGreaterThan(0)
        expect(own.insurance.claims[0].paidDay).toBeNull()
        const reports = result.reports!
        expect(reports.find(row => row.companyId === 'a')!.marketNews!.some(row => row.id === own.incidents[0].id)).toBe(true)
        expect(reports.find(row => row.companyId === 'b')!.marketNews!.some(row => row.id === own.incidents[0].id)).toBe(false)
        frozenReport = reports[0]; frozen = JSON.stringify(frozenReport)
      }
      if (round === 7) {
        const claim = state.riskState!.companies.find(row => row.companyId === 'a')!.insurance.claims[0]
        expect(claim.paidDay).toBe(claim.dueDay)
        expect(claim.payoutVnd).toBeLessThanOrEqual(claim.coveredLostCostVnd)
        expect(result.ledger.filter(row => row.cause === 'risk.insurance.payout')).toHaveLength(1)
      }
      if (round === 8) expect(state.riskState!.companies.find(row => row.companyId === 'b')!.counterWindow.counters).toContainEqual({ family: 'EDR', star: 1 })
      if (round >= 8) expect(result.ledger.filter(row => row.cause === 'risk.insurance.payout')).toEqual([])
      if (frozen) expect(JSON.stringify(frozenReport)).toBe(frozen)
      expect(result.reports!.flatMap(row => row.marketNews ?? []).some(row => row.id === 'flood')).toBe(false)
    }
    expect(state.riskState!.cardResolutions).toHaveLength(1)
    expect(state.riskState!.companies[0].insurance.claims).toHaveLength(1)
  })
  test('ERROR risk-anti-teaming-refunds-before-rolls seed=11 week=8', () => {
    const players = [...seats, { id: 'c', name: 'C', profile: 'PLAYER' as const }]
    const state = startMatch(createInitialState(config, content, players, { settings: { ...settings, hazardsEnabled: false } }),
      players.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), content, 30000)
    state.round = 8; state.gtOrders = []
    state.techState!.companies.forEach(row => { row.shop.week = 8 })
    const commands = ['a', 'c'].flatMap(companyId => validateCommands(state, companyId, [malware], content, config, operations).accepted)
    const first = resolve(state, commands, config, content)
    const reversed = resolve(state, [...commands].reverse(), config, content)
    expect(first.state.riskState).toEqual(reversed.state.riskState)
    expect(first.state.riskState!.cardResolutions.map(row => row.outcome).filter(row => row === 'REFUNDED')).toHaveLength(1)
    expect(first.ledger.filter(row => row.cause === 'risk.card.cost')).toHaveLength(1)
  })
  test('ERROR risk-public-warning-is-current-and-never-the-hidden-schedule seed=11 week=4', () => {
    const state = opening()
    state.round = 4; state.techState!.companies.forEach(row => { row.shop.week = 4 })
    const result = makeResolveWeek(models, { ...operations, risk: { ...operations.risk, warnings: [
      { issuedRound: 4, forRound: 5, regionId: 'industrial', band: 'high' },
      { issuedRound: 5, forRound: 6, regionId: 'industrial', band: 'low' },
    ] } })(state, [], config, content)
    for (const report of result.reports!) {
      const warnings = report.marketNews!.filter(row => row.kind === 'WARNING')
      expect(warnings.map(row => row.id)).toEqual(['risk_warning_industrial_4'])
      expect(JSON.stringify(report)).not.toContain('warehouse_a')
      expect(JSON.stringify(report)).not.toContain('warehouse_flood')
    }
  })
  test('ERROR risk-insurance-not-retroactive-cancel-retains-claim seed=11 week=7', () => {
    let state = opening()
    state.round = 5
    const late = play(state, 5, { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }] })
    expect(late.state.riskState!.companies[0].insurance.claims).toEqual([])
    state = opening()
    state = play(state, 1, { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }] }).state
    for (let round = 2; round <= 5; round++) state = play(state, round).state
    const cancelled = play(state, 6, { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: false }] })
    expect(cancelled.state.riskState!.companies[0].insurance.enabled).toBe(false)
    const settled = play(cancelled.state, 7)
    expect(settled.state.riskState!.companies[0].insurance.claims[0].paidDay).toBe(42)
    expect(settled.ledger.filter(row => row.cause === 'risk.insurance.payout')).toHaveLength(1)
    expect(settled.ledger.flatMap(row => row.lines).some(row => row.account === 'insurance' && row.credit > 0)).toBe(true)
  })
  test('ERROR risk-capacity-cut-and-recovery-are-persisted seed=11 week=8', () => {
    const state = opening({ settings: { ...settings, hazardsEnabled: false } })
    state.round = 8
    const hit = play(state, 8, { a: [malware] })
    const incident = hit.state.riskState!.companies[1].incidents.find(row => row.source.kind === 'CARD')!
    expect(incident.lostVolumePacks).toBeGreaterThan(0)
    expect(incident.lostVolumePacks).toBeLessThanOrEqual(Math.floor(incident.affectedWeeklyVolumePacks / 4))
    expect(incident.endsDayExclusive - incident.startedDay).toBe(3)
    expect(hit.ledger.some(row => row.cause === 'risk.card.cost')).toBe(true)
    expect(hit.ledger.some(row => row.cause === 'risk.card.recovery')).toBe(true)
  })
  test('ERROR risk-counter-snapshot-not-current-draft seed=11 week=8', () => {
    const state = opening()
    state.round = 8
    const context = riskOpening(state, config, content)
    expect(context.state.companies[1].counterWindow).toEqual({ resolveRound: 8, equipmentThroughRound: 7, counters: [] })
    expect(state.riskState!.companies[1].counterWindow.resolveRound).toBe(1)
    const product = betaTech.products.find(row => row.enabled && row.familyId === 'edr')!
    state.techState!.companies[1].shop.offers[1] = { offerId: 'late_edr', slot: 2, generatedWeek: 8, refreshIndex: 0, status: 'AVAILABLE',
      productId: product.id, targetStars: 1, priceVnd: betaTech.families.find(row => row.id === 'edr')!.basePriceVnd }
    const result = play(state, 8, { a: [malware], b: [{ type: 'BUY_OFFER', offerId: 'late_edr', equip: true }] })
    expect(result.state.riskState!.companies[1].counterWindow.counters).toEqual([])
    expect(result.state.riskState!.cardResolutions[0].outcome).toBe('SUCCEEDED')
    const next = { ...result.state, round: 9 }
    expect(riskOpening(next, config, content).state.companies[1].counterWindow.counters).toContainEqual({ family: 'EDR', star: 1 })
  })
  test('ERROR actual-an-phu-beta-twelve-weeks-schema-card-counter-claim seed=11 week=12', () => {
    const betaConfig = { ...config, contentVersion: anPhuBeta.contentVersion }
    const pinned = { ...anPhuBeta.operations, risk: operations.risk }
    const betaResolve = makeResolveWeek(models, pinned)
    let state = startMatch(createInitialState(betaConfig, anPhuBeta, seats, setup), seats.map(row => ({
      companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), anPhuBeta, 30000)
    state.gtOrders = []
    state.inventoryLots.forEach(lot => { lot.expiryDay = 100 })
    for (let round = 1; round <= 12; round++) {
      state = { ...state, round, phase: 'PREPARE', phaseDeadline: 30000 }
      let drafts: Record<string, Command[]> = {}
      if (round === 1) drafts = { a: [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }] }
      if (round === 7) {
        const product = betaTech.products.find(row => row.enabled && row.familyId === 'edr')!
        const gear = state.techState!.companies[1]
        gear.shop.offers[1] = { offerId: 'beta_edr', slot: 2, generatedWeek: 7, refreshIndex: 0, status: 'AVAILABLE',
          productId: product.id, targetStars: 1, priceVnd: betaTech.families.find(row => row.id === 'edr')!.basePriceVnd }
        drafts = { b: [{ type: 'BUY_OFFER', offerId: 'beta_edr', equip: true }] }
      }
      if (round === 8) drafts = { a: [malware] }
      const commands = seats.flatMap(seat => {
        const validation = validateCommands(state, seat.id, drafts[seat.id] ?? [], anPhuBeta, betaConfig, pinned)
        expect(validation.rejected, `ERROR beta-risk-draft seed=11 week=${round}`).toEqual([])
        return validation.accepted
      })
      const locked: MatchState = { ...state, phase: 'LOCKED', phaseDeadline: null }
      const result = betaResolve(locked, commands, betaConfig, anPhuBeta)
      // Like server conformance, parse completed states below; LOCKED has not scored the current week yet.
      const replay = betaResolve(JSON.parse(JSON.stringify(locked)), commands, betaConfig, anPhuBeta)
      expect(replay, `ERROR beta-risk-replay seed=11 week=${round}`).toEqual(result)
      state = MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))
      expect(result.ledger.every(isBalanced), `ERROR beta-risk-ledger seed=11 week=${round}`).toBe(true)
    }
    expect(state.riskState!.companies[0].insurance.claims[0].paidDay).not.toBeNull()
    expect(state.riskState!.companies[1].counterWindow.counters).toContainEqual({ family: 'EDR', star: 1 })
    expect(state.riskState!.cardResolutions).toHaveLength(1)
  }, 120_000)
  test('ERROR cyber-before-card-conflict-refunds-without-dropping-round seed=scan week=8', () => {
    let hitSeed = -1
    for (let seed = 0; seed < 100000; seed++) {
      const rng = createRng(seedFor(seed, 'risk.cyber:b', 8))
      if (rng.nextInt(100_000_000) < 150_000 && rng.nextInt(7) === 0) { hitSeed = seed; break }
    }
    expect(hitSeed).toBeGreaterThanOrEqual(0)
    const cyberConfig = { ...config, seed: hitSeed }
    const impact = { baseDays: 2, affectedWeeklyVolumePacks: 0, throughputCutBps: 5000, dataLossVnd: 0, recoveryFeeVnd: 1000 }
    const pinned: RoundOperations = { risk: { cyber: { exposureBps: 20000, impacts: { malware: impact, network_incident: impact } } } }
    const state = opening({ settings: { ...settings, hazardsEnabled: false, cyberEnabled: true } })
    state.round = 8; state.techState!.companies.forEach(row => { row.shop.week = 8 })
    const accepted = validateCommands(state, 'a', [malware], content, cyberConfig, pinned).accepted
    expect(accepted).toHaveLength(1)
    const result = makeResolveWeek(models, pinned)(state, accepted, cyberConfig, content)
    expect(result.state.riskState!.cardResolutions[0].outcome).toBe('REFUNDED')
    expect(result.state.riskState!.companies[1].incidents[0].source).toEqual({ kind: 'CYBER', threat: 'malware' })
    expect(result.ledger.filter(row => row.cause === 'risk.card.cost')).toEqual([])
    expect(result.ledger.every(isBalanced)).toBe(true)
  })
  test('ERROR risk-route-storm-scoped-capacity-cross-week-recovery seed=11 week=6', () => {
    const data = ContentSchema.parse({ ...content, roles: content.roles.map(row => row.role === 'warehouse' ? { ...row, dailyCapacity: 10 } : row) })
    const state = startMatch(createInitialState(config, data, seats, { settings, candidates: [{ occurrenceBps: 10000,
      event: { id: 'route_storm', hazardId: 'storm_flood', startsDay: 34, durationDays: 2,
        scope: { kind: 'ROUTE', regionId: 'industrial', routeId: 'gt_factory_01' } } }] }),
    seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), data, 30000)
    state.round = 5; state.techState!.companies.forEach(row => { row.shop.week = 5 })
    const order = (id: string, outletId: string, qty: number, deliveryDay: number) => ({ id, companyId: 'a', outletId,
      clusterId: 'factory_gate', skuId: 'noodle_cup', qty, remainingQty: qty, wholesalePriceVnd: 10000, shelfPriceVnd: 12000,
      orderedDay: 28, deliveryDay, receivableDays: 14 })
    state.gtOrders = [order('hit', 'gt_factory_01', 20, 35), order('other', 'gt_factory_02', 10, 35), order('recovered', 'gt_factory_01', 20, 37)]
    const quiet = { 'logit-v1': { ...models['logit-v1'], sellOutDay: () => ({ sales: [], unmet: [], carry: {} }) } }
    const run = makeResolveWeek(quiet, { risk: { hazards: { storm_flood: { inventoryLossBps: 0, recoveryFeeVnd: 0, storeHoursCutBps: 0 } } } })
    const first = run(state, [], config, data)
    expect(first.state.gtOrders.find(row => row.id === 'hit')!.remainingQty).toBe(10)
    expect(first.state.gtOrders.some(row => row.id === 'other')).toBe(false)
    const next = { ...MatchStateSchema.parse(JSON.parse(JSON.stringify(first.state))), round: 6, phase: 'LOCKED' as const, phaseDeadline: null }
    const second = run(next, [], config, data)
    expect(second.ledger.filter(row => row.companyId === 'a' && row.cause === 'Giao hàng GT').map(row => [row.day, row.lines[0].debit])).toEqual([[1, 100000], [2, 200000]])
    expect(second.state.gtOrders).toEqual([])
    expect(second.ledger.every(isBalanced)).toBe(true)
    expect(MatchStateSchema.parse(second.state).riskState!.companies[0].incidents).toHaveLength(1)
  })
  test('ERROR risk-web-cyber-does-not-cut-unrelated-GT-capacity seed=11 week=8', () => {
    const data = ContentSchema.parse({ ...content, roles: content.roles.map(row => row.role === 'warehouse' ? { ...row, dailyCapacity: 10 } : row) })
    const state = opening({ settings: { ...settings, hazardsEnabled: false } })
    state.round = 8; state.techState!.companies.forEach(row => { row.shop.week = 8 })
    state.riskState!.companies[0].incidents = [{ id: 'web_only', source: { kind: 'CYBER', threat: 'web_break' },
      scope: { kind: 'COMPANY', companyId: 'a' }, startedDay: 48, endsDayExclusive: 51,
      affectedWeeklyVolumePacks: 140, lostVolumePacks: 42, lostStockPacks: 0, exposedStockCostVnd: 0,
      lostStockCostVnd: 0, recoveryFeeVnd: 0, directLossCapVnd: 0 }]
    state.gtOrders = [{ id: 'manual_gt', companyId: 'a', outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup',
      qty: 100, remainingQty: 100, wholesalePriceVnd: 10000, shelfPriceVnd: 12000, orderedDay: 49, deliveryDay: 50, receivableDays: 14 }]
    const hit = resolve(state, [], config, data)
    const off = structuredClone(state); off.riskState!.companies[0].incidents = []
    const baseline = resolve(off, [], config, data)
    expect(hit.ledger.filter(row => row.cause === 'Giao hàng GT')).toEqual(baseline.ledger.filter(row => row.cause === 'Giao hàng GT'))
    expect(hit.state.gtOrders).toEqual([])
  })
  test('ERROR risk-power-outage-owned-store-scope-and-recovery seed=11 week=5', () => {
    const site = { ...fixtureBetaContent.channels!.retailSites[0], dailyServiceCapacityPacks: 40 }
    const data = ContentSchema.parse({ ...content, channels: { ...fixtureBetaContent.channels, retailSites: [site,
      { ...site, id: 'outside', regionId: 'elsewhere', clusterId: 'other' }] },
      regions: [...content.regions, { ...content.regions[0], id: 'elsewhere' }],
      clusters: [...content.clusters, { id: 'other', name: 'Other', regionId: 'elsewhere' }],
      outlets: [...content.outlets, ...content.outlets.map(row => ({ ...row, id: `other_${row.id}`, clusterId: 'other' }))],
      cohorts: [...content.cohorts, { ...content.cohorts[0], id: 'other_households', regionId: 'elsewhere', clusterId: 'other' }] })
    const state = startMatch(createInitialState(config, data, seats, { settings, candidates: [{ occurrenceBps: 10000,
      event: { id: 'power', hazardId: 'power_outage', startsDay: 28, durationDays: 1,
        scope: { kind: 'REGION', regionId: 'industrial' } } }] }), seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), data, 30000)
    state.round = 5; state.gtOrders = []; state.techState!.companies.forEach(row => { row.shop.week = 5 })
    const channel = state.channelsState!.companies[0]
    channel.retailSites = ['site_factory', 'outside'].map(siteId => ({ siteId, companyId: 'a', status: 'OPEN', signedWeek: 1,
      activationWeek: 2, closedWeek: null, openingCostVnd: 0, weeklyRentVnd: 0, weeklyFixedCashCostVnd: 0 }))
    const lot = state.inventoryLots.find(row => row.owner.kind === 'COMPANY' && row.owner.companyId === 'a')!
    state.inventoryLots = state.inventoryLots.filter(row => row !== lot)
    channel.ownedShelfLots = ['site_factory', 'outside'].map((siteId, index) => ({ ...lot, id: `owned_${index}`, qty: 50,
      owner: { kind: 'COMPANY', companyId: 'a' }, supplierCompanyId: null,
      location: { kind: 'OWNED_SHELF', companyId: 'a', siteId } }))
    const seen: { day: number; outlet: string; qty: number }[] = []
    const observe = { 'logit-v1': { ...models['logit-v1'], sellOutDay: (input: Parameters<typeof models['logit-v1']['sellOutDay']>[0]) => {
      seen.push(...input.shelves.filter(row => row.outletId.startsWith('owned_')).map(row => ({ day: input.day, outlet: row.outletId, qty: row.qty })))
      return { sales: [], unmet: [], carry: {} }
    } } }
    const result = makeResolveWeek(observe, { risk: { hazards: { power_outage: { inventoryLossBps: 0, recoveryFeeVnd: 0, storeHoursCutBps: 5000 } } } })(state, [], config, data)
    expect(seen.filter(row => row.day === 29)).toEqual([{ day: 29, outlet: 'owned_site_factory', qty: 20 }, { day: 29, outlet: 'owned_outside', qty: 40 }])
    expect(seen.filter(row => row.day === 30).map(row => row.qty)).toEqual([40, 40])
    expect(result.state.riskState!.companies[0].incidents[0].scope).toEqual({ kind: 'REGION', regionId: 'industrial' })
    expect(MatchStateSchema.parse(result.state)).toEqual(result.state)
    const emptySite = structuredClone(state)
    emptySite.riskState!.hazardSchedule[0].scope = { kind: 'REGION', regionId: 'elsewhere' }
    emptySite.channelsState!.companies[0].ownedShelfLots.forEach(row => { row.location.siteId = 'site_factory' })
    const exposed = makeResolveWeek(observe, { risk: { hazards: { power_outage: { inventoryLossBps: 0, recoveryFeeVnd: 0, storeHoursCutBps: 5000 } } } })(emptySite, [], config, data)
    expect(exposed.state.riskState!.companies[0].incidents).toHaveLength(1)
    expect(exposed.state.riskState!.companies[1].incidents).toEqual([])
  })
  test('ERROR risk-missing-unmeasured-inputs-fail-closed seed=11 week=5', () => {
    const state = opening()
    state.round = 5
    state.techState!.companies.forEach(row => { row.shop.week = 5 })
    expect(() => makeResolveWeek(models)(state, [], config, content)).toThrow('Missing explicit hazard impact')
    const cyber = opening({ settings: { ...settings, hazardsEnabled: false, cyberEnabled: true } })
    expect(() => resolve(cyber, [], config, content)).toThrow('Random cyber requires explicit')
  })
})
