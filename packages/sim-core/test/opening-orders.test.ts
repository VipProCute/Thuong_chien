import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureMatchConfig, MatchStateSchema, type Content, type GtOrder } from '@tc/contracts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { createRng, makeResolveWeek, marketModels, type MarketModel } from '../src/index.ts'

const players = [
  { id: 'player', name: 'Player', profile: 'PLAYER' as const },
  { id: 'cost_leader', name: 'Cost leader', profile: 'COST_LEADER' as const },
  { id: 'coverage_builder', name: 'Coverage builder', profile: 'COVERAGE_BUILDER' as const },
  { id: 'digital_optimizer', name: 'Digital optimizer', profile: 'DIGITAL_OPTIMIZER' as const },
]
const picks = players.map(player => ({ companyId: player.id, regionId: 'industrial', categoryId: 'C07' }))
const context = 'seed=1 week=1'
const setup = (content = fixtureContentMini, seats = players) => startMatch(createInitialState(fixtureMatchConfig, content, seats), picks.filter(pick => seats.some(seat => seat.id === pick.companyId)), content, 30000)

function twoSkus(): Content {
  const content = structuredClone(fixtureContentMini)
  content.skus.push({ ...content.skus[0], id: 'second_sku' })
  content.startingInventory[0].qty = 600
  content.startingInventory.push({ ...content.startingInventory[0], skuId: 'second_sku' })
  return content
}

