import { OnlineChannelContentSchema, isBalanced } from '@tc/contracts'
import type { CompanyChannelState, InventoryLot, LedgerEntry, OnlineChannelContent } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import {
  activateOnlineChannels, closeOnlineChannel, collectOnlineSettlement, deliverOnlineOrder, dispatchOnlineOrder, onlineReachBps,
  openOnlineChannel, plannedReturnDay, returnOnlineOrder, weeklyOnlineFixed,
} from '../src/channels/online.ts'

// Synthetic fee/timing values: the catalogue marks these as to measure, so the test supplies them explicitly.
const fulfilment = {
  packingPerOrderVnd: 3000, sellerShippingPerOrderVnd: 9000, returnHandlingPerOrderVnd: 4000, returnRateBps: 10_000,
  returnDelayDays: 3, newCustomerMarketingPerOrderVnd: 12_000, deliveryDays: 2,
}
const mk = (ful: Record<string, unknown> = {}, weeklyFixedVnd: number | null = 0) => OnlineChannelContentSchema.parse({
  kind: 'MARKETPLACE', requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0, weeklyFixedVnd,
  platformFeeBps: 1800, settlementDays: 7, createsWebExposure: false, fulfilment: { ...fulfilment, ...ful },
})
const market = mk()
const d2c = (changes: Record<string, unknown> = {}, ful: Record<string, unknown> = {}) => OnlineChannelContentSchema.parse({
  kind: 'D2C', requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 20_000_000, buildDays: 7, weeklyFixedVnd: 2_000_000,
  paymentFeeBps: 200, prepaidSettlementDays: 2, cod: { refusalBps: 0, settlementDaysAfterDelivery: 3 },
  createsWebExposure: true, fulfilment: { ...fulfilment, ...ful }, ...changes,
})
const content = (ful: Record<string, unknown> = {}, cod: Record<string, unknown> = {}): OnlineChannelContent[] =>
  [mk(ful), d2c({ cod: { refusalBps: 0, settlementDaysAfterDelivery: 3, ...cod } }, ful)]
const eligibility = [
  { skuId: 'ok', categoryId: 'C03', handling: 'ambient', packClass: 'STANDARD', onlineAllowed: true },
  { skuId: 'tea', categoryId: 'C04', handling: 'ambient', packClass: 'STANDARD', onlineAllowed: false },
]
const lot = (changes: Partial<InventoryLot> = {}): InventoryLot => ({
  id: 'w1', skuId: 'ok', owner: { kind: 'COMPANY', companyId: 'co' }, location: { kind: 'WAREHOUSE', companyId: 'co', regionId: 'r1' },
  supplierCompanyId: null, qty: 100, unitCostVnd: 600, costRemainderVnd: 0, receivedDay: 1, expiryDay: 300, ...changes,
})
const chan = (changes: Partial<CompanyChannelState> = {}): CompanyChannelState => ({
  companyId: 'co', retailSites: [], ownedShelfLots: [], channelMix: [], onlineOrders: [],
  onlineChannels: [
    { companyId: 'co', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null },
    { companyId: 'co', kind: 'D2C', status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null },
  ],
  onlinePrices: [{ skuId: 'ok', kind: 'MARKETPLACE', priceVnd: 1000 }, { skuId: 'ok', kind: 'D2C', priceVnd: 1000 }, { skuId: 'tea', kind: 'D2C', priceVnd: 1000 }],
  ...changes,
})
const order = (changes: Record<string, unknown> = {}) => ({
  id: 'o1', kind: 'MARKETPLACE' as const, payment: 'PLATFORM' as const, cohortId: 'h', demandOriginId: 'd1',
  lines: [{ skuId: 'ok', qty: 20 }], newCustomer: false, ...changes,
})
const send = (changes: Record<string, unknown> = {}) => dispatchOnlineOrder({
  channels: chan(), inventoryLots: [lot()], channelContent: content(), eligibility: eligibility as never, order: order(),
  consumedDemandOriginIds: [], day: 10, cashVnd: 1_000_000, pickingRemainingPacks: 50, rotation: 'FIFO', ...changes,
} as never)
const sent = () => { const r = send(); if (!r.ok) throw new Error(r.reason); return r }
const net = (entries: LedgerEntry[], account: string) => entries.flatMap(e => e.lines).filter(l => l.account === account).reduce((s, l) => s + l.debit - l.credit, 0)

