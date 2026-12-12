import { describe, expect, it } from 'vitest'
import { MAX_COMMAND_QTY, fixtureContentMini, type Content, type MatchState, type WeeklyReport } from '@tc/contracts'
import { createInitialState, startMatch, validateCommands } from '@tc/sim-core'
import { matchConfig, playerCommands } from '../src/match.ts'
import { servicePlayer } from '../src/service-player.ts'

function fixture() {
  const content = structuredClone(fixtureContentMini)
  const sku = content.skus[0]
  content.startingInventory[0].qty = 70
  content.suppliers = [
    { id: 'cheap', name: 'Cheap', offers: [{ skuId: sku.id, leadTimeDays: 4, unitCostVnd: 100, moq: 10 }] },
    { id: 'medium', name: 'Medium', offers: [{ skuId: sku.id, leadTimeDays: 2, unitCostVnd: 120, moq: 10 }] },
    { id: 'fast', name: 'Fast', offers: [{ skuId: sku.id, leadTimeDays: 1, unitCostVnd: 150, moq: 10 }] },
  ]
  const config = matchConfig(1, content)
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: sku.categoryId }], content, 30_000)
  state.inventoryLots = []
  state.purchaseOrders = []
  const report: WeeklyReport = { matchId: state.matchId, companyId: 'player', round: 1,
    kpi: { cash: state.companies[0].cash, profitLastWeek: 0, marketShareBps: null }, alerts: [], competitors: [],
    clusterSku: [{ clusterId: content.clusters[0].id, skuId: sku.id, delivered: 0, shelfSold: 0,
      warehouseStock: 0, shelfStock: 0, stockoutDays: 7, demandServedBps: 0 }],
    revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0 }
  return { content, state, report, sku, config }
}
function stock(state: MatchState, content: Content, qty: number) {
  state.inventoryLots = [{ id: 'stock', skuId: content.skus[0].id, qty, unitCostVnd: 100, costRemainderVnd: 0,
    owner: { kind: 'COMPANY', companyId: 'player' }, location: { kind: 'WAREHOUSE', companyId: 'player', regionId: 'industrial' },
    supplierCompanyId: null, receivedDay: 0, expiryDay: 180 }]
}
function pending(state: MatchState, content: Content, qty: number) {
  state.purchaseOrders = [{ id: 'pending', companyId: 'player', supplierId: 'cheap', skuId: content.skus[0].id,
    qty, unitCostVnd: 100, placedDay: 0, etaDay: 4, payableId: null }]
}

