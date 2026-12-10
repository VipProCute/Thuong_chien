import { z } from 'zod'
import {
  CompanyChannelStateSchema, IdSchema, InventoryLotSchema, LedgerEntrySchema, MoneyVndSchema, OnlineChannelContentSchema, OnlineChannelKindSchema,
  OnlineOrderSchema, OnlineReachSchema, OnlineSkuEligibilitySchema, QtySchema, SimulationDaySchema, SkuIdSchema,
} from '@tc/contracts'
import type { CompanyChannelState, InventoryLot, LedgerEntry, OnlineChannelContent, OnlineOrder } from '@tc/contracts'
import { createRng, seedFor } from '../rng/index.ts'
import { consumeRetailStock } from './retail.ts'
import type { StockRotation } from './retail.ts'

const FEE = 'channel_fees' as const
const KindSchema = OnlineChannelKindSchema
const StarSchema = z.number().int().min(0).max(3).nullable()
const OpeningWeekSchema = z.number().int().min(1).max(52)
const OpeningStarsSchema = z.strictObject({ DMS: StarSchema, CRM: StarSchema })
const DispatchDaySchema = SimulationDaySchema.min(1).max(364)
const weekOf = (day: number) => Math.floor((day - 1) / 7) + 1
const dayOf = (day: number) => (day - 1) % 7 + 1
const bps = (value: number, rate: number) => safe(BigInt(value) * BigInt(rate) / 10_000n) // floor: rounding never favours the seller

function safe(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Online arithmetic overflow')
  return Number(value)
}
/** Null content is "to measure": it blocks execution, it is never zero. */
function need<T>(value: T | null, name: string): T {
  if (value === null) throw new Error(`Unresolved online content: ${name}`)
  return value
}
function post(txId: string, companyId: string, day: number, cause: string, rows: [LedgerEntry['lines'][number]['account'], number, number][]): LedgerEntry[] {
  const lines = rows.filter(([, debit, credit]) => debit > 0 || credit > 0).map(([account, debit, credit]) => ({ account, debit, credit }))
  return lines.length ? [LedgerEntrySchema.parse({ txId: IdSchema.parse(txId), companyId, week: weekOf(day), day: dayOf(day), cause, lines })] : []
}
const parseContent = (all: readonly OnlineChannelContent[]) => all.map(c => OnlineChannelContentSchema.parse(c))
const content = (all: readonly OnlineChannelContent[], kind: 'MARKETPLACE' | 'D2C') => {
  const row = all.find(c => c.kind === kind)
  if (!row) throw new Error('Missing online channel content')
  return row
}
const cost = (lots: readonly InventoryLot[]) => safe(lots.reduce((sum, l) => sum + BigInt(l.qty) * BigInt(l.unitCostVnd) + BigInt(l.costRemainderVnd), 0n))
const MatchWeeksSchema = z.union([z.literal(12), z.literal(26), z.literal(52)])
const settlementDelay = (row: OnlineChannelContent, payment: OnlineOrder['payment']) => row.kind === 'MARKETPLACE' ? row.settlementDays
  : payment === 'COD' ? need(row.cod.settlementDaysAfterDelivery, 'cod.settlementDaysAfterDelivery') : row.prepaidSettlementDays
function completionDelay(row: OnlineChannelContent, payment: OnlineOrder['payment']): number {
  const mayReturn = need(row.fulfilment.returnRateBps, 'returnRateBps') > 0
    || (row.kind === 'D2C' && payment === 'COD' && need(row.cod.refusalBps, 'cod.refusalBps') > 0)
  return Math.max(settlementDelay(row, payment), mayReturn ? need(row.fulfilment.returnDelayDays, 'returnDelayDays') : 0)
}
function orderLots(order: OnlineOrder, legacyLots?: readonly InventoryLot[]): InventoryLot[] {
  const snapshots = order.transitLots ?? legacyLots
  if (!snapshots) throw new Error('Missing transit lot snapshots for legacy order')
  const lots = snapshots.map(l => InventoryLotSchema.parse(l))
  if (lots.length !== order.allocations.length || new Set(lots.map(l => l.id)).size !== lots.length
    || !order.allocations.every(a => lots.some(l => l.id === a.lotId && l.skuId === a.skuId && l.qty === a.qty
      && l.owner.kind === 'COMPANY' && l.owner.companyId === order.companyId && l.location.kind === 'WAREHOUSE'))) {
    throw new Error('Transit lots do not match order allocations')
  }
  return lots
}

