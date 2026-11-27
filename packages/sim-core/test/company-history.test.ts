import { expect, it } from 'vitest'
import { MatchStateSchema, fixtureContentMini, fixtureInventoryCase, type MatchState } from '@tc/contracts'
import { makeResolveWeek, resolveWeek } from '../src/round.ts'
import type { MarketModel } from '../src/market/types.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { decideNpcCommands } from '../src/npc/index.ts'
import { createRng } from '../src/rng/index.ts'

for (const marketModel of ['logit-v1', 'logit-v2']) for (const npcModel of ['rules-v1', 'utility-v1']) {
  it(`ERROR tracking changes only history model=${marketModel} npc=${npcModel} seed=1 week=12`, () => {
    let legacy: MatchState = structuredClone(fixtureInventoryCase.state)
    let tracked = structuredClone(legacy)
    const config = { ...fixtureInventoryCase.config, marketModel }
    const before = structuredClone({ legacy, config, content: fixtureContentMini })
    for (let round = 1; round <= 12; round++) {
      const label = `ERROR history-reference seed=1 week=${round}`
      const prepare = (state: MatchState): MatchState => ({ ...state, round, phase: 'PREPARE', phaseDeadline: fixtureInventoryCase.state.phaseDeadline })
      const result = resolveWeek(prepare(legacy), [], config, fixtureContentMini)
      const input = prepare(tracked)
      const inputBefore = structuredClone(input)
      const observed = resolveWeek(input, [], { ...config, npcModel }, fixtureContentMini)
      expect(observed, label).toEqual(resolveWeek(input, [], { ...config, npcModel }, fixtureContentMini))
      expect(input, label).toEqual(inputBefore)
      const { companyHistory, ...economicState } = observed.state
      expect(economicState, label).toEqual(result.state)
      expect(observed.report, label).toEqual(result.report)
      expect(observed.ledger, label).toEqual(result.ledger)
      expect(observed.stateHash, label).not.toBe(result.stateHash)
      const rows = companyHistory![fixtureInventoryCase.companyId]
      expect(rows.map(row => row.round), label).toEqual(Array.from({ length: round }, (_, i) => i + 1))
      expect(rows.at(-1), label).toMatchObject({
        round, priceIndexBps: 10000,
        packsSold: observed.state.recentSales.reduce((sum, sale) => sum + sale.qty, 0), revenueVnd: observed.report.revenue,
      })
      expect(MatchStateSchema.safeParse(observed.state).success, label).toBe(true)
      legacy = result.state
      tracked = observed.state
    }
    expect(fixtureInventoryCase.state).toEqual(before.legacy)
    expect(fixtureContentMini).toEqual(before.content)
    expect(config).toEqual(before.config)
  })
}

const controlledModel: MarketModel = {
  id: 'controlled', claims: { priceMonotone: false }, outletReorderDay: () => [],
  sellOutDay: ({ carry }) => ({ sales: [], unmet: [], carry }),
}