describe('T260a servicePlayer', () => {
  it('ERROR T404-service-target seed=1 week=2: omitted targets preserve legacy bytes; extras add stock once, within cash/space', () => {
    const { content, state, report, sku } = fixture()
    state.round = 2
    const legacy = [{ type: 'PLACE_PO', supplierId: 'fast', skuId: sku.id, qty: 220 }]
    for (const target of [undefined, {}, { [sku.id]: 0 }]) {
      expect(JSON.stringify(servicePlayer(state, content, report, 14, target))).toBe(JSON.stringify(legacy))
    }
    const extra = { [sku.id]: 70 }
    expect(servicePlayer(state, content, report, 14, extra)).toEqual([{ ...legacy[0], qty: 290 }])
    pending(state, content, 70)
    expect(servicePlayer(state, content, report, 14, extra)).toEqual([{ ...legacy[0], supplierId: 'cheap', qty: 250 }])
    state.purchaseOrders = []
    state.companies[0].warehouseCapacityUnits = 230
    expect(servicePlayer(state, content, report, 14, extra)).toEqual([{ ...legacy[0], qty: 230 }])
    state.companies[0].cash = 2 * state.companies[0].workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0) + 3000
    expect(servicePlayer(state, content, report, 14, extra)).toEqual([{ ...legacy[0], qty: 20 }])
    for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => servicePlayer(state, content, report, 14, { [sku.id]: value })).toThrow()
    }
  })

  it('ERROR T412-pack-floor seed=1 week=2: tiny measured pack demand is not floored by consumption units per pack', () => {
    const { content, state, report, sku } = fixture()
    state.round = 2
    report.clusterSku[0] = { ...report.clusterSku[0], shelfSold: 1, stockoutDays: 0 }
    const small = servicePlayer(state, content, report, 14)
    sku.pack.standardUnits = 500
    expect(servicePlayer(state, content, report, 14)).toEqual(small)
  })

  it('ERROR service-zero-recovery seed=1 week=2: empty warehouse and zero delivered/sold still replenish', () => {
    const { content, state, report, sku } = fixture()
    state.round = 2
    expect(playerCommands(state, content, report, 14)).toEqual([])
    expect(servicePlayer(state, content, report, 14)).toEqual([
      { type: 'PLACE_PO', supplierId: 'fast', skuId: sku.id, qty: 220 },
    ])
    expect(servicePlayer(state, content, undefined, 14)).toEqual(servicePlayer(state, content, report, 14))
    content.startingInventory = []
    expect(servicePlayer(state, content, report, 14).length).toBeGreaterThan(0)
    expect(servicePlayer(state, content, report, 0)).toEqual([])
  })

  it('ERROR service-demand seed=1 week=2: estimates own shelfSold plus censored-day unmet, never deliveries or all-seller fill', () => {
    const { content, state, report, sku } = fixture()
    report.clusterSku[0] = { ...report.clusterSku[0], delivered: 999, shelfSold: 80, stockoutDays: 3, demandServedBps: 1000 }
    // 80 sold / 4 observed days = 20/day; target = 20 * (1 + 7 + 14).
    expect(servicePlayer(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'fast', skuId: sku.id, qty: 440 }])
    report.clusterSku[0].delivered = 0
    report.clusterSku[0].demandServedBps = 10000
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ qty: 440 })
    report.clusterSku.push({ ...report.clusterSku[0], clusterId: 'other-cluster', shelfSold: 40, stockoutDays: 0 })
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ qty: 570 })
    report.clusterSku[0].stockoutDays = 7
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ qty: 1890 })
  })

  it('ERROR service-lead-choice seed=1 week=1: chooses cheapest on-time offer, otherwise fastest, with lead + review + cover', () => {
    const { content, state, report, sku } = fixture()
    stock(state, content, 15)
    expect(servicePlayer(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'fast', skuId: sku.id, qty: 210 }])
    stock(state, content, 25)
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ supplierId: 'medium', qty: 210 })
    stock(state, content, 50)
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ supplierId: 'cheap', qty: 200 })
    stock(state, content, 0)
    pending(state, content, 50)
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ supplierId: 'cheap', qty: 200 })
    pending(state, content, 300)
    expect(servicePlayer(state, content, report, 14)).toEqual([])
    content.suppliers.reverse()
    state.purchaseOrders = []
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ supplierId: 'fast', qty: 220 })
  })

  it('ERROR service-cash-cap seed=1 week=1: reserves two payrolls and existing POs before new MOQ-sized orders', () => {
    const { content, state, report, config } = fixture()
    const player = state.companies[0]
    const reserve = 2 * player.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0)
    pending(state, content, 10)
    player.cash = reserve + 1000 + 3100
    const commands = servicePlayer(state, content, report, 14)
    expect(commands).toMatchObject([{ supplierId: 'fast', qty: 20 }])
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    player.cash = reserve + 1000 + 900
    expect(servicePlayer(state, content, report, 14)).toEqual([])
    player.cash = reserve
    expect(servicePlayer(state, content, report, 14)).toEqual([])
  })

  it('ERROR service-capacity-cap seed=1 week=1: counts stock and pending capacity, caps before rounding MOQ', () => {
    const { content, state, report } = fixture()
    content.skus[0].pack.capacityUnits = 2
    stock(state, content, 5)
    pending(state, content, 10)
    state.companies[0].warehouseCapacityUnits = 85
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ qty: 20 })
    state.companies[0].warehouseCapacityUnits = 49
    expect(servicePlayer(state, content, report, 14)).toEqual([])
    state.companies[0].warehouseCapacityUnits = 20
    expect(servicePlayer(state, content, report, 14)).toEqual([])
  })

  it('ERROR service-shared-caps seed=1 week=1: shares cash and capacity with deterministic MOQ rounding', () => {
    const { content, state, report, sku } = fixture()
    content.skus.push({ ...sku, id: 'second-sku' })
    content.startingInventory.push({ ...content.startingInventory[0], skuId: 'second-sku' })
    for (const supplier of content.suppliers) supplier.offers.push({ ...supplier.offers[0], skuId: 'second-sku' })
    state.companies[0].warehouseCapacityUnits = 250
    expect(servicePlayer(state, content, report, 14)).toMatchObject([{ skuId: sku.id, qty: 130 }, { skuId: 'second-sku', qty: 120 }])
    const player = state.companies[0]
    player.warehouseCapacityUnits = 10000
    player.cash = 2 * player.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0) + 35000
    expect(servicePlayer(state, content, report, 14)).toMatchObject([{ skuId: sku.id, qty: 120 }, { skuId: 'second-sku', qty: 110 }])
  })

  it.each(['space', 'cash'] as const)('ERROR service-three-sku-%s seed=1 week=1: SKU1 alone exceeds space but all SKUs receive demand-proportional capacity', constraint => {
    const { content, state, report, sku, config } = fixture()
    content.skus = [2, 3, 4].map((capacityUnits, index) => ({ ...sku, id: `sku-${index}`, pack: { ...sku.pack, capacityUnits } }))
    content.startingInventory = content.skus.map((row, index) => ({ ...content.startingInventory[0], skuId: row.id, qty: 700 / 2 ** index }))
    content.suppliers = [{ id: 'supplier', name: 'Supplier', offers: content.skus.map((row, index) => ({
      skuId: row.id, leadTimeDays: 1, unitCostVnd: 100 * 2 ** index, moq: 5,
    })) }]
    report.clusterSku = content.skus.map((row, index) => ({ ...report.clusterSku[0], skuId: row.id, shelfSold: 700 / 2 ** index, stockoutDays: 0 }))
    const player = state.companies[0]
    player.warehouseCapacityUnits = constraint === 'space' ? 907 : 3000
    if (constraint === 'cash') player.cash = 2 * player.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0) + 60000
    const commands = servicePlayer(state, content, report, 14)
    expect(commands).toEqual(content.skus.map((row, index) => ({ type: 'PLACE_PO', supplierId: 'supplier', skuId: row.id, qty: 200 / 2 ** index })))
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    expect(servicePlayer(state, content, report, 14)).toEqual(commands)
  })

  it('ERROR service-target-redistribution seed=1 week=1: releases a satisfied SKU share to the remaining demand', () => {
    const { content, state, report, sku } = fixture()
    content.skus.push({ ...sku, id: 'second-sku' })
    content.startingInventory.push({ ...content.startingInventory[0], skuId: 'second-sku', qty: 700 })
    for (const supplier of content.suppliers) supplier.offers.push({ ...supplier.offers[0], skuId: 'second-sku' })
    stock(state, content, 190)
    state.companies[0].warehouseCapacityUnits = 1190
    expect(servicePlayer(state, content, report, 14)).toMatchObject([{ skuId: sku.id, qty: 60 }, { skuId: 'second-sku', qty: 940 }])
  })

  it('ERROR service-safe-products seed=1 week=1: demand and capacity products cannot overflow money or command bounds', () => {
    const { content, state, report, sku } = fixture()
    report.clusterSku[0].shelfSold = Number.MAX_SAFE_INTEGER
    content.skus[0].pack.capacityUnits = Number.MAX_SAFE_INTEGER
    state.companies[0].warehouseCapacityUnits = Number.MAX_SAFE_INTEGER
    content.suppliers = [{ id: 'free', name: 'Free', offers: [{ skuId: sku.id, leadTimeDays: 0, unitCostVnd: 0, moq: 1 }] }]
    expect(servicePlayer(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'free', skuId: sku.id, qty: 1 }])
    content.skus[0].pack.capacityUnits = 1
    content.suppliers[0].offers[0].unitCostVnd = Math.floor(Number.MAX_SAFE_INTEGER / 2)
    state.companies[0].cash = Number.MAX_SAFE_INTEGER
    expect(servicePlayer(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'free', skuId: sku.id, qty: 1 }])
  })

  it('ERROR service-command-cap seed=1 week=1: respects MAX_COMMAND_QTY, zero-cost offers and unavailable MOQs', () => {
    const { content, state, report } = fixture()
    content.startingInventory[0].qty = MAX_COMMAND_QTY
    state.companies[0].warehouseCapacityUnits = 10 * MAX_COMMAND_QTY
    content.suppliers[2].offers[0].unitCostVnd = 0
    expect(servicePlayer(state, content, report, 14)[0]).toMatchObject({ supplierId: 'fast', qty: MAX_COMMAND_QTY })
    content.suppliers.forEach(supplier => { supplier.offers[0].moq = MAX_COMMAND_QTY + 1 })
    expect(servicePlayer(state, content, report, 14)).toEqual([])
    content.suppliers = []
    expect(servicePlayer(state, content, report, 14)).toEqual([])
  })

  it('ERROR service-own-only seed=1 week=1: is pure, deterministic and never reads private market or rival quantities', () => {
    const { content, state, report } = fixture()
    const snapshot = structuredClone({ content, state, report })
    const commands = servicePlayer(state, content, report, 14)
    expect({ content, state, report }).toEqual(snapshot)
    const hidden = () => { throw new Error('ERROR service-hidden-read seed=1 week=1') }
    for (const key of ['marketCarry', 'marketMemory', 'researchState', 'riskState', 'recentSales', 'gtOrders']) Object.defineProperty(state, key, { get: hidden })
    for (const key of ['cohorts', 'market', 'events']) Object.defineProperty(content, key, { get: hidden })
    state.companies.push({ ...state.companies[0], id: 'rival', profile: 'COST_LEADER' })
    Object.defineProperty(state.companies[1], 'cash', { get: hidden })
    state.inventoryLots.push({ id: 'rival', skuId: content.skus[0].id, qty: 10, unitCostVnd: 0, costRemainderVnd: 0,
      owner: { kind: 'COMPANY', companyId: 'rival' }, location: { kind: 'WAREHOUSE', companyId: 'rival', regionId: 'industrial' },
      supplierCompanyId: null, receivedDay: 0, expiryDay: 180 })
    Object.defineProperty(state.inventoryLots[0], 'qty', { get: hidden })
    state.purchaseOrders.push({ id: 'rival', companyId: 'rival', supplierId: 'cheap', skuId: content.skus[0].id,
      qty: 10, unitCostVnd: 100, placedDay: 0, etaDay: 4, payableId: null })
    Object.defineProperty(state.purchaseOrders[0], 'qty', { get: hidden })
    expect(servicePlayer(state, content, report, 14)).toEqual(commands)
  })
})
