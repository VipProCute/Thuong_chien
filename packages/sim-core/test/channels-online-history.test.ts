import { CompanyChannelStateSchema, fixtureBetaContent, fixtureBetaMatchState, fixtureContentMini, fixtureMatchConfig } from '@tc/contracts'
import type { CompanyChannelState, InventoryLot, OnlineChannelContent, OnlineOrder } from '@tc/contracts'
import { expect, it } from 'vitest'
import { createOnlineDispatchDay, pruneOnlineOrders, returnOnlineOrder } from '../src/channels/online.ts'
import { makeResolveWeek } from '../src/round.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { marketModels } from '../src/market/index.ts'

const companyId = 'company_player'
const channelContent: OnlineChannelContent[] = fixtureBetaContent.channels!.onlineChannels.map(row => ({ ...row, weeklyFixedVnd: 0,
  fulfilment: { packingPerOrderVnd: 1, sellerShippingPerOrderVnd: 2, returnHandlingPerOrderVnd: 3,
    returnRateBps: 10_000, returnDelayDays: 3, newCustomerMarketingPerOrderVnd: 4, deliveryDays: 1 },
  ...(row.kind === 'D2C' ? { cod: { refusalBps: 10_000, settlementDaysAfterDelivery: 1 } } : {}),
}))
const channels = (): CompanyChannelState => ({ ...structuredClone(fixtureBetaMatchState.channelsState!.companies[0]),
  onlineChannels: [
    { companyId, kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null },
    { companyId, kind: 'D2C', status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null },
  ], onlinePrices: [{ skuId: 'noodle_cup', kind: 'D2C', priceVnd: 13000 }], onlineOrders: [],
})
const lot = {
  id: 'warehouse', skuId: 'noodle_cup', owner: { kind: 'COMPANY', companyId },
  location: { kind: 'WAREHOUSE', companyId, regionId: 'industrial' }, supplierCompanyId: null,
  qty: 1, unitCostVnd: 6000, costRemainderVnd: 7, receivedDay: 1, expiryDay: 500,
} satisfies InventoryLot
const order = (patch: Partial<OnlineOrder> = {}): OnlineOrder => ({
  id: 'order_d1', companyId, kind: 'D2C', payment: 'PREPAID', status: 'DELIVERED',
  cohortId: 'factory_households', demandOriginId: 'need_d1',
  lines: [{ skuId: 'noodle_cup', qty: 1, unitPriceVnd: 13000 }],
  allocations: [{ lotId: lot.id, skuId: lot.skuId, qty: 1 }], transitLots: [lot], placedDay: 1, dispatchedDay: 1,
  deliveredDay: 2, refusedDay: null, returnedDay: null, grossVnd: 13000, recognizedRevenueVnd: 13000,
  fees: { platformVnd: 0, paymentVnd: 260, packingVnd: 1, sellerShippingVnd: 2, returnHandlingVnd: 0, marketingVnd: 4 },
  settlement: { dueDay: 4, amountVnd: 12740, outstandingVnd: 0 }, ...patch,
})
const cancelled = (patch: Partial<OnlineOrder> = {}) => order({ status: 'CANCELLED', dispatchedDay: null, deliveredDay: null,
  allocations: [], transitLots: [], recognizedRevenueVnd: 0, settlement: null, fees: { ...order().fees, paymentVnd: 0 }, ...patch })
const request = (day: number, cohortId = 'factory_households') => ({ companyId, channelContent,
  eligibility: fixtureBetaContent.channels!.onlineSkuEligibility, day, matchWeeks: 52 as const,
  cashVnd: 1_000_000, pickingRemainingPacks: 1000, rotation: 'FEFO' as const,
  order: { id: `order_d${day}`, kind: 'D2C' as const, payment: 'PREPAID' as const, cohortId,
    demandOriginId: `need_d${day}`, lines: [{ skuId: 'noodle_cup', qty: 1 }] },
})