it('ERROR per-company history separates sell-out, actual wholesale invoices and distinct stockout days seed=1 week=1', () => {
  const state = structuredClone(fixtureInventoryCase.state)
  const content = structuredClone(fixtureContentMini)
  content.clusters.push({ ...content.clusters[0], id: 'annex' })
  content.outlets[1].clusterId = 'annex'
  content.skus.push({ ...content.skus[0], id: 'other_sku' })
  content.market = { categories: [], localSupply: [{ clusterId: 'factory_gate', categoryId: 'C07', priceBps: 10000, dailyPacksPerSku: 2 }] }
  const player = state.companies[0]
  for (const [i, profile] of (['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'] as const).entries()) {
    const companyId = `npc_${i}`
    state.companies.push({ ...structuredClone(player), id: companyId, profile })
    state.ledgerBalances.push({ ...structuredClone(state.ledgerBalances[0]), companyId })
  }
  const opening = state.inventoryLots[0]
  state.inventoryLots.push(
    { ...opening, id: 'npc_stock', owner: { kind: 'COMPANY', companyId: 'npc_0' }, location: { kind: 'WAREHOUSE', companyId: 'npc_0', regionId: 'industrial' } },
    { ...opening, id: 'npc_other_stock', skuId: 'other_sku', owner: { kind: 'COMPANY', companyId: 'npc_0' }, location: { kind: 'WAREHOUSE', companyId: 'npc_0', regionId: 'industrial' } },
    ...[3, 5].map((qty, i) => ({ ...opening, id: `quiet_shelf_${i}`, qty, supplierCompanyId: 'npc_1', owner: { kind: 'OUTLET' as const, outletId: 'gt_factory_03' }, location: { kind: 'SHELF' as const, outletId: 'gt_factory_03' } })),
  )
  const order = state.gtOrders[0]
  state.gtOrders.push(
    { ...order, id: 'npc_order', companyId: 'npc_0', qty: 5, remainingQty: 5, wholesalePriceVnd: 7000 },
    { ...order, id: 'npc_other_order', companyId: 'npc_0', outletId: 'gt_factory_02', clusterId: 'annex', skuId: 'other_sku', qty: 5, remainingQty: 5, wholesalePriceVnd: 9000 },
  )
  state.recentSales.push({ day: 0, supplierCompanyId: player.id, skuId: 'noodle_cup', outletId: 'gt_factory_01', qty: 999 })
  state.ledgerBalances[1].balances.revenue = -123_000
  const model: MarketModel = { ...controlledModel, sellOutDay: ({ day, shelves, carry }) => ({
    carry, unmet: [], sales: day !== 1 ? [] : shelves.filter(shelf => shelf.qty > 0).map(shelf => {
      const qty = shelf.supplierCompanyId === player.id ? 20 : shelf.supplierCompanyId === 'npc_1' ? 3 : shelf.qty
      return { ...shelf, qty, clusterId: content.outlets.find(outlet => outlet.id === shelf.outletId)?.clusterId ?? 'factory_gate', shelfValueVnd: qty * shelf.shelfPriceVnd }
    }),
  }) }
  const resolve = makeResolveWeek({ controlled: model })
  const config = { ...fixtureInventoryCase.config, marketModel: model.id }
  const commands = [{ companyId: 'npc_0', command: { type: 'SET_PRICE_INDEX' as const, indexBps: 11000 } }]
  const before = structuredClone(state)
  const result = resolve(state, commands, { ...config, npcModel: 'utility-v1' }, content)
  const reference = resolve(state, commands, config, content)
  expect(result.report).toEqual(reference.report)
  expect(result.ledger).toEqual(reference.ledger)
  expect(result.report.clusterSku.every(row => row.stockoutDays === 0)).toBe(true)
  expect(result.state.companyHistory).toEqual({
    [player.id]: [{ round: 1, priceIndexBps: 10000, packsSold: 20, revenueVnd: 600_000, stockoutDays: 0 }],
    npc_0: [{ round: 1, priceIndexBps: 11000, packsSold: 10, revenueVnd: 80_000, stockoutDays: 7 }],
    npc_1: [{ round: 1, priceIndexBps: 10000, packsSold: 3, revenueVnd: 0, stockoutDays: 0 }],
    npc_2: [{ round: 1, priceIndexBps: 10000, packsSold: 0, revenueVnd: 0, stockoutDays: 0 }],
  })
  expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
  expect(state).toEqual(before)
})

it('ERROR shelf exhaustion on the last day counts once, not seven days seed=1 week=1', () => {
  const model: MarketModel = { ...controlledModel, sellOutDay: ({ day, shelves, carry }) => ({
    carry, unmet: [], sales: day !== 7 ? [] : shelves.filter(shelf => shelf.qty > 0).map(shelf => ({ ...shelf, clusterId: 'factory_gate', shelfValueVnd: shelf.qty * shelf.shelfPriceVnd })),
  }) }
  const result = makeResolveWeek({ controlled: model })(fixtureInventoryCase.state, [], { ...fixtureInventoryCase.config, marketModel: model.id, npcModel: 'rules-v1' }, fixtureContentMini)
  expect(result.state.companyHistory?.company_player[0]).toMatchObject({ stockoutDays: 1, packsSold: 60 })
})

