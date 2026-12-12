import { BpsSchema, CompanyIdSchema, GtOrderSchema, MoneyVndSchema, OutletStockHistorySchema, SimulationDaySchema, mulDivFloor, type Content, type MatchState } from '@tc/contracts'
import { allocate, compare, integerPriceWeights, priceWeights, safe, shelvesSnapshot, sum, valueVnd } from './allocation.ts'
import type { GtOrderRequest, OutletReorderDay, ShelfSale, ShelfStock } from './types.ts'

const TARGET_COVER_DAYS = 14 // GDD §4.10: initial outlet inventory cover.
const HISTORY_DAYS = 7 // GDD §4.3: seven daily substeps per week.
// shortcut: fallback for content without outletMarkupBps, remove when every content file sets it
const OUTLET_MARKUP_BPS: Record<string, number> = {
  C01: 1500, C07: 900, C06: 1500, C16: 1800,
}
const DEFAULT_MARKUP_BPS = 1500
export const TRIAL_PACKS = 1
const PRICE_STEP_VND = 100
const BPS = 10_000

export const acceptsStorage = (outlet: Content['outlets'][number], category: Content['categories'][number]): boolean =>
  category.storage !== 'chilled' || outlet.storage === 'chilled'

export function shelfPrice(wholesalePriceVnd: number, categoryId: string, outletMarkupBps?: number): number {
  const numerator = BigInt(wholesalePriceVnd) * BigInt(BPS + (outletMarkupBps ?? OUTLET_MARKUP_BPS[categoryId] ?? DEFAULT_MARKUP_BPS))
  const denominator = BigInt(BPS * PRICE_STEP_VND)
  return safe(Number((numerator + denominator / 2n) / denominator * BigInt(PRICE_STEP_VND)))
}

/** Baseline cluster demand, equally shared across compatible outlets and catalogue alternatives; no price/RNG look-ahead. */
export function openingGtTarget(content: Content, outletId: string, skuId: string): number {
  const days = content.openingGtCoverDays
  if (days === undefined) return TRIAL_PACKS
  const outlet = content.outlets.find(row => row.id === outletId)!
  const sku = content.skus.find(row => row.id === skuId)!
  const category = content.categories.find(row => row.id === sku.categoryId)!
  const compatible = content.outlets.filter(row => row.clusterId === outlet.clusterId
    && (row.storageCapabilities ? row.storageCapabilities[category.storage] : row.storage === category.storage || category.storage === 'ambient'))
  if (!compatible.some(row => row.id === outletId)) return 0
  const group = sku.choice?.comparisonGroupId ?? sku.categoryId
  const categorySkus = content.skus.filter(row => row.categoryId === sku.categoryId)
  const groupSkus = categorySkus.filter(row => (row.choice?.comparisonGroupId ?? row.categoryId) === group)
  // Keep cohort-total milli-units distinct from legacy per-household category units.
  const weeklyMilliUnits = content.cohorts.filter(row => row.clusterId === outlet.clusterId).reduce((total, cohort) => total
    + (cohort.weeklyDemandByGroupMilliUnits
      ? BigInt(cohort.weeklyDemandByGroupMilliUnits[group]) * BigInt(categorySkus.length)
      : BigInt(cohort.count) * BigInt(cohort.weeklyDemandUnits[sku.categoryId]) * 1000n * BigInt(groupSkus.length)), 0n)
  const numerator = weeklyMilliUnits * BigInt(Math.min(days, sku.expiryDays))
  const denominator = 7000n * BigInt(sku.pack.standardUnits) * BigInt(compatible.length) * BigInt(categorySkus.length) * BigInt(groupSkus.length)
  return safe(Number((numerator + denominator - 1n) / denominator))
}

type StockHistory = NonNullable<MatchState['outletStockHistory']>
const observationKey = (outletId: string, skuId: string) => `${outletId}|${skuId}`

export function recordOutletStockDay(day: number, history: StockHistory, shelves: ShelfStock[], sales: ShelfSale[]): StockHistory {
  SimulationDaySchema.min(1).parse(day)
  const rows = new Map(OutletStockHistorySchema.parse(history).map(row => [observationKey(row.outletId, row.skuId), row]))
  if (history.some(row => row.days[row.days.length - 1].day >= day)) throw new RangeError('Stock observation is not in the past')
  const stocked = new Map<string, ShelfStock>()
  for (const shelf of shelves) if (shelf.supplierCompanyId !== 'local' && safe(shelf.qty) > 0) {
    stocked.set(observationKey(shelf.outletId, shelf.skuId), shelf)
  }
  const sold = new Map<string, number>()
  for (const sale of sales) if (sale.supplierCompanyId !== 'local') {
    const key = observationKey(sale.outletId, sale.skuId)
    sold.set(key, safe((sold.get(key) ?? 0) + safe(sale.qty)))
  }
  for (const [key, shelf] of stocked) {
    const previous = rows.get(key)?.days ?? []
    rows.set(key, { outletId: shelf.outletId, skuId: shelf.skuId,
      days: [...previous.filter(row => row.day > day - HISTORY_DAYS), { day, soldQty: sold.get(key) ?? 0 }] })
  }
  // Keep stale final observations: without a stocked day there is no evidence of falling demand.
  return OutletStockHistorySchema.parse([...rows.values()].sort((a, b) => compare(a.outletId, b.outletId) || compare(a.skuId, b.skuId)))
}

