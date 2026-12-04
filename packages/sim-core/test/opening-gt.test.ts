import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, WeeklyReportSchema, fixtureContentMini, fixtureMatchConfig, isBalanced, SEAT_UNAVAILABLE_REASON, type Content } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { loadContent } from '@tc/content'
import { runMatch } from '../../test-harness/src/match.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { openingGtTarget, outletReorderDay } from '../src/market/reorder.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { lcg, reorderInput, scenario, shelf, order } from './market/fixtures.ts'

const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }]
const packs = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
function opening(content: Content, players = seats) {
  const config = { ...fixtureMatchConfig, contentVersion: content.contentVersion, seed: 1, marketModel: 'logit-v3',
    priceMath: 'integer' as const, capacityRule: 'neutral' as const, stateRules: 'v2' as const }
  return { config, state: startMatch(createInitialState(config, content, players), players.map(row => ({ companyId: row.id,
    regionId: 'industrial', categoryId: content.categories[0].id })), content, 30000) }
}
const batch = (overrides: Partial<Content> = {}) => ContentSchema.parse({ ...fixtureContentMini, openingGtCoverDays: 14, ...overrides })

describe('T302 opt-in opening GT batch', () => {
  it('ERROR opening-gt stock is fair across outlets, integer, bounded and deterministic seed=1 week=0', () => {
    const content = batch({ startingInventory: [{ ...fixtureContentMini.startingInventory[0], qty: 8 }] })
    const before = structuredClone(content)
    const { state } = opening(content)
    expect(state.gtOrders.map(row => row.qty)).toEqual([3, 3, 2])
    expect(packs(state.inventoryLots)).toBe(8)
    expect(packs(state.gtOrders)).toBe(8)
    expect(opening(content).state).toEqual(state)
    const reversed = { ...content, outlets: [...content.outlets].reverse() }
    expect(opening(reversed).state).toEqual(state)
    expect(content).toEqual(before)
  })

  it('ERROR opening-gt shelf and shared credit caps release scarce stock seed=1 week=0', () => {
    const content = batch({ startingInventory: [{ ...fixtureContentMini.startingInventory[0], qty: 17 }],
      outlets: fixtureContentMini.outlets.map((row, i) => ({ ...row, shelfCapacityPacks: i === 0 ? 2 : 100,
        creditLimitVnd: i === 1 ? 0 : 1_000_000 })) })
    const { state } = opening(content)
    expect(state.gtOrders.map(row => [row.outletId, row.qty])).toEqual([
      [content.outlets[0].id, 2], [content.outlets[2].id, 15],
    ])
    const players = [...seats, { ...seats[0], id: 'b', name: 'B' }]
    const shared = opening(batch({ outlets: fixtureContentMini.outlets.map(row => ({ ...row,
      shelfCapacityPacks: 7, creditLimitVnd: 50_000 })) }), players).state
    for (const outlet of content.outlets) {
      const orders = shared.gtOrders.filter(row => row.outletId === outlet.id)
      expect(packs(orders)).toBe(5)
      expect(orders.reduce((sum, row) => sum + row.qty * row.wholesalePriceVnd, 0)).toBeLessThanOrEqual(50_000)
      expect(Math.abs(orders[0].qty - orders[1].qty)).toBeLessThanOrEqual(1)
    }
    expect(opening(batch({ outlets: fixtureContentMini.outlets.map(row => ({ ...row,
      shelfCapacityPacks: 7, creditLimitVnd: 50_000 })) }), [...players].reverse()).state.gtOrders).toEqual(shared.gtOrders)
  })

  it('ERROR opening-gt uses content group totals, pack sizes, catchments and shelf life seed=1 week=0', () => {
    const content = batch()
    content.cohorts[0].weeklyDemandByGroupMilliUnits = { C07: 42_000 }
    content.skus[0].pack.standardUnits = 2
    expect(openingGtTarget(content, content.outlets[0].id, content.skus[0].id)).toBe(14)
    content.skus[0].expiryDays = 3
    expect(openingGtTarget(content, content.outlets[0].id, content.skus[0].id)).toBe(3)
    content.cohorts[0].weeklyDemandByGroupMilliUnits.C07 = 0
    expect(opening(content).state.gtOrders).toEqual([])
    content.cohorts[0].clusterId = 'different_cluster'
    expect(openingGtTarget(content, content.outlets[0].id, content.skus[0].id)).toBe(0)
  })

  it('ERROR opening-gt rounds fractional demand once and rejects unsafe targets seed=1 week=0', () => {
    const content = batch()
    content.skus.push({ ...content.skus[0], id: 'alternative' })
    content.cohorts[0].weeklyDemandByGroupMilliUnits = { C07: 1 }
    expect(openingGtTarget(content, content.outlets[0].id, content.skus[0].id)).toBe(1)
    delete content.cohorts[0].weeklyDemandByGroupMilliUnits
    content.cohorts[0].count = Number.MAX_SAFE_INTEGER
    content.cohorts[0].weeklyDemandUnits.C07 = Number.MAX_SAFE_INTEGER
    expect(() => openingGtTarget(content, content.outlets[0].id, content.skus[0].id)).toThrow()
  })

  it('ERROR opening-gt shares shelf/credit across SKUs and cannot create orders without stock seed=1 week=0', () => {
    const content = batch()
    content.skus.push({ ...content.skus[0], id: 'second' })
    content.startingInventory.push({ ...content.startingInventory[0], skuId: 'second' })
    content.outlets.forEach(row => { row.shelfCapacityPacks = 7; row.creditLimitVnd = 50_000 })
    const state = opening(content).state
    for (const outlet of content.outlets) {
      const orders = state.gtOrders.filter(row => row.outletId === outlet.id)
      expect(packs(orders)).toBeLessThanOrEqual(7)
      expect(orders.reduce((sum, row) => sum + row.qty * row.wholesalePriceVnd, 0)).toBeLessThanOrEqual(50_000)
    }
    expect(opening(batch({ startingInventory: [] })).state.gtOrders).toEqual([])
    expect(opening(batch({ outlets: content.outlets.map(row => ({ ...row, shelfCapacityPacks: 0 })) })).state.gtOrders).toEqual([])
  })

  it('ERROR opening-gt honors explicit storage capabilities seed=1 week=0', () => {
    const content = batch()
    content.categories[0].storage = 'frozen'
    content.outlets.forEach(row => { row.storageCapabilities = { ambient: true, chilled: false, fresh: false, frozen: false } })
    // T313: a seat with no outlet able to take the category is now refused at setup.
    expect(() => opening(content)).toThrow(SEAT_UNAVAILABLE_REASON)
    content.outlets[1].storageCapabilities!.frozen = true
    expect(opening(content).state.gtOrders.map(row => row.outletId)).toEqual([content.outlets[1].id])
  })

  it('ERROR opening-gt first-week zero history shares the target and subtracts stock/orders seed=1 week=1', () => {
    const input = reorderInput({ content: { ...scenario(30), openingGtCoverDays: 14 }, day: 1, recentSales: [] })
    const target = openingGtTarget(input.content, input.content.outlets[0].id, 'noodle_cup')
    expect(target).toBe(140)
    expect(packs(outletReorderDay(input))).toBe(target)
    expect(packs(outletReorderDay({ ...input, shelves: [shelf({ qty: 20 })],
      openOrders: [order({ qty: 30, remainingQty: 30 })], rng: lcg(1) }))).toBe(90)
    expect(packs(outletReorderDay({ ...input, day: 7, rng: lcg(1) }))).toBe(target)
    expect(packs(outletReorderDay({ ...input, day: 8, rng: lcg(1) }))).toBe(1)
    expect(packs(outletReorderDay({ ...input, content: scenario(30), rng: lcg(1) }))).toBe(1)
    input.content.outlets[0].creditLimitVnd = 50_000
    expect(packs(outletReorderDay({ ...input, rng: lcg(1) }))).toBe(5)
  })

  it('ERROR opening-gt day1 conserves real warehouse packs under staff caps seed=1 week=1', () => {
    const content = batch({ roles: fixtureContentMini.roles.map(row => row.role === 'warehouse' ? { ...row, dailyCapacity: 2 } : row) })
    const { config, state } = opening(content)
    const initial = packs(state.inventoryLots)
    const day1: number[] = []
    const model = { ...marketModels['logit-v3'], id: 'observe-opening', sellOutDay: (input: Parameters<typeof marketModels['logit-v3']['sellOutDay']>[0]) => {
      if (input.day === 1) day1.push(packs(input.shelves))
      return { sales: [], unmet: [], carry: input.carry }
    }, outletReorderDay: () => [] }
    const resolve = makeResolveWeek({ [model.id]: model })
    const result = resolve({ ...state, phase: 'LOCKED', phaseDeadline: null }, [], { ...config, marketModel: model.id }, content)
    const delivered = result.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)
    const warehouse = packs(result.state.inventoryLots.filter(row => row.location.kind === 'WAREHOUSE'))
    const shelves = packs(result.state.inventoryLots.filter(row => row.location.kind === 'SHELF'))
    expect(day1[0]).toBe(4)
    expect(warehouse).toBe(initial - delivered)
    expect(shelves).toBe(delivered)
    expect(packs(result.state.inventoryLots)).toBe(initial)
    expect(result.ledger.every(isBalanced)).toBe(true)
    expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
  })

  it('ERROR opening-gt Beta seat sells beyond one pack per outlet and replays seed=1 week=1', () => {
    const content = ContentSchema.parse({ ...anPhuBeta, riskSetup: undefined, sectorSetup: undefined })
    const { config, state } = opening(content)
    let day1Shelf = 0, day1Sold = 0
    const base = marketModels['logit-v3']
    const resolve = makeResolveWeek({ ...marketModels, 'logit-v3': { ...base, sellOutDay: input => {
      const result = base.sellOutDay(input)
      if (input.day === 1) {
        day1Shelf = packs(input.shelves.filter(row => row.supplierCompanyId === 'a'))
        day1Sold = packs(result.sales.filter(row => row.supplierCompanyId === 'a'))
      }
      return result
    } } }, content.operations)
    const lock = { ...state, phase: 'LOCKED' as const, phaseDeadline: null }
    const result = resolve(lock, [], config, content)
    expect(day1Shelf).toBeGreaterThan(content.startingOutletCount * 3)
    expect(result.report.openingGtDay1).toMatchObject({ deliveredPacks: day1Shelf, shelfBeforeSalesPacks: day1Shelf,
      shelfAfterSalesPacks: day1Shelf - day1Sold, demandFulfilledPacks: day1Sold })
    expect(result.report.clusterSku.reduce((sum, row) => sum + row.shelfSold, 0)).toBeGreaterThan(content.startingOutletCount * 3)
    expect(result.report.clusterSku.some(row => row.shelfSold > content.startingOutletCount)).toBe(true)
    expect(resolve(JSON.parse(JSON.stringify(lock)), [], config, content)).toEqual(result)
    expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
    expect(WeeklyReportSchema.safeParse(result.report).success).toBe(true)
  }, 30_000)

  it.each([
    [1, 'e7b4edd1'], [2, '3a2ac956'], [3, '723d00a6'],
  ] as const)('ERROR opening-gt absent keeps existing M1 hash seed=%i week=1', (seed, golden) => {
    const content = loadContent('an-phu-m1')
    expect(content).not.toHaveProperty('openingGtCoverDays')
    const match = runMatch({ seed, weeks: 1, content })
    expect(match.stateHashes[0]).toBe(golden)
  })
})
