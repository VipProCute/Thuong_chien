import { CompanyChannelStateSchema, InventoryLotSchema, MatchChannelStateSchema, OnlineOrderSchema, PublicChannelContentSchema, fixtureBetaContent, fixtureBetaMatchState, fixtureContentMini, fixtureMatchConfig } from '@tc/contracts'
import type { CompanyChannelState, InventoryLot, OnlineOrder } from '@tc/contracts'
import { afterEach, expect, it, vi } from 'vitest'
import { createOnlineDispatchDay, dispatchOnlineOrder } from '../src/channels/online.ts'
import { createOwnedRetailDay, sellOwnedShelf, transferOwnedStock } from '../src/channels/retail.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'

const companyId = 'company_player'
const terms = fixtureBetaContent.channels!
const channelContent = terms.onlineChannels.map(row => ({ ...row, weeklyFixedVnd: 0,
  fulfilment: { packingPerOrderVnd: 1, sellerShippingPerOrderVnd: 2, returnHandlingPerOrderVnd: 3,
    returnRateBps: 0, returnDelayDays: 1, newCustomerMarketingPerOrderVnd: 4, deliveryDays: 1 },
  ...(row.kind === 'D2C' ? { cod: { refusalBps: 0, settlementDaysAfterDelivery: 1 } } : {}),
}))
const lot = (id = 'warehouse', skuId = 'noodle_cup'): InventoryLot => ({
  id, skuId, owner: { kind: 'COMPANY', companyId }, location: { kind: 'WAREHOUSE', companyId, regionId: 'industrial' },
  supplierCompanyId: null, qty: 1000, unitCostVnd: 6000, costRemainderVnd: 7, receivedDay: 1, expiryDay: 100,
})
function channels(history = 0): CompanyChannelState {
  const channels = structuredClone(fixtureBetaMatchState.channelsState!.companies[0])
  channels.onlineChannels.push({ companyId, kind: 'D2C', status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null })
  channels.onlinePrices.push({ skuId: 'noodle_cup', kind: 'D2C', priceVnd: 13000 }, { skuId: 'other', kind: 'D2C', priceVnd: 12000 })
  channels.onlineOrders = Array.from({ length: history }, (_, i): OnlineOrder => ({
    id: `old_${i}`, companyId, kind: 'D2C', payment: 'PREPAID', status: 'CANCELLED', cohortId: `old_cohort_${i}`, demandOriginId: `old_need_${i}`,
    lines: [{ skuId: 'noodle_cup', qty: 1, unitPriceVnd: 13000 }], allocations: [], placedDay: 1, dispatchedDay: null,
    deliveredDay: null, refusedDay: null, returnedDay: null, grossVnd: 13000, recognizedRevenueVnd: 0, settlement: null,
    fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
  }))
  return channels
}
const request = (i: number) => ({ companyId, channelContent,
  eligibility: [...terms.onlineSkuEligibility, { ...terms.onlineSkuEligibility[0], skuId: 'other' }], day: 8,
  cashVnd: 1_000_000, pickingRemainingPacks: 1000, rotation: 'FEFO' as const, matchWeeks: 52 as const,
  order: { id: `order_${i}`, kind: 'D2C' as const, payment: 'PREPAID' as const, cohortId: `cohort_${i % 3}`,
    demandOriginId: `need_${i}`, lines: [{ skuId: 'noodle_cup', qty: 1 }] },
})
afterEach(() => vi.restoreAllMocks())