it('ERROR T372 prunes only earlier-week final orders; keeps transit, unpaid, return windows and refused stock seed=1 week=2', () => {
  const refused = order({ id: 'refused', payment: 'COD', status: 'REFUSED', deliveredDay: null, refusedDay: 6,
    recognizedRevenueVnd: 0, settlement: null, fees: { ...order().fees, paymentVnd: 0 } })
  const back = returnOnlineOrder({ order: refused, channelContent, inventoryLots: [], day: 9, seed: 1 })
  const original = { ...channels(), onlineOrders: [
    order(), cancelled({ id: 'cancelled' }),
    order({ id: 'returned', status: 'RETURNED', returnedDay: 5, recognizedRevenueVnd: 0 }),
    { ...back.order, id: 'refused_back' }, refused,
    order({ id: 'transit', status: 'IN_TRANSIT', deliveredDay: null, recognizedRevenueVnd: 0, settlement: null }),
    cancelled({ id: 'placed', status: 'PLACED' }),
    order({ id: 'unpaid', settlement: { dueDay: 20, amountVnd: 12740, outstandingVnd: 12740 } }),
    order({ id: 'window', deliveredDay: 12, settlement: { dueDay: 13, amountVnd: 12740, outstandingVnd: 0 } }),
    cancelled({ id: 'this_week', placedDay: 8 }),
    order({ id: 'zero_future', settlement: { dueDay: 20, amountVnd: 0, outstandingVnd: 0 } }),
  ] }
  const before = JSON.stringify(original)
  expect(pruneOnlineOrders(original, channelContent, 2).onlineOrders.map(o => o.id)).toEqual([
    'refused', 'transit', 'placed', 'unpaid', 'window', 'this_week', 'zero_future',
  ])
  expect(JSON.stringify(original)).toBe(before)
  expect(back.inventoryLots).toEqual([lot])
  const boundary = { ...channels(), onlineOrders: [order({ deliveredDay: 11, settlement: { dueDay: 13, amountVnd: 12740, outstandingVnd: 0 } })] }
  expect(pruneOnlineOrders(boundary, channelContent, 2).onlineOrders).toEqual([])
})

it('ERROR T372 legacy save derives sorted customer memory; repeat/new fees, retries and replay agree seed=1 week=3', () => {
  const legacy = { ...channels(), onlineOrders: [cancelled(), cancelled({ id: 'market', kind: 'MARKETPLACE', payment: 'PLATFORM' })] }
  const pruned = CompanyChannelStateSchema.parse(JSON.parse(JSON.stringify(pruneOnlineOrders(legacy, channelContent, 2))))
  expect(pruned.onlineCustomerKeys).toEqual(['D2C:factory_households', 'MARKETPLACE:factory_households'])
  const oldBook = createOnlineDispatchDay([legacy], [{ ...lot, qty: 10 }])
  const newBook = createOnlineDispatchDay([pruned], [{ ...lot, qty: 10 }])
  for (const [index, cohort] of ['factory_households', 'new_cohort', 'new_cohort'].entries()) {
    const day = 15 + index
    const input = request(day, cohort)
    expect(newBook.dispatch({ ...input, cashVnd: 0 })).toEqual({ ok: false, reason: 'CASH' })
    const before = oldBook.dispatch(input), after = newBook.dispatch(input)
    if (!before.ok || !after.ok) throw new Error('ERROR T372 dispatch seed=1 week=3')
    expect(after.order).toEqual(before.order)
    expect(after.entries).toEqual(before.entries)
    expect(after.order.fees.marketingVnd).toBe(index === 1 ? 4 : 0)
    expect(newBook.dispatch(input)).toEqual({ ok: false, reason: 'DUPLICATE_DEMAND' })
    const resumed = createOnlineDispatchDay([CompanyChannelStateSchema.parse(JSON.parse(JSON.stringify(after.channels)))], [{ ...lot, qty: 10 }])
    const again = resumed.dispatch(request(day + 1, cohort))
    expect(again.ok && again.order.fees.marketingVnd).toBe(0)
  }
})

