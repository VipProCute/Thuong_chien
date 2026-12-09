import { expect, it } from 'vitest'
import { fixtureBetaContent, fixtureBetaMatchState, type WeeklyReport, type MatchState, type OnlineOrder } from '@tc/contracts'
import { packGraph } from '../src/economy-flow.ts'

function report(delivered: number, ownedPacks = 0): WeeklyReport {
  return {
    matchId: 'match_inventory', companyId: 'company_player', round: 1,
    kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null }, alerts: [], competitors: [],
    clusterSku: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', delivered, shelfSold: 4, warehouseStock: 0, shelfStock: 0, stockoutDays: 0, demandServedBps: null }],
    revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0,
    ...(ownedPacks ? { channelRevenue: [{ channel: 'OWNED_STORE' as const, revenueVnd: 0, packs: ownedPacks }] } : {}),
  }
}

it('ERROR packs seed=1 week=1: observes supplier, warehouse, GT sell-out and expiry without inventing midweek losses', () => {
  const start = structuredClone(fixtureBetaMatchState), end = structuredClone(start)
  start.channelsState = undefined; end.channelsState = undefined
  start.inventoryLots[0].qty = 10
  const expired = { ...structuredClone(start.inventoryLots[0]), id: 'expired', qty: 2, expiryDay: 0 }
  start.inventoryLots.push(expired)
  const warehouse = { ...structuredClone(start.inventoryLots[0]), id: 'receipt', qty: 8, receivedDay: 2 }
  const shelf: MatchState['inventoryLots'][number] = { ...structuredClone(start.inventoryLots[0]), id: 'shelf', qty: 6,
    owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' }, supplierCompanyId: 'company_player' }
  end.inventoryLots = [warehouse, shelf]
  end.recentSales = [{ day: 3, outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'company_player', qty: 4 }]
  const graph = packGraph([start, end], [report(10)])
  expect(graph.edges).toEqual(expect.arrayContaining([
    expect.objectContaining({ from: 'supplier', to: 'warehouse', packs: 8, evidence: 'lower bound' }),
    expect.objectContaining({ from: 'warehouse', to: 'GT_shelf', packs: 10, evidence: 'report' }),
    expect.objectContaining({ from: 'GT_shelf', to: 'sold', packs: 4 }),
    expect.objectContaining({ from: 'warehouse', to: 'spoiled', packs: 2, evidence: 'lower bound' }),
  ]))
  expect(graph.residuals).toEqual([])
})

it('ERROR packs-mixed seed=1 week=1: mixed delivered totals are not mislabeled GT; tracks transit, delivery and returns', () => {
  const start = structuredClone(fixtureBetaMatchState), end = structuredClone(start)
  const order: OnlineOrder = {
    id: 'order_1', companyId: 'company_player', kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'RETURNED',
    lines: [{ skuId: 'noodle_cup', qty: 3, unitPriceVnd: 100 }], allocations: [{ lotId: 'lot_opening', skuId: 'noodle_cup', qty: 3 }],
    placedDay: 1, dispatchedDay: 2, deliveredDay: 3, refusedDay: null, returnedDay: 5,
    grossVnd: 300, recognizedRevenueVnd: 0, fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
    settlement: { dueDay: 4, amountVnd: 300, outstandingVnd: 0 }, cohortId: 'factory_households', demandOriginId: 'origin_1',
  }
  end.channelsState!.companies[0].onlineOrders.push(order)
  end.inventoryLots[0].qty = 100
  const graph = packGraph([start, end], [report(3)])
  expect(graph.edges.some(edge => edge.from === 'warehouse' && edge.to === 'GT_shelf')).toBe(false)
  expect(graph.edges).toEqual(expect.arrayContaining([
    expect.objectContaining({ from: 'warehouse', to: 'MARKETPLACE', packs: 3 }),
    expect.objectContaining({ from: 'MARKETPLACE', to: 'sold', packs: 3 }),
    expect.objectContaining({ from: 'sold', to: 'returned', packs: 3 }),
    expect.objectContaining({ from: 'returned', to: 'warehouse', packs: 3, evidence: 'state' }),
  ]))
  const refused = structuredClone(order)
  refused.id = 'refused'; refused.status = 'REFUSED'; refused.deliveredDay = null; refused.refusedDay = 3; refused.settlement = null
  end.channelsState!.companies[0].onlineOrders = [refused]
  expect(packGraph([start, end], [report(0)]).edges).toContainEqual(expect.objectContaining({ from: 'MARKETPLACE', to: 'returned', packs: 3 }))
})

it.each(['RETURNED', 'REFUSED', 'CANCELLED', 'DELIVERED'] as const)('ERROR packs-pruned-%s seed=1 week=1: final opening orders add no movements', status => {
  const start = structuredClone(fixtureBetaMatchState), end = structuredClone(start)
  const channelContent = structuredClone(fixtureBetaContent.channels!.onlineChannels)
  for (const channel of channelContent) channel.fulfilment.returnRateBps = 0
  const order: OnlineOrder = {
    id: 'old_order', companyId: 'company_player', kind: 'MARKETPLACE', payment: 'PLATFORM', status,
    lines: [{ skuId: 'noodle_cup', qty: 3, unitPriceVnd: 100 }],
    allocations: status === 'CANCELLED' ? [] : [{ lotId: 'lot_opening', skuId: 'noodle_cup', qty: 3 }],
    placedDay: 0, dispatchedDay: status === 'CANCELLED' ? null : 0,
    deliveredDay: status === 'DELIVERED' || status === 'RETURNED' ? 0 : null,
    refusedDay: status === 'REFUSED' ? 0 : null, returnedDay: status === 'RETURNED' || status === 'REFUSED' ? 0 : null,
    grossVnd: 300, recognizedRevenueVnd: status === 'DELIVERED' ? 300 : 0,
    fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
    settlement: status === 'DELIVERED' || status === 'RETURNED' ? { dueDay: 0, amountVnd: 300, outstandingVnd: 0 } : null,
    cohortId: 'factory_households', demandOriginId: 'old_origin',
  }
  start.channelsState!.companies[0].onlineOrders = [order]
  const graph = packGraph([start, end], [report(0)], channelContent)
  expect(graph.edges).toEqual([])
  expect(graph.residuals).toEqual([])
  if (status === 'DELIVERED') {
    order.settlement!.outstandingVnd = 1
    expect(() => packGraph([start, end], [report(0)], channelContent)).toThrow('Missing live online order company=company_player week=1 order=old_order')
    order.settlement!.outstandingVnd = 0
    order.settlement!.dueDay = 8
    expect(() => packGraph([start, end], [report(0)], channelContent)).toThrow('Missing live online order')
    order.settlement!.dueDay = 0
    for (const channel of channelContent) {
      channel.fulfilment.returnRateBps = 10_000; channel.fulfilment.returnDelayDays = 8
    }
    expect(() => packGraph([start, end], [report(0)], channelContent)).toThrow('Missing live online order')
  }
  if (status === 'REFUSED') {
    order.returnedDay = null
    expect(() => packGraph([start, end], [report(0)], channelContent)).toThrow('Missing live online order')
  }
  if (status === 'CANCELLED') {
    order.status = 'PLACED'
    expect(() => packGraph([start, end], [report(0)], channelContent)).toThrow('Missing live online order')
    order.status = 'CANCELLED'; order.placedDay = 1
    expect(() => packGraph([start, end], [report(0)], channelContent)).toThrow('Missing live online order')
  }
})

it('ERROR packs-owned seed=1 week=1: keeps owned and transit stock in separate pools and marks missing movement residuals', () => {
  const start = structuredClone(fixtureBetaMatchState), end = structuredClone(start)
  const lot = structuredClone(end.inventoryLots[0])
  end.channelsState!.companies[0].ownedShelfLots.push({ ...lot,
    owner: { kind: 'COMPANY', companyId: 'company_player' }, supplierCompanyId: null,
    location: { kind: 'OWNED_SHELF', companyId: 'company_player', siteId: 'site_1' }, qty: 5,
  })
  const graph = packGraph([start, end], [report(7, 2)])
  expect(graph.edges).toContainEqual(expect.objectContaining({ from: 'warehouse', to: 'owned_shelf', packs: 5, evidence: 'lower bound' }))
  expect(graph.edges).toContainEqual(expect.objectContaining({ from: 'owned_shelf', to: 'sold', packs: 2, skuId: 'all_SKUs' }))
  expect(graph.pools).toContainEqual(expect.objectContaining({ week: 1, pool: 'owned_shelf', packs: 5 }))
  expect(graph.residuals.length).toBeGreaterThan(0)
})