describe('online dispatch', () => {
  it('ERROR conserves stock and picking, charges upfront fees, books no revenue yet', () => {
    const r = sent()
    expect(r.inventoryLots[0].qty).toBe(80)
    expect(r.transitLots.reduce((s, l) => s + l.qty, 0)).toBe(20)
    expect(r.pickingRemainingPacks).toBe(30)
    expect(r.order).toMatchObject({ status: 'IN_TRANSIT', grossVnd: 20_000, recognizedRevenueVnd: 0 })
    expect(r.entries.every(isBalanced)).toBe(true)
    expect(net(r.entries, 'logistics')).toBe(12_000)
    expect(r.channels.onlineOrders.length).toBe(1)
  })

  it('ERROR rejects closed channel, building D2C, ineligible SKU (C04), missing price, picking, stock, cash, duplicate demand', () => {
    const reason = (changes: Record<string, unknown>) => { const r = send(changes); return r.ok ? 'OK' : r.reason }
    expect(reason({ day: 5, order: order({ kind: 'D2C', payment: 'PREPAID' }) })).toBe('CHANNEL_CLOSED') // week 1 < D2C activation 2
    expect(reason({ channels: chan({ onlineChannels: [] }) })).toBe('CHANNEL_CLOSED')
    expect(reason({ order: order({ kind: 'D2C', payment: 'PREPAID', lines: [{ skuId: 'tea', qty: 1 }] }) })).toBe('NOT_ELIGIBLE')
    expect(reason({ order: order({ lines: [{ skuId: 'nope', qty: 1 }] }) })).toBe('NOT_ELIGIBLE')
    expect(reason({ channels: chan({ onlinePrices: [] }) })).toBe('NO_PRICE')
    expect(reason({ pickingRemainingPacks: 19 })).toBe('PICKING')
    expect(reason({ inventoryLots: [lot({ qty: 19 })] })).toBe('STOCK')
    expect(reason({ cashVnd: 11_999 })).toBe('CASH')
    expect(reason({ consumedDemandOriginIds: ['d1'] })).toBe('DUPLICATE_DEMAND')
  })

  it('ERROR only this company warehouse lots are picked, never GT shelf or owned shelf stock', () => {
    const shelf: InventoryLot = lot({ id: 's1', location: { kind: 'SHELF', outletId: 'out' }, owner: { kind: 'OUTLET', outletId: 'out' }, supplierCompanyId: 'co' })
    const other = lot({ id: 'x', owner: { kind: 'COMPANY', companyId: 'rival' }, location: { kind: 'WAREHOUSE', companyId: 'rival', regionId: 'r1' } })
    const r = send({ inventoryLots: [shelf, other, lot({ qty: 20 })] })
    expect(r.ok && r.transitLots.map(l => l.id)).toEqual(['w1'])
    expect(send({ inventoryLots: [shelf, other] })).toMatchObject({ ok: false, reason: 'STOCK' })
  })

  it('ERROR null (to measure) content blocks execution instead of meaning zero', () => {
    expect(() => send({ channelContent: content({ packingPerOrderVnd: null }) })).toThrow('Unresolved online content')
    expect(() => send({ channelContent: content({ deliveryDays: null }) })).toThrow('Unresolved online content')
  })

  it('ERROR inputs are not mutated', () => {
    const input = { channels: chan(), inventoryLots: [lot()] }
    const copy = JSON.stringify(input)
    send(input)
    expect(JSON.stringify(input)).toBe(copy)
  })
})