export const makeOutletReorderDay = (options: { supplierBetaFromContent?: boolean; inStockRate?: boolean; inStockWeightBps?: number }): OutletReorderDay => ({ day, content, shelves, recentSales, outletStockHistory, openOrders, offers, reorderMultiplierBps, rng, priceMath }) => {
  const inStockWeightBps = options.inStockRate ? BPS : BpsSchema.parse(options.inStockWeightBps ?? 0)
  const multipliers = new Map(Object.entries(reorderMultiplierBps ?? {}).map(([companyId, bps]) => [CompanyIdSchema.parse(companyId), BpsSchema.parse(bps)]))
  safe(day)
  if (day === 0) throw new RangeError('Market day must be positive')
  const stock = shelvesSnapshot(content, shelves)
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const outlets = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  const categories = new Map(content.categories.map(category => [category.id, category]))
  const marketCategories = new Map(content.market?.categories.map(row => [row.categoryId, row]))
  const observations = inStockWeightBps > 0 && outletStockHistory !== undefined
    ? new Map(OutletStockHistorySchema.parse(outletStockHistory).map(row => {
      if (!skus.has(row.skuId) || !outlets.has(row.outletId) || row.days.some(entry => entry.day > day)) {
        throw new RangeError('Unknown or future stock observation')
      }
      return [observationKey(row.outletId, row.skuId), row] as const
    })) : undefined
  const byOutlet = new Map(content.outlets.map(outlet => [outlet.id, {
    stock: [] as typeof stock, pending: [] as typeof openOrders,
    stockBySku: new Map<string, number[]>(), pendingBySku: new Map<string, number[]>(),
    salesBySku: new Map<string, number[]>(), offersBySku: new Map<string, typeof offers>(),
  }]))
  for (const shelf of stock) {
    const index = byOutlet.get(shelf.outletId)!
    index.stock.push(shelf)
    const quantities = index.stockBySku.get(shelf.skuId) ?? []
    quantities.push(shelf.qty)
    index.stockBySku.set(shelf.skuId, quantities)
  }
  for (const sale of recentSales) {
    safe(sale.qty)
    MoneyVndSchema.parse(sale.shelfValueVnd)
    if (!skus.has(sale.skuId) || outlets.get(sale.outletId)?.clusterId !== sale.clusterId) throw new RangeError('Unknown recent sale')
    const index = byOutlet.get(sale.outletId)!
    const quantities = index.salesBySku.get(sale.skuId) ?? []
    quantities.push(sale.qty)
    index.salesBySku.set(sale.skuId, quantities)
  }
  for (const order of openOrders) {
    GtOrderSchema.parse(order)
    if (!skus.has(order.skuId) || outlets.get(order.outletId)?.clusterId !== order.clusterId) throw new RangeError('Unknown open order')
    const index = byOutlet.get(order.outletId)!
    index.pending.push(order)
    const quantities = index.pendingBySku.get(order.skuId) ?? []
    quantities.push(order.remainingQty)
    index.pendingBySku.set(order.skuId, quantities)
  }
  const uniqueOffers = new Map<string, (typeof offers)[number]>()
  for (const offer of offers) {
    MoneyVndSchema.parse(offer.wholesalePriceVnd)
    if (!skus.has(offer.skuId) || !outlets.has(offer.outletId)) throw new RangeError('Unknown outlet offer')
    const key = `${offer.outletId}:${offer.skuId}:${offer.companyId}`
    const previous = uniqueOffers.get(key)
    if (previous && previous.wholesalePriceVnd !== offer.wholesalePriceVnd) throw new RangeError('Conflicting outlet offer')
    uniqueOffers.set(key, offer)
  }
  for (const offer of uniqueOffers.values()) {
    const index = byOutlet.get(offer.outletId)!
    const suppliers = index.offersBySku.get(offer.skuId) ?? []
    suppliers.push(offer)
    index.offersBySku.set(offer.skuId, suppliers)
  }
  const result: GtOrderRequest[] = []
  const historyDays = Math.min(day, HISTORY_DAYS)
  for (const outlet of [...content.outlets].sort((a, b) => compare(a.id, b.id))) {
    const index = byOutlet.get(outlet.id)!
    const pending = index.pending
    let room = Math.max(0, outlet.shelfCapacityPacks - sum(index.stock.map(shelf => shelf.qty))
      - sum(pending.map(order => order.remainingQty)))
    // shortcut: the seam has no receivables; the runner must deduct outstanding invoices from available credit before calling.
    let credit = Math.max(0, outlet.creditLimitVnd - sum(pending.map(order => valueVnd(order.remainingQty, order.wholesalePriceVnd))))
    for (const skuId of [...index.offersBySku.keys()].sort(compare)) {
      const sku = skus.get(skuId)!
      const category = categories.get(sku.categoryId)!
      if (content.openingGtCoverDays !== undefined
        ? !(outlet.storageCapabilities?.[category.storage] ?? (category.storage === 'ambient' || outlet.storage === category.storage))
        : !acceptsStorage(outlet, category)) continue
      const suppliers = index.offersBySku.get(skuId)!
        .sort((a, b) => a.wholesalePriceVnd - b.wholesalePriceVnd || compare(a.companyId, b.companyId))
      const sold = sum(index.salesBySku.get(skuId) ?? [])
      let target = sold === 0 ? (day <= HISTORY_DAYS ? openingGtTarget(content, outlet.id, skuId) : TRIAL_PACKS) : safe(Number((BigInt(sold) * BigInt(Math.min(TARGET_COVER_DAYS, sku.expiryDays))
        + BigInt(historyDays - 1)) / BigInt(historyDays)))
      if (observations) {
        const observed = observations.get(observationKey(outlet.id, skuId))?.days ?? []
        const window = observed.filter(row => row.day > day - HISTORY_DAYS)
        // Immediately before an empty window, only its final stocked day remained in the rate.
        const days = window.length ? window : observed.slice(-1)
        const inStockSold = sum(days.map(row => row.soldQty))
        const lastObservedWindowDay = window.length ? day : (days[0]?.day ?? 1) + HISTORY_DAYS - 1
        const inStockTarget = !days.length ? openingGtTarget(content, outlet.id, skuId)
          : inStockSold === 0 ? (lastObservedWindowDay <= HISTORY_DAYS ? openingGtTarget(content, outlet.id, skuId) : TRIAL_PACKS)
          : safe(Number((BigInt(inStockSold) * BigInt(Math.min(TARGET_COVER_DAYS, sku.expiryDays))
            + BigInt(days.length - 1)) / BigInt(days.length)))
        target = safe(Number((BigInt(target) * BigInt(BPS - inStockWeightBps) + BigInt(inStockTarget) * BigInt(inStockWeightBps)
          + BigInt(BPS / 2)) / BigInt(BPS)))
      }
      const onHand = sum(index.stockBySku.get(skuId) ?? [])
      const onOrder = sum(index.pendingBySku.get(skuId) ?? [])
      let needed = Math.min(room, Math.max(0, target - onHand - onOrder))
      if (!needed) continue
      const betaBps = options.supplierBetaFromContent ? marketCategories.get(sku.categoryId)?.supplierBetaBps ?? BPS : BPS
      const beta = priceMath === 'integer' ? betaBps : betaBps / BPS
      const shares = allocate(needed, (priceMath === 'integer' ? integerPriceWeights : priceWeights)(suppliers.map(offer => offer.wholesalePriceVnd), suppliers.map(() => sku.wholesalePriceVnd), beta, options.supplierBetaFromContent), rng)
      const quantities = suppliers.map(() => 0)
      const reserve = (index: number, wanted: number) => {
        const price = suppliers[index].wholesalePriceVnd
        const qty = Math.min(wanted, needed, room, price === 0 ? needed : Math.floor(credit / price))
        quantities[index] += qty
        needed -= qty
        room -= qty
        credit -= valueVnd(qty, price)
      }
      for (let i = 0; i < suppliers.length; i++) reserve(i, shares[i])
      for (let i = 0; i < suppliers.length && needed; i++) reserve(i, needed)
      for (let i = 0; i < suppliers.length; i++) {
        // Apply after allocation/caps so withheld packs cannot be reassigned to the supplier or its rivals.
        const bps = multipliers.get(suppliers[i].companyId)
        const qty = bps === undefined ? quantities[i] : mulDivFloor(quantities[i], bps, BPS)
        if (qty) result.push({
          companyId: suppliers[i].companyId, outletId: outlet.id, clusterId: outlet.clusterId, skuId,
          qty, wholesalePriceVnd: suppliers[i].wholesalePriceVnd,
          shelfPriceVnd: shelfPrice(suppliers[i].wholesalePriceVnd, sku.categoryId, marketCategories.get(sku.categoryId)?.outletMarkupBps),
        })
      }
    }
  }
  return result
}

export const outletReorderDay = makeOutletReorderDay({})
