import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  ChannelCommandSchemas, ChannelContentSchema, ChannelKindSchema, ChannelMixSchema, ChannelOpeningRulesSchema,
  CodContentSchema, CompanyChannelStateSchema, MatchChannelStateSchema, OnlineChannelContentSchema,
  OnlineChannelStateSchema, OnlineFulfilmentContentSchema, OnlineOrderFeesSchema, OnlineOrderLineSchema,
  OnlineOrderSchema, OnlinePriceSchema, OnlineReachSchema, OnlineSettlementSchema, OnlineSkuEligibilitySchema,
  OwnedShelfLocationSchema, OwnedShelfLotSchema, OwnerChannelStateSchema, OwnerOnlineOrderSchema, PublicChannelContentSchema,
  RetailSiteContentSchema, RetailSiteStateSchema,
} from '../src/channels.ts'
import type { ChannelContent, CompanyChannelState, OnlineOrder } from '../src/channels.ts'
import { InventoryLotSchema } from '../src/state.ts'

// Synthetic boundary fixtures, not calibrated Beta operating data.
const site = {
  id: 'site_1', name: 'Cửa hàng thử', regionId: 'industrial', clusterId: 'cluster_1', position: { x: 10, y: 20 },
  shelfCapacityPacks: 100, dailyServiceCapacityPacks: 20, permittedHandling: ['ambient'],
  openingCostVnd: 60_000_000, weeklyRentVnd: 1_000_000, weeklyFixedCashCostVnd: 6_000_000, buildDays: 7,
} as const
const fulfilment = {
  packingPerOrderVnd: null, sellerShippingPerOrderVnd: null, returnHandlingPerOrderVnd: null,
  returnRateBps: null, returnDelayDays: null, newCustomerMarketingPerOrderVnd: null, deliveryDays: null,
}
const content: ChannelContent = {
  openingRules: {
    gt: { startAvailable: true, receivableDays: 7 },
    ownedStore: { requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true },
  },
  retailSites: [{ ...site, permittedHandling: ['ambient'] }],
  onlineChannels: [
    { kind: 'MARKETPLACE', requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0, weeklyFixedVnd: null,
      platformFeeBps: 1800, settlementDays: 7, createsWebExposure: false, fulfilment },
    { kind: 'D2C', requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 20_000_000, buildDays: 7,
      weeklyFixedVnd: 2_000_000, paymentFeeBps: 200, prepaidSettlementDays: 2,
      cod: { refusalBps: null, settlementDaysAfterDelivery: null }, createsWebExposure: true, fulfilment },
  ],
  onlineSkuEligibility: [{ skuId: 'C16-01', categoryId: 'C16', handling: 'ambient', packClass: 'STANDARD', onlineAllowed: true }],
  onlineReach: [{ cohortId: 'cohort_1', categoryId: 'C16', occasion: 'PLANNED', reachBps: 600 }],
}
const signedSite = {
  siteId: 'site_1', companyId: 'p1', status: 'OPEN', signedWeek: 1, activationWeek: 2, closedWeek: null,
  openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd,
} as const
const shelf = {
  id: 'lot_1', skuId: 'C16-01', owner: { kind: 'COMPANY', companyId: 'p1' },
  location: { kind: 'OWNED_SHELF', companyId: 'p1', siteId: 'site_1' }, supplierCompanyId: null,
  qty: 10, unitCostVnd: 10, costRemainderVnd: 1, receivedDay: 7, expiryDay: 100,
} as const
const order: OnlineOrder = {
  id: 'order_1', companyId: 'p1', kind: 'MARKETPLACE', cohortId: 'cohort_1', demandOriginId: 'demand_1', payment: 'PLATFORM',
  status: 'DELIVERED', lines: [{ skuId: 'C16-01', qty: 2, unitPriceVnd: 60_000 }],
  allocations: [{ lotId: 'warehouse_lot_1', skuId: 'C16-01', qty: 2 }],
  placedDay: 7, dispatchedDay: 8, deliveredDay: 9, refusedDay: null, returnedDay: null,
  grossVnd: 120_000, recognizedRevenueVnd: 120_000,
  fees: { platformVnd: 21_600, paymentVnd: 0, packingVnd: 2000, sellerShippingVnd: 10_000, returnHandlingVnd: 0, marketingVnd: 0 },
  settlement: { dueDay: 16, amountVnd: 98_400, outstandingVnd: 98_400 },
}
const state: CompanyChannelState = {
  companyId: 'p1', retailSites: [signedSite], ownedShelfLots: [shelf],
  onlineChannels: [{ companyId: 'p1', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }],
  channelMix: [{ skuId: 'C16-01', gtBps: 5000, ownedStoreBps: 3000, marketplaceBps: 2000, d2cBps: 0 }],
  onlinePrices: [{ skuId: 'C16-01', kind: 'MARKETPLACE', priceVnd: 60_000 }], onlineOrders: [order],
}
const { cohortId: _cohortId, demandOriginId: _demandOriginId, ...ownerOrder } = order
const ownerState = { ...state, onlineOrders: [ownerOrder] }
const commands = [
  { type: 'OPEN_RETAIL_SITE', siteId: 'site_1', maxWeeklyRentVnd: 1_000_000 },
  { type: 'CLOSE_RETAIL_SITE', siteId: 'site_1' },
  { type: 'SET_CHANNEL_MIX', ...state.channelMix[0] },
  { type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' },
  { type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' },
  { type: 'SET_ONLINE_PRICE', ...state.onlinePrices[0] },
]
const commandSchema = z.discriminatedUnion('type', ChannelCommandSchemas)

function reject(schema: z.ZodType, value: unknown, name: string) {
  expect(schema.safeParse(value).success, `ERROR ${name}`).toBe(false)
}

describe('T203 channel contracts', () => {
  it('round-trips catalogue, company, match and owner fixtures without defaults', () => {
    for (const [schema, fixture] of [
      [ChannelContentSchema, content], [CompanyChannelStateSchema, state],
      [OwnerChannelStateSchema, ownerState], [MatchChannelStateSchema, { companies: [state] }],
    ] as const) {
      expect(schema.parse(JSON.parse(JSON.stringify(fixture)))).toEqual(fixture)
    }
    expect(ChannelKindSchema.options).toEqual(['GT', 'OWNED_STORE', 'MARKETPLACE', 'D2C'])
    expect(CompanyChannelStateSchema.parse({ companyId: 'p1', retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] }).onlineOrders).toEqual([])
  })

  it('ERROR T372 old payloads omit customer memory and new keys stay sorted, unique and internal seed=1 week=2', () => {
    expect(CompanyChannelStateSchema.parse(state)).not.toHaveProperty('onlineCustomerKeys')
    expect(OwnerChannelStateSchema.parse(ownerState)).not.toHaveProperty('onlineCustomerKeys')
    const onlineCustomerKeys = ['D2C:cohort_1', 'MARKETPLACE:cohort_1']
    expect(CompanyChannelStateSchema.parse({ ...state, onlineCustomerKeys }).onlineCustomerKeys).toEqual(onlineCustomerKeys)
    for (const keys of [['D2C:cohort_1', 'D2C:cohort_1'], [...onlineCustomerKeys].reverse(), ['GT:cohort_1'], ['D2C:../bad'], ['D2C:']]) {
      reject(CompanyChannelStateSchema, { ...state, onlineCustomerKeys: keys }, 'T372 invalid customer keys')
    }
    reject(OwnerChannelStateSchema, { ...ownerState, onlineCustomerKeys }, 'T372 hidden customer keys')
  })

  it('retains missing measurements as null, not free shipping or zero COD refusal', () => {
    expect(OnlineFulfilmentContentSchema.parse(fulfilment)).toEqual(fulfilment)
    expect(CodContentSchema.parse({ refusalBps: null, settlementDaysAfterDelivery: null }).refusalBps).toBeNull()
    reject(OnlineFulfilmentContentSchema, {}, 'missing measurement fields')
    reject(CodContentSchema, { refusalBps: 'to measure', settlementDaysAfterDelivery: null }, 'measurement is not a string')
    expect(OnlineFulfilmentContentSchema.parse({ ...fulfilment, deliveryDays: 3, returnRateBps: 10_000, returnDelayDays: 365 }).deliveryDays).toBe(3)
    reject(OnlineFulfilmentContentSchema, { ...fulfilment, deliveryDays: 4 }, 'delivery wait bounds')
    reject(CodContentSchema, { refusalBps: 10_001, settlementDaysAfterDelivery: 1 }, 'COD probability bounds')
  })

  it('enforces opening gates and preserves signed commitments independently of equipped technology', () => {
    const rules = content.openingRules
    for (const requiredActiveStars of [{ DMS: 1, ERP: 2, TMS: 2 }, { DMS: 2, ERP: 2 }, { DMS: 2, ERP: 2, TMS: 3 }]) {
      reject(ChannelOpeningRulesSchema, { ...rules, ownedStore: { ...rules.ownedStore, requiredActiveStars } }, 'owned opening gate')
    }
    reject(ChannelOpeningRulesSchema, { ...rules, ownedStore: { ...rules.ownedStore, existingCommitmentsSurviveDowngrade: false } }, 'downgrade commitments')
    reject(OnlineChannelContentSchema, { ...content.onlineChannels[0], requiredActiveStars: { ERP: 1 } }, 'marketplace manual ERP')
    reject(OnlineChannelContentSchema, { ...content.onlineChannels[1], requiredActiveStars: { DMS: 1, CRM: 0 } }, 'D2C opening gate')
    expect(CompanyChannelStateSchema.parse(state)).toEqual(state)
  })

  it.each([
    { buildDays: 0 }, { weeklyRentVnd: 6_000_001 }, { shelfCapacityPacks: 0 }, { dailyServiceCapacityPacks: 0 },
    { permittedHandling: [] }, { permittedHandling: ['ambient', 'ambient'] }, { permittedHandling: ['heated'] },
    { openingCostVnd: Number.MAX_SAFE_INTEGER + 1 }, { weeklyRentVnd: 1.5 }, { position: { x: -1, y: 0 } },
    { name: 'x'.repeat(121) }, { id: '../bad' }, { ownerCompanyId: 'p2' },
  ])('rejects invalid site catalogue %j', patch => reject(RetailSiteContentSchema, { ...site, ...patch }, 'site catalogue'))

  it('ERROR T240b2 keeps staffing optional and validates safe integer headcounts', () => {
    expect(RetailSiteContentSchema.parse(site)).toEqual(site)
    expect(RetailSiteContentSchema.parse(site)).not.toHaveProperty('staffRequired')
    for (const staffRequired of [0, 2, Number.MAX_SAFE_INTEGER]) {
      const staffed = { ...site, staffRequired }
      expect(RetailSiteContentSchema.parse(JSON.parse(JSON.stringify(staffed)))).toEqual(staffed)
    }
    for (const staffRequired of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity, null, '2']) {
      reject(RetailSiteContentSchema, { ...site, staffRequired }, 'T240b2 staff headcount')
    }
  })

  it('supports all four explicit storage capabilities without changing legacy storage', () => {
    expect(RetailSiteContentSchema.parse({ ...site, permittedHandling: ['ambient', 'chilled', 'frozen', 'fresh'] }).permittedHandling).toHaveLength(4)
    expect(RetailSiteContentSchema.parse({ ...site, openingCostVnd: Number.MAX_SAFE_INTEGER }).openingCostVnd).toBe(Number.MAX_SAFE_INTEGER)
  })

  it.each(['C04', 'C06', 'C14', 'C15'])('disables online category %s including large packs', categoryId => {
    const row = { ...content.onlineSkuEligibility[0], categoryId, packClass: 'LARGE' }
    reject(OnlineSkuEligibilitySchema, row, 'disabled online category')
    expect(OnlineSkuEligibilitySchema.parse({ ...row, onlineAllowed: false }).onlineAllowed).toBe(false)
  })
  it.each(['C01', 'C02', 'C07', 'C08', 'C09', 'C10', 'C11', 'C12', 'C13'])('limits %s to large packs', categoryId => {
    const row = { ...content.onlineSkuEligibility[0], categoryId }
    reject(OnlineSkuEligibilitySchema, row, 'large pack required')
    expect(OnlineSkuEligibilitySchema.parse({ ...row, packClass: 'LARGE' }).onlineAllowed).toBe(true)
  })
  it.each(['chilled', 'frozen', 'fresh'])('disables online handling %s regardless of category', handling => {
    reject(OnlineSkuEligibilitySchema, { ...content.onlineSkuEligibility[0], handling }, 'online handling')
  })
  it('requires zero online reach on immediate-use occasions', () => {
    const reach = { ...content.onlineReach[0], occasion: 'IMMEDIATE_USE', reachBps: 0 }
    expect(OnlineReachSchema.parse(reach).reachBps).toBe(0)
    reject(OnlineReachSchema, { ...reach, reachBps: 1 }, 'immediate-use reach')
    reject(OnlineReachSchema, { ...reach, reachBps: -1 }, 'negative reach')
  })

  it('rejects duplicate catalogue keys and oversized arrays', () => {
    for (const field of ['retailSites', 'onlineSkuEligibility', 'onlineReach'] as const) {
      reject(ChannelContentSchema, { ...content, [field]: [content[field][0], content[field][0]] }, `duplicate ${field}`)
    }
    reject(ChannelContentSchema, { ...content, onlineChannels: [content.onlineChannels[0], content.onlineChannels[0]] }, 'duplicate channel kind')
    reject(ChannelContentSchema, { ...content, retailSites: Array(1001).fill(site) }, 'site cap')
    reject(ChannelContentSchema, { ...content, onlineSkuEligibility: Array(101).fill(content.onlineSkuEligibility[0]) }, 'eligibility cap')
    reject(ChannelContentSchema, { ...content, onlineReach: Array(10_001).fill(content.onlineReach[0]) }, 'reach cap')
  })

  it('opens owned stores and D2C the next week, including pending week 53', () => {
    expect(RetailSiteStateSchema.parse({ ...signedSite, status: 'BUILDING', signedWeek: 52, activationWeek: 53 }).activationWeek).toBe(53)
    expect(OnlineChannelStateSchema.parse({ companyId: 'p1', kind: 'D2C', status: 'BUILDING', openedWeek: 52, activationWeek: 53, closedWeek: null }).activationWeek).toBe(53)
    reject(RetailSiteStateSchema, { ...signedSite, activationWeek: 1 }, 'owned next-week activation')
    reject(RetailSiteStateSchema, { ...signedSite, signedWeek: 53, activationWeek: 54 }, 'no opening week 53')
    reject(RetailSiteStateSchema, { ...signedSite, status: 'CLOSED' }, 'closed timestamp required')
    reject(RetailSiteStateSchema, { ...signedSite, signedWeek: 2, activationWeek: 3, status: 'CLOSED', closedWeek: 1 }, 'closed before signing')
    const marketplace = state.onlineChannels[0]
    reject(OnlineChannelStateSchema, { ...marketplace, activationWeek: 2 }, 'marketplace no build delay')
    reject(OnlineChannelStateSchema, { ...marketplace, status: 'BUILDING' }, 'marketplace never building')
    reject(OnlineChannelStateSchema, { ...marketplace, kind: 'D2C' }, 'D2C build delay')
  })

  it('keeps GT shelves outlet-owned and owned shelves company-owned with bounded lot value', () => {
    expect(OwnedShelfLotSchema.parse(shelf)).toEqual(shelf)
    reject(InventoryLotSchema, shelf, 'new shelf must not silently extend legacy lot')
    const gt = { ...shelf, owner: { kind: 'OUTLET', outletId: 'outlet_1' }, location: { kind: 'SHELF', outletId: 'outlet_1' }, supplierCompanyId: 'p1' }
    expect(InventoryLotSchema.parse(gt)).toEqual(gt)
    reject(OwnedShelfLotSchema, gt, 'GT is not owned retail')
    for (const patch of [
      { owner: { kind: 'COMPANY', companyId: 'p2' } }, { supplierCompanyId: 'p2' }, { qty: 0 },
      { expiryDay: 6 }, { qty: -1 }, { qty: 1.5 }, { qty: Number.MAX_SAFE_INTEGER, unitCostVnd: 2 },
    ]) reject(OwnedShelfLotSchema, { ...shelf, ...patch }, 'owned shelf lot')
    expect(OwnedShelfLotSchema.parse({ ...shelf, qty: 0, costRemainderVnd: 0 }).qty).toBe(0)
    expect(OwnedShelfLotSchema.parse({ ...shelf, qty: 1, unitCostVnd: Number.MAX_SAFE_INTEGER, costRemainderVnd: 0 }).unitCostVnd).toBe(Number.MAX_SAFE_INTEGER)
    reject(OwnedShelfLocationSchema, { ...shelf.location, outletId: 'outlet_1' }, 'strict stock location')
  })

  it('recognizes retail revenue on successful delivery, not placement, shipment or collection', () => {
    for (const status of ['PLACED', 'CANCELLED', 'IN_TRANSIT'] as const) {
      const pending = { ...order, status, recognizedRevenueVnd: 0, settlement: null, deliveredDay: null,
        dispatchedDay: status === 'IN_TRANSIT' ? 8 : null, allocations: status === 'IN_TRANSIT' ? order.allocations : [] }
      expect(OnlineOrderSchema.parse(pending)).toEqual(pending)
      reject(OnlineOrderSchema, { ...pending, recognizedRevenueVnd: order.grossVnd }, 'premature revenue')
    }
    expect(OnlineOrderSchema.parse(order)).toEqual(order)
    expect(OnlineOrderSchema.parse({ ...order, settlement: { ...order.settlement!, outstandingVnd: 0 } }).recognizedRevenueVnd).toBe(120_000)
    reject(OnlineOrderSchema, { ...order, recognizedRevenueVnd: 0 }, 'delivered revenue')
    reject(OnlineOrderSchema, { ...order, settlement: null }, 'delivered settlement')
  })

  it('records refused COD without revenue and preserves original lot IDs through returns', () => {
    const refused: OnlineOrder = { ...order, kind: 'D2C', payment: 'COD', status: 'REFUSED', deliveredDay: null,
      refusedDay: 9, returnedDay: null, recognizedRevenueVnd: 0, settlement: null,
      fees: { ...order.fees, platformVnd: 0, paymentVnd: 0, returnHandlingVnd: 5000 } }
    expect(OnlineOrderSchema.parse(refused)).toEqual(refused)
    expect(OnlineOrderSchema.parse({ ...refused, returnedDay: 11 }).allocations).toEqual(order.allocations)
    reject(OnlineOrderSchema, { ...refused, recognizedRevenueVnd: 120_000 }, 'refusal revenue')
    reject(OnlineOrderSchema, { ...refused, settlement: order.settlement }, 'refusal settlement')
    reject(OnlineOrderSchema, { ...refused, returnedDay: 8 }, 'return before refusal')
    const returned = { ...order, status: 'RETURNED', returnedDay: 11, recognizedRevenueVnd: 0, settlement: { ...order.settlement!, outstandingVnd: 0 } }
    expect(OnlineOrderSchema.parse(returned).allocations).toEqual(order.allocations)
    reject(OnlineOrderSchema, { ...returned, settlement: order.settlement }, 'returned receivable must be cleared')
    reject(OnlineOrderSchema, { ...returned, returnedDay: null }, 'returned arrival required')
  })

  it('represents D2C prepaid two-day settlement separately from revenue and fees', () => {
    const d2c = { ...order, kind: 'D2C', payment: 'PREPAID', fees: { ...order.fees, platformVnd: 0, paymentVnd: 2400 },
      settlement: { dueDay: 11, amountVnd: 117_600, outstandingVnd: 117_600 } }
    expect(OnlineOrderSchema.parse(d2c)).toEqual(d2c)
    reject(OnlineOrderSchema, { ...d2c, fees: order.fees }, 'D2C platform fee')
    reject(OnlineOrderSchema, { ...order, payment: 'COD' }, 'platform handles collection')
    reject(OnlineOrderSchema, { ...order, fees: { ...order.fees, paymentVnd: 1 } }, 'marketplace payment fee')
    reject(OnlineOrderSchema, { ...d2c, payment: 'PLATFORM' }, 'D2C payment kind')
  })

  it.each([
    { grossVnd: 119_999 }, { lines: [] }, { lines: Array(101).fill(order.lines[0]) },
    { lines: [order.lines[0], order.lines[0]] }, { allocations: [] },
    { allocations: [{ ...order.allocations[0], qty: 3 }] },
    { allocations: [{ ...order.allocations[0], skuId: 'C01-01' }] },
    { allocations: [order.allocations[0], order.allocations[0]] },
    { placedDay: 9 }, { deliveredDay: 7 }, { refusedDay: 9 }, { returnedDay: 10 },
    { settlement: { dueDay: 8, amountVnd: 1, outstandingVnd: 1 } },
    { settlement: { dueDay: 16, amountVnd: 120_001, outstandingVnd: 0 } },
  ])('rejects inconsistent order %j', patch => reject(OnlineOrderSchema, { ...order, ...patch }, 'online order'))

  it('rejects individual and aggregate money overflow, but permits loss-making shipping', () => {
    reject(OnlineOrderLineSchema, { ...order.lines[0], qty: 2, unitPriceVnd: Number.MAX_SAFE_INTEGER }, 'line overflow')
    reject(OnlineOrderLineSchema, { ...order.lines[0], qty: 0 }, 'positive order packs')
    reject(OnlineOrderFeesSchema, { ...order.fees, packingVnd: Number.MAX_SAFE_INTEGER }, 'fee sum overflow')
    reject(OnlineSettlementSchema, { dueDay: 0, amountVnd: 1, outstandingVnd: 2 }, 'settlement outstanding')
    reject(OnlineOrderSchema, { ...order, lines: [{ skuId: 'a', qty: 1, unitPriceVnd: Number.MAX_SAFE_INTEGER }, { skuId: 'b', qty: 1, unitPriceVnd: 1 }], grossVnd: Number.MAX_SAFE_INTEGER }, 'basket total overflow')
    expect(OnlineOrderSchema.parse({ ...order, fees: { ...order.fees, sellerShippingVnd: 200_000 } }).fees.sellerShippingVnd).toBe(200_000)
  })

  it('rejects cross-owner rows, orphan shelves/orders and duplicate company keys', () => {
    for (const field of ['retailSites', 'onlineChannels', 'onlineOrders'] as const) {
      reject(CompanyChannelStateSchema, { ...state, [field]: [{ ...state[field][0], companyId: 'p2' }] }, `foreign ${field}`)
    }
    reject(CompanyChannelStateSchema, { ...state, retailSites: [] }, 'orphan shelf')
    reject(CompanyChannelStateSchema, { ...state, onlineChannels: [] }, 'orphan order')
    reject(CompanyChannelStateSchema, { ...state, ownedShelfLots: [{ ...shelf, owner: { kind: 'COMPANY', companyId: 'p2' }, location: { ...shelf.location, companyId: 'p2' } }] }, 'foreign shelf')
    for (const field of ['retailSites', 'onlineChannels', 'ownedShelfLots', 'channelMix', 'onlinePrices', 'onlineOrders'] as const) {
      reject(CompanyChannelStateSchema, { ...state, [field]: [state[field][0], state[field][0]] }, `duplicate ${field}`)
    }
    reject(MatchChannelStateSchema, { companies: [state, state] }, 'duplicate company')
    const other = { companyId: 'p2', retailSites: [{ ...signedSite, companyId: 'p2' }], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] }
    reject(MatchChannelStateSchema, { companies: [state, other] }, 'site cannot be signed twice')
    expect(MatchChannelStateSchema.parse({ companies: [state, { ...other, retailSites: [{ ...other.retailSites[0], status: 'CLOSED', closedWeek: 2 }] }] }).companies).toHaveLength(2)
    expect(CompanyChannelStateSchema.parse({ ...state, onlineChannels: [{ ...state.onlineChannels[0], status: 'CLOSED', closedWeek: 2 }] }).onlineOrders).toEqual([order])
  })

  it('caps every company state collection and match companies', () => {
    for (const [field, cap] of [['retailSites', 1000], ['onlineChannels', 2], ['ownedShelfLots', 10_000], ['channelMix', 100], ['onlinePrices', 200], ['onlineOrders', 10_000]] as const) {
      reject(CompanyChannelStateSchema, { ...state, [field]: Array(cap + 1).fill(state[field][0]) }, `cap ${field}`)
    }
    reject(MatchChannelStateSchema, { companies: Array(9).fill(state) }, 'company cap')
  })

  it('has strict public catalogue and single-owner DTOs without hidden demand, seeds or rival data', () => {
    const { onlineReach: _reach, ...publicContent } = content
    expect(PublicChannelContentSchema.parse(publicContent)).toEqual(publicContent)
    reject(PublicChannelContentSchema, content, 'public reach hidden')
    for (const secret of ['seed', 'hiddenPool', 'marketCarry', 'companies', 'opponentOrders']) {
      reject(OwnerChannelStateSchema, { ...ownerState, [secret]: [] }, `owner rejects ${secret}`)
      reject(PublicChannelContentSchema, { ...publicContent, [secret]: [] }, `public rejects ${secret}`)
    }
    reject(OwnerChannelStateSchema, { ...ownerState, onlineOrders: [{ ...ownerOrder, companyId: 'p2' }] }, 'owner rejects foreign order')
    reject(OwnerOnlineOrderSchema, order, 'owner rejects cohort and demand origin')
    reject(OwnerChannelStateSchema, state, 'owner rejects private order identifiers')
    reject(OwnerChannelStateSchema, { companies: [state] }, 'owner rejects match slice')
  })

  it.each(commands.map((command, index) => ({ command, index })))('parses and validates command $index', ({ command, index }) => {
    expect(ChannelCommandSchemas[index].parse(command)).toEqual(command)
    expect(commandSchema.parse(command)).toEqual(command)
    reject(commandSchema, { ...command, companyId: 'p2' }, 'command cannot spoof actor')
    reject(commandSchema, { ...command, type: 'UNKNOWN' }, 'unknown command')
    const invalid = [
      { ...command, maxWeeklyRentVnd: 1_000_000_000_001 }, { ...command, siteId: '../bad' },
      { ...command, gtBps: 10_001 }, { ...command, kind: 'GT' },
      { ...command, kind: 'OWNED_STORE' }, { ...command, priceVnd: -1 },
    ][index]
    reject(commandSchema, invalid, 'invalid channel command')
  })

  it('rejects fractional allocations and command money overflow without accepting economic client fields', () => {
    reject(ChannelMixSchema, { ...state.channelMix[0], gtBps: 4999 }, 'mix must sum to 10000')
    reject(ChannelMixSchema, { ...state.channelMix[0], gtBps: 5000.5 }, 'fractional mix')
    expect(commandSchema.parse({ ...commands[0], maxWeeklyRentVnd: 0 })).toMatchObject({ maxWeeklyRentVnd: 0 })
    for (const priceVnd of [1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 1_000_000_000_001]) {
      reject(OnlinePriceSchema, { ...state.onlinePrices[0], priceVnd }, 'price bounds')
    }
    reject(commandSchema, { ...commands[0], openingCostVnd: 0, activationWeek: 1 }, 'server owns opening economics')
    expect(commandSchema.parse({ ...commands[5], priceVnd: 1_000_000_000_000 })).toMatchObject({ priceVnd: 1_000_000_000_000 })
  })
})
