import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig, MAX_COMMAND_QTY, type Command, type Content, type MatchState } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { decideNpcCommands, pickNpcSetup } from '../src/npc/index.ts'
import { visibleV3History } from '../src/npc/utility-v3.ts'
import { publicSeatContribution } from '../src/npc/utility-v3-setup.ts'
import { estimateDemand, type NpcProfile } from '../src/npc/utility-v1.ts'
import { createRng } from '../src/rng/index.ts'
import { createTechState } from '../src/tech/lifecycle.ts'
import { validateCommands } from '../src/validate.ts'
import { setupPicks, roundCommands } from '../src/run-round.ts'
import { resolveWeek } from '../src/round.ts'

const companyId = fixtureInventoryCase.companyId
const config = { ...fixtureMatchConfig, npcModel: 'utility-v3', stateRules: 'v2' as const }
const profiles: NpcProfile[] = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'LEAN_OPERATOR', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'BALANCED']
function fixture(profile: NpcProfile = 'LEAN_OPERATOR') {
  const state = structuredClone(fixtureInventoryCase.state)
  state.round = 2
  state.companies[0]!.profile = profile
  state.inventoryLots = []
  state.gtOrders = []
  state.recentSales = [{ day: 7, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: companyId, qty: 70 }]
  state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 70, revenueVnd: 700000, stockoutDays: 0 }] }
  return state
}
const decide = (state: MatchState, content: Content = fixtureContentMini, seed = 7) =>
  decideNpcCommands(state, companyId, content, createRng(seed), config.npcModel, { ...config, contentVersion: content.contentVersion })
const purchases = (commands: Command[]) => commands.filter(row => row.type === 'PLACE_PO')
const price = (commands: Command[]) => commands.find(row => row.type === 'SET_PRICE_INDEX')!.indexBps
function stock(state: MatchState, qty: number, shelf = false) {
  state.inventoryLots.push({ ...structuredClone(fixtureInventoryCase.state.inventoryLots[0]!), id: shelf ? 'shelf' : 'stock', qty,
    ...(shelf ? { owner: { kind: 'OUTLET' as const, outletId: 'gt_factory_01' }, location: { kind: 'SHELF' as const, outletId: 'gt_factory_01' }, supplierCompanyId: companyId } : {}) })
}
function forbid(object: object, keys: string[]) {
  for (const key of keys) Object.defineProperty(object, key, { enumerable: true, get: () => { throw new Error(`ERROR hidden ${key} seed=7 week=2`) } })
}
function twoSeats() {
  const content = structuredClone(fixtureContentMini)
  content.regions.push({ ...content.regions[0]!, id: 'other', households: 4000 })
  content.clusters.push({ id: 'other_cluster', regionId: 'other', name: 'Other' })
  content.outlets.push(...content.outlets.map(outlet => ({ ...outlet, id: `${outlet.id}_other`, clusterId: 'other_cluster' })))
  return content
}