/** Immediate-use occasions and unlisted cohorts/categories reach nobody online. */
export function onlineReachBps(reach: readonly z.input<typeof OnlineReachSchema>[], cohortId: string, categoryId: string, occasion: 'PLANNED' | 'IMMEDIATE_USE'): number {
  const rows = reach.map(r => OnlineReachSchema.parse(r))
  return occasion === 'IMMEDIATE_USE' ? 0 : rows.find(r => r.cohortId === cohortId && r.categoryId === categoryId && r.occasion === occasion)?.reachBps ?? 0
}

export type OpenOnlineResult =
  | { ok: true; channels: CompanyChannelState; entries: LedgerEntry[] }
  | { ok: false; reason: 'ALREADY_OPEN' | 'TECH_GATE' | 'FUNDS' }

/** Marketplace needs no stars (manual ERP); D2C needs DMS1+CRM1. Gates apply to new openings only. */
export function openOnlineChannel(input: {
  channels: CompanyChannelState; channelContent: readonly OnlineChannelContent[]; kind: 'MARKETPLACE' | 'D2C'; week: number
  activeStars: { DMS: number | null; CRM: number | null }; cashVnd: number
}): OpenOnlineResult {
  const channels = CompanyChannelStateSchema.parse(input.channels)
  const kind = KindSchema.parse(input.kind)
  const week = OpeningWeekSchema.parse(input.week)
  const activeStars = OpeningStarsSchema.parse(input.activeStars)
  return openOnlineChannelValidated({ ...input, channels, kind, week, activeStars, channelContent: parseContent(input.channelContent) })
}

/** Internal transition for channel slices and content validated by the command/round boundary. */
export function openOnlineChannelValidated(input: Parameters<typeof openOnlineChannel>[0]): OpenOnlineResult {
  const channels = input.channels
  const kind = KindSchema.parse(input.kind)
  const week = OpeningWeekSchema.parse(input.week)
  const stars = OpeningStarsSchema.parse(input.activeStars)
  const row = content(input.channelContent, kind)
  need(row.weeklyFixedVnd, 'weeklyFixedVnd')
  if (channels.onlineChannels.some(c => c.kind === kind && c.status !== 'CLOSED')) return { ok: false, reason: 'ALREADY_OPEN' }
  if ((['DMS', 'CRM'] as const).some(f => ((row.requiredActiveStars as Record<string, number>)[f] ?? 0) > (stars[f] ?? 0))) return { ok: false, reason: 'TECH_GATE' }
  if (row.setupVnd > MoneyVndSchema.parse(input.cashVnd)) return { ok: false, reason: 'FUNDS' }
  const d2c = kind === 'D2C'
  const opened = { companyId: channels.companyId, kind, status: d2c ? 'BUILDING' as const : 'OPEN' as const, openedWeek: week, activationWeek: week + (d2c ? 1 : 0), closedWeek: null }
  return {
    ok: true,
    // A reopened kind replaces its CLOSED row; its old orders stay in the ledger of record.
    channels: { ...channels, onlineChannels: [...channels.onlineChannels.filter(c => c.kind !== kind), opened] },
    entries: post(`online-setup-${channels.companyId}-${kind}-w${week}`, channels.companyId, week * 7 - 6, 'Online channel setup', [[FEE, row.setupVnd, 0], ['cash', 0, row.setupVnd]]),
  }
}

export function activateOnlineChannels(input: CompanyChannelState, week: number): CompanyChannelState {
  return activateOnlineChannelsValidated(CompanyChannelStateSchema.parse(input), week)
}

