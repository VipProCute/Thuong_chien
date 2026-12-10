import { z } from 'zod'
import { CategoryIdSchema, ClusterIdSchema, CompanyIdSchema, IdSchema, LotIdSchema, RegionIdSchema, SkuIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema } from './money.ts'

const WeekSchema = z.number().int().min(1).max(52)
const ActivationWeekSchema = z.number().int().min(1).max(53)
const DaySchema = z.number().int().min(0).max(10_000)
const DelayDaysSchema = z.number().int().min(0).max(365)
const HandlingSchema = z.enum(['ambient', 'chilled', 'frozen', 'fresh'])
export const ChannelKindSchema = z.enum(['GT', 'OWNED_STORE', 'MARKETPLACE', 'D2C'])
export const OnlineChannelKindSchema = z.enum(['MARKETPLACE', 'D2C'])

export const RetailSiteContentSchema = z.strictObject({
  id: IdSchema, name: z.string().min(1).max(120), regionId: RegionIdSchema, clusterId: ClusterIdSchema,
  position: z.strictObject({ x: z.number().int().min(0).max(100_000), y: z.number().int().min(0).max(100_000) }),
  shelfCapacityPacks: QtySchema.positive(), dailyServiceCapacityPacks: QtySchema.positive(),
  permittedHandling: z.array(HandlingSchema).min(1).max(4)
    .refine(rows => new Set(rows).size === rows.length, 'Duplicate handling capability'),
  openingCostVnd: MoneyVndSchema, weeklyRentVnd: MoneyVndSchema,
  weeklyFixedCashCostVnd: MoneyVndSchema, buildDays: z.literal(7), staffRequired: QtySchema.optional(),
}).refine(site => site.weeklyRentVnd <= site.weeklyFixedCashCostVnd, 'Rent is included in fixed cash cost')

export const ChannelOpeningRulesSchema = z.strictObject({
  gt: z.strictObject({ startAvailable: z.literal(true), receivableDays: z.number().int().min(7).max(14) }),
  ownedStore: z.strictObject({
    requiredActiveStars: z.strictObject({ DMS: z.literal(2), ERP: z.literal(2), TMS: z.literal(2) }),
    existingCommitmentsSurviveDowngrade: z.literal(true),
  }),
})

export const OnlineFulfilmentContentSchema = z.strictObject({
  packingPerOrderVnd: MoneyVndSchema.nullable(), sellerShippingPerOrderVnd: MoneyVndSchema.nullable(),
  returnHandlingPerOrderVnd: MoneyVndSchema.nullable(), returnRateBps: BpsSchema.nullable(),
  returnDelayDays: DelayDaysSchema.nullable(), newCustomerMarketingPerOrderVnd: MoneyVndSchema.nullable(),
  deliveryDays: z.number().int().min(1).max(3).nullable(),
})
export const CodContentSchema = z.strictObject({
  refusalBps: BpsSchema.nullable(), settlementDaysAfterDelivery: DelayDaysSchema.nullable(),
})
export const OnlineChannelContentSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('MARKETPLACE'), requiredActiveStars: z.strictObject({ ERP: z.literal(0) }),
    setupVnd: z.literal(0), buildDays: z.literal(0), weeklyFixedVnd: MoneyVndSchema.nullable(),
    platformFeeBps: BpsSchema, settlementDays: DelayDaysSchema,
    createsWebExposure: z.literal(false), fulfilment: OnlineFulfilmentContentSchema,
  }),
  z.strictObject({
    kind: z.literal('D2C'), requiredActiveStars: z.strictObject({ DMS: z.literal(1), CRM: z.literal(1) }),
    setupVnd: MoneyVndSchema, buildDays: z.literal(7), weeklyFixedVnd: MoneyVndSchema,
    paymentFeeBps: BpsSchema, prepaidSettlementDays: DelayDaysSchema, cod: CodContentSchema,
    createsWebExposure: z.literal(true), fulfilment: OnlineFulfilmentContentSchema,
  }),
])

