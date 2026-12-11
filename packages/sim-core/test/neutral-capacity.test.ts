import { describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, isBalanced, MatchStateSchema, type MatchConfig } from '@tc/contracts'
import { createRng, makeResolveWeek, marketModels } from '../src/index.ts'
import { allocateSharedCapacity } from '../src/market/allocation.ts'
import { seedFor } from '../src/rng/index.ts'

vi.mock('../src/rng/index.ts', { spy: true })

const resolve = makeResolveWeek({ 'logit-v1': { ...marketModels['logit-v1'],
  sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [],
} })
const setup = () => {
  const state = structuredClone(fixtureInventoryCase.state), content = structuredClone(fixtureContentMini)
  const company = state.companies[0], lot = state.inventoryLots[0], order = state.gtOrders[0]
  company.policies.deliveryLimits = []
  order.qty = order.remainingQty = 8
  order.deliveryDay = 7
  state.companies.push({ ...structuredClone(company), id: 'rival', name: 'Rival' })
  state.inventoryLots.push({ ...lot, id: 'rival_stock', owner: { kind: 'COMPANY', companyId: 'rival' }, location: { kind: 'WAREHOUSE', companyId: 'rival', regionId: 'industrial' } })
  state.gtOrders.push({ ...order, id: 'rival_order', companyId: 'rival' })
  state.ledgerBalances.push({ ...structuredClone(state.ledgerBalances[0]), companyId: 'rival' })
  const config: MatchConfig = { ...fixtureInventoryCase.config, capacityRule: 'neutral' }
  return { state, content, config }
}
const delivered = (result: ReturnType<typeof resolve>) => Object.fromEntries(['company_player', 'rival'].map(companyId => [companyId,
  result.state.inventoryLots.filter(lot => lot.location.kind === 'SHELF' && lot.supplierCompanyId === companyId).reduce((sum, lot) => sum + lot.qty, 0),
]))

function permutations(data: ReturnType<typeof setup>) {
  const before = structuredClone(data)
  const baseline = resolve(data.state, [], data.config, data.content)
  expect(data).toEqual(before)
  expect(resolve(data.state, [], data.config, data.content)).toEqual(baseline)
  for (const companies of [false, true]) for (const orders of [false, true]) {
    const state = structuredClone(data.state)
    if (companies) state.companies.reverse()
    if (orders) state.gtOrders.reverse()
    const result = resolve(state, [], data.config, data.content)
    expect(delivered(result)).toEqual(delivered(baseline))
    expect(result.state.inventoryLots).toEqual(baseline.state.inventoryLots)
    expect(result.state.receivables).toEqual(baseline.state.receivables)
    expect(result.ledger.every(isBalanced)).toBe(true)
    expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
    for (const outlet of data.content.outlets) {
      const stock = result.state.inventoryLots.filter(lot => lot.location.kind === 'SHELF' && lot.location.outletId === outlet.id).reduce((sum, lot) => sum + lot.qty, 0)
      const credit = result.state.receivables.filter(ar => ar.outletId === outlet.id).reduce((sum, ar) => sum + ar.outstandingVnd, 0)
      expect(stock).toBeLessThanOrEqual(outlet.shelfCapacityPacks)
      expect(credit).toBeLessThanOrEqual(outlet.creditLimitVnd)
    }
  }
  return baseline
}