export function activateOnlineChannelsValidated(channels: CompanyChannelState, week: number): CompanyChannelState {
  return {
    ...channels, onlineChannels: channels.onlineChannels.map(c => c.status === 'BUILDING' && c.activationWeek <= week ? { ...c, status: 'OPEN' as const } : c),
  }
}

/** Closing stops new orders only; existing orders, settlements and returns carry on. */
export function closeOnlineChannel(input: CompanyChannelState, kind: 'MARKETPLACE' | 'D2C', week: number): CompanyChannelState {
  return CompanyChannelStateSchema.parse(closeOnlineChannelValidated(CompanyChannelStateSchema.parse(input), kind, week))
}

export function closeOnlineChannelValidated(channels: CompanyChannelState, kind: 'MARKETPLACE' | 'D2C', week: number): CompanyChannelState {
  const row = channels.onlineChannels.find(c => c.kind === kind && c.status !== 'CLOSED')
  if (!row) throw new Error('Online channel is not open')
  return {
    ...channels, onlineChannels: channels.onlineChannels.map(c => c === row ? { ...c, status: 'CLOSED' as const, closedWeek: Math.max(week, c.openedWeek) } : c),
  }
}

/** Weekly fixed fee for channels that are open this week; building and closed channels cost nothing. */
export function weeklyOnlineFixed(input: CompanyChannelState, channelContent: readonly OnlineChannelContent[], week: number): LedgerEntry[] {
  return weeklyOnlineFixedValidated(CompanyChannelStateSchema.parse(input), parseContent(channelContent), week)
}

export function weeklyOnlineFixedValidated(channels: CompanyChannelState, channelContent: readonly OnlineChannelContent[], week: number): LedgerEntry[] {
  const total = channels.onlineChannels.filter(c => c.status === 'OPEN' && c.activationWeek <= week)
    .reduce((sum, c) => sum + BigInt(need(content(channelContent, c.kind).weeklyFixedVnd, 'weeklyFixedVnd')), 0n)
  return post(`online-fixed-${channels.companyId}-w${week}`, channels.companyId, week * 7 - 6, 'Online weekly fixed fee', [[FEE, safe(total), 0], ['cash', 0, safe(total)]])
}

export type DispatchInput = {
  channels: CompanyChannelState; inventoryLots: readonly InventoryLot[]; channelContent: readonly OnlineChannelContent[]
  eligibility: readonly z.input<typeof OnlineSkuEligibilitySchema>[]
  order: {
    id: string; kind: 'MARKETPLACE' | 'D2C'; payment: 'PLATFORM' | 'PREPAID' | 'COD'; cohortId: string; demandOriginId: string
    lines: { skuId: string; qty: number }[]; newCustomer: boolean
  }
  consumedDemandOriginIds: readonly string[] | ReadonlySet<string>; day: number; cashVnd: number
  matchWeeks?: 12 | 26 | 52 // new hosts must pass config.weeks; absence preserves legacy admission
  pickingRemainingPacks: number // the shared GT/owned/online balance, never a fresh allowance
  rotation: StockRotation
}
export type DispatchResult =
  | { ok: false; reason: 'CHANNEL_CLOSED' | 'DUPLICATE_DEMAND' | 'NOT_ELIGIBLE' | 'NO_PRICE' | 'PICKING' | 'STOCK' | 'CASH' | 'MATCH_BOUNDARY' }
  | {
    ok: true; channels: CompanyChannelState; inventoryLots: InventoryLot[]; transitLots: InventoryLot[]
    pickingRemainingPacks: number; entries: LedgerEntry[]; order: OnlineOrder
  }

/**
 * Picks the basket from this company's WAREHOUSE lots only (GT shelves and owned shelves are never touched) and ships it.
 * Packing, seller shipping and new-customer marketing are paid at dispatch; platform/payment fees wait for successful delivery.
 */