it('ERROR global unmet demand does not imply an own stockout or change reporting seed=1 week=1', () => {
  const model: MarketModel = { ...controlledModel, sellOutDay: ({ carry }) => ({
    carry, sales: [], unmet: [
      { clusterId: 'factory_gate', skuId: 'noodle_cup', branch: 'LOST', qty: 1 },
      { clusterId: 'factory_gate', skuId: 'noodle_cup', branch: 'DEFERRED', qty: 1 },
    ],
  }) }
  const resolve = makeResolveWeek({ controlled: model })
  const config = { ...fixtureInventoryCase.config, marketModel: model.id }
  const tracked = resolve(fixtureInventoryCase.state, [], { ...config, npcModel: 'utility-v1' }, fixtureContentMini)
  expect(tracked.state.companyHistory?.company_player[0].stockoutDays).toBe(0)
  expect(tracked.report.clusterSku[0].stockoutDays).toBe(7)
  expect(tracked.report).toEqual(resolve(fixtureInventoryCase.state, [], config, fixtureContentMini).report)
})

it('ERROR no model leaves existing history untouched instead of appending seed=1 week=2', () => {
  const state = structuredClone(fixtureInventoryCase.state)
  state.round = 2
  state.companyHistory = { company_player: [{ round: 1, priceIndexBps: 9500, packsSold: 0, revenueVnd: 0, stockoutDays: 7 }] }
  const before = structuredClone(state.companyHistory)
  const result = resolveWeek(state, [], fixtureInventoryCase.config, fixtureContentMini)
  expect(result.state.companyHistory).toEqual(before)
  expect(state.companyHistory).toEqual(before)
})

it('ERROR history accepts company ids matching inherited object keys seed=1 week=1', () => {
  const config = { ...fixtureInventoryCase.config, npcModel: 'utility-v1' }
  const initial = createInitialState(config, fixtureContentMini, [
    { id: 'player', name: 'Player', profile: 'PLAYER' },
    { id: 'constructor', name: 'NPC', profile: 'COST_LEADER' },
  ])
  const state = startMatch(initial, initial.companies.map(company => ({ companyId: company.id, regionId: 'industrial', categoryId: 'C07' })), fixtureContentMini, 30000)
  state.companyHistory = {}
  expect(decideNpcCommands(state, 'constructor', fixtureContentMini, createRng(1), 'utility-v1').length).toBeGreaterThan(0)
  const result = resolveWeek(state, [], config, fixtureContentMini)
  expect(Object.hasOwn(result.state.companyHistory!, 'constructor')).toBe(true)
  expect(result.state.companyHistory!.constructor).toHaveLength(1)
  expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
})

it('ERROR legacy history-free hashes seed=1 week=12', () => {
  const hashes: Record<string, string[]> = {}
  for (const marketModel of [undefined, 'logit-v2']) {
    let state: MatchState = structuredClone(fixtureInventoryCase.state)
    const config = { ...fixtureInventoryCase.config, ...(marketModel ? { marketModel } : {}) }
    const modelHashes: string[] = hashes[marketModel ?? 'logit-v1'] = []
    for (let round = 1; round <= 12; round++) {
      const result = resolveWeek({ ...state, round, phase: 'PREPARE', phaseDeadline: fixtureInventoryCase.state.phaseDeadline }, [], config, fixtureContentMini)
      state = result.state
      expect(state, `ERROR no-history seed=1 week=${round}`).not.toHaveProperty('companyHistory')
      modelHashes.push(result.stateHash)
    }
  }
  // Captured before adding company-history tracking; independent of concurrently tuned content.
  expect(hashes).toMatchInlineSnapshot(`
    {
      "logit-v1": [
        "6b75f418",
        "e5a9b25a",
        "3d813615",
        "aa508dba",
        "4d888a86",
        "eddd48c4",
        "3445d09f",
        "9703a6a0",
        "b40b5c60",
        "4afeb8b7",
        "30b0368c",
        "a5aed0ac",
      ],
      "logit-v2": [
        "6b75f418",
        "e5a9b25a",
        "3d813615",
        "aa508dba",
        "4d888a86",
        "eddd48c4",
        "3445d09f",
        "9703a6a0",
        "b40b5c60",
        "4afeb8b7",
        "30b0368c",
        "a5aed0ac",
      ],
    }
  `)
})