it.each([2, 3])('ERROR round parses channel history once per simulated week, not per day/order seed=1 week=%s', week => {
  const content = { ...fixtureContentMini, channels: { ...terms, onlineChannels: channelContent } }
  const config = { ...fixtureMatchConfig, stateRules: 'v2' as const, marketModel: 'idle' }
  const state = startMatch(createInitialState(config, content, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], content, 30000)
  state.round = week; state.gtOrders = []
  state.channelsState!.companies[0] = channels(128)
  state.channelsState!.companies[0].onlineOrders.forEach(order => { order.cohortId = 'factory_households' })
  const before = JSON.stringify({ state, content })
  const matchParse = vi.spyOn(MatchChannelStateSchema, 'parse')
  const companyParse = vi.spyOn(CompanyChannelStateSchema, 'parse')
  const orderParse = vi.spyOn(OnlineOrderSchema, 'parse')
  const catalogueParse = vi.spyOn(PublicChannelContentSchema, 'parse')
  const historyRun = vi.spyOn(OnlineOrderSchema._zod, 'run')
  const base = marketModels['logit-v3']!
  const result = makeResolveWeek({ idle: { ...base, id: 'idle', outletReorderDay: () => [],
    sellOutDay: input => ({ sales: [], unmet: [], carry: input.carry }) } })(state, [], config, content)
  expect(matchParse).toHaveBeenCalledTimes(1)
  expect(catalogueParse).toHaveBeenCalledTimes(1)
  expect(companyParse).not.toHaveBeenCalled()
  expect(orderParse).not.toHaveBeenCalled()
  expect(historyRun).toHaveBeenCalledTimes(128)
  expect(result.state.channelsState!.companies[0].onlineOrders).toEqual(week === 2 ? state.channelsState!.companies[0].onlineOrders : [])
  expect(result.state.channelsState!.companies[0].onlineCustomerKeys).toEqual(week === 2 ? undefined : ['D2C:factory_households'])
  expect(JSON.stringify({ state, content })).toBe(before)
})

it('ERROR channel-day parity preserves serialized orders, stock order, fees and failed-admit retries seed=1 week=2', () => {
  let legacy = channels(3), inventory = [lot('z'), lot('unrelated', 'other'), { ...lot('a'), qty: 3 },
    { ...lot('zero'), qty: 0, costRemainderVnd: 0 }, { ...lot('future'), receivedDay: 9 }, { ...lot('expired'), expiryDay: 7 }]
  const before = JSON.stringify({ legacy, inventory })
  const book = createOnlineDispatchDay([legacy], inventory)
  const original = legacy, originalLots = inventory
  for (let i = 0; i < 21; i++) {
    const input = request(i)
    if (i === 2) input.cashVnd = 0
    if (i === 4) input.order.demandOriginId = 'need_0'
    if (i === 5) input.order.demandOriginId = 'old_need_0'
    if (i === 6) input.order.demandOriginId = 'need_2' // A failed admission consumed neither the need nor marketing eligibility.
    if (i === 7) input.order.cohortId = 'old_cohort_0'
    if (i === 8) input.order.lines[0].qty = 100_000
    if (i === 9) input.order.lines = [{ skuId: 'missing', qty: 1 }]
    if (i === 17) { input.pickingRemainingPacks = 2000; input.order.lines = [{ skuId: 'noodle_cup', qty: 1 }, { skuId: 'other', qty: 1001 }] }
    if (i === 18) { input.pickingRemainingPacks = 2000; input.order.lines = [{ skuId: 'other', qty: 1000 }, { skuId: 'noodle_cup', qty: 1 }] }
    if (i === 19) input.order.lines = [{ skuId: 'other', qty: 1 }]
    const expected = dispatchOnlineOrder({ ...input, channels: legacy, inventoryLots: inventory,
      consumedDemandOriginIds: legacy.onlineOrders.map(o => o.demandOriginId),
      order: { ...input.order, newCustomer: !legacy.onlineOrders.some(o => o.kind === input.order.kind && o.cohortId === input.order.cohortId) },
    })
    const actual = book.dispatch(input)
    if (expected.ok) {
      const { inventoryLots: expectedLots, ...rest } = expected
      expect(JSON.stringify(actual.ok ? { ...actual, inventoryLots: book.inventoryLots() } : actual))
        .toBe(JSON.stringify({ ...rest, inventoryLots: expectedLots }))
    } else expect(actual).toEqual(expected)
    if (expected.ok) { legacy = expected.channels; inventory = expected.inventoryLots }
  }
  expect(JSON.stringify({ legacy: original, inventory: originalLots })).toBe(before)
  expect(book.inventoryLots().map(l => l.id)).toEqual(inventory.map(l => l.id))
})