export function dispatchOnlineOrder(input: DispatchInput): DispatchResult {
  const channels = CompanyChannelStateSchema.parse(input.channels)
  DispatchDaySchema.parse(input.day)
  KindSchema.parse(input.order.kind)
  const result = dispatchOrder({ ...input, channelContent: parseContent(input.channelContent) }, channels)
  return result.ok ? { ...result, channels: CompanyChannelStateSchema.parse({ ...channels,
    ...(channels.onlineCustomerKeys === undefined ? {} : { onlineCustomerKeys: [...new Set([...channels.onlineCustomerKeys, `${result.order.kind}:${result.order.cohortId}`])].sort() }),
    onlineOrders: [...channels.onlineOrders, result.order] }) } : result
}

type DailyDispatchInput = Omit<DispatchInput, 'channels' | 'inventoryLots' | 'consumedDemandOriginIds' | 'order'> & {
  companyId: string; order: Omit<DispatchInput['order'], 'newCustomer'>
}
type DailyDispatchResult = Extract<DispatchResult, { ok: false }> | Omit<Extract<DispatchResult, { ok: true }>, 'inventoryLots'>

/** Owns a validated, mutable copy for one sell-out day; never retain this book across days. */
export function createOnlineDispatchDay(input: readonly CompanyChannelState[], inventory: readonly InventoryLot[]) {
  const book = createOnlineDispatchDayValidated(input.map(c => CompanyChannelStateSchema.parse(c)), inventory.map(l => InventoryLotSchema.parse(l)))
  return { ...book, dispatch(input: DailyDispatchInput) {
    DispatchDaySchema.parse(input.day)
    KindSchema.parse(input.order.kind)
    return book.dispatch({ ...input, channelContent: parseContent(input.channelContent) })
  } }
}

/** Internal day book: the round owns validated channel slices and engine-built inventory. */
export function createOnlineDispatchDayValidated(input: readonly CompanyChannelState[], inventory: readonly InventoryLot[]) {
  const companies = new Map(input.map(c => {
    const channels = { ...c, onlineOrders: [...c.onlineOrders] }
    return [channels.companyId, { channels, ids: new Set(channels.onlineOrders.map(o => o.id)),
      customers: new Set([...(channels.onlineCustomerKeys ?? []), ...channels.onlineOrders.map(o => `${o.kind}:${o.cohortId}`)]) }] as const
  }))
  const consumed = new Set([...companies.values()].flatMap(c => c.channels.onlineOrders.map(o => o.demandOriginId)))
  const lots = [...inventory]
  if (new Set(lots.map(lot => lot.id)).size !== lots.length) throw new Error('Duplicate inventory lot id')
  const warehouse = new Map<string, InventoryLot[]>()
  for (const lot of lots) if (lot.owner.kind === 'COMPANY' && lot.location.kind === 'WAREHOUSE') {
    const key = `${lot.owner.companyId}:${lot.skuId}`
    const group = warehouse.get(key)
    if (group) group.push(lot)
    else warehouse.set(key, [lot])
  }
  const replacements = new Map<string, InventoryLot | null>()
  const dispatch = (input: DailyDispatchInput): DailyDispatchResult => {
    const company = companies.get(input.companyId)
    if (!company) throw new Error('Unknown online company')
    const { channels, ids, customers } = company
    const customer = `${input.order.kind}:${input.order.cohortId}`
    const inventoryLots = input.order.lines.flatMap(line => warehouse.get(`${input.companyId}:${line.skuId}`) ?? [])
    const result = dispatchOrder({ ...input, channels, inventoryLots, consumedDemandOriginIds: consumed,
      order: { ...input.order, newCustomer: !customers.has(customer) } }, channels)
    if (!result.ok) return result
    if (ids.has(result.order.id)) throw new Error('Duplicate company channel key')
    if (channels.onlineOrders.length >= 10_000) throw new Error('Too many online orders')
    const remaining = new Map(result.inventoryLots.map(lot => [lot.id, lot]))
    for (const lot of inventoryLots) replacements.set(lot.id, remaining.get(lot.id) ?? null)
    for (const line of input.order.lines) warehouse.set(`${input.companyId}:${line.skuId}`, result.inventoryLots.filter(lot => lot.skuId === line.skuId))
    channels.onlineOrders.push(result.order)
    if (channels.onlineCustomerKeys !== undefined && !customers.has(customer)) channels.onlineCustomerKeys = [...customers, customer].sort()
    ids.add(result.order.id); consumed.add(result.order.demandOriginId); customers.add(customer)
    const { inventoryLots: picked, ...dispatched } = result
    return { ...dispatched, channels }
  }
  return { dispatch, inventoryLots: () => lots.flatMap(lot => replacements.has(lot.id) ? replacements.get(lot.id) ?? [] : [lot]) }
}