it('ERROR T372 52-week-like state admits over 10000 total orders while retaining at most two weeks seed=1 week=52', () => {
  let state = channels(), total = 0, peak = 0
  const noReturns = channelContent.map(row => ({ ...row, fulfilment: { ...row.fulfilment, returnRateBps: 0 } }))
  for (let week = 1; week <= 52; week++) {
    const day = (week - 1) * 7 + 1
    if (week > 1) state = pruneOnlineOrders(state, noReturns, week - 1)
    // Build completed outcomes directly; the lifecycle/accounting primitives have their own tests.
    state.onlineOrders.push(...Array.from({ length: 240 }, (_, i) => order({
      id: `order_d${day}_${i}`, demandOriginId: `need_d${day}_${i}`, placedDay: day, dispatchedDay: day, deliveredDay: day + 1,
      settlement: { dueDay: day + 2, amountVnd: 12740, outstandingVnd: 0 }, fees: { ...order().fees, paymentVnd: 0 },
      cohortId: `cohort_${i % 3}`, kind: i % 2 ? 'MARKETPLACE' : 'D2C', payment: i % 2 ? 'PLATFORM' : 'PREPAID',
    })))
    total += 240; peak = Math.max(peak, state.onlineOrders.length)
    expect(state.onlineOrders.length, `ERROR T372 bounded orders seed=1 week=${week}`).toBe(Math.min(week, 2) * 240)
    expect(state.onlineOrders[0].placedDay, `ERROR T372 retained history seed=1 week=${week}`).toBe(Math.max(week - 2, 0) * 7 + 1)
    if (week > 2) expect(state.onlineCustomerKeys, `ERROR T372 bounded customers seed=1 week=${week}`).toHaveLength(6)
    state = CompanyChannelStateSchema.parse(JSON.parse(JSON.stringify(state)))
  }
  expect(total).toBe(12480)
  expect(peak).toBe(480)
  const dispatched = createOnlineDispatchDay([state], [{ ...lot, qty: 10 }]).dispatch(request(360, 'cohort_0'))
  expect(dispatched.ok && dispatched.order.fees.marketingVnd).toBe(0)
})

it('ERROR T372 round exposes late refusal return until next resolve and bounds persisted customers by content seed=1 week=2', () => {
  const content = { ...fixtureContentMini, channels: { ...fixtureBetaContent.channels!, onlineChannels: channelContent } }
  const config = { ...fixtureMatchConfig, stateRules: 'v2' as const, marketModel: 'idle' }
  const state = startMatch(createInitialState(config, content, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], content, 30000)
  state.round = 2; state.gtOrders = []; state.inventoryLots = []
  state.channelsState!.companies[0] = { ...channels(), onlineOrders: [order({ status: 'REFUSED', payment: 'COD',
    deliveredDay: null, refusedDay: 6, recognizedRevenueVnd: 0, settlement: null, fees: { ...order().fees, paymentVnd: 0 } })] }
  const base = marketModels['logit-v3']!
  const resolve = makeResolveWeek({ idle: { ...base, id: 'idle', outletReorderDay: () => [],
    sellOutDay: input => ({ sales: [], unmet: [], carry: input.carry }) } })
  const result = resolve(state, [], config, content)
  expect(result.state.channelsState!.companies[0].onlineOrders).toHaveLength(1)
  expect(result.state.channelsState!.companies[0].onlineOrders[0]).toMatchObject({ status: 'REFUSED', returnedDay: 9 })
  expect(result.state.channelsState!.companies[0]).not.toHaveProperty('onlineCustomerKeys')
  expect(result.state.inventoryLots).toEqual([lot])
  expect(result.ledger.filter(entry => entry.cause === 'Refused online order returned')).toHaveLength(1)
  const next = resolve({ ...result.state, round: 3, phase: 'PREPARE' }, [], config, content)
  expect(next.state.channelsState!.companies[0]).toMatchObject({ onlineOrders: [], onlineCustomerKeys: ['D2C:factory_households'] })
  expect(next.state.inventoryLots).toEqual([lot])
  expect(next.ledger.some(entry => entry.cause === 'Refused online order returned')).toBe(false)
  state.channelsState!.companies[0].onlineCustomerKeys = ['D2C:unknown']
  expect(() => resolve(state, [], config, content)).toThrow('Online customer key is not in content')
})

it('ERROR T372 state and dispatch bytes remain unchanged until the first pruning seed=1 week=1', () => {
  const saved = CompanyChannelStateSchema.parse({ ...channels(), onlineOrders: [cancelled()] })
  expect(JSON.stringify(pruneOnlineOrders(saved, channelContent, 1))).toBe(JSON.stringify(saved))
  expect(saved).not.toHaveProperty('onlineCustomerKeys')
})