describe('opening GT orders', () => {
  it(`ERROR seeds every partner × SKU equally without mutating setup ${context}`, () => {
    const content = twoSkus()
    const initial = createInitialState(fixtureMatchConfig, content, players)
    const before = structuredClone({ initial, content, picks })
    const state = startMatch(initial, picks, content, 30000)
    expect({ initial, content, picks }).toEqual(before)
    expect(state.gtOrders).toHaveLength(4 * 3 * 2)
    expect(new Set(state.gtOrders.map(order => order.id)).size).toBe(state.gtOrders.length)
    for (const company of state.companies) {
      for (const sku of content.skus) {
        const orders = state.gtOrders.filter(order => order.companyId === company.id && order.skuId === sku.id)
        expect(orders.map(order => order.outletId)).toEqual(company.partnerOutletIds)
        // No sales history: the same one-pack trial as normal reordering, capped by shelf share and stock.
        for (const order of orders) expect(order).toMatchObject({ qty: 1, remainingQty: 1, orderedDay: 0, deliveryDay: 1, receivableDays: 14, wholesalePriceVnd: 10000, shelfPriceVnd: 10900 })
        const stock = state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === company.id && lot.skuId === sku.id).reduce((sum, lot) => sum + lot.qty, 0)
        expect(orders.reduce((sum, order) => sum + order.qty, 0)).toBeLessThanOrEqual(stock)
      }
    }
    expect(MatchStateSchema.safeParse(state).success).toBe(true)
    expect(startMatch(initial, picks, content, 30000)).toEqual(state)
    const reversed = startMatch(createInitialState(fixtureMatchConfig, content, [...players].reverse()), [...picks].reverse(), content, 30000)
    expect(reversed.gtOrders).toEqual(state.gtOrders)
  })

  it.each([
    [0, []], [2, [1, 1]], [40, [1, 1, 1]],
  ])(`ERROR caps trials at stock %i while sharing scarce packs across outlets ${context}`, (stock, quantities) => {
    const content = structuredClone(fixtureContentMini)
    content.startingInventory[0].qty = stock
    const state = setup(content)
    for (const company of state.companies) {
      const orders = state.gtOrders.filter(order => order.companyId === company.id)
      expect(orders.map(order => order.qty)).toEqual(quantities)
      expect(orders.reduce((sum, order) => sum + order.qty, 0)).toBe(Math.min(stock, content.outlets.length))
    }
  })

  it.each(['shelf', 'credit'] as const)(`ERROR keeps scarce stock for a fillable outlet when the first has no %s ${context}`, unavailable => {
    const content = structuredClone(fixtureContentMini)
    content.startingInventory[0].qty = 1
    if (unavailable === 'shelf') content.outlets[0].shelfCapacityPacks = 0
    else content.outlets[0].creditLimitVnd = 0
    const state = setup(content, [players[0]])
    expect(state.gtOrders).toMatchObject([{ outletId: content.outlets[1].id, qty: 1 }])
    expect(state.gtOrders).toHaveLength(1)
  })

  it(`ERROR unstocked SKUs do not reserve shelf shares ${context}`, () => {
    const content = twoSkus()
    content.startingInventory = content.startingInventory.filter(lot => lot.skuId !== 'second_sku')
    content.outlets.forEach(outlet => { outlet.shelfCapacityPacks = 1 })
    const state = setup(content, [players[0]])
    expect(state.gtOrders.map(order => [order.skuId, order.qty])).toEqual(content.outlets.map(() => ['noodle_cup', 1]))
  })

  it(`ERROR sums multiple opening lots of a SKU before capping ${context}`, () => {
    const content = structuredClone(fixtureContentMini)
    content.startingInventory[0].qty = 0
    content.startingInventory.push({ ...content.startingInventory[0], qty: 3 })
    const state = setup(content)
    expect(state.gtOrders.filter(order => order.companyId === 'player').map(order => order.qty)).toEqual([1, 1, 1])
  })

  it(`ERROR uses one trial pack only when the supplier shelf share allows it ${context}`, () => {
    const content = structuredClone(fixtureContentMini)
    content.outlets.forEach((outlet, index) => { outlet.shelfCapacityPacks = [4, 3, 0][index] })
    const state = setup(content)
    for (const company of state.companies) expect(state.gtOrders.filter(order => order.companyId === company.id).map(order => [order.outletId, order.qty])).toEqual([['gt_factory_01', 1]])
  })

  it(`ERROR divides shelf space between categories before splitting suppliers ${context}`, () => {
    const content = structuredClone(fixtureContentMini)
    content.categories.push({ ...content.categories[0], id: 'other_category' })
    content.skus.push({ ...content.skus[0], id: 'other_sku', categoryId: 'other_category' })
    content.cohorts[0].weeklyDemandUnits.other_category = 1
    content.cohorts[0].weeklyEnvelopeVnd.other_category = 12000
    content.startingInventory[0].qty = 600
    content.startingInventory.push({ ...content.startingInventory[0], skuId: 'other_sku' })
    const initial = createInitialState(fixtureMatchConfig, content, players)
    content.outlets.forEach(outlet => { outlet.shelfCapacityPacks = 4 })
    const state = startMatch(initial, picks.map(pick => pick.companyId === 'digital_optimizer' ? { ...pick, categoryId: 'other_category' } : pick), content, 30000)
    expect(state.gtOrders).toHaveLength(content.outlets.length)
    for (const order of state.gtOrders) expect(order).toMatchObject({ companyId: 'digital_optimizer', qty: 1 })
  })

  it.each([[undefined, 10500], [1500, 11000]])(`ERROR matches indexed wholesale and reorder shelf rounding (markup %s) ${context}`, (outletMarkupBps, expectedShelfPrice) => {
    const content = structuredClone(fixtureContentMini)
    content.skus[0].wholesalePriceVnd = 10059
    if (outletMarkupBps !== undefined) content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 0, supplierBetaBps: 10000, outletMarkupBps }], localSupply: [] }
    content.outlets[0].receivableDays = 7
    const initial = createInitialState(fixtureMatchConfig, content, [players[0]])
    initial.companies[0].policies.priceIndexBps = 9573
    const state = startMatch(initial, [picks[0]], content, 30000)
    const order = state.gtOrders[0]
    expect(order).toMatchObject({ wholesalePriceVnd: 9600, shelfPriceVnd: expectedShelfPrice, receivableDays: 7 })
    const request = marketModels['logit-v2'].outletReorderDay({ day: 1, content, shelves: [], recentSales: [], openOrders: [], offers: [{ companyId: order.companyId, outletId: order.outletId, skuId: order.skuId, wholesalePriceVnd: order.wholesalePriceVnd }], rng: createRng(1) })[0]
    expect(request.shelfPriceVnd).toBe(order.shelfPriceVnd)
  })

  it(`ERROR shares reorder storage eligibility for ambient and chilled partners ${context}`, () => {
    const content = twoSkus()
    content.categories.push({ ...content.categories[0], id: 'chilled', storage: 'chilled' })
    content.cohorts[0].weeklyDemandUnits.chilled = 1
    content.cohorts[0].weeklyEnvelopeVnd.chilled = 12000
    content.skus[1].categoryId = 'chilled'
    content.outlets[1].storage = 'chilled'
    const seats = players.slice(0, 2)
    const choices = picks.slice(0, 2).map((pick, index) => ({ ...pick, categoryId: index ? 'chilled' : 'C07' }))
    const state = startMatch(createInitialState(fixtureMatchConfig, content, seats), choices, content, 30000)
    expect(state.gtOrders.filter(order => order.companyId === 'player').map(order => order.outletId)).toEqual(state.companies[0].partnerOutletIds)
    expect(state.gtOrders.filter(order => order.companyId === 'cost_leader').map(order => order.outletId)).toEqual([content.outlets[1].id])
    const requests = marketModels['logit-v2'].outletReorderDay({ day: 1, content, shelves: [], recentSales: [], openOrders: [],
      offers: state.companies.flatMap(company => company.partnerOutletIds.map(outletId => ({ companyId: company.id, outletId,
        skuId: company.id === 'player' ? content.skus[0].id : content.skus[1].id, wholesalePriceVnd: 10000 }))), rng: createRng(1) })
    expect(requests.map(order => [order.companyId, order.outletId]).sort()).toEqual(state.gtOrders.map(order => [order.companyId, order.outletId]).sort())
    content.startingInventory[1].qty = 1
    const scarce = startMatch(createInitialState(fixtureMatchConfig, content, seats), choices, content, 30000)
    expect(scarce.gtOrders.filter(order => order.companyId === 'cost_leader')).toMatchObject([{ outletId: content.outlets[1].id, qty: 1 }])
  })

  it.each([0, 9999, 10000, 40003, 50000, 80000])(`ERROR caps shared credit %i with deterministic whole-pack remainders ${context}`, credit => {
    const content = twoSkus()
    content.outlets.forEach(outlet => { outlet.creditLimitVnd = credit })
    const state = setup(content)
    const reversed = setup(content, [...players].reverse())
    expect(reversed.gtOrders).toEqual(state.gtOrders)
    for (const outlet of content.outlets) {
      const orders = state.gtOrders.filter(order => order.outletId === outlet.id)
      expect(orders.reduce((sum, order) => sum + order.qty * order.wholesalePriceVnd, 0)).toBe(Math.floor(credit / 10000) * 10000)
      if (credit === 10000) expect(orders).toMatchObject([{ companyId: 'cost_leader', skuId: 'noodle_cup', qty: 1 }])
      if (credit === 80000) expect(players.map(company => orders.filter(order => order.companyId === company.id).reduce((sum, order) => sum + order.qty, 0))).toEqual([2, 2, 2, 2])
    }
    const model: MarketModel = { ...marketModels['logit-v1'], sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [] }
    const result = makeResolveWeek({ 'logit-v1': model })(state, [], fixtureMatchConfig, content)
    expect(result.state.gtOrders).toEqual([])
    expect(result.state.inventoryLots.filter(lot => lot.location.kind === 'SHELF').reduce((sum, lot) => sum + lot.qty, 0)).toBe(state.gtOrders.reduce((sum, order) => sum + order.qty, 0))
    expect(result.state.receivables.reduce((sum, ar) => sum + ar.amountVnd, 0)).toBe(content.outlets.length * Math.floor(credit / 10000) * 10000)
    expect(result.ledger.filter(entry => entry.lines.some(line => line.account === 'revenue')).every(entry => entry.day === 1)).toBe(true)
  })

  it(`ERROR reserves one shared company credit budget across differently priced SKUs ${context}`, () => {
    const content = twoSkus()
    content.skus[1].wholesalePriceVnd = 15000
    content.outlets.forEach(outlet => { outlet.creditLimitVnd = 60000 })
    const state = setup(content)
    for (const company of state.companies) {
      for (const outlet of content.outlets) {
        const orders = state.gtOrders.filter(order => order.companyId === company.id && order.outletId === outlet.id)
        expect(orders.map(order => [order.skuId, order.qty])).toEqual(company.id === 'cost_leader'
          ? [['noodle_cup', 1], ['second_sku', 1]] : [['noodle_cup', 1]])
      }
    }
    expect(state.gtOrders.filter(order => order.outletId === content.outlets[0].id).reduce((sum, order) => sum + order.qty * order.wholesalePriceVnd, 0)).toBe(55000)
  })

  it(`ERROR handles free wholesale orders without consuming outlet credit ${context}`, () => {
    const content = structuredClone(fixtureContentMini)
    content.skus[0].wholesalePriceVnd = 1
    content.outlets.forEach(outlet => { outlet.creditLimitVnd = 0 })
    const state = setup(content)
    expect(state.gtOrders).toHaveLength(players.length * content.outlets.length)
    expect(state.gtOrders.every(order => order.qty > 0 && order.wholesalePriceVnd === 0)).toBe(true)
  })

  it(`ERROR rejects indexed price overflow ${context}`, () => {
    const content = structuredClone(fixtureContentMini)
    content.skus[0].wholesalePriceVnd = Number.MAX_SAFE_INTEGER
    const initial = createInitialState(fixtureMatchConfig, content, [players[0]])
    initial.companies[0].policies.priceIndexBps = 11000
    expect(() => startMatch(initial, [picks[0]], content, 30000)).toThrow('overflow')
  })
})