function dispatchOrder(input: DispatchInput, channels: CompanyChannelState): DispatchResult {
  const day = DispatchDaySchema.parse(input.day)
  const week = weekOf(day)
  const o = input.order
  const kind = KindSchema.parse(o.kind)
  const row = content(input.channelContent, kind)
  if ((kind === 'MARKETPLACE') !== (o.payment === 'PLATFORM') || (kind === 'D2C' && o.payment !== 'PREPAID' && o.payment !== 'COD')) throw new Error('Payment does not match channel')
  const channel = channels.onlineChannels.find(c => c.kind === kind)
  if (!channel || channel.status === 'CLOSED' || channel.activationWeek > week) return { ok: false, reason: 'CHANNEL_CLOSED' }
  const origin = IdSchema.parse(o.demandOriginId)
  const consumed = input.consumedDemandOriginIds
  if (Array.isArray(consumed) ? consumed.includes(origin) : (consumed as ReadonlySet<string>).has(origin)) return { ok: false, reason: 'DUPLICATE_DEMAND' }
  const eligibility = new Map(input.eligibility.map(e => OnlineSkuEligibilitySchema.parse(e)).map(e => [e.skuId, e]))
  const lines = o.lines.map(l => ({ skuId: SkuIdSchema.parse(l.skuId), qty: QtySchema.positive().parse(l.qty) }))
  if (!lines.length || new Set(lines.map(l => l.skuId)).size !== lines.length) throw new Error('Invalid basket')
  if (lines.some(l => !eligibility.get(l.skuId)?.onlineAllowed)) return { ok: false, reason: 'NOT_ELIGIBLE' }
  const prices = lines.map(l => channels.onlinePrices.find(p => p.kind === kind && p.skuId === l.skuId)?.priceVnd)
  if (prices.some(p => p === undefined)) return { ok: false, reason: 'NO_PRICE' }

  const f = row.fulfilment
  const packing = need(f.packingPerOrderVnd, 'packingPerOrderVnd')
  const shipping = need(f.sellerShippingPerOrderVnd, 'sellerShippingPerOrderVnd')
  const marketing = o.newCustomer && kind === 'D2C' ? need(f.newCustomerMarketingPerOrderVnd, 'newCustomerMarketingPerOrderVnd') : 0
  const deliveryDays = need(f.deliveryDays, 'deliveryDays')
  need(f.returnHandlingPerOrderVnd, 'returnHandlingPerOrderVnd')
  need(f.returnRateBps, 'returnRateBps')
  need(f.returnDelayDays, 'returnDelayDays')
  if (o.payment === 'COD' && row.kind === 'D2C') { need(row.cod.refusalBps, 'cod.refusalBps'); need(row.cod.settlementDaysAfterDelivery, 'cod.settlementDaysAfterDelivery') }

  const fulfilmentEndDay = input.matchWeeks === undefined ? undefined : MatchWeeksSchema.parse(input.matchWeeks) * 7
  if (fulfilmentEndDay !== undefined && day + deliveryDays + completionDelay(row, o.payment) > fulfilmentEndDay) return { ok: false, reason: 'MATCH_BOUNDARY' }
  const packs = safe(lines.reduce((sum, l) => sum + BigInt(l.qty), 0n))
  if (packs > QtySchema.parse(input.pickingRemainingPacks)) return { ok: false, reason: 'PICKING' }
  const upfront = safe(BigInt(packing) + BigInt(shipping) + BigInt(marketing))
  if (upfront > MoneyVndSchema.parse(input.cashVnd)) return { ok: false, reason: 'CASH' }

  let lots = input.inventoryLots.map(l => InventoryLotSchema.parse(l))
  const transitLots: InventoryLot[] = []
  for (const line of lines) {
    const taken = consumeRetailStock(lots, l => l.skuId === line.skuId && l.location.kind === 'WAREHOUSE' && l.owner.kind === 'COMPANY'
      && l.owner.companyId === channels.companyId && l.expiryDay >= day + deliveryDays, line.qty, day, input.rotation)
    if (taken.shortBy) return { ok: false, reason: 'STOCK' }
    lots = taken.lots
    transitLots.push(...taken.picks.map(p => p.lot))
  }
  const orderLines = lines.map((l, i) => ({ skuId: l.skuId, qty: l.qty, unitPriceVnd: prices[i]! }))
  const order = OnlineOrderSchema.parse({
    id: o.id, companyId: channels.companyId, kind, payment: o.payment, status: 'IN_TRANSIT', lines: orderLines,
    allocations: transitLots.map(l => ({ lotId: l.id, skuId: l.skuId, qty: l.qty })), transitLots,
    ...(fulfilmentEndDay === undefined ? {} : { fulfilmentEndDay }),
    placedDay: day, dispatchedDay: day, deliveredDay: null, refusedDay: null, returnedDay: null,
    grossVnd: safe(orderLines.reduce((sum, l) => sum + BigInt(l.qty) * BigInt(l.unitPriceVnd), 0n)), recognizedRevenueVnd: 0,
    fees: { platformVnd: 0, paymentVnd: 0, packingVnd: packing, sellerShippingVnd: shipping, returnHandlingVnd: 0, marketingVnd: marketing },
    settlement: null, cohortId: o.cohortId, demandOriginId: o.demandOriginId,
  })
  return {
    ok: true, order, transitLots, inventoryLots: lots, pickingRemainingPacks: input.pickingRemainingPacks - packs,
    channels,
    entries: post(`online-dispatch-${o.id}`, channels.companyId, day, 'Online order packing and shipping', [[FEE, upfront, 0], ['cash', 0, upfront]]),
  }
}