describe('neutral shared outlet capacity', () => {
  it.each(['shelf', 'credit'] as const)('ERROR neutral-%s seed=1 week=1: two 8-pack requests share 10 packs independently of both input orders', bound => {
    const data = setup(), outlet = data.content.outlets[0]
    if (bound === 'shelf') outlet.shelfCapacityPacks = 10
    else outlet.creditLimitVnd = 100_000
    expect(delivered(permutations(data))).toEqual({ company_player: 5, rival: 5 })
  })

  it.each(Array.from({ length: 12 }, (_, i) => i + 1))('ERROR neutral-remainder seed=%i week=1: seeded odd pack is invariant and not always the first company', seed => {
    const data = setup()
    data.config.seed = seed
    data.content.outlets[0].shelfCapacityPacks = 9
    const qty = Object.values(delivered(permutations(data)))
    expect(qty.sort()).toEqual([4, 5])
  })

  it('ERROR neutral-seed-ties seed=1 week=1: different seeds can award the remainder to either supplier', () => {
    const winners = new Set<number>()
    for (let seed = 1; seed <= 20; seed++) {
      const data = setup()
      data.config.seed = seed
      data.content.outlets[0].shelfCapacityPacks = 9
      winners.add(delivered(resolve(data.state, [], data.config, data.content)).company_player)
    }
    expect(winners).toEqual(new Set([4, 5]))
  })

  it.each(['j1', 'j2', 'j3'])('ERROR rng-salt-capacity %s seed=1 week=1: only shared capacity and market keys carry the salt', rngSalt => {
    const data = setup()
    data.content.outlets[0].shelfCapacityPacks = 9
    vi.mocked(seedFor).mockClear()
    const result = resolve(data.state, [], { ...data.config, rngSalt }, data.content)
    expect(vi.mocked(seedFor).mock.calls).toEqual([
      [1, `market:${rngSalt}`, 1], [1, `capacity:gt_factory_01:${rngSalt}`, 7],
    ])
    const expected = allocateSharedCapacity([{ qty: 8, price: 10000 }, { qty: 8, price: 10000 }],
      9, data.content.outlets[0].creditLimitVnd, createRng(seedFor(1, `capacity:gt_factory_01:${rngSalt}`, 7)))
    expect(Object.values(delivered(result))).toEqual(expected)
  })

  it('ERROR neutral-pro-rata seed=1 week=1: unequal demand uses requested packs, not equal supplier shares', () => {
    const data = setup()
    data.state.gtOrders[1].qty = data.state.gtOrders[1].remainingQty = 12
    data.content.outlets[0].shelfCapacityPacks = 10
    expect(delivered(permutations(data))).toEqual({ company_player: 4, rival: 6 })
  })

  it('ERROR neutral-cross-sku-price seed=1 week=1: shelf and credit are shared across SKUs at different prices', () => {
    const data = setup()
    data.content.skus.push({ ...data.content.skus[0], id: 'other_sku' })
    data.state.inventoryLots[1].skuId = data.state.gtOrders[1].skuId = 'other_sku'
    data.state.gtOrders[1].wholesalePriceVnd = 20_000
    data.content.outlets[0].shelfCapacityPacks = 12
    data.content.outlets[0].creditLimitVnd = 150_000
    const result = permutations(data)
    expect(delivered(result)).toEqual({ company_player: 5, rival: 5 })
    expect(result.state.receivables.reduce((sum, ar) => sum + ar.amountVnd, 0)).toBe(150_000)
  })

  it.each(['stock', 'warehouse', 'limit', 'sales'] as const)('ERROR neutral-private-%s seed=1 week=1: ineligible packs do not take a rival share', bound => {
    const data = setup(), company = data.state.companies[0]
    data.content.outlets[0].shelfCapacityPacks = 10
    if (bound === 'stock') data.state.inventoryLots[0].qty = 2
    if (bound === 'warehouse') {
      company.workforce.find(group => group.role === 'warehouse')!.headcount = 1
      data.content.roles.find(role => role.role === 'warehouse')!.dailyCapacity = 2
      data.state.companies[1].workforce.find(group => group.role === 'warehouse')!.headcount = 4
    }
    if (bound === 'limit') company.policies.deliveryLimits = [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 2 }]
    if (bound === 'sales') company.workforce.find(group => group.role === 'sales')!.headcount = 0
    expect(delivered(permutations(data))).toEqual({ company_player: bound === 'sales' ? 0 : 2, rival: 8 })
  })

  it('ERROR neutral-duplicate-orders seed=1 week=1: private stock, staff and cluster limits are not double counted', () => {
    const data = setup()
    data.state.gtOrders.push({ ...data.state.gtOrders[0], id: 'second_player_order', outletId: 'gt_factory_02' })
    data.state.inventoryLots[0].qty = 10
    data.state.companies[0].policies.deliveryLimits = [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 9 }]
    expect(delivered(permutations(data))).toEqual({ company_player: 9, rival: 8 })
  })

  it.each(['stock', 'warehouse', 'limit'] as const)('ERROR neutral-release-%s seed=1 week=1: rejected requests release private capacity for affordable orders', bound => {
    for (const expensive of [110_000, 10_000]) {
      const data = setup(), company = data.state.companies[0], order = data.state.gtOrders[0]
      data.state.gtOrders = [order, { ...order, id: 'zz_affordable', wholesalePriceVnd: 1000 }]
      order.wholesalePriceVnd = expensive
      data.content.outlets[0].creditLimitVnd = expensive === 110_000 ? 100_000 : 15_000
      if (bound === 'stock') data.state.inventoryLots[0].qty = 8
      if (bound === 'warehouse') {
        company.workforce.find(group => group.role === 'warehouse')!.headcount = 1
        data.content.roles.find(role => role.role === 'warehouse')!.dailyCapacity = 8
      }
      if (bound === 'limit') company.policies.deliveryLimits = [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 8 }]
      const result = permutations(data)
      expect(delivered(result)).toEqual({ company_player: expensive === 110_000 ? 8 : 6, rival: 0 })
      expect(result.state.receivables.reduce((sum, ar) => sum + ar.amountVnd, 0)).toBe(expensive === 110_000 ? 8000 : 15_000)
    }
  })

  it.each(['stock', 'warehouse', 'limit', 'sales'] as const)('ERROR neutral-oldest-%s seed=1 week=1: an unbound shared limit does not move newer outlets ahead of older orders', bound => {
    const data = setup(), company = data.state.companies[0], order = data.state.gtOrders[0]
    data.state.gtOrders = [{ ...order, id: 'newer', deliveryDay: 7 },
      { ...order, id: 'older', outletId: 'gt_factory_02', deliveryDay: 6 }]
    data.state.inventoryLots.forEach(lot => { lot.receivedDay = 7 })
    if (bound === 'stock') data.state.inventoryLots[0].qty = 2
    if (bound === 'warehouse') {
      company.workforce.find(group => group.role === 'warehouse')!.headcount = 1
      data.content.roles.find(role => role.role === 'warehouse')!.dailyCapacity = 2
    }
    if (bound === 'limit') company.policies.deliveryLimits = [{ clusterId: order.clusterId, skuId: order.skuId, maxPacksPerDay: 2 }]
    if (bound === 'sales') {
      company.workforce.find(group => group.role === 'sales')!.headcount = 1
      data.content.roles.find(role => role.role === 'sales')!.dailyCapacity = 1
    }
    const result = permutations(data)
    const shelf = (outletId: string) => result.state.inventoryLots.filter(lot => lot.location.kind === 'SHELF'
      && lot.location.outletId === outletId).reduce((sum, lot) => sum + lot.qty, 0)
    expect(shelf('gt_factory_01')).toBe(0)
    expect(shelf('gt_factory_02')).toBe(bound === 'sales' ? 8 : 2)
    expect(delivered(resolve(data.state, [], { ...data.config, capacityRule: 'company-order' }, data.content))).toEqual(delivered(result))
  })

  it('ERROR neutral-oldest-sku seed=1 week=1: newer lexical-first SKUs do not consume staff ahead of older orders', () => {
    const data = setup(), company = data.state.companies[0], order = data.state.gtOrders[0]
    data.content.skus.push({ ...data.content.skus[0], id: 'a_newer_sku' })
    data.state.inventoryLots = [data.state.inventoryLots[0], { ...data.state.inventoryLots[0], id: 'newer_stock', skuId: 'a_newer_sku' }]
    data.state.inventoryLots.forEach(lot => { lot.receivedDay = 7 })
    data.state.gtOrders = [{ ...order, id: 'newer', skuId: 'a_newer_sku', deliveryDay: 7 }, { ...order, id: 'older', deliveryDay: 6 }]
    company.workforce.find(group => group.role === 'warehouse')!.headcount = 1
    data.content.roles.find(role => role.role === 'warehouse')!.dailyCapacity = 2
    const result = permutations(data)
    expect(result.state.inventoryLots.filter(lot => lot.location.kind === 'SHELF').map(lot => [lot.skuId, lot.qty])).toEqual([[order.skuId, 2]])
  })

  it('ERROR neutral-existing-usage seed=1 week=1: preexisting shelves and other-company receivables reduce shared room', () => {
    const data = setup()
    data.content.outlets[0].shelfCapacityPacks = 14
    data.content.outlets[0].creditLimitVnd = 120_000
    data.state.inventoryLots.push({ ...data.state.inventoryLots[0], id: 'existing_shelf', qty: 4,
      owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' }, supplierCompanyId: 'rival' })
    data.state.receivables.push({ id: 'existing_ar', companyId: 'rival', outletId: 'gt_factory_01', invoiceId: 'existing_invoice', amountVnd: 20_000, outstandingVnd: 20_000, dueDay: 14 })
    expect(delivered(permutations(data))).toEqual({ company_player: 5, rival: 9 })
  })

  it('ERROR neutral-daily-capacity seed=1 week=1: shelf capacity resets only when stock leaves, with pending orders retried', () => {
    const data = setup()
    data.state.gtOrders.forEach(order => { order.deliveryDay = 1 })
    data.content.outlets[0].shelfCapacityPacks = 10
    const result = permutations(data)
    expect(delivered(result)).toEqual({ company_player: 5, rival: 5 })
    expect(result.state.gtOrders).toEqual([])
  })

  it.each(['logit-v1', 'logit-v2'])('ERROR capacity-legacy-%s seed=1 week=1: missing and explicit company-order configs preserve first-come delivery', marketModel => {
    const data = setup()
    data.content.outlets[0].shelfCapacityPacks = 10
    const { capacityRule: _, ...config } = { ...data.config, marketModel }
    const legacyResolve = makeResolveWeek({ [marketModel]: { ...marketModels[marketModel], sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [] } })
    const legacy = legacyResolve(data.state, [], config, data.content)
    expect(legacyResolve(data.state, [], { ...config, capacityRule: 'company-order' }, data.content)).toEqual(legacy)
    expect(delivered(legacy)).toEqual({ company_player: 8, rival: 2 })
    data.state.gtOrders.reverse()
    expect(delivered(legacyResolve(data.state, [], config, data.content))).toEqual({ company_player: 2, rival: 8 })
  })
})

