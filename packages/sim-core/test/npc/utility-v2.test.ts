import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureContentSeasonsEvents, fixtureInventoryCase, fixtureMatchConfig, type Command, type Content, type MatchState } from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup, NPC_PARAMS } from '../../src/npc/index.ts'
import { BETA_NPC_PARAMS, npcParams, profilePolicy } from '../../src/npc/utility-v2.ts'
import type { NpcProfile } from '../../src/npc/utility-v1.ts'
import { createRng } from '../../src/rng/index.ts'
import { availableCash, validateCommands } from '../../src/validate.ts'
import { roundCommands } from '../../src/run-round.ts'
import { eventSchedule, newsFor } from '../../src/events/index.ts'

const profiles: NpcProfile[] = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'LEAN_OPERATOR', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'BALANCED']
const companyId = fixtureInventoryCase.companyId
const config = { ...fixtureMatchConfig, npcModel: 'utility-v2', stateRules: 'v2' as const }
function makeState(profile: NpcProfile): MatchState {
  const state = structuredClone(fixtureInventoryCase.state)
  state.round = 2
  state.companies[0]!.profile = profile
  state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 1000, revenueVnd: 10_000_000, stockoutDays: 0 }] }
  state.inventoryLots = []
  state.gtOrders = []
  state.recentSales = [{ day: 7, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: companyId, qty: 1000 }]
  return state
}
function decide(state: MatchState, seed = 7, content: Content = fixtureContentMini) {
  return decideNpcCommands(state, companyId, content, createRng(seed), config.npcModel, config)
}
const qty = (commands: Command[]) => commands.filter(command => command.type === 'PLACE_PO').reduce((sum, command) => sum + command.qty, 0)

// Throwing getters prove hidden data is never read, rather than merely having no effect in one fixture.
function forbid(object: object, keys: string[]) {
  for (const key of keys) Object.defineProperty(object, key, { get: () => { throw new Error(`ERROR private-read ${key} seed=7 week=2`) } })
}