it('ERROR channel-day rejects globally consumed demand and enforces persisted order keys and limits seed=1 week=2', () => {
  const first = channels(1), other = channels()
  other.companyId = 'other'
  other.onlineChannels = other.onlineChannels.map(row => ({ ...row, companyId: 'other' }))
  const book = createOnlineDispatchDay([first, other], [lot()])
  expect(book.dispatch({ ...request(1), companyId: 'other', order: { ...request(1).order, demandOriginId: 'old_need_0' } }))
    .toEqual({ ok: false, reason: 'DUPLICATE_DEMAND' })
  expect(() => book.dispatch({ ...request(1), order: { ...request(1).order, id: 'old_0' } })).toThrow('Duplicate company channel key')
  const full = createOnlineDispatchDay([channels(10_000)], [lot()])
  expect(() => full.dispatch(request(1))).toThrow()
  expect(() => createOnlineDispatchDay([{ ...first, onlineOrders: [{ ...first.onlineOrders[0], companyId: 'other' }] }], [lot()])).toThrow()
  expect(() => createOnlineDispatchDay([first], [lot(), lot()])).toThrow('Duplicate inventory lot id')
})

it('ERROR owned-day transfer and sale retain primitive bytes, FEFO, remainders and input immutability seed=1 week=2', () => {
  const site = terms.retailSites[0], sku = fixtureContentMini.skus.find(s => s.id === 'noodle_cup')!
  let legacy = channels(8)
  legacy.retailSites = [{ companyId, siteId: site.id, status: 'OPEN', signedWeek: 1, activationWeek: 2, closedWeek: null,
    openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
  let inventory = [lot('z'), { ...lot('a'), qty: 3 }]
  const before = JSON.stringify({ legacy, inventory }), original = legacy, originalLots = inventory
  const book = createOwnedRetailDay(legacy)
  for (let i = 0; i < 3; i++) {
    const input = { site, sku, category: fixtureContentMini.categories.find(c => c.id === sku.categoryId)!, day: 8,
      inventoryLots: inventory, direction: 'TO_SHELF' as const, warehouseRegionId: 'industrial', qty: 5,
      pickingRemainingPacks: 100, rotation: 'FEFO' as const, movementId: `move_${i}` }
    const expected = transferOwnedStock({ ...input, channels: legacy }), actual = book.transfer(input)
    expect(JSON.stringify(actual)).toBe(JSON.stringify(expected))
    legacy = expected.channels; inventory = expected.inventoryLots
    const sale = { site, day: 8, skuId: sku.id, qty: 4, unitPriceVnd: 13000, cashVnd: 1_000_000,
      ledgerBalances: fixtureBetaMatchState.ledgerBalances, serviceUsedPacks: i * 4, rotation: 'FEFO' as const, txId: `sale_${i}` }
    const sold = sellOwnedShelf({ ...sale, channels: legacy })
    expect(JSON.stringify(book.sell(sale))).toBe(JSON.stringify(sold))
    legacy = sold.channels
  }
  const back = { site, sku, category: fixtureContentMini.categories.find(c => c.id === sku.categoryId)!, day: 8,
    inventoryLots: inventory, direction: 'TO_WAREHOUSE' as const, warehouseRegionId: 'industrial', qty: 3,
    pickingRemainingPacks: 100, rotation: 'FIFO' as const, movementId: 'back' }
  expect(JSON.stringify(book.transfer(back))).toBe(JSON.stringify(transferOwnedStock({ ...back, channels: legacy })))
  expect(JSON.stringify({ legacy: original, inventory: originalLots })).toBe(before)
})

it('ERROR channel admits read history and unrelated stock O(H + L + N), not O(NH + NL) seed=1 week=2', () => {
  const n = 128, h = 128, unrelated = 128
  let historyReads = 0, lotParses = 0
  const parseChannels = CompanyChannelStateSchema.parse.bind(CompanyChannelStateSchema)
  vi.spyOn(CompanyChannelStateSchema, 'parse').mockImplementation((...args) => {
    const parsed = parseChannels(...args)
    parsed.onlineOrders = new Proxy(parsed.onlineOrders, { get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) historyReads++
      return Reflect.get(target, key, receiver)
    } })
    return parsed
  })
  const parseLot = InventoryLotSchema.parse.bind(InventoryLotSchema)
  vi.spyOn(InventoryLotSchema, 'parse').mockImplementation((...args) => { lotParses++; return parseLot(...args) })
  const initial = channels(h)
  const inventory = [lot(), ...Array.from({ length: unrelated }, (_, i) => lot(`unrelated_${i}`, `sku_${i}`))]
  const book = createOnlineDispatchDay([initial], inventory)
  for (let i = 0; i < n; i++) expect(book.dispatch(request(i)).ok).toBe(true)
  expect(historyReads).toBeLessThanOrEqual(4 * (h + n))
  expect(lotParses).toBeLessThanOrEqual(unrelated + 1 + 4 * n)
  expect(book.inventoryLots()[0].qty).toBe(1000 - n)
  const owned = channels(h), site = terms.retailSites[0]
  owned.retailSites = [{ companyId, siteId: site.id, status: 'OPEN', signedWeek: 1, activationWeek: 2, closedWeek: null,
    openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
  const retail = createOwnedRetailDay(owned), beforeOwned = historyReads
  const sku = fixtureContentMini.skus.find(s => s.id === 'noodle_cup')!
  let warehouse = [lot()]
  for (let i = 0; i < n; i++) {
    warehouse = retail.transfer({ site, sku, day: 8, category: fixtureContentMini.categories.find(c => c.id === sku.categoryId)!,
      direction: 'TO_SHELF', warehouseRegionId: 'industrial', qty: 1, inventoryLots: warehouse,
      pickingRemainingPacks: 1000, rotation: 'FEFO', movementId: `perf_move_${i}` }).inventoryLots
    retail.sell({ site, day: 8, skuId: sku.id, qty: 1, unitPriceVnd: 13000, cashVnd: 1_000_000,
      ledgerBalances: fixtureBetaMatchState.ledgerBalances, serviceUsedPacks: 0, rotation: 'FEFO', txId: `perf_sale_${i}` })
  }
  expect(historyReads - beforeOwned).toBeLessThanOrEqual(4 * n)

  // The round caller must use the batch too, rather than rebuilding history in its admit callback.
  const content = { ...fixtureContentMini, channels: { ...terms, onlineChannels: channelContent } }
  const config = { ...fixtureMatchConfig, stateRules: 'v2' as const, marketModel: 'perf' }
  const state = startMatch(createInitialState(config, content, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], content, 30000)
  state.round = 2; state.gtOrders = []
  state.channelsState!.companies[0] = channels(h)
  state.channelsState!.companies[0].onlineOrders.forEach(order => { order.cohortId = 'factory_households' })
  state.channelsState!.companies[0].channelMix = [{ skuId: 'noodle_cup', gtBps: 0, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 10_000 }]
  const base = marketModels['logit-v3']!
  let admits = 0
  const resolve = makeResolveWeek({ perf: { ...base, id: 'perf', outletReorderDay: () => [], sellOutDay(input) {
    if (input.day === 8) {
      const before = historyReads
      const offer = input.online!.offers[0]
      for (let i = 0; i < n; i++) if (input.online!.admit({ offer, cohortId: 'factory_households', demandOriginId: `round_${i}`, qty: 1 })) admits++
      expect(historyReads - before).toBeLessThanOrEqual(4 * n)
    }
    return { sales: [], unmet: [], carry: input.carry }
  } } })
  resolve(state, [], config, content)
  expect(admits).toBeGreaterThan(0)
})
