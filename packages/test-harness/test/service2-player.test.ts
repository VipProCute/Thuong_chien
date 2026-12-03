import { describe, expect, it } from 'vitest'
import { MAX_COMMAND_QTY, fixtureContentMini, type Content, type MatchState, type WeeklyReport } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { createInitialState, startMatch, validateCommands } from '@tc/sim-core'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import { servicePlayer } from '../src/service-player.ts'
import { service2Player } from '../src/service2-player.ts'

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
  state.gtOrders = []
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
function pending(state: MatchState, content: Content, qty: number, etaDay = 4) {
  state.purchaseOrders = [{ id: 'pending', companyId: 'player', supplierId: 'cheap', skuId: content.skus[0].id,
    qty, unitCostVnd: 100, placedDay: 0, etaDay, payableId: null }]
}
function request(state: MatchState, content: Content, remainingQty: number) {
  state.gtOrders.push({ id: `request-${state.gtOrders.length}`, companyId: 'player', outletId: content.outlets[0].id,
    clusterId: content.clusters[0].id, skuId: content.skus[0].id, qty: 1000, remainingQty,
    wholesalePriceVnd: 100, shelfPriceVnd: 120, orderedDay: 0, deliveryDay: 1, receivableDays: 14 })
}

describe('H04 service2Player', () => {
  it('ERROR service2-market-unmet seed=1 week=2: seven unmet days with positive own shelves never inflate demand', () => {
    const { content, state, report, sku } = fixture()
    state.round = 2
    report.clusterSku[0] = { ...report.clusterSku[0], shelfSold: 70, shelfStock: 100, delivered: 999 }
    state.inventoryLots.push({ id: 'shelf', skuId: sku.id, qty: 100, unitCostVnd: 100, costRemainderVnd: 0,
      owner: { kind: 'OUTLET', outletId: content.outlets[0].id }, location: { kind: 'SHELF', outletId: content.outlets[0].id },
      supplierCompanyId: 'player', receivedDay: 0, expiryDay: 180 })
    expect(service2Player(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'fast', skuId: sku.id, qty: 220 }])
    report.clusterSku[0].stockoutDays = 0
    report.clusterSku[0].demandServedBps = 10000
    report.clusterSku[0].delivered = 0
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ qty: 220 })
  })

  it('ERROR service2-demand seed=1 week=2: sums own sell-out across clusters plus remaining GT quantities, not original requests', () => {
    const { content, state, report, sku } = fixture()
    state.round = 2
    report.clusterSku[0].shelfSold = 80
    report.clusterSku.push({ ...report.clusterSku[0], clusterId: 'other-cluster', shelfSold: 40 })
    report.clusterSku.push({ ...report.clusterSku[0], skuId: 'other-sku', shelfSold: 999 })
    request(state, content, 20)
    request(state, content, 10)
    request(state, content, 0)
    state.gtOrders.push({ ...state.gtOrders[0], id: 'other-sku', skuId: 'other-sku', remainingQty: 999 })
    expect(service2Player(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'fast', skuId: sku.id, qty: 480 }])
    state.gtOrders = []
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ qty: 380 })
  })

  it('ERROR service2-zero-recovery seed=1 week=2: genuine zero own stock and sales recover from opening stock', () => {
    const { content, state, report, sku } = fixture()
    state.round = 2
    expect(state.inventoryLots).toEqual([])
    expect(service2Player(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'fast', skuId: sku.id, qty: 220 }])
    expect(service2Player(state, content, undefined, 14)).toEqual(service2Player(state, content, report, 14))
    request(state, content, 14)
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ qty: 50 })
    expect(service2Player(state, content, undefined, 14)[0]).toMatchObject({ qty: 50 })
    state.gtOrders = []
    content.startingInventory = []
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ qty: 10 })
    expect(service2Player(state, content, report, 0)).toEqual([])
  })

  it('ERROR service2-lead-choice seed=1 week=1: cheapest timely supplier wins, otherwise fastest, with the normal target', () => {
    const { content, state, report, sku } = fixture()
    for (const [qty, supplierId, target] of [[15, 'fast', 210], [25, 'medium', 210], [40, 'cheap', 210], [50, 'cheap', 200]] as const) {
      stock(state, content, qty)
      expect(service2Player(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId, skuId: sku.id, qty: target }])
    }
    content.suppliers.reverse()
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'cheap', qty: 200 })
  })

  it.each([1, 2] as const)('ERROR service2-eta-boundary seed=1 week=%i: pending arriving at the exact coverage boundary makes cheap timely', week => {
    const { content, state, report } = fixture()
    state.round = week
    const day = (week - 1) * 7 + 1
    stock(state, content, 20)
    pending(state, content, 50, day + 2)
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'cheap', qty: 180 })
    state.purchaseOrders[0].etaDay++
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'medium', qty: 160 })
    state.purchaseOrders[0].etaDay = day + 20
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'medium', qty: 160 })
  })

  it('ERROR service2-eta-gap seed=1 week=2: pending before the cheap arrival cannot erase an earlier stock gap', () => {
    const { content, state, report } = fixture()
    state.round = 2
    pending(state, content, 50, 11)
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'fast', qty: 170 })
    state.purchaseOrders[0].etaDay = 8
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'cheap', qty: 200 })
    state.purchaseOrders[0].etaDay = 7
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'cheap', qty: 200 })
    pending(state, content, 300, 8)
    expect(service2Player(state, content, report, 14)).toEqual([])
  })

  it('ERROR service2-cash-cap seed=1 week=1: reserves two payrolls and existing POs before MOQ-sized orders', () => {
    const { content, state, report, config } = fixture()
    const player = state.companies[0]
    const reserve = 2 * player.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0)
    pending(state, content, 10)
    player.cash = reserve + 1000 + 3100
    const commands = service2Player(state, content, report, 14)
    expect(commands).toMatchObject([{ supplierId: 'fast', qty: 20 }])
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    player.cash = reserve + 1000 + 900
    expect(service2Player(state, content, report, 14)).toEqual([])
    player.cash = reserve
    expect(service2Player(state, content, report, 14)).toEqual([])
  })

  it('ERROR service2-capacity-cap seed=1 week=1: counts stock and pending capacity before rounding MOQ', () => {
    const { content, state, report } = fixture()
    content.skus[0].pack.capacityUnits = 2
    stock(state, content, 5)
    pending(state, content, 10)
    state.companies[0].warehouseCapacityUnits = 85
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ qty: 20 })
    state.companies[0].warehouseCapacityUnits = 49
    expect(service2Player(state, content, report, 14)).toEqual([])
    state.companies[0].warehouseCapacityUnits = 20
    expect(service2Player(state, content, report, 14)).toEqual([])
  })

  it('ERROR service2-shared-caps seed=1 week=1: shares scarce resources with stable fractional-MOQ rounding', () => {
    const { content, state, report, sku } = fixture()
    content.skus.push({ ...sku, id: 'second-sku' })
    content.startingInventory.push({ ...content.startingInventory[0], skuId: 'second-sku' })
    for (const supplier of content.suppliers) supplier.offers.push({ ...supplier.offers[0], skuId: 'second-sku' })
    state.companies[0].warehouseCapacityUnits = 250
    expect(service2Player(state, content, report, 14)).toMatchObject([{ skuId: sku.id, qty: 130 }, { skuId: 'second-sku', qty: 120 }])
    const player = state.companies[0]
    player.warehouseCapacityUnits = 10000
    player.cash = 2 * player.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0) + 35000
    expect(service2Player(state, content, report, 14)).toMatchObject([{ skuId: sku.id, qty: 120 }, { skuId: 'second-sku', qty: 110 }])
  })

  it.each(['space', 'cash'] as const)('ERROR service2-three-sku-%s seed=1 week=1: preserves demand-proportional constrained allocations', constraint => {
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
    const commands = service2Player(state, content, report, 14)
    expect(commands).toEqual(content.skus.map((row, index) => ({ type: 'PLACE_PO', supplierId: 'supplier', skuId: row.id, qty: 200 / 2 ** index })))
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    expect(service2Player(state, content, report, 14)).toEqual(commands)
  })

  it('ERROR service2-target-redistribution seed=1 week=1: releases a satisfied SKU share to remaining demand', () => {
    const { content, state, report, sku } = fixture()
    content.skus.push({ ...sku, id: 'second-sku' })
    content.startingInventory.push({ ...content.startingInventory[0], skuId: 'second-sku', qty: 700 })
    for (const supplier of content.suppliers) supplier.offers.push({ ...supplier.offers[0], skuId: 'second-sku' })
    stock(state, content, 190)
    state.companies[0].warehouseCapacityUnits = 1190
    expect(service2Player(state, content, report, 14)).toMatchObject([{ skuId: sku.id, qty: 60 }, { skuId: 'second-sku', qty: 940 }])
  })

  it('ERROR service2-safe-products seed=1 week=1: uses exact products and respects command limits', () => {
    const { content, state, report, sku } = fixture()
    report.clusterSku[0].shelfSold = Number.MAX_SAFE_INTEGER
    request(state, content, 1000)
    content.skus[0].pack.capacityUnits = Number.MAX_SAFE_INTEGER
    state.companies[0].warehouseCapacityUnits = Number.MAX_SAFE_INTEGER
    content.suppliers = [{ id: 'free', name: 'Free', offers: [{ skuId: sku.id, leadTimeDays: 0, unitCostVnd: 0, moq: 1 }] }]
    expect(service2Player(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'free', skuId: sku.id, qty: 1 }])
    content.skus[0].pack.capacityUnits = 1
    content.suppliers[0].offers[0].unitCostVnd = Math.floor(Number.MAX_SAFE_INTEGER / 2)
    state.companies[0].cash = Number.MAX_SAFE_INTEGER
    expect(service2Player(state, content, report, 14)).toEqual([{ type: 'PLACE_PO', supplierId: 'free', skuId: sku.id, qty: 1 }])
  })

  it('ERROR service2-command-cap seed=1 week=1: handles zero-cost suppliers, impossible MOQs and invalid cover', () => {
    const { content, state, report } = fixture()
    content.startingInventory[0].qty = MAX_COMMAND_QTY
    state.companies[0].warehouseCapacityUnits = 10 * MAX_COMMAND_QTY
    content.suppliers[2].offers[0].unitCostVnd = 0
    expect(service2Player(state, content, report, 14)[0]).toMatchObject({ supplierId: 'fast', qty: MAX_COMMAND_QTY })
    content.suppliers.forEach(supplier => { supplier.offers[0].moq = MAX_COMMAND_QTY + 1 })
    expect(service2Player(state, content, report, 14)).toEqual([])
    content.suppliers = []
    expect(service2Player(state, content, report, 14)).toEqual([])
    for (const cover of [-1, 1.5, 53, NaN]) expect(() => service2Player(state, content, report, cover)).toThrow()
  })

  it('ERROR service2-staff-deficit seed=1 week=2: retains legacy staffing and reserves hires before purchases', () => {
    const { content, state, report, config } = fixture()
    state.round = 2
    state.companies[0].workforce.forEach(group => { group.headcount-- })
    state.companies[0].workforce = state.companies[0].workforce.filter(group => group.headcount)
    const commands = service2Player(state, content, report, 14)
    expect(commands.filter(command => command.type === 'HIRE')).toEqual(content.roles.map(row => ({ type: 'HIRE', role: row.role, count: 1 })))
    expect(commands).toEqual(servicePlayer(state, content, report, 14))
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
  })

  it.each([[49, 7, 0], [50, 7, 1], [49, 14, 1]] as const)(
    'ERROR service2-churn-lead seed=1 week=%i delay=%i: keeps the legacy visible-churn forecast', (week, delay, count) => {
      const content = loadContent('an-phu-beta')
      const config = matchConfig(1, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', 'neutral', 'integer', 'v2', 52)
      const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
        [{ companyId: 'player', regionId: 'industrial', categoryId: 'C01' }], content, 30_000)
      state.round = week
      const hrms = state.hrmsState!.companies[0]
      hrms.advanced = { policies: [], lastSettledWeek: week - 1, churnRemainders: [
        { regionId: 'industrial', role: 'warehouse', remainder: (week - 1) * 200 },
      ] }
      content.operations!.hrms!.staffingRules.find(row => row.role === 'warehouse')!.hireDelayDays = delay
      const snapshot = structuredClone({ state, content })
      const commands = service2Player(state, content, undefined, 14)
      expect(commands.filter(command => command.type === 'HIRE')).toEqual(count ? [{ type: 'HIRE', role: 'warehouse', count }] : [])
      expect(commands.filter(command => command.type === 'HIRE')).toEqual(servicePlayer(state, content, undefined, 14).filter(command => command.type === 'HIRE'))
      expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
      expect({ state, content }).toEqual(snapshot)
    })

  it('ERROR service2-own-only seed=1 week=2: is pure, deterministic and never reads engine-only history or rival quantities', () => {
    const { content, state, report } = fixture()
    state.round = 2
    request(state, content, 70)
    stock(state, content, 20)
    pending(state, content, 10, 10)
    const snapshot = structuredClone({ content, state, report })
    const commands = service2Player(state, content, report, 14)
    expect({ content, state, report }).toEqual(snapshot)
    const hidden = () => { throw new Error('ERROR service2-hidden-read seed=1 week=2') }
    for (const key of ['companyHistory', 'marketCarry', 'marketMemory', 'researchState', 'riskState', 'recentSales', 'scoring']) Object.defineProperty(state, key, { get: hidden })
    for (const key of ['cohorts', 'market', 'events']) Object.defineProperty(content, key, { get: hidden })
    for (const key of ['stockoutDays', 'demandServedBps', 'delivered']) Object.defineProperty(report.clusterSku[0], key, { get: hidden })
    state.companies.push({ ...state.companies[0], id: 'rival', profile: 'COST_LEADER' })
    Object.defineProperty(state.companies[1], 'cash', { get: hidden })
    state.inventoryLots.push({ ...state.inventoryLots[0], id: 'rival', owner: { kind: 'COMPANY', companyId: 'rival' },
      location: { kind: 'WAREHOUSE', companyId: 'rival', regionId: 'industrial' } })
    Object.defineProperty(state.inventoryLots[1], 'qty', { get: hidden })
    state.purchaseOrders.push({ ...state.purchaseOrders[0], id: 'rival', companyId: 'rival' })
    for (const key of ['qty', 'unitCostVnd', 'etaDay']) Object.defineProperty(state.purchaseOrders[1], key, { get: hidden })
    state.gtOrders.push({ ...state.gtOrders[0], id: 'rival', companyId: 'rival' })
    for (const key of ['remainingQty', 'skuId']) Object.defineProperty(state.gtOrders[1], key, { get: hidden })
    expect(service2Player(state, content, report, 14)).toEqual(commands)
    const foreign = { ...report, companyId: 'rival' }
    Object.defineProperty(foreign, 'clusterSku', { get: hidden })
    expect(service2Player(state, content, foreign, 14)).toEqual(service2Player(state, content, undefined, 14))
  })
})