describe('utility-v3 public setup', () => {
  it('ERROR honours T87 public occupancy and the shared setup dispatcher seed=7 week=0', () => {
    const state = fixture(), content = twoSeats()
    const pick = (taken?: ReadonlyMap<string, number>) => pickNpcSetup(state, companyId, content, createRng(7), config.npcModel, taken)
    expect(pick().regionId).toBe('other')
    expect(pick(new Map([['industrial|C07', 1]]))).toEqual({ regionId: 'industrial', categoryId: 'C07' })
    expect(pick(new Map([['other|C07', 2]]))).toEqual({ regionId: 'industrial', categoryId: 'C07' })
    state.companies = [{ ...state.companies[0]!, profile: 'PLAYER' }, ...profiles.map((profile, i) => ({ ...state.companies[0]!, id: `npc${i}`, profile }))]
    const picks = setupPicks(state, config, content, { regionId: 'industrial', categoryId: 'C07' })
    // Once every eligible seat has two occupants the allocator may necessarily reuse them.
    expect(picks.slice(0, 4).map(row => row.regionId)).toEqual(['industrial', 'industrial', 'other', 'other'])
    expect(setupPicks(state, config, content, { regionId: 'industrial', categoryId: 'C07' })).toEqual(picks)
  })

  it('ERROR contribution uses footprint and public audience/fit rather than absolute pack margin seed=7 week=0', () => {
    const content = structuredClone(fixtureContentMini), state = fixture()
    content.regions[0]!.households = 4000
    content.categories.push({ ...content.categories[0]!, id: 'bulk' })
    content.skus.push({ ...content.skus[0]!, id: 'bulk_sku', categoryId: 'bulk', wholesalePriceVnd: 100000,
      pack: { label: 'large', standardUnits: 100, capacityUnits: 100 } })
    content.suppliers.push({ id: 'bulk_supplier', name: 'Bulk', offers: [{ skuId: 'bulk_sku', leadTimeDays: 2, unitCostVnd: 70000, moq: 1 }] })
    expect(publicSeatContribution(content, 'industrial', 'C07')!).toBeGreaterThan(publicSeatContribution(content, 'industrial', 'bulk')!)
    expect(pickNpcSetup(state, companyId, content, createRng(7), config.npcModel).categoryId).toBe('C07')
    const equivalent = structuredClone(content)
    equivalent.skus[1]!.pack = { label: 'same units', standardUnits: 1, capacityUnits: 1 }
    expect(pickNpcSetup(state, companyId, equivalent, createRng(7), config.npcModel).categoryId).toBe('bulk')
    const regions = twoSeats()
    expect(pickNpcSetup(state, companyId, regions, createRng(7), config.npcModel).regionId).toBe('other')
    regions.regions[1]!.households = regions.regions[0]!.households
    regions.categories[0]!.publicProfile!.regionFit = { industrial: 'HIGH', other: 'LOW' }
    expect(pickNpcSetup(state, companyId, regions, createRng(7), config.npcModel).regionId).toBe('industrial')
  })

  it('ERROR explicit storage capabilities admit cold seats and exclude unsupported seats seed=7 week=0', () => {
    const content = structuredClone(fixtureContentMini), state = fixture()
    content.categories[0]!.storage = 'chilled'
    expect(() => pickNpcSetup(state, companyId, content, createRng(7), config.npcModel)).toThrow('No eligible')
    for (const outlet of content.outlets) outlet.storageCapabilities = { ambient: true, chilled: true, frozen: false, fresh: false }
    expect(pickNpcSetup(state, companyId, content, createRng(7), config.npcModel)).toEqual({ regionId: 'industrial', categoryId: 'C07' })
    content.outlets[0]!.storageCapabilities!.chilled = false
    expect(() => pickNpcSetup(state, companyId, content, createRng(7), config.npcModel)).toThrow('No eligible')
  })
})

