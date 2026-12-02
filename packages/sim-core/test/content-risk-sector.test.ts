import { expect, test } from 'vitest'
import { ContentSchema, MatchStateSchema, fixtureContentMini, fixtureMatchConfig, isBalanced, type Command, type MatchState } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { operationsFromContent, riskPremium, validateCommands } from '../src/validate.ts'
import { roundCommands } from '../src/run-round.ts'
import { getSectorOwnerView } from '../src/sector.ts'

const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }, { id: 'b', name: 'B', profile: 'PLAYER' as const }]
const config = { ...fixtureMatchConfig, seed: 11, stateRules: 'v2' as const, contentVersion: anPhuBeta.contentVersion }
const card: Command = { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'b' }
const switchCommand: Command = { type: 'SWITCH_SECTOR', targetCategoryId: 'C02' }

test('ERROR content-only Beta risk card hazard claim and sector switch seed=11 week=12', () => {
  // Force one insured peril to exercise the seam, not to calibrate the authored probabilities.
  const content = ContentSchema.parse({ ...anPhuBeta, riskSetup: { ...anPhuBeta.riskSetup,
    settings: { disruptionEnabled: true, cyberEnabled: true, hazardsEnabled: true, peace: false },
    scheduleRules: [{ id: 'test_flood', hazardId: 'warehouse_flood', round: 5, durationDays: 1,
      occurrenceBps: 10000, scope: 'WAREHOUSE', regionId: 'industrial' }],
  } })
  const safe = (state: MatchState) => {
    for (const seat of seats) expect(() => validateCommands(state, seat.id, [switchCommand, card,
      { type: 'SET_INVENTORY_INSURANCE', enabled: true }], content, config),
    `ERROR content-validation-${state.phase} seed=11 week=${state.round}`).not.toThrow()
  }
  let state = createInitialState(config, content, seats)
  safe(state)
  state = startMatch(state, seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C01' })), content, 30000)
  state.gtOrders = []
  state.inventoryLots.forEach(lot => { lot.expiryDay = 100 })
  expect(state.sectorState!.companies[0].recognition[0].recognitionBps).toBe(content.sectorSetup!.initialRecognitionBps)
  expect(getSectorOwnerView(state, 'a', content, config, undefined, 0).quotes.some(row => row.toCategoryId === 'C02')).toBe(true)
  const sku = content.skus.find(row => row.categoryId === 'C02')!
  const supplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === sku.id))!
  const offer = supplier.offers.find(row => row.skuId === sku.id)!
  const resolve = makeResolveWeek({ ...marketModels, 'logit-v1': { ...marketModels['logit-v1'], outletReorderDay: () => [] } })
  let claimsPaid = 0
  for (let round = 1; round <= 12; round++) {
    state = { ...state, round, phase: 'PREPARE', phaseDeadline: 30000 }
    safe(state)
    const drafts: Command[] = round === 1 ? [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }, switchCommand,
      { type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty: offer.moq }] : round === 8 ? [card] : []
    const validation = validateCommands(state, 'a', drafts, content, config)
    expect(validation.rejected, `ERROR content-draft seed=11 week=${round}`).toEqual([])
    expect(roundCommands(state, config, content, new Map([['a', drafts]]))).toEqual(validation.accepted)
    const locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null }
    safe(locked)
    const result = resolve(locked, validation.accepted, config, content)
    expect(resolve(JSON.parse(JSON.stringify(locked)), validation.accepted, config, content),
      `ERROR content-replay seed=11 week=${round}`).toEqual(result)
    expect(result.ledger.every(isBalanced), `ERROR content-ledger seed=11 week=${round}`).toBe(true)
    state = MatchStateSchema.parse(result.state)
    safe(state)
    claimsPaid += result.ledger.filter(row => row.companyId === 'a' && row.cause === 'risk.insurance.payout').length
    if (round === 2) expect(state.companies[0].categoryId, 'ERROR content-pivot seed=11 week=2').toBe('C02')
  }
  const own = state.riskState!.companies.find(row => row.companyId === 'a')!
  expect(own.incidents.some(row => row.source.kind === 'HAZARD' && row.lostStockCostVnd > 0)).toBe(true)
  expect(own.insurance.claims).toHaveLength(1)
  expect(own.insurance.claims[0].paidDay).toBe(own.insurance.claims[0].dueDay)
  expect(claimsPaid).toBe(1)
  expect(state.riskState!.cardResolutions).toHaveLength(1)
  expect(state.riskState!.cardResolutions[0].outcome).toBe('SUCCEEDED')
}, 60_000)

test('ERROR content defaults are dormant for risk and explicit host setup and samples win seed=11 week=1', () => {
  const initial = createInitialState(config, anPhuBeta, seats)
  expect(initial.riskState).toBeUndefined()
  const enabled = ContentSchema.parse({ ...anPhuBeta, riskSetup: { ...anPhuBeta.riskSetup,
    settings: { disruptionEnabled: true, cyberEnabled: false, hazardsEnabled: true, peace: false } } })
  const settings = { disruptionEnabled: false, cyberEnabled: false, hazardsEnabled: false, peace: true }
  const host = createInitialState(config, enabled, seats, { settings })
  expect(host.riskState!.settings).toEqual(settings)
  expect(host.riskState!.hazardSchedule).toEqual([])
  const state = startMatch(host, seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C01' })), enabled, 30000,
    { initialRecognitionBps: 1234 })
  expect(state.sectorState!.companies[0].recognition[0].recognitionBps).toBe(1234)
  state.round = 2
  state.riskState!.companies[0].insurance = { enabled: true, coveredRound: 1, averageInventoryCostVnd: 0, premiumVnd: 0, claims: [] }
  const defaults = operationsFromContent(enabled, state)!
  expect(defaults.risk!.inventoryAverages![0].averageInventoryCostVnd).toBe(state.ledgerBalances[0].balances.inventory)
  const premium = riskPremium(state, state.companies[0], enabled, 1000000n, { risk: {
    inventoryAverages: [{ companyId: 'a', round: 2, averageInventoryCostVnd: 10000 }],
  } })
  expect(premium.premiumVnd).toBe(30)
})

test('ERROR content without setup fields retains optional seams seed=11 week=1', () => {
  const old = ContentSchema.parse({ ...anPhuBeta, riskSetup: undefined, sectorSetup: undefined })
  const state = startMatch(createInitialState(config, old, seats), seats.map(row => ({ companyId: row.id,
    regionId: 'industrial', categoryId: 'C01' })), old, 30000)
  expect(state.riskState).toBeUndefined()
  expect(state.sectorState).toBeUndefined()
  expect(validateCommands(state, 'a', [switchCommand], old, config).rejected).toHaveLength(1)
  const legacy = createInitialState(fixtureMatchConfig, fixtureContentMini, seats)
  expect(legacy.riskState).toBeUndefined()
  expect(legacy.sectorState).toBeUndefined()
})