export const OnlineSkuEligibilitySchema = z.strictObject({
  skuId: SkuIdSchema, categoryId: CategoryIdSchema, handling: HandlingSchema,
  packClass: z.enum(['STANDARD', 'LARGE']), onlineAllowed: z.boolean(),
}).refine(row => !row.onlineAllowed || (row.handling === 'ambient'
  && !['C04', 'C06', 'C14', 'C15'].includes(row.categoryId)
  && (!['C01', 'C02', 'C07', 'C08', 'C09', 'C10', 'C11', 'C12', 'C13'].includes(row.categoryId) || row.packClass === 'LARGE')),
'Online eligibility conflicts with handling, category or large-pack rule')
export const OnlineReachSchema = z.strictObject({
  cohortId: IdSchema, categoryId: CategoryIdSchema,
  occasion: z.enum(['PLANNED', 'IMMEDIATE_USE']), reachBps: BpsSchema,
}).refine(row => row.occasion !== 'IMMEDIATE_USE' || row.reachBps === 0, 'Immediate-use online reach must be zero')

export const PublicChannelContentSchema = z.strictObject({
  openingRules: ChannelOpeningRulesSchema,
  retailSites: z.array(RetailSiteContentSchema).max(1000),
  onlineChannels: z.array(OnlineChannelContentSchema).length(2),
  onlineSkuEligibility: z.array(OnlineSkuEligibilitySchema).max(100),
}).superRefine((content, ctx) => {
  for (const [field, keys] of [
    ['retailSites', content.retailSites.map(row => row.id)],
    ['onlineChannels', content.onlineChannels.map(row => row.kind)],
    ['onlineSkuEligibility', content.onlineSkuEligibility.map(row => row.skuId)],
  ] as const) {
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', path: [field], message: 'Duplicate catalogue key' })
  }
})
export const ChannelContentSchema = PublicChannelContentSchema.safeExtend({
  onlineReach: z.array(OnlineReachSchema).max(10_000),
}).refine(content => new Set(content.onlineReach.map(row => `${row.cohortId}:${row.categoryId}:${row.occasion}`)).size === content.onlineReach.length,
'Duplicate online reach key')

export const RetailSiteStateSchema = z.strictObject({
  siteId: IdSchema, companyId: CompanyIdSchema, status: z.enum(['BUILDING', 'OPEN', 'CLOSED']),
  signedWeek: WeekSchema, activationWeek: ActivationWeekSchema, closedWeek: WeekSchema.nullable(),
  openingCostVnd: MoneyVndSchema, weeklyRentVnd: MoneyVndSchema, weeklyFixedCashCostVnd: MoneyVndSchema,
}).superRefine((site, ctx) => {
  if (site.activationWeek !== site.signedWeek + 1 || site.weeklyRentVnd > site.weeklyFixedCashCostVnd
    || (site.status === 'CLOSED') !== (site.closedWeek !== null)
    || (site.closedWeek !== null && site.closedWeek < site.signedWeek)) {
    ctx.addIssue({ code: 'custom', message: 'Invalid signed site timing, status or rent' })
  }
})
export const OnlineChannelStateSchema = z.strictObject({
  companyId: CompanyIdSchema, kind: OnlineChannelKindSchema, status: z.enum(['BUILDING', 'OPEN', 'CLOSED']),
  openedWeek: WeekSchema, activationWeek: ActivationWeekSchema, closedWeek: WeekSchema.nullable(),
}).refine(channel => channel.activationWeek === channel.openedWeek + (channel.kind === 'D2C' ? 1 : 0)
  && (channel.status === 'CLOSED') === (channel.closedWeek !== null)
  && (channel.closedWeek === null || channel.closedWeek >= channel.openedWeek)
  && !(channel.kind === 'MARKETPLACE' && channel.status === 'BUILDING'), 'Invalid online opening timing or status')

export const OwnedShelfLocationSchema = z.strictObject({
  kind: z.literal('OWNED_SHELF'), companyId: CompanyIdSchema, siteId: IdSchema,
})
export const OwnedShelfLotSchema = z.strictObject({
  id: LotIdSchema, skuId: SkuIdSchema,
  owner: z.strictObject({ kind: z.literal('COMPANY'), companyId: CompanyIdSchema }),
  location: OwnedShelfLocationSchema, supplierCompanyId: z.null(),
  qty: QtySchema, unitCostVnd: MoneyVndSchema, costRemainderVnd: MoneyVndSchema,
  receivedDay: DaySchema, expiryDay: DaySchema,
}).refine(lot => lot.owner.companyId === lot.location.companyId && lot.expiryDay >= lot.receivedDay
  && (lot.qty !== 0 || lot.costRemainderVnd === 0)
  && BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd) <= BigInt(Number.MAX_SAFE_INTEGER),
'Invalid owned shelf ownership, expiry or value')