/** Drops orders final by the end of `week` and placed before it; the round calls it at the start of week + 1. */
export function pruneOnlineOrders(channels: CompanyChannelState, channelContent: readonly OnlineChannelContent[], week: number): CompanyChannelState {
  return pruneOnlineOrdersValidated(CompanyChannelStateSchema.parse(channels), parseContent(channelContent), OpeningWeekSchema.parse(week))
}

export function pruneOnlineOrdersValidated(channels: CompanyChannelState, channelContent: readonly OnlineChannelContent[], week: number): CompanyChannelState {
  const firstDay = (week - 1) * 7 + 1
  const endDay = week * 7
  // choice.ts generates both IDs as online_${absoluteDay}_${serial}; later weeks cannot reuse dropped IDs.
  const onlineOrders = channels.onlineOrders.filter(order => {
    if (order.placedDay >= firstDay) return true
    if (order.status === 'CANCELLED' || order.status === 'RETURNED') return false
    // A refusal still owns stock until its trip back to the warehouse has completed.
    if (order.status === 'REFUSED') return order.returnedDay === null
    if (order.status !== 'DELIVERED' || !order.settlement || order.settlement.outstandingVnd !== 0 || order.settlement.dueDay > endDay) return true
    const f = content(channelContent, order.kind).fulfilment
    return need(f.returnRateBps, 'returnRateBps') > 0 && order.deliveredDay! + need(f.returnDelayDays, 'returnDelayDays') > endDay
  })
  if (onlineOrders.length === channels.onlineOrders.length) return channels
  return { ...channels, onlineOrders,
    onlineCustomerKeys: [...new Set([...(channels.onlineCustomerKeys ?? []), ...channels.onlineOrders.map(order => `${order.kind}:${order.cohortId}`)])].sort() }
}