describe('utility-v3 entitled learning and price response', () => {
  function priceRecovery() {
    const state = fixture('COVERAGE_BUILDER'), content = structuredClone(fixtureContentMini)
    content.npcV3ProfileTuning = { COVERAGE_BUILDER: { priorElasticity: -2, shareWeight: 2300,
      lowPriceWeight: 0, carryingWeight: 0, cashPenaltyWeight: 0, tau: 1, covers: [7] } }
    state.recentSales[0]!.qty = 700
    state.companyHistory![companyId]![0]!.packsSold = 700
    state.companies[0]!.warehouseCapacityUnits = 2000
    content.outlets[0]!.shelfCapacityPacks = 10000
    stock(state, 2000)
    return { state, content }
  }

  it.each([3, 14, 180])('ERROR life=%i retailer target cover exerts no pressure and keeps highest-utility p100 selectable seed=7 week=2', life => {
    const { state, content } = priceRecovery()
    content.skus[0]!.expiryDays = life
    const commands = decide(state, content)
    expect(price(commands)).toBe(10000)
    const target = 700 * Math.min(14, life) / 7
    stock(state, target, true)
    expect(decide(state, content)).toEqual(commands)
    state.inventoryLots[1]!.qty = target / 2
    expect(decide(state, content)).toEqual(commands)
    expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
  })

  it('ERROR only excess retailer cover lowers the chosen price seed=7 week=2', () => {
    const { state, content } = priceRecovery()
    stock(state, 1400, true)
    expect(price(decide(state, content))).toBe(10000)
    state.inventoryLots[1]!.qty = 2800
    expect(price(decide(state, content))).toBe(9500)
  })

  it('ERROR excess shelf value overflow is rejected seed=7 week=2', () => {
    const { state, content } = priceRecovery()
    stock(state, Number.MAX_SAFE_INTEGER, true)
    expect(() => decide(state, content)).toThrow('NPC excess shelf value overflow')
  })

  it('ERROR no-sales trial stock, expired shelves and rival shelves exert no clearing pressure seed=7 week=2', () => {
    const { state, content } = priceRecovery()
    state.recentSales = []
    state.companyHistory![companyId]![0]!.packsSold = 0
    const commands = decide(state, content)
    stock(state, state.companies[0]!.partnerOutletIds.length, true)
    expect(decide(state, content)).toEqual(commands)
    state.inventoryLots[1]!.qty = 2800
    state.inventoryLots[1]!.expiryDay = 7
    expect(decide(state, content)).toEqual(commands)
    state.inventoryLots[1]!.expiryDay = 180
    state.inventoryLots[1]!.supplierCompanyId = 'rival'
    expect(decide(state, content)).toEqual(commands)
  })

  it('ERROR a previous floor price can recover with normal retailer cover seed=7 week=2', () => {
    const { state, content } = priceRecovery()
    state.companyHistory![companyId]![0]!.priceIndexBps = 9500
    state.companies[0]!.policies.priceIndexBps = 9500
    stock(state, 1400, true)
    expect(price(decide(state, content))).toBe(10000)
  })

  it('ERROR excess-cover penalty retains the full ordered price/cover grid and one softmax draw seed=7 week=2', () => {
    const { state, content } = priceRecovery()
    content.npcV3ProfileTuning!.COVERAGE_BUILDER!.tau = 10_000_000
    content.npcV3ProfileTuning!.COVERAGE_BUILDER!.covers = [7, 10]
    stock(state, 2800, true)
    const candidates = [9500, 9750, 10000, 10250, 10500, 10750, 11000].flatMap(index => {
      const weekly = 700 * (index / 10000) ** -2
      const contribution = weekly * (Math.floor(10000 * index / 10000 / 100) * 100 - 7000 - 300 + 2300)
      const utility = contribution - 1400 * 10000 * (index - 9500) / 10000
      return [utility, utility]
    })
    const best = Math.max(...candidates)
    const weights = candidates.map(utility => Math.exp((utility - best) / 10_000_000))
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    let cumulative = 0
    for (const [index, weight] of weights.entries()) {
      const draw = Math.floor((cumulative + weight / 2) / total * 0x1_0000_0000)
      let draws = 0
      const commands = decideNpcCommands(state, companyId, content, {
        nextU32: () => { draws++; return draw },
        nextInt: () => { throw new Error('ERROR unexpected integer draw seed=7 week=2') },
      }, config.npcModel, config)
      expect(price(commands)).toBe(9500 + Math.floor(index / 2) * 250)
      expect(draws).toBe(1)
      cumulative += weight
    }
  })

  it('ERROR chosen price falls when actual own shelf sell-through collapses seed=7 week=2', () => {
    const state = fixture('DIGITAL_OPTIMIZER'), content = structuredClone(fixtureContentMini)
    state.companies[0]!.warehouseCapacityUnits = 200000
    stock(state, 200000)
    state.companyHistory![companyId]![0]!.packsSold = 100000
    state.recentSales[0]!.qty = 100000
    expect(price(decide(state, content))).toBe(11000)
    state.companyHistory![companyId]![0] = { round: 1, priceIndexBps: 11000, packsSold: 1, revenueVnd: 11000, stockoutDays: 0 }
    state.recentSales[0]!.qty = 1
    stock(state, 1000, true)
    expect(price(decide(state, content))).toBe(9500)
    state.companyHistory![companyId]![0]!.packsSold = 0
    expect(price(decide(state, content))).toBe(9500)
  })

  it('ERROR DWH uses only captured entitled rounds; free history remains previous week seed=7 week=5', () => {
    const state = fixture(), content = structuredClone(fixtureContentMini)
    state.round = 5
    state.companyHistory = { [companyId]: [
      { round: 1, priceIndexBps: 9500, packsSold: 10000, revenueVnd: 95000000, stockoutDays: 0 },
      { round: 2, priceIndexBps: 10000, packsSold: 1000, revenueVnd: 10000000, stockoutDays: 0 },
      { round: 3, priceIndexBps: 10500, packsSold: 200, revenueVnd: 2100000, stockoutDays: 0 },
      { round: 4, priceIndexBps: 11000, packsSold: 10, revenueVnd: 110000, stockoutDays: 0 },
    ] }
    expect(visibleV3History(state, state.companies[0]!, content, config).map(row => row.round)).toEqual([4])
    const before = decide(state, content)
    state.companyHistory[companyId]![0]!.packsSold = 999999
    expect(decide(state, content)).toEqual(before)
    content.tech = structuredClone(betaTech)
    content.research = { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 }
    state.techState = createTechState({ seed: 7, content: content.tech, durationWeeks: 12 }, [companyId])
    const tech = state.techState.companies[0]!
    tech.shop.week = 5
    const dwh = content.tech.products.find(row => row.familyId === 'dwh')!
    tech.products = [{ productId: dwh.id, familyId: 'dwh', vendorId: dwh.vendorId, stars: 1, equipped: true,
      purchasePaymentsVnd: [10000000], lastUpkeepWeek: 4, suspendedFromWeek: null, arrears: [] }]
    state.researchState = { matchId: state.matchId, throughRound: 4, companies: [{ companyId, throughRound: 4,
      history: [1, 2, 3, 4].map(round => ({ companyId, round, sectors: [], cashVnd: 0, inventoryCostVnd: 0, receivablesVnd: 0, payablesVnd: 0, wagesVnd: 0, profitVnd: 0 })) }] }
    const entitled = visibleV3History(state, state.companies[0]!, content, config)
    expect(entitled.map(row => row.round)).toEqual([1, 2, 3, 4])
    expect(estimateDemand(entitled, -1.5, 70).elasticity).toBe(-8)
    const learnedCommands = decide(state, content)
    tech.products[0]!.equipped = false
    expect(decide(state, content)).not.toEqual(learnedCommands)
    tech.products[0]!.equipped = true
    state.round = 6; tech.shop.week = 6
    state.researchState.throughRound = 5; state.researchState.companies[0]!.throughRound = 5
    expect(visibleV3History(state, state.companies[0]!, content, config).map(row => row.round)).toEqual([2, 3, 4])
    state.round = 5; tech.shop.week = 5
    state.researchState.throughRound = 4; state.researchState.companies[0]!.throughRound = 4
    state.researchState.companies[0]!.history.shift()
    expect(visibleV3History(state, state.companies[0]!, content, config).map(row => row.round)).toEqual([2, 3, 4])
    tech.products[0]!.equipped = false
    expect(visibleV3History(state, state.companies[0]!, content, config).map(row => row.round)).toEqual([4])
    tech.products[0]!.equipped = true
    tech.products[0]!.suspendedFromWeek = 5
    expect(visibleV3History(state, state.companies[0]!, content, config).map(row => row.round)).toEqual([4])
  })
})