describe('online delivery, settlement and returns', () => {
  it('ERROR marketplace success: revenue once, fee deducted from payout, settles after 7 days to cash', () => {
    const r = sent()
    expect(() => deliverOnlineOrder({ order: r.order, channelContent: content(), transitLots: r.transitLots, day: 11, seed: 1 })).toThrow('not arrived')
    const d = deliverOnlineOrder({ order: r.order, channelContent: content(), transitLots: r.transitLots, day: 12, seed: 1 })
    expect(d.order).toMatchObject({ status: 'DELIVERED', recognizedRevenueVnd: 20_000, fees: { platformVnd: 3600 }, settlement: { dueDay: 19, amountVnd: 16_400, outstandingVnd: 16_400 } })
    expect(d.entries.every(isBalanced)).toBe(true)
    expect(net(d.entries, 'revenue')).toBe(-20_000)
    expect(net(d.entries, 'cogs')).toBe(12_000)
    expect(net(d.entries, 'inventory')).toBe(-12_000)
    expect(net(d.entries, 'receivable')).toBe(16_400)
    expect(collectOnlineSettlement(d.order, 18).entries).toEqual([])
    const c = collectOnlineSettlement(d.order, 19)
    expect(c.order.settlement!.outstandingVnd).toBe(0)
    expect(net([...d.entries, ...c.entries], 'receivable')).toBe(0)
    expect(net(c.entries, 'revenue')).toBe(0)
  })

  it('ERROR full return reverses revenue, cogs, fee and refunds collected cash exactly once; lots go back to the original id', () => {
    const r = sent()
    const d = deliverOnlineOrder({ order: r.order, channelContent: content(), transitLots: r.transitLots, day: 12, seed: 1 })
    const c = collectOnlineSettlement(d.order, 19)
    expect(plannedReturnDay(c.order, content(), 1)).toBe(15)
    expect(() => returnOnlineOrder({ order: c.order, channelContent: content(), transitLots: r.transitLots, inventoryLots: r.inventoryLots, day: 14, seed: 1 })).toThrow('no return due')
    const back = returnOnlineOrder({ order: c.order, channelContent: content(), transitLots: r.transitLots, inventoryLots: r.inventoryLots, day: 20, seed: 1 })
    expect(back.order).toMatchObject({ status: 'RETURNED', recognizedRevenueVnd: 0, settlement: { outstandingVnd: 0 }, fees: { returnHandlingVnd: 4000 } })
    expect(back.entries.every(isBalanced)).toBe(true)
    expect(back.inventoryLots).toEqual([lot({ qty: 100 })])
    const all = [...r.entries, ...d.entries, ...c.entries, ...back.entries]
    expect(net(all, 'revenue')).toBe(0)
    expect(net(all, 'cogs')).toBe(0)
    expect(net(all, 'inventory')).toBe(0)
    expect(net(all, 'receivable')).toBe(0)
    expect(net(all, 'cash')).toBe(-(12_000 + 4000)) // only shipping/packing and return handling are lost
    expect(plannedReturnDay(back.order, content(), 1)).toBeNull()
  })

  it('ERROR returnRateBps 0 never returns; the draw is deterministic per order', () => {
    const r = sent()
    const d = deliverOnlineOrder({ order: r.order, channelContent: content(), transitLots: r.transitLots, day: 12, seed: 1 })
    expect(plannedReturnDay(d.order, content({ returnRateBps: 0 }), 1)).toBeNull()
    const half = content({ returnRateBps: 5000 })
    expect(plannedReturnDay(d.order, half, 9)).toBe(plannedReturnDay(d.order, half, 9))
  })

  it('ERROR COD refusal books no revenue, no settlement, charges return handling and restores stock', () => {
    const cod = content({}, { refusalBps: 10_000 })
    const r = send({ channelContent: cod, order: order({ kind: 'D2C', payment: 'COD' }), day: 20 })
    if (!r.ok) throw new Error(r.reason)
    expect(r.order.fees.marketingVnd).toBe(0)
    const d = deliverOnlineOrder({ order: r.order, channelContent: cod, transitLots: r.transitLots, day: 22, seed: 5 })
    expect(d.order).toMatchObject({ status: 'REFUSED', refusedDay: 22, recognizedRevenueVnd: 0, settlement: null })
    expect(d.entries).toEqual([])
    expect(plannedReturnDay(d.order, cod, 5)).toBe(25)
    const back = returnOnlineOrder({ order: d.order, channelContent: cod, transitLots: r.transitLots, inventoryLots: r.inventoryLots, day: 25, seed: 5 })
    expect(back.order).toMatchObject({ status: 'REFUSED', returnedDay: 25 })
    expect(back.inventoryLots[0].qty).toBe(100)
    expect(net(back.entries, 'revenue')).toBe(0)
    expect(net(back.entries, 'logistics')).toBe(4000)
  })

  it('ERROR D2C prepaid uses 2-day payment settlement; marketing only for new customers', () => {
    const r = send({ order: order({ kind: 'D2C', payment: 'PREPAID', newCustomer: true }), day: 20 })
    if (!r.ok) throw new Error(r.reason)
    expect(r.order.fees.marketingVnd).toBe(12_000)
    const d = deliverOnlineOrder({ order: r.order, channelContent: content(), transitLots: r.transitLots, day: 22, seed: 1 })
    expect(d.order).toMatchObject({ fees: { paymentVnd: 400, platformVnd: 0 }, settlement: { dueDay: 24, amountVnd: 19_600 } })
  })
})