type OrderStep = { order: OnlineOrder; entries: LedgerEntry[] }
const draw = (seed: number, stream: string, orderId: string, day: number) => createRng(seedFor(seed, `${stream}:${orderId}`, weekOf(day))).nextInt(10_000)

/** Delivery outcome: marketplace and prepaid always deliver; COD may be refused by seeded draw. Revenue and COGS book once, on success. */
export function deliverOnlineOrder(input: { order: OnlineOrder; channelContent: readonly OnlineChannelContent[]; transitLots?: readonly InventoryLot[]; day: number; seed: number }): OrderStep {
  return deliverOnlineOrderValidated({ ...input, order: OnlineOrderSchema.parse(input.order), channelContent: parseContent(input.channelContent) })
}

export function deliverOnlineOrderValidated(input: Parameters<typeof deliverOnlineOrder>[0]): OrderStep {
  const order = input.order
  const row = content(input.channelContent, order.kind)
  const day = DispatchDaySchema.parse(input.day)
  if (order.status !== 'IN_TRANSIT') throw new Error('Order is not in transit')
  if (day < order.dispatchedDay! + need(row.fulfilment.deliveryDays, 'deliveryDays')) throw new Error('Order has not arrived yet')
  if (order.fulfilmentEndDay !== undefined && day + completionDelay(row, order.payment) > order.fulfilmentEndDay) throw new Error('Delivery cannot complete before match boundary')
  const lots = orderLots(order, input.transitLots)
  if (lots.some(lot => lot.expiryDay < day)) throw new Error('Transit stock has expired')
  if (row.kind === 'D2C' && order.payment === 'COD' && draw(input.seed, 'online-refusal', order.id, day) < need(row.cod.refusalBps, 'cod.refusalBps')) {
    return { order: OnlineOrderSchema.parse({ ...order, status: 'REFUSED', refusedDay: day }), entries: [] }
  }
  const platform = row.kind === 'MARKETPLACE' ? bps(order.grossVnd, row.platformFeeBps) : 0
  const payment = row.kind === 'D2C' ? bps(order.grossVnd, row.paymentFeeBps) : 0
  const delay = settlementDelay(row, order.payment)
  const fee = platform + payment
  const net = order.grossVnd - fee // the sale is recognised gross; the platform keeps its fee out of the payout
  const cogs = cost(lots)
  return {
    order: OnlineOrderSchema.parse({
      ...order, status: 'DELIVERED', deliveredDay: day, recognizedRevenueVnd: order.grossVnd,
      fees: { ...order.fees, platformVnd: platform, paymentVnd: payment },
      settlement: { dueDay: day + delay, amountVnd: net, outstandingVnd: net },
    }),
    entries: post(`online-deliver-${order.id}`, order.companyId, day, 'Online order delivered', [
      ['receivable', net, 0], [FEE, fee, 0], ['revenue', 0, order.grossVnd], ['cogs', cogs, 0], ['inventory', 0, cogs],
    ]),
  }
}

/** Deterministic from the order id, so the host stores nothing: refused orders always travel back; delivered ones by returnRateBps. */
export function plannedReturnDay(order: OnlineOrder, channelContent: readonly OnlineChannelContent[], seed: number): number | null {
  return plannedReturnDayValidated(OnlineOrderSchema.parse(order), parseContent(channelContent), seed)
}

export function plannedReturnDayValidated(o: OnlineOrder, channelContent: readonly OnlineChannelContent[], seed: number): number | null {
  const f = content(channelContent, o.kind).fulfilment
  if (o.status === 'REFUSED' && o.returnedDay === null) return o.refusedDay! + need(f.returnDelayDays, 'returnDelayDays')
  if (o.status !== 'DELIVERED') return null
  return draw(seed, 'online-return', o.id, o.deliveredDay!) < need(f.returnRateBps, 'returnRateBps') ? o.deliveredDay! + need(f.returnDelayDays, 'returnDelayDays') : null
}