describe('utility-v3 arrival-aware supply', () => {
  function supply() {
    const state = fixture(), content = structuredClone(fixtureContentMini)
    content.suppliers = [
      { id: 'cheap', name: 'Cheap', offers: [{ skuId: 'noodle_cup', leadTimeDays: 5, unitCostVnd: 7000, moq: 10 }] },
      { id: 'fast', name: 'Fast', offers: [{ skuId: 'noodle_cup', leadTimeDays: 2, unitCostVnd: 8000, moq: 10 }] },
    ]
    return { state, content }
  }
  it('ERROR cheapest before projected stockout, otherwise fastest; lead plus review plus cover target seed=7 week=2', () => {
    const { state, content } = supply()
    stock(state, 60)
    expect(purchases(decide(state, content))[0]!.supplierId).toBe('cheap')
    state.inventoryLots[0]!.qty = 30
    expect(purchases(decide(state, content))[0]!.supplierId).toBe('fast')
    state.inventoryLots = []
    expect(purchases(decide(state, content))[0]!.supplierId).toBe('fast')
    const one = structuredClone(content)
    one.suppliers = [one.suppliers[0]!]
    const short = purchases(decide(state, one))[0]!.qty
    one.suppliers[0]!.offers[0]!.leadTimeDays = 12
    expect(purchases(decide(state, one))[0]!.qty).toBeGreaterThan(short)
    const selectedPrice = price(decide(state, content))
    const weekly = 70 * (selectedPrice / 10000) ** -1.5
    expect(purchases(decide(state, content))[0]!.qty).toBe(Math.ceil(weekly / 7 * (2 + 7 + 7) / 10) * 10)
  })

  it('ERROR timely pending arrivals prevent a gap but a large late PO does not erase bridge stock seed=7 week=2', () => {
    const { state, content } = supply()
    stock(state, 30)
    const pending = { id: 'pending', companyId, supplierId: 'cheap', skuId: 'noodle_cup', qty: 100, unitCostVnd: 7000, placedDay: 0, etaDay: 10, payableId: null }
    state.purchaseOrders = [pending]
    expect(purchases(decide(state, content))[0]!.supplierId).toBe('cheap')
    pending.etaDay = 30
    expect(purchases(decide(state, content))[0]!.supplierId).toBe('fast')
    pending.qty = 2000
    pending.etaDay = 20 // Inside the target horizon, but after stockout.
    expect(purchases(decide(state, content)).length).toBeGreaterThan(0)
  })

  it('ERROR zero and heavily censored weeks recover rather than becoming absorbing zero demand seed=7 week=2', () => {
    const { state, content } = supply()
    state.recentSales = []
    state.companyHistory![companyId]![0]!.packsSold = 0
    expect(purchases(decide(state, content))[0]!.qty).toBeGreaterThan(0)
    state.companyHistory![companyId]![0]!.packsSold = 1
    state.companyHistory![companyId]![0]!.stockoutDays = 7
    expect(purchases(decide(state, content))[0]!.qty).toBeGreaterThanOrEqual(30)
  })

  it('ERROR multiple SKUs share cash and footprint reservations including pending purchases seed=7 week=2', () => {
    const { state, content } = supply()
    content.skus.push({ ...content.skus[0]!, id: 'second', pack: { label: 'two units', standardUnits: 1, capacityUnits: 2 } })
    content.suppliers.forEach(row => row.offers.push({ ...row.offers[0]!, skuId: 'second' }))
    state.companies[0]!.cash = 8_000_000
    state.companies[0]!.warehouseCapacityUnits = 50
    state.purchaseOrders = [{ id: 'later', companyId, supplierId: 'cheap', skuId: 'second', qty: 5, unitCostVnd: 7000, placedDay: 0, etaDay: 30, payableId: null }]
    const commands = decide(state, content)
    const pos = purchases(commands)
    expect(pos.reduce((sum, row) => sum + row.qty * content.suppliers.find(s => s.id === row.supplierId)!.offers.find(o => o.skuId === row.skuId)!.unitCostVnd, 0)).toBeLessThanOrEqual(565000)
    expect(pos.reduce((sum, row) => sum + row.qty * content.skus.find(s => s.id === row.skuId)!.pack.capacityUnits, 0)).toBeLessThanOrEqual(40)
    expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
  })

  it('ERROR MOQ, cash, incoming space and integer overflow caps share one reservation seed=7 week=2', () => {
    const { state, content } = supply()
    state.companies[0]!.warehouseCapacityUnits = 25
    content.suppliers[1]!.offers[0]!.moq = 10
    const commands = decide(state, content)
    expect(purchases(commands)[0]!.qty).toBe(20)
    expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
    state.companies[0]!.warehouseCapacityUnits = 9
    expect(purchases(decide(state, content))).toEqual([])
    state.companies[0]!.warehouseCapacityUnits = 12000
    state.companies[0]!.cash = 7_500_000 // 6.4M wages + 1M rent leaves only 100k.
    expect(purchases(decide(state, content)).reduce((sum, row) => sum + row.qty * content.suppliers.find(s => s.id === row.supplierId)!.offers[0]!.unitCostVnd, 0)).toBeLessThanOrEqual(100000)
    state.companies[0]!.cash = 0
    expect(purchases(decide(state, content))).toEqual([])
    state.companies[0]!.cash = Number.MAX_SAFE_INTEGER
    content.suppliers.forEach(row => { row.offers[0]!.unitCostVnd = Number.MAX_SAFE_INTEGER })
    expect(purchases(decide(state, content))).toEqual([])
  })
})

