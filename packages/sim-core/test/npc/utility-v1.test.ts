import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, type MatchState } from '@tc/contracts'
import { decideNpcCommands, npcModels, pickNpcSetup } from '../../src/npc/index.ts'
import { estimateDemand } from '../../src/npc/utility-v1.ts'
import { createRng } from '../../src/rng/index.ts'
import { availableCash, validateCommands } from '../../src/validate.ts'

const profiles = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'] as const
const companyId = fixtureInventoryCase.companyId
const makeState = (profile: typeof profiles[number] = 'COST_LEADER'): MatchState => {
  const state = structuredClone(fixtureInventoryCase.state)
  state.companies[0]!.profile = profile
  return state
}
const decide = (state: MatchState, seed = 1, content = fixtureContentMini) => decideNpcCommands(state, companyId, content, createRng(seed), 'utility-v1')

describe('NPC utility-v1', () => {
  it.each(profiles)('ERROR preserves pinned rules-v1 commands for %s seed=1 week=1', profile => {
    const state = makeState(profile)
    const expected = [
      { type: 'SET_PRICE_INDEX', indexBps: profile === 'COST_LEADER' ? 9700 : 10000 },
      { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: profile === 'COST_LEADER' ? 60 : profile === 'COVERAGE_BUILDER' ? 50 : 35 },
      ...(profile === 'DIGITAL_OPTIMIZER' ? [] : [{ type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: profile === 'COST_LEADER' ? 90 : 50 }]),
      ...(profile === 'COVERAGE_BUILDER' ? [{ type: 'HIRE', role: 'sales', count: 1 }] : []),
    ]
    expect(decideNpcCommands(state, companyId, fixtureContentMini, createRng(1))).toEqual(expected)
    expect(decideNpcCommands(state, companyId, fixtureContentMini, createRng(1), 'rules-v1')).toEqual(expected)
    expect(pickNpcSetup(state, companyId, fixtureContentMini, createRng(1))).toEqual({ regionId: 'industrial', categoryId: 'C07' })
  })

  it('ERROR registry rejects unknown and inherited model ids seed=1 week=1', () => {
    expect(Object.keys(npcModels)).toEqual(['rules-v1', 'utility-v1', 'utility-v2', 'utility-v3'])
    for (const model of ['unknown', 'toString', '__proto__']) {
      expect(() => decideNpcCommands(makeState(), companyId, fixtureContentMini, createRng(1), model)).toThrow('Unknown NPC model')
      expect(() => pickNpcSetup(makeState(), companyId, fixtureContentMini, createRng(1), model)).toThrow('Unknown NPC model')
    }
  })

  it('ERROR recovers elasticity and excludes heavily censored rows seed=1 week=4', () => {
    const history = [9500, 10000, 10500, 11000].map(priceIndexBps => ({ priceIndexBps, packsSold: Math.round(10000 * (priceIndexBps / 10000) ** -2.4), stockoutDays: 0 }))
    history.push({ priceIndexBps: 9750, packsSold: 1, stockoutDays: 3 })
    const belief = estimateDemand(history, -1, 100)
    expect(Math.abs(belief.elasticity + 2.4)).toBeLessThan(0.3)
    expect(belief.q0).toBeCloseTo(10000, -1)
    expect(estimateDemand(history.slice(0, 2), -1.7, 100).elasticity).toBe(-1.7)
    expect(estimateDemand([{ priceIndexBps: 10000, packsSold: 0, stockoutDays: 0 }], -2, 80)).toEqual({ elasticity: -2, q0: 80 })
    expect(estimateDemand([history[0]!, history[0]!, history[0]!], -2, 80).elasticity).toBe(-2)
  })

  it.each(profiles)('ERROR %s deterministic, pure and fair to private state and hidden demand seed=7 week=1', profile => {
    const state = makeState(profile), snapshot = structuredClone(state)
    state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 100, revenueVnd: 1000000, stockoutDays: 0 }] }
    const before = structuredClone(state)
    const commands = decide(state, 7)
    expect(decide(state, 7)).toEqual(commands)
    expect(state).toEqual(before)
    const hidden = structuredClone(fixtureContentMini)
    hidden.cohorts = [{ ...hidden.cohorts[0]!, count: 999999, weeklyDemandUnits: { C07: 999999 } }]
    hidden.market = { categories: [], localSupply: [] }
    expect(decide(state, 7, hidden)).toEqual(commands)
    Object.defineProperty(hidden, 'cohorts', { get: () => { throw new Error('Hidden cohorts read') } })
    Object.defineProperty(hidden, 'market', { get: () => { throw new Error('Hidden market read') } })
    expect(decide(state, 7, hidden)).toEqual(commands)
    expect(pickNpcSetup(snapshot, companyId, hidden, createRng(7), 'utility-v1'))
      .toEqual(pickNpcSetup(snapshot, companyId, fixtureContentMini, createRng(7), 'utility-v1'))
    const rival = 'rival'
    state.companies.push({ ...state.companies[0]!, id: rival, cash: 0, policies: { priceIndexBps: 11000, prices: [], deliveryLimits: [], replenishment: [] } })
    state.companyHistory[rival] = [{ round: 1, priceIndexBps: 11000, packsSold: 999999, revenueVnd: 999999999, stockoutDays: 0 }]
    state.inventoryLots.push({ ...state.inventoryLots[0]!, id: 'rival_lot', owner: { kind: 'COMPANY', companyId: rival }, location: { kind: 'WAREHOUSE', companyId: rival, regionId: 'industrial' }, qty: 999999 })
    state.gtOrders.push({ ...state.gtOrders[0]!, id: 'rival_order', companyId: rival, qty: 999999, remainingQty: 999999 })
    state.purchaseOrders.push({ id: 'rival_po', companyId: rival, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 999999, unitCostVnd: 7000, placedDay: 0, etaDay: 1, payableId: null })
    state.recentSales.push({ day: 0, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: rival, qty: 999999 })
    state.payables.push({ id: 'rival_debt', companyId: rival, supplierId: 'wages', purchaseOrderId: 'rival_wages', amountVnd: 999999999, outstandingVnd: 999999999, dueDay: 1 })
    expect(decide(state, 7)).toEqual(commands)
  })

  it.each(profiles)('ERROR %s POs respect all cash, pending capacity and MOQ reservations seed=1 week=1', profile => {
    for (const seed of [1, 7, 42, 100]) for (const cash of [0, 70000, 10_000_000, 500_000_000]) for (const capacity of [100, 150, 12000]) {
      const state = makeState(profile), company = state.companies[0]!
      company.cash = cash
      company.warehouseCapacityUnits = capacity
      state.purchaseOrders.push({ id: 'future_po', companyId, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10, unitCostVnd: 7000, placedDay: 0, etaDay: 14, payableId: null })
      const commands = decide(state, seed)
      expect(validateCommands(state, companyId, commands, fixtureContentMini).rejected, `ERROR accepted seed=${seed} week=1`).toEqual([])
      const pos = commands.filter(command => command.type === 'PLACE_PO')
      const spend = pos.reduce((sum, po) => sum + po.qty * 7000, 0)
      expect(spend, `ERROR cash seed=${seed} week=1`).toBeLessThanOrEqual(Math.max(0, Number(availableCash(state, company)) - 1_000_000 - 70_000))
      expect(pos.reduce((sum, po) => sum + po.qty, 0), `ERROR capacity seed=${seed} week=1`).toBeLessThanOrEqual(Math.max(0, capacity - 110))
      for (const po of pos) expect(po.qty).toBeGreaterThanOrEqual(10)
    }
  })

  it('ERROR serves every partnered cluster and SKU within staff and requested limits seed=1 week=1', () => {
    const state = makeState(), content = structuredClone(fixtureContentMini)
    content.clusters.push({ id: 'second', regionId: 'industrial', name: 'Second' })
    content.outlets[1]!.clusterId = 'second'
    content.skus.push({ ...content.skus[0]!, id: 'second_sku' })
    state.gtOrders.push({ ...state.gtOrders[0]!, id: 'second_order', outletId: 'gt_factory_02', clusterId: 'second', qty: 5000, remainingQty: 5000 })
    const commands = decide(state, 1, content)
    const deliveries = commands.filter(command => command.type === 'SET_GT_DELIVERY_LIMIT')
    expect(deliveries).toHaveLength(4)
    expect(deliveries).toContainEqual({ type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 60 })
    expect(deliveries).toContainEqual({ type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'second', skuId: 'noodle_cup', maxPacksPerDay: 2000 })
    expect(validateCommands(state, companyId, commands, content).rejected).toEqual([])
  })

  it('ERROR setup scores public opportunity without named-region/category preferences seed=1 week=0', () => {
    const state = makeState(), content = structuredClone(fixtureContentMini)
    content.regions[0] = { ...content.regions[0]!, id: 'unnamed', name: 'X' }
    content.clusters[0]!.regionId = 'unnamed'
    content.categories[0] = { ...content.categories[0]!, id: 'generic', name: 'Y' }
    content.skus[0]!.categoryId = 'generic'
    content.regions.push({ ...content.regions[0]!, id: 'closed', open: false, weeklyRentVnd: 0 })
    expect(pickNpcSetup(state, companyId, content, createRng(1), 'utility-v1')).toEqual({ regionId: 'unnamed', categoryId: 'generic' })
    content.categories.push({ ...content.categories[0]!, id: 'better' })
    content.skus.push({ ...content.skus[0]!, id: 'better_sku', categoryId: 'better', wholesalePriceVnd: 20000 })
    content.suppliers[0]!.offers.push({ ...content.suppliers[0]!.offers[0]!, skuId: 'better_sku' })
    expect(pickNpcSetup(state, companyId, content, createRng(1), 'utility-v1').categoryId).toBe('better')
  })

  it('ERROR hires only profitable capacity with a funded payback window seed=1 week=2', () => {
    const state = makeState()
    state.round = 2
    state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 10000, revenueVnd: 100000000, stockoutDays: 0 }] }
    state.companies[0]!.workforce = state.companies[0]!.workforce.filter(group => group.role !== 'warehouse')
    expect(decide(state)).toContainEqual({ type: 'HIRE', role: 'warehouse', count: 1 })
    const content = structuredClone(fixtureContentMini)
    content.roles.find(role => role.role === 'warehouse')!.baseWeeklyWageVnd = 1_000_000_000
    expect(decide(state, 1, content).some(command => command.type === 'HIRE')).toBe(false)
    state.companies[0]!.cash = 0
    expect(decide(state).some(command => command.type === 'HIRE')).toBe(false)
    const salesState = makeState()
    salesState.round = 2
    salesState.companyHistory = state.companyHistory
    salesState.companies[0]!.workforce = salesState.companies[0]!.workforce.filter(group => group.role !== 'sales')
    const limitedSales = structuredClone(fixtureContentMini)
    limitedSales.roles.find(role => role.role === 'sales')!.dailyCapacity = 1
    expect(decide(salesState, 1, limitedSales)).toContainEqual({ type: 'HIRE', role: 'sales', count: 1 })
  })

  it('ERROR handles absent companies, suppliers, empty partners and free or oversized MOQ offers seed=1 week=1', () => {
    const state = makeState(), content = structuredClone(fixtureContentMini)
    expect(decideNpcCommands(state, 'missing', content, createRng(1), 'utility-v1')).toEqual([])
    state.companies[0]!.profile = 'PLAYER'
    expect(decide(state)).toEqual([])
    state.companies[0]!.profile = 'COST_LEADER'
    state.companies[0]!.partnerOutletIds = []
    expect(decide(state).some(command => command.type === 'SET_GT_DELIVERY_LIMIT')).toBe(false)
    content.suppliers = []
    expect(decide(state, 1, content).some(command => command.type === 'PLACE_PO')).toBe(false)
    content.suppliers = structuredClone(fixtureContentMini.suppliers)
    content.suppliers[0]!.offers[0]!.unitCostVnd = 0
    expect(validateCommands(state, companyId, decide(state, 1, content), content).rejected).toEqual([])
    content.suppliers[0]!.offers[0]!.moq = 1_000_001
    expect(decide(state, 1, content).some(command => command.type === 'PLACE_PO')).toBe(false)
  })

  it('ERROR seeded softmax explores multiple candidate prices seed=1 week=1', () => {
    const state = makeState('DIGITAL_OPTIMIZER')
    state.inventoryLots = []
    state.gtOrders = []
    state.companies[0]!.partnerOutletIds = []
    const prices = new Set(Array.from({ length: 32 }, (_, seed) => decide(state, seed).find(command => command.type === 'SET_PRICE_INDEX')!.indexBps))
    expect(prices.size).toBeGreaterThan(1)
  })

  it('ERROR median runtime over 100 calls is under 5 ms seed=1 week=1', () => {
    const state = makeState()
    for (let seed = 0; seed < 10; seed++) decide(state, seed)
    const times = Array.from({ length: 100 }, (_, seed) => {
      const start = performance.now()
      decide(state, seed)
      return performance.now() - start
    }).sort((a, b) => a - b)
    const median = (times[49]! + times[50]!) / 2
    process.stdout.write(`T79 utility-v1 median over 100 calls: ${median.toFixed(3)} ms\n`)
    expect(median).toBeLessThan(5)
  })
})