/** Settlement only converts receivable to cash; it never creates revenue. */
export function collectOnlineSettlement(input: OnlineOrder, day: number): OrderStep {
  const order = OnlineOrderSchema.parse(input)
  SimulationDaySchema.min(1).max(order.fulfilmentEndDay ?? 364).parse(day)
  return collectOnlineSettlementValidated(order, day)
}

export function collectOnlineSettlementValidated(order: OnlineOrder, day: number): OrderStep {
  if (day > (order.fulfilmentEndDay ?? 364)) SimulationDaySchema.min(1).max(order.fulfilmentEndDay ?? 364).parse(day)
  const s = order.settlement
  if (order.status !== 'DELIVERED' || !s || s.outstandingVnd === 0 || day < s.dueDay) return { order, entries: [] }
  return {
    order: OnlineOrderSchema.parse({ ...order, settlement: { ...s, outstandingVnd: 0 } }),
    entries: post(`online-settle-${order.id}`, order.companyId, day, 'Online settlement collected', [['cash', s.outstandingVnd, 0], ['receivable', 0, s.outstandingVnd]]),
  }
}

/**
 * Full-order return on its planned day. Lots go back to the original warehouse ids (merged when the id still exists).
 * Delivered: revenue and COGS reverse once, collected cash is refunded and the platform/payment fee comes back; refused: no revenue ever existed.
 */
export function returnOnlineOrder(input: {
  order: OnlineOrder; channelContent: readonly OnlineChannelContent[]; transitLots?: readonly InventoryLot[]
  inventoryLots: readonly InventoryLot[]; day: number; seed: number
}): OrderStep & { inventoryLots: InventoryLot[] } {
  return returnOnlineOrderValidated({ ...input, order: OnlineOrderSchema.parse(input.order), channelContent: parseContent(input.channelContent) })
}

export function returnOnlineOrderValidated(input: Parameters<typeof returnOnlineOrder>[0]): OrderStep & { inventoryLots: InventoryLot[] } {
  const order = input.order
  const row = content(input.channelContent, order.kind)
  const day = SimulationDaySchema.min(1).max(order.fulfilmentEndDay ?? 364).parse(input.day)
  const due = plannedReturnDayValidated(order, input.channelContent, input.seed)
  if (due === null || day < due) throw new Error('Order has no return due')
  const lots = orderLots(order, input.transitLots)
  const handling = need(row.fulfilment.returnHandlingPerOrderVnd, 'returnHandlingPerOrderVnd')
  const warehouse = input.inventoryLots.map(l => InventoryLotSchema.parse(l))
  const restored = lots.reduce((all, lot) => {
    const at = all.findIndex(l => l.id === lot.id)
    return at < 0 ? [...all, lot] : all.map((l, i) => i === at ? { ...l, qty: l.qty + lot.qty, costRemainderVnd: l.costRemainderVnd + lot.costRemainderVnd } : l)
  }, warehouse)
  const fees = { ...order.fees, returnHandlingVnd: handling }
  if (order.status === 'REFUSED') {
    return {
      order: OnlineOrderSchema.parse({ ...order, returnedDay: day, fees }), inventoryLots: restored,
      entries: post(`online-return-${order.id}`, order.companyId, day, 'Refused online order returned', [[FEE, handling, 0], ['cash', 0, handling]]),
    }
  }
  const s = order.settlement!
  const stock = cost(lots)
  const feeBack = order.fees.platformVnd + order.fees.paymentVnd
  return {
    order: OnlineOrderSchema.parse({ ...order, status: 'RETURNED', returnedDay: day, recognizedRevenueVnd: 0, fees, settlement: { ...s, outstandingVnd: 0 } }),
    inventoryLots: restored,
    entries: post(`online-return-${order.id}`, order.companyId, day, 'Delivered online order returned', [
      ['revenue', order.grossVnd, 0], ['receivable', 0, s.outstandingVnd], ['cash', 0, s.amountVnd - s.outstandingVnd], [FEE, 0, feeBack],
      ['inventory', stock, 0], ['cogs', 0, stock], [FEE, handling, 0], ['cash', 0, handling],
    ]),
  }
}