describe('integer shelf/credit apportionment', () => {
  const allocate = (qty: number[], prices: number[], room: number, credit: number, seed = 1) =>
    allocateSharedCapacity(qty.map((qty, i) => ({ qty, price: prices[i] })), room, credit, createRng(seed))

  it('ERROR shared-allocation seed=1 week=1: empty, unbound, zero-price, zero-credit and indivisible cases', () => {
    expect(allocate([], [], 10, 100)).toEqual([])
    expect(allocate([8, 8], [10, 10], 100, 1000)).toEqual([8, 8])
    expect(allocate([8, 8], [0, 0], 10, 0)).toEqual([5, 5])
    expect(allocate([8, 8], [10, 10], 10, 0)).toEqual([0, 0])
    expect(allocate([8, 8], [10, 10], 0, 100)).toEqual([0, 0])
    expect(allocate([8, 8], [0, 10], 10, 0)).toEqual([8, 0])
    expect(allocate([8, 8], [100, 1], 10, 9)).toEqual([0, 8])
    const result = allocate([8, 8], [10, 20], 10, 149)
    expect(result[0] * 10 + result[1] * 20).toBeLessThanOrEqual(149)
    expect(149 - result[0] * 10 - result[1] * 20).toBeLessThan(10)
  })

  it('ERROR shared-allocation-overflow seed=1 week=1: exact arithmetic at safe-integer bounds and invalid operands rejected', () => {
    const max = Number.MAX_SAFE_INTEGER
    expect(allocate([max, max], [1, 1], max - 1, max - 1)).toEqual([(max - 1) / 2, (max - 1) / 2])
    expect(allocate([1, 1], [max, max], 2, max).sort()).toEqual([0, 1])
    for (const invalid of [-1, 0.5, NaN, Infinity, max + 1]) {
      expect(() => allocate([invalid], [1], 1, 1)).toThrow()
      expect(() => allocate([1], [invalid], 1, 1)).toThrow()
      expect(() => allocate([1], [1], invalid, 1)).toThrow()
      expect(() => allocate([1], [1], 1, invalid)).toThrow()
    }
  })
})