describe('utility-v3 GT delivery caps', () => {
  it.each([180, 3])('ERROR no opening requests leave new daily orders deliverable with SKU life=%i seed=7 week=2', expiryDays => {
    const state = fixture(), content = structuredClone(fixtureContentMini)
    state.companies[0]!.profile = 'PLAYER'
    state.companies[0]!.policies.deliveryLimits = []
    content.skus[0]!.expiryDays = expiryDays
    stock(state, 100)
    state.inventoryLots[0]!.receivedDay = 8
    state.inventoryLots[0]!.expiryDay = 8 + expiryDays
    const roundConfig = { ...config, seed: 7, capacityRule: 'neutral' as const }
    const before = structuredClone({ state, content })
    const commands = decideNpcCommands(state, companyId, content, createRng(7), config.npcModel, roundConfig, 'LEAN_OPERATOR')
    expect(state.gtOrders).toEqual([])
    expect(commands.filter(row => row.type === 'SET_GT_DELIVERY_LIMIT')).toEqual([])
    expect(validateCommands(state, companyId, commands, content, roundConfig).rejected).toEqual([])
    const result = resolveWeek(state, commands.map(command => ({ companyId, command })), roundConfig, content)
    expect(result.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBeGreaterThan(0)
    expect(result.state.companies[0]!.policies.deliveryLimits).toEqual([])
    expect({ state, content }).toEqual(before)
  })

  it('ERROR positive opening requests do not create a new snapshot cap seed=7 week=2', () => {
    const state = fixture()
    state.companies[0]!.policies.deliveryLimits = []
    state.gtOrders = structuredClone(fixtureInventoryCase.state.gtOrders)
    expect(decide(state).filter(row => row.type === 'SET_GT_DELIVERY_LIMIT')).toEqual([])
  })

  it.each([
    [180, 0, 2500, 2500],
    [3, 0, 120, 120],
    [180, 5, 120, 120],
    [180, 0, MAX_COMMAND_QTY + 1, MAX_COMMAND_QTY],
    [180, 120, 120, null],
    [180, 200, 120, null],
    [180, 0, 0, null],
    [180, 60, 0, null],
  ] as const)('ERROR existing cap life=%i old=%i opening=%i only lifts to a larger legal value seed=7 week=2', (expiryDays, oldCap, requested, expected) => {
    const state = fixture(), content = structuredClone(fixtureContentMini)
    content.skus[0]!.expiryDays = expiryDays
    state.companies[0]!.policies.deliveryLimits[0]!.maxPacksPerDay = oldCap
    state.gtOrders = requested ? [{ ...structuredClone(fixtureInventoryCase.state.gtOrders[0]!),
      qty: requested, remainingQty: requested, orderedDay: 7, deliveryDay: 8 }] : []
    const before = structuredClone({ state, content }), commands = decide(state, content)
    expect(commands.filter(row => row.type === 'SET_GT_DELIVERY_LIMIT')).toEqual(expected === null ? [] : [
      { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: expected },
    ])
    expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
    expect({ state, content }).toEqual(before)
    if (oldCap === 0 && requested === 0) expect(validateCommands(state, companyId, [
      { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 1 },
    ], content, config).rejected).toHaveLength(1)
  })
})

describe('utility-v3 registry fairness and determinism', () => {
  it.each(profiles)('ERROR %s same player-visible inputs produce same pure legal commands seed=7 week=2', profile => {
    const state = fixture(profile), content = structuredClone(fixtureContentMini)
    const before = structuredClone({ state, content })
    const commands = decide(state, content)
    expect(decide(state, content)).toEqual(commands)
    expect({ state, content }).toEqual(before)
    const setup = pickNpcSetup(state, companyId, content, createRng(7), config.npcModel)
    const rival = { ...state.companies[0]!, id: 'rival' }
    forbid(rival, ['cash', 'regionId', 'categoryId', 'partnerOutletIds', 'workforce', 'policies'])
    state.companies.push(rival)
    const otherLot = { ...fixtureInventoryCase.state.inventoryLots[0]!, owner: { kind: 'COMPANY' as const, companyId: 'rival' } }
    forbid(otherLot, ['qty', 'skuId', 'unitCostVnd'])
    state.inventoryLots.push(otherLot)
    const otherPo = { id: 'rival_po', companyId: 'rival', supplierId: 'cheap', skuId: 'noodle_cup', qty: 100, unitCostVnd: 7000, placedDay: 0, etaDay: 30, payableId: null }
    forbid(otherPo, ['qty', 'skuId', 'unitCostVnd', 'etaDay'])
    state.purchaseOrders.push(otherPo)
    forbid(state.companyHistory!, ['rival'])
    forbid(state, ['marketCarry', 'marketMemory', 'scoring'])
    forbid(content, ['cohorts', 'market', 'onlineReach', 'events', 'eventRules'])
    expect(decide(state, content)).toEqual(commands)
    expect(pickNpcSetup(state, companyId, content, createRng(7), config.npcModel)).toEqual(setup)
    expect(validateCommands(before.state, companyId, commands, before.content, config).rejected).toEqual([])
    expect(commands.length).toBeLessThanOrEqual(50)
  })

  it('ERROR real dispatcher and player takeover share the model without changing player identity seed=7 week=2', () => {
    const state = fixture()
    const commands = roundCommands(state, config, fixtureContentMini, [])
    expect(commands.length).toBeGreaterThan(0)
    state.companies[0]!.profile = 'PLAYER'
    expect(decide(state)).toEqual([])
    expect(roundCommands(state, config, fixtureContentMini, [], new Set([companyId])).length).toBeGreaterThan(0)
    expect(state.companies[0]!.profile).toBe('PLAYER')
  })
})