describe('online channel opening and fixed fees', () => {
  const args = { channels: chan({ onlineChannels: [] }), channelContent: content(), week: 3, activeStars: { DMS: 1, CRM: 1 }, cashVnd: 20_000_000 }
  it('ERROR marketplace opens at once for free; D2C builds for a week and charges 20M setup', () => {
    const m = openOnlineChannel({ ...args, kind: 'MARKETPLACE', activeStars: { DMS: null, CRM: null }, cashVnd: 0 })
    expect(m.ok && m.channels.onlineChannels[0]).toMatchObject({ status: 'OPEN', activationWeek: 3 })
    const d = openOnlineChannel({ ...args, kind: 'D2C' })
    if (!d.ok) throw new Error(d.reason)
    expect(d.channels.onlineChannels[0]).toMatchObject({ status: 'BUILDING', activationWeek: 4 })
    expect(d.entries.every(isBalanced)).toBe(true)
    expect(net(d.entries, 'cash')).toBe(-20_000_000)
    expect(weeklyOnlineFixed(d.channels, content(), 3)).toEqual([])
    const open = activateOnlineChannels(d.channels, 4)
    expect(net(weeklyOnlineFixed(open, content(), 4), 'logistics')).toBe(2_000_000)
  })

  it('ERROR D2C gates: DMS1+CRM1, funds, not already open; closing keeps orders and stops fees', () => {
    expect(openOnlineChannel({ ...args, kind: 'D2C', activeStars: { DMS: 1, CRM: null } })).toEqual({ ok: false, reason: 'TECH_GATE' })
    expect(openOnlineChannel({ ...args, kind: 'D2C', cashVnd: 19_999_999 })).toEqual({ ok: false, reason: 'FUNDS' })
    expect(openOnlineChannel({ ...args, channels: chan(), kind: 'D2C' })).toEqual({ ok: false, reason: 'ALREADY_OPEN' })
    const r = sent()
    const closed = closeOnlineChannel(r.channels, 'MARKETPLACE', 5)
    expect(closed.onlineOrders.length).toBe(1)
    expect(closed.onlineChannels.find(c => c.kind === 'MARKETPLACE')).toMatchObject({ status: 'CLOSED', closedWeek: 5 })
    expect(openOnlineChannel({ ...args, channels: closed, kind: 'MARKETPLACE', week: 6 }).ok).toBe(true)
    expect(() => openOnlineChannel({ ...args, channelContent: [mk({}, null), d2c()], kind: 'MARKETPLACE' })).toThrow('Unresolved')
  })
})

describe('online reach', () => {
  it('ERROR immediate-use reach is zero and unlisted cohorts reach nobody', () => {
    const rows = [{ cohortId: 'h', categoryId: 'C03', occasion: 'PLANNED' as const, reachBps: 1200 }, { cohortId: 'h', categoryId: 'C03', occasion: 'IMMEDIATE_USE' as const, reachBps: 0 }]
    expect(onlineReachBps(rows, 'h', 'C03', 'PLANNED')).toBe(1200)
    expect(onlineReachBps(rows, 'h', 'C03', 'IMMEDIATE_USE')).toBe(0)
    expect(onlineReachBps(rows, 'x', 'C03', 'PLANNED')).toBe(0)
    expect(() => onlineReachBps([{ ...rows[1], reachBps: 5 }], 'h', 'C03', 'IMMEDIATE_USE')).toThrow()
  })
})