describe('seven-profile utility-v2 opt-in', () => {
  it('ERROR keeps the three-entry tuning interface and four independent parameter objects seed=7 week=2', () => {
    expect(Object.keys(NPC_PARAMS)).toEqual(['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'])
    expect(new Set(profiles.map(profile => JSON.stringify(npcParams(profile)))).size).toBe(7)
    const tuned = structuredClone(NPC_PARAMS)
    const params = BETA_NPC_PARAMS.LEAN_OPERATOR
    const saved = params.carryingWeight
    try {
      Object.assign(params, { carryingWeight: 1 })
      expect(NPC_PARAMS).toEqual(tuned)
    } finally { Object.assign(params, { carryingWeight: saved }) }
    for (const profile of Object.keys(NPC_PARAMS) as (keyof typeof NPC_PARAMS)[]) expect(npcParams(profile)).toBe(NPC_PARAMS[profile])
  })

  it('ERROR new policy is explicit and leaves T206 utility-v1 aliases byte-identical seed=7 week=2', () => {
    const aliases = { LEAN_OPERATOR: 'COST_LEADER', SERVICE_CHAMPION: 'COVERAGE_BUILDER', BRAND_BUILDER: 'DIGITAL_OPTIMIZER', BALANCED: 'COVERAGE_BUILDER' } as const
    for (const [profile, alias] of Object.entries(aliases)) {
      const state = makeState(profile as NpcProfile), legacy = makeState(alias)
      const run = (snapshot: MatchState, model: string) => {
        const rng = createRng(7)
        const commands = decideNpcCommands(snapshot, companyId, fixtureContentMini, rng, model)
        const setup = pickNpcSetup(snapshot, companyId, fixtureContentMini, rng, model)
        return JSON.stringify({ commands, setup, nextDraw: rng.nextU32() })
      }
      expect(run(state, 'utility-v1')).toBe(run(legacy, 'utility-v1'))
      expect(decideNpcCommands(state, companyId, fixtureContentMini, createRng(7))).toEqual(
        decideNpcCommands(state, companyId, fixtureContentMini, createRng(7), 'rules-v1'))
    }
  })

  it('ERROR gives every profile a distinct seeded command signature seed=1,7,42 week=2', () => {
    const signatures = profiles.map(profile => JSON.stringify([1, 7, 42].map(seed => decide(makeState(profile), seed))))
    expect(new Set(signatures).size).toBe(7)
    for (const seed of [1, 7, 42]) {
      expect(qty(decide(makeState('LEAN_OPERATOR'), seed))).toBeLessThan(qty(decide(makeState('SERVICE_CHAMPION'), seed)))
      const brandPrice = decide(makeState('BRAND_BUILDER'), seed).find(command => command.type === 'SET_PRICE_INDEX')!
      expect(brandPrice.indexBps).toBeGreaterThanOrEqual(10000)
    }
    expect(profilePolicy('LEAN_OPERATOR').covers).toEqual([7])
    expect(profilePolicy('SERVICE_CHAMPION').covers).toEqual([14, 21])
    expect(profilePolicy('BALANCED').covers).toEqual([10, 14])
  })

  it.each(profiles)('ERROR %s is pure, deterministic and uses only player-visible inputs seed=7 week=2', profile => {
    const state = makeState(profile), before = structuredClone(state)
    const content = structuredClone(fixtureContentMini), contentBefore = structuredClone(content)
    const commands = decide(state, 7, content)
    expect(decide(state, 7, content)).toEqual(commands)
    expect(state).toEqual(before)
    expect(content).toEqual(contentBefore)
    const setup = pickNpcSetup(state, companyId, content, createRng(7), config.npcModel)
    const rival = { ...structuredClone(state.companies[0]!), id: 'rival' }
    forbid(rival, ['cash', 'policies', 'workforce', 'warehouseCapacityUnits', 'regionId', 'categoryId', 'partnerOutletIds'])
    state.companies.unshift(rival)
    state.inventoryLots.push({ ...fixtureInventoryCase.state.inventoryLots[0]!, id: 'rival_lot', owner: { kind: 'COMPANY', companyId: 'rival' } })
    forbid(state.inventoryLots[0]!, ['qty', 'unitCostVnd', 'skuId'])
    state.gtOrders.push({ ...fixtureInventoryCase.state.gtOrders[0]!, companyId: 'rival' })
    forbid(state.gtOrders[0]!, ['qty', 'remainingQty', 'clusterId', 'outletId', 'skuId'])
    state.purchaseOrders.push({ id: 'rival_po', companyId: 'rival', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 100, unitCostVnd: 7000, placedDay: 0, etaDay: 14, payableId: null })
    forbid(state.purchaseOrders[0]!, ['qty', 'unitCostVnd', 'etaDay', 'skuId'])
    state.payables.push({ id: 'rival_debt', companyId: 'rival', supplierId: 'wages', purchaseOrderId: 'rival_wages', amountVnd: 1000, outstandingVnd: 1000, dueDay: 1 })
    forbid(state.payables[0]!, ['outstandingVnd', 'dueDay'])
    state.recentSales.push({ ...state.recentSales[0]!, supplierCompanyId: 'rival' })
    forbid(state.recentSales[1]!, ['qty', 'skuId'])
    forbid(state.companyHistory!, ['rival'])
    forbid(state, ['ledgerBalances', 'receivables', 'marketCarry', 'marketMemory', 'techState', 'channelsState', 'riskState', 'sectorState', 'researchState', 'financeState'])
    forbid(content, ['cohorts', 'market', 'onlineReach', 'events', 'eventRules'])
    expect(decide(state, 7, content)).toEqual(commands)
    expect(pickNpcSetup(state, companyId, content, createRng(7), config.npcModel)).toEqual(setup)
    expect(pickNpcSetup(state, companyId, content, createRng(7), config.npcModel,
      new Map([['industrial|C07', 7]]))).toEqual(setup)
  })

  it.each(profiles)('ERROR %s setup ignores secret seat choices but responds to public opportunity seed=7 week=0', profile => {
    const state = makeState(profile), content = structuredClone(fixtureContentMini)
    state.round = 0
    content.regions.push({ ...content.regions[0]!, id: 'other', name: 'Other' })
    content.clusters.push({ id: 'other_cluster', regionId: 'other', name: 'Other cluster' })
    content.outlets.push(...content.outlets.map(outlet => ({ ...outlet, id: `${outlet.id}_other`, clusterId: 'other_cluster' })))
    const pick = (model: string, taken?: ReadonlyMap<string, number>) => pickNpcSetup(state, companyId, content, createRng(7), model, taken)
    const baseline = pick(config.npcModel)
    const otherRegion = baseline.regionId === 'industrial' ? 'other' : 'industrial'
    const taken = new Map([[`${baseline.regionId}|C07`, 2], [`${otherRegion}|C07`, 1]])
    expect(pick(config.npcModel, taken)).toEqual(baseline)
    expect(pick('utility-v1', taken).regionId).toBe(otherRegion)
    content.regions.find(region => region.id === baseline.regionId)!.open = false
    expect(pick(config.npcModel).regionId).toBe(otherRegion)
  })

  it.each(profiles)('ERROR %s ignores unearned old history and responds to the free previous week seed=7 week=5', profile => {
    const state = makeState(profile)
    state.round = 5
    state.companyHistory![companyId]![0]!.round = 4
    const commands = decide(state)
    state.companyHistory![companyId]!.unshift({ round: 3, priceIndexBps: 9500, packsSold: 999999, revenueVnd: 999999999, stockoutDays: 0 })
    expect(decide(state)).toEqual(commands)
    state.companyHistory![companyId]!.at(-1)!.packsSold = 100
    expect(qty(decide(state))).toBeLessThan(qty(commands))
  })

  it.each(profiles)('ERROR %s reserves cash, debt, wages, pending stock and overflow before buying seed=1,7,42 week=2', profile => {
    for (const seed of [1, 7, 42]) for (const cash of [0, 10_000_000, 500_000_000]) {
      const state = makeState(profile), company = state.companies[0]!
      company.cash = cash
      company.warehouseCapacityUnits = 150
      state.inventoryLots = structuredClone(fixtureInventoryCase.state.inventoryLots)
      state.purchaseOrders.push({ id: 'future_po', companyId, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10, unitCostVnd: 7000, placedDay: 0, etaDay: 21, payableId: null })
      state.payables.push({ id: 'due', companyId, supplierId: 'wages', purchaseOrderId: 'wages', amountVnd: 100000, outstandingVnd: 100000, dueDay: 14 })
      const commands = decide(state, seed)
      expect(validateCommands(state, companyId, commands, fixtureContentMini, config).rejected, `ERROR legal seed=${seed} week=2`).toEqual([])
      expect(qty(commands), `ERROR capacity seed=${seed} week=2`).toBeLessThanOrEqual(40)
      expect(qty(commands) * 7000, `ERROR cash seed=${seed} week=2`).toBeLessThanOrEqual(Math.max(0, Number(availableCash(state, company)) - 1_000_000 - 70_000))
    }
    const expensive = structuredClone(fixtureContentMini)
    expensive.suppliers[0]!.offers[0]!.unitCostVnd = Number.MAX_SAFE_INTEGER
    const rich = makeState(profile)
    rich.companies[0]!.cash = Number.MAX_SAFE_INTEGER
    expect(qty(decide(rich, 7, expensive))).toBe(0)
  })

  it.each(profiles)('ERROR %s sees the same current news, not hidden effect magnitudes seed=7 week=4', profile => {
    const state = makeState(profile)
    state.round = 4
    const content = structuredClone(fixtureContentSeasonsEvents)
    const hidden = structuredClone(content)
    hidden.events![0]!.phases[0]!.effects[0]!.bps = 19000
    const cfg = { ...config, events: 'on' as const, startWeekOfYear: 1 }
    expect(newsFor(cfg, content, eventSchedule(cfg, content), state.round)).toEqual(newsFor(cfg, hidden, eventSchedule(cfg, hidden), state.round))
    expect(decideNpcCommands(state, companyId, hidden, createRng(7), cfg.npcModel, cfg)).toEqual(
      decideNpcCommands(state, companyId, content, createRng(7), cfg.npcModel, cfg))
  })

  it('ERROR all seven seats and human takeover go through the same validator seed=7 week=2', () => {
    const state = makeState('COST_LEADER')
    state.companies = profiles.map(profile => ({ ...structuredClone(state.companies[0]!), id: profile, profile }))
    state.companies.push({ ...structuredClone(state.companies[0]!), id: companyId, profile: 'PLAYER' })
    const original = structuredClone(state)
    const accepted = roundCommands(state, config, fixtureContentMini, [], new Set([companyId]))
    for (const company of state.companies) {
      const commands = decideNpcCommands(state, company.id, fixtureContentMini, createRng(7), config.npcModel, config,
        company.profile === 'PLAYER' ? 'COVERAGE_BUILDER' : undefined)
      const validated = validateCommands(state, company.id, commands, fixtureContentMini, config)
      expect(validated.rejected).toEqual([])
      expect(accepted.some(row => row.companyId === company.id)).toBe(true)
    }
    expect(state).toEqual(original)
    expect(decideNpcCommands(state, companyId, fixtureContentMini, createRng(7), config.npcModel, config)).toEqual([])
    expect(decideNpcCommands(state, 'missing', fixtureContentMini, createRng(7), config.npcModel, config)).toEqual([])
  })
})