export const ChannelMixSchema = z.strictObject({
  skuId: SkuIdSchema, gtBps: BpsSchema, ownedStoreBps: BpsSchema, marketplaceBps: BpsSchema, d2cBps: BpsSchema,
}).refine(mix => mix.gtBps + mix.ownedStoreBps + mix.marketplaceBps + mix.d2cBps === 10_000,
'Channel allocation must sum to 10000')
export const OnlinePriceSchema = z.strictObject({ skuId: SkuIdSchema, kind: OnlineChannelKindSchema, priceVnd: MoneyVndSchema.max(1_000_000_000_000) })
export const OnlineOrderLineSchema = z.strictObject({
  skuId: SkuIdSchema, qty: QtySchema.positive(), unitPriceVnd: MoneyVndSchema,
}).refine(line => BigInt(line.qty) * BigInt(line.unitPriceVnd) <= BigInt(Number.MAX_SAFE_INTEGER), 'Order line value overflow')
export const OnlineLotAllocationSchema = z.strictObject({ lotId: LotIdSchema, skuId: SkuIdSchema, qty: QtySchema.positive() })
export const OnlineOrderFeesSchema = z.strictObject({
  platformVnd: MoneyVndSchema, paymentVnd: MoneyVndSchema, packingVnd: MoneyVndSchema,
  sellerShippingVnd: MoneyVndSchema, returnHandlingVnd: MoneyVndSchema, marketingVnd: MoneyVndSchema,
}).refine(fees => Object.values(fees).reduce((sum, value) => sum + BigInt(value), 0n) <= BigInt(Number.MAX_SAFE_INTEGER), 'Order fee total overflow')
export const OnlineSettlementSchema = z.strictObject({
  dueDay: DaySchema, amountVnd: MoneyVndSchema, outstandingVnd: MoneyVndSchema,
}).refine(settlement => settlement.outstandingVnd <= settlement.amountVnd, 'Outstanding exceeds settlement')
// Order-owned snapshots are not warehouse stock; retain original lot identity for COGS and returns.
const OnlineTransitLotSchema = z.strictObject({
  id: LotIdSchema, skuId: SkuIdSchema,
  owner: z.strictObject({ kind: z.literal('COMPANY'), companyId: CompanyIdSchema }),
  location: z.strictObject({ kind: z.literal('WAREHOUSE'), companyId: CompanyIdSchema, regionId: RegionIdSchema }),
  supplierCompanyId: CompanyIdSchema.nullable(), qty: QtySchema.positive(),
  unitCostVnd: MoneyVndSchema, costRemainderVnd: MoneyVndSchema, receivedDay: DaySchema, expiryDay: DaySchema,
}).refine(lot => lot.owner.companyId === lot.location.companyId && lot.expiryDay >= lot.receivedDay
  && BigInt(lot.qty) * BigInt(lot.unitCostVnd) + BigInt(lot.costRemainderVnd) <= BigInt(Number.MAX_SAFE_INTEGER),
'Invalid transit ownership, expiry or value')
export const OwnerOnlineOrderSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, kind: OnlineChannelKindSchema,
  payment: z.enum(['PLATFORM', 'PREPAID', 'COD']),
  status: z.enum(['PLACED', 'IN_TRANSIT', 'DELIVERED', 'REFUSED', 'RETURNED', 'CANCELLED']),
  lines: z.array(OnlineOrderLineSchema).min(1).max(100), allocations: z.array(OnlineLotAllocationSchema).max(1000),
  transitLots: z.array(OnlineTransitLotSchema).max(1000).optional(),
  fulfilmentEndDay: DaySchema.min(1).max(364).optional(),
  placedDay: DaySchema, dispatchedDay: DaySchema.nullable(), deliveredDay: DaySchema.nullable(),
  refusedDay: DaySchema.nullable(), returnedDay: DaySchema.nullable(),
  grossVnd: MoneyVndSchema, recognizedRevenueVnd: MoneyVndSchema, fees: OnlineOrderFeesSchema,
  settlement: OnlineSettlementSchema.nullable(),
}).superRefine((order, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  const gross = order.lines.reduce((sum, line) => sum + BigInt(line.qty) * BigInt(line.unitPriceVnd), 0n)
  if (gross !== BigInt(order.grossVnd)) fail('Basket gross mismatch or overflow')
  if (new Set(order.lines.map(line => line.skuId)).size !== order.lines.length
    || new Set(order.allocations.map(lot => lot.lotId)).size !== order.allocations.length) fail('Duplicate basket SKU or lot allocation')
  const dispatched = !['PLACED', 'CANCELLED'].includes(order.status)
  const delivered = order.status === 'DELIVERED' || order.status === 'RETURNED'
  if ((order.dispatchedDay !== null) !== dispatched || (order.deliveredDay !== null) !== delivered
    || (order.refusedDay !== null) !== (order.status === 'REFUSED')
    || (order.status === 'RETURNED' && order.returnedDay === null)
    || (order.returnedDay !== null && !['REFUSED', 'RETURNED'].includes(order.status))
    || (order.dispatchedDay !== null && order.dispatchedDay < order.placedDay)
    || (order.deliveredDay !== null && order.deliveredDay < (order.dispatchedDay ?? order.placedDay))
    || (order.refusedDay !== null && order.refusedDay < (order.dispatchedDay ?? order.placedDay))
    || (order.returnedDay !== null && order.returnedDay < (order.deliveredDay ?? order.refusedDay ?? order.placedDay))) fail('Invalid order lifecycle')
  if ((order.kind === 'MARKETPLACE') !== (order.payment === 'PLATFORM')) fail('Marketplace collection is settled by platform')
  if ((order.kind === 'MARKETPLACE' && order.fees.paymentVnd !== 0)
    || (order.kind === 'D2C' && order.fees.platformVnd !== 0)) fail('Fee charged to wrong channel')
  if (order.recognizedRevenueVnd !== (order.status === 'DELIVERED' ? order.grossVnd : 0)) fail('Revenue requires successful delivery; returns reverse revenue')
  if ((order.settlement !== null) !== delivered) fail('Only successfully delivered orders have settlement records')
  if (order.settlement !== null && (order.deliveredDay === null || order.settlement.dueDay < order.deliveredDay
    || order.settlement.amountVnd > order.grossVnd
    || (order.status === 'RETURNED' && order.settlement.outstandingVnd !== 0))) fail('Invalid settlement timing or amount')
  if (!dispatched && order.allocations.length !== 0) fail('Unshipped order cannot consume lots')
  if (order.fulfilmentEndDay !== undefined && [order.placedDay, order.dispatchedDay, order.deliveredDay, order.refusedDay, order.returnedDay, order.settlement?.dueDay]
    .some(day => day !== null && day !== undefined && day > order.fulfilmentEndDay!)) fail('Order lifecycle exceeds match boundary')
  if (order.transitLots !== undefined) {
    if (order.transitLots.length !== order.allocations.length || new Set(order.transitLots.map(lot => lot.id)).size !== order.transitLots.length
      || order.transitLots.some(lot => lot.owner.companyId !== order.companyId
        || (order.dispatchedDay !== null && lot.receivedDay > order.dispatchedDay)
        || !order.allocations.some(a => a.lotId === lot.id && a.skuId === lot.skuId && a.qty === lot.qty))) fail('Transit snapshots must match company and allocations')
  }
  if (dispatched) {
    for (const line of order.lines) {
      const allocated = order.allocations.filter(lot => lot.skuId === line.skuId).reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
      if (allocated !== BigInt(line.qty)) fail('Lot allocations must match shipped basket')
    }
    if (order.allocations.some(lot => !order.lines.some(line => line.skuId === lot.skuId))) fail('Allocation SKU is not in basket')
  }
})