function observeDelivery(content: Content, limit?: number, withoutOrders = false) {
  const state = setup(content, [players[0]])
  if (withoutOrders) state.gtOrders = []
  const pending: { day: number; orders: GtOrder[] }[] = []
  const shelves: { day: number; qty: number; outlets: number }[] = []
  const model: MarketModel = { ...marketModels['logit-v1'],
    sellOutDay: input => {
      shelves.push({ day: input.day, qty: input.shelves.reduce((sum, shelf) => sum + shelf.qty, 0), outlets: new Set(input.shelves.filter(shelf => shelf.qty > 0).map(shelf => shelf.outletId)).size })
      return { sales: [], unmet: [], carry: {} }
    },
    outletReorderDay: input => {
      pending.push({ day: input.day, orders: structuredClone(input.openOrders) })
      return []
    },
  }
  const commands = limit === undefined ? [] : [{ companyId: 'player', command: { type: 'SET_GT_DELIVERY_LIMIT' as const, clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: limit } }]
  return { state, pending, shelves, result: makeResolveWeek({ 'logit-v1': model })(state, commands, fixtureMatchConfig, content) }
}

describe('opening order delivery uses the existing runner', () => {
  it(`ERROR ships opening stock on day 1 ${context}`, () => {
    const { state, result, shelves } = observeDelivery(fixtureContentMini)
    const ordered = state.gtOrders.reduce((sum, order) => sum + order.qty, 0)
    expect(shelves[0]).toEqual({ day: 1, qty: ordered, outlets: 3 })
    expect(result.report.clusterSku[0].delivered).toBe(ordered)
    expect(result.ledger.filter(entry => entry.lines.some(line => line.account === 'revenue')).every(entry => entry.day === 1)).toBe(true)
  })

  it(`ERROR retains zero-limit orders through day 2, expires on day 3 without ledger effects ${context}`, () => {
    const { state, result, pending } = observeDelivery(fixtureContentMini, 0)
    expect(pending.slice(0, 2).map(row => row.orders)).toEqual([state.gtOrders, state.gtOrders])
    expect(pending.slice(2).every(row => row.orders.length === 0)).toBe(true)
    expect(result.state.gtOrders).toEqual([])
    expect(result.state.receivables).toEqual([])
    expect(result.state.inventoryLots).toEqual(state.inventoryLots)
    expect(result.ledger).toEqual(observeDelivery(fixtureContentMini, 0, true).result.ledger)
    expect(result.report.revenue).toBe(0)
  })

  it(`ERROR respects a nonzero daily delivery limit ${context}`, () => {
    const { shelves, result } = observeDelivery(fixtureContentMini, 1)
    expect(shelves.map(row => row.qty)).toEqual([1, 2, 3, 3, 3, 3, 3])
    expect(result.report.clusterSku[0].delivered).toBe(3)
  })

  it(`ERROR respects warehouse and sales staff capacity ${context}`, () => {
    const content = structuredClone(fixtureContentMini)
    content.startingWorkforce.warehouse = content.startingWorkforce.sales = 1
    content.roles.find(role => role.role === 'warehouse')!.dailyCapacity = 2
    content.roles.find(role => role.role === 'sales')!.dailyCapacity = 3
    const { shelves, result } = observeDelivery(content)
    expect(shelves.map(row => row.qty)).toEqual([2, 3, 3, 3, 3, 3, 3])
    expect(shelves[0].outlets).toBe(2)
    expect(result.report.clusterSku[0].delivered).toBe(3)
    content.roles.find(role => role.role === 'warehouse')!.dailyCapacity = 1000
    content.roles.find(role => role.role === 'sales')!.dailyCapacity = 1
    expect(observeDelivery(content).shelves.map(row => row.qty)).toEqual([1, 2, 3, 3, 3, 3, 3])
  })
})
