// Internal seam between the market (T02, owns src/market/**) and the round runner (T03, owns everything else in sim-core).
// Coordinator-owned: change only through the coordinator.
import type { ClusterId, CompanyId, Content, GtOrder, MarketMemory, MatchConfig, MatchState, OutletId, Rng, SkuId } from '@tc/contracts'

/** One seller's goods on one outlet shelf, aggregated over lots. */
export type ShelfStock = {
  outletId: OutletId; skuId: SkuId; supplierCompanyId: CompanyId
  qty: number; shelfPriceVnd: number
  /** Source quantities for FEFO (expiry, receipt, id); absent only for legacy/injected market callers. */
  lots?: { id: string; qty: number; receivedDay: number; expiryDay: number }[]
}

/** Consumer purchase from a shelf on one day. Lot picking (FEFO) is done by the round runner. */
export type ShelfSale = {
  outletId: OutletId; clusterId: ClusterId; skuId: SkuId; supplierCompanyId: CompanyId
  qty: number; shelfValueVnd: number
}

/** Demand that found no stock, after the stock-out branches (substitute / other outlet / defer / lost). */
export type UnmetDemand = {
  clusterId: ClusterId; skuId: SkuId; qty: number
  branch: 'DEFERRED' | 'LOST'
}

/** Market memory carried from one day to the next inside a week (pantry, deferred need). JSON-serialisable. */
export type MarketCarry = Record<string, number>

export type OnlineOffer = { companyId: string; kind: 'MARKETPLACE' | 'D2C'; skuId: string; qty: number; priceVnd: number }

export type SellOutInput = {
  day: number; content: Content; shelves: ShelfStock[]; carry: MarketCarry; rng: Rng
  /** Inclusive final simulation day; the runner always supplies config.weeks * 7. */
  endDay?: number
  /** CohortId:categoryId → multipliers; missing entries mean 10,000 bps. */
  modifiers?: Map<string, { demandBps: number; budgetBps: number; sensitivityBps: number }>
  /** Active, entitled campaigns; prospects are region-wide, never per outlet or channel. */
  campaigns?: { companyId: CompanyId; regionId: string; skuId: SkuId; segment: 'BUDGET' | 'BALANCED' | 'PREMIUM' | null; dailyProspects: number }[]
  priceMath?: MatchConfig['priceMath']
  /** Typed memory (pantry, deferrals, loyalty) persisted as MatchState.marketMemory; models that return none leave it absent. */
  memory?: MarketMemory
  /** Runner admission owns shared warehouse stock and order accounting; admitted orders are not ShelfSales. */
  online?: {
    offers: OnlineOffer[]
    admit: (input: { offer: OnlineOffer; cohortId: string; demandOriginId: string; qty: number }) => boolean
  }
}
export type SellOutResult = { sales: ShelfSale[]; unmet: UnmetDemand[]; carry: MarketCarry; memory?: MarketMemory }

/** Order an outlet wants to place with a company for delivery from the next day. */
export type GtOrderRequest = Pick<GtOrder, 'companyId' | 'outletId' | 'clusterId' | 'skuId' | 'qty' | 'wholesalePriceVnd' | 'shelfPriceVnd'>

export type ReorderInput = {
  day: number; content: Content
  shelves: ShelfStock[]
  /** Sales of the last up-to-7 days, any order. */
  recentSales: ShelfSale[]
  /** V3r only: daily in-stock sales, with the final stocked day retained across an empty window. */
  outletStockHistory?: MatchState['outletStockHistory']
  /** Orders not yet fully delivered. */
  openOrders: GtOrder[]
  /** Who supplies which outlet at what wholesale price. */
  offers: { companyId: CompanyId; outletId: OutletId; skuId: SkuId; wholesalePriceVnd: number }[]
  /** Per-company allocated order multiplier, floored to packs without reallocation; absent entries = 10,000 bps. */
  reorderMultiplierBps?: Record<CompanyId, number>
  rng: Rng
  priceMath?: MatchConfig['priceMath']
}

export type SellOutDay = (input: SellOutInput) => SellOutResult
export type OutletReorderDay = (input: ReorderInput) => GtOrderRequest[]

export type MarketModel = {
  id: string
  sellOutDay: SellOutDay
  outletReorderDay: OutletReorderDay
  /** The round records outlet in-stock days and passes them to outletReorderDay. */
  stockHistory?: true
  claims: { priceMonotone: boolean }
}
