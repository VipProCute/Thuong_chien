import { GtOrderSchema, MoneyVndSchema, type Content } from '@tc/contracts'
import { allocate, compare, integerPriceWeights, priceWeights, safe, shelvesSnapshot, sum, valueVnd } from './allocation.ts'
import type { GtOrderRequest, OutletReorderDay } from './types.ts'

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

export const makeOutletReorderDay = (options: { supplierBetaFromContent?: boolean }): OutletReorderDay => ({ day, content, shelves, recentSales, openOrders, offers, rng, priceMath }) => {
  safe(day)
  if (day === 0) throw new RangeError('Market day must be positive')
  const stock = shelvesSnapshot(content, shelves)
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const outlets = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  const categories = new Map(content.categories.map(category => [category.id, category]))
  const marketCategories = new Map(content.market?.categories.map(row => [row.categoryId, row]))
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
      if (!acceptsStorage(outlet, categories.get(sku.categoryId)!)) continue
      const suppliers = index.offersBySku.get(skuId)!
        .sort((a, b) => a.wholesalePriceVnd - b.wholesalePriceVnd || compare(a.companyId, b.companyId))
      const sold = sum(index.salesBySku.get(skuId) ?? [])
      const target = sold === 0 ? TRIAL_PACKS : safe(Number((BigInt(sold) * BigInt(Math.min(TARGET_COVER_DAYS, sku.expiryDays))
        + BigInt(historyDays - 1)) / BigInt(historyDays)))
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
      for (let i = 0; i < suppliers.length; i++) if (quantities[i]) result.push({
        companyId: suppliers[i].companyId, outletId: outlet.id, clusterId: outlet.clusterId, skuId,
        qty: quantities[i], wholesalePriceVnd: suppliers[i].wholesalePriceVnd,
        shelfPriceVnd: shelfPrice(suppliers[i].wholesalePriceVnd, sku.categoryId, marketCategories.get(sku.categoryId)?.outletMarkupBps),
      })
    }
  }
  return result
}

export const outletReorderDay = makeOutletReorderDay({})