export const OnlineOrderSchema = OwnerOnlineOrderSchema.safeExtend({ cohortId: IdSchema, demandOriginId: IdSchema })

export const OwnerChannelStateSchema = z.strictObject({
  companyId: CompanyIdSchema, retailSites: z.array(RetailSiteStateSchema).max(1000),
  onlineChannels: z.array(OnlineChannelStateSchema).max(2), ownedShelfLots: z.array(OwnedShelfLotSchema).max(10_000),
  channelMix: z.array(ChannelMixSchema).max(100), onlinePrices: z.array(OnlinePriceSchema).max(200),
  onlineOrders: z.array(OwnerOnlineOrderSchema).max(10_000),
}).superRefine((state, ctx) => {
  for (const row of [...state.retailSites, ...state.onlineChannels, ...state.onlineOrders]) {
    if (row.companyId !== state.companyId) ctx.addIssue({ code: 'custom', message: 'Channel row belongs to another company' })
  }
  for (const lot of state.ownedShelfLots) {
    if (lot.owner.companyId !== state.companyId || !state.retailSites.some(site => site.siteId === lot.location.siteId)) {
      ctx.addIssue({ code: 'custom', message: 'Owned shelf must belong to a signed company site' })
    }
  }
  for (const [field, keys] of [
    ['retailSites', state.retailSites.map(row => row.siteId)], ['onlineChannels', state.onlineChannels.map(row => row.kind)],
    ['ownedShelfLots', state.ownedShelfLots.map(row => row.id)], ['channelMix', state.channelMix.map(row => row.skuId)],
    ['onlinePrices', state.onlinePrices.map(row => `${row.kind}:${row.skuId}`)], ['onlineOrders', state.onlineOrders.map(row => row.id)],
  ] as const) {
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', path: [field], message: 'Duplicate company channel key' })
  }
  for (const order of state.onlineOrders) {
    if (!state.onlineChannels.some(channel => channel.kind === order.kind)) ctx.addIssue({ code: 'custom', message: 'Order requires a previously opened channel' })
  }
})
export const CompanyChannelStateSchema = OwnerChannelStateSchema.safeExtend({
  onlineOrders: z.array(OnlineOrderSchema).max(10_000),
  // Cohort identities stay internal; the round bounds these keys by channel kinds × content cohorts.
  onlineCustomerKeys: z.array(z.string().regex(/^(MARKETPLACE|D2C):[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/))
    .refine(keys => keys.every((key, index) => index === 0 || keys[index - 1]! < key), 'Customer keys must be sorted and unique').optional(),
})
export const MatchChannelStateSchema = z.strictObject({ companies: z.array(CompanyChannelStateSchema).max(8) })
  .superRefine((state, ctx) => {
    const ids = state.companies.map(company => company.companyId)
    const sites = state.companies.flatMap(company => company.retailSites.filter(site => site.status !== 'CLOSED').map(site => site.siteId))
    if (new Set(ids).size !== ids.length || new Set(sites).size !== sites.length) {
      ctx.addIssue({ code: 'custom', message: 'Duplicate company or site signed by multiple companies' })
    }
  })
export const OpenRetailSiteCommandSchema = z.strictObject({ type: z.literal('OPEN_RETAIL_SITE'), siteId: IdSchema, maxWeeklyRentVnd: MoneyVndSchema.max(1_000_000_000_000) })
export const CloseRetailSiteCommandSchema = z.strictObject({ type: z.literal('CLOSE_RETAIL_SITE'), siteId: IdSchema })
export const SetChannelMixCommandSchema = ChannelMixSchema.safeExtend({ type: z.literal('SET_CHANNEL_MIX') })
export const OpenOnlineChannelCommandSchema = z.strictObject({ type: z.literal('OPEN_ONLINE_CHANNEL'), kind: OnlineChannelKindSchema })
export const CloseOnlineChannelCommandSchema = z.strictObject({ type: z.literal('CLOSE_ONLINE_CHANNEL'), kind: OnlineChannelKindSchema })
export const SetOnlinePriceCommandSchema = OnlinePriceSchema.extend({ type: z.literal('SET_ONLINE_PRICE') })
export const ChannelCommandSchemas = [
  OpenRetailSiteCommandSchema, CloseRetailSiteCommandSchema, SetChannelMixCommandSchema,
  OpenOnlineChannelCommandSchema, CloseOnlineChannelCommandSchema, SetOnlinePriceCommandSchema,
] as const

export type ChannelKind = z.infer<typeof ChannelKindSchema>
export type OnlineChannelKind = z.infer<typeof OnlineChannelKindSchema>
export type ChannelContent = z.infer<typeof ChannelContentSchema>
export type PublicChannelContent = z.infer<typeof PublicChannelContentSchema>
export type OwnerOnlineOrder = z.infer<typeof OwnerOnlineOrderSchema>
export type RetailSiteContent = z.infer<typeof RetailSiteContentSchema>
export type OnlineChannelContent = z.infer<typeof OnlineChannelContentSchema>
export type RetailSiteState = z.infer<typeof RetailSiteStateSchema>
export type OnlineChannelState = z.infer<typeof OnlineChannelStateSchema>
export type OwnedShelfLot = z.infer<typeof OwnedShelfLotSchema>
export type OnlineOrder = z.infer<typeof OnlineOrderSchema>
export type CompanyChannelState = z.infer<typeof CompanyChannelStateSchema>
export type MatchChannelState = z.infer<typeof MatchChannelStateSchema>
export type OwnerChannelState = z.infer<typeof OwnerChannelStateSchema>
export type ChannelCommand = z.infer<(typeof ChannelCommandSchemas)[number]>
