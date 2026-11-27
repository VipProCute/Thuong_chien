import { GtOrderSchema, MoneyVndSchema } from '@tc/contracts'
import { allocate, compare, priceWeights, safe, shelvesSnapshot, sum, valueVnd } from './allocation.ts'
import type { GtOrderRequest, OutletReorderDay } from './types.ts'

const TARGET_COVER_DAYS = 14 // GDD §4.10: initial outlet inventory cover.
const HISTORY_DAYS = 7 // GDD §4.3: seven daily substeps per week.
const OUTLET_MARKUP_BPS: Record<string, number> = { // GDD §4.13: C07 uses the midpoint of the 8–10% range.
  C01: 1500, C07: 900, C06: 1500, C16: 1800,
}
const DEFAULT_MARKUP_BPS = 1500
const TRIAL_PACKS = 1
const PRICE_STEP_VND = 100
const BPS = 10_000

function shelfPrice(wholesalePriceVnd: number, categoryId: string): number {
  const numerator = BigInt(wholesalePriceVnd) * BigInt(BPS + (OUTLET_MARKUP_BPS[categoryId] ?? DEFAULT_MARKUP_BPS))
  const denominator = BigInt(BPS * PRICE_STEP_VND)
  return safe(Number((numerator + denominator / 2n) / denominator * BigInt(PRICE_STEP_VND)))
}

export const makeOutletReorderDay = (options: { supplierBetaFromContent?: boolean }): OutletReorderDay => ({ day, content, shelves, recentSales, openOrders, offers, rng }) => {
  safe(day)
  if (day === 0) throw new RangeError('Market day must be positive')
  const stock = shelvesSnapshot(content, shelves)
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const outlets = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  for (const sale of recentSales) {
    safe(sale.qty)
    MoneyVndSchema.parse(sale.shelfValueVnd)
    if (!skus.has(sale.skuId) || outlets.get(sale.outletId)?.clusterId !== sale.clusterId) throw new RangeError('Unknown recent sale')
  }
  for (const order of openOrders) {
    GtOrderSchema.parse(order)
    if (!skus.has(order.skuId) || outlets.get(order.outletId)?.clusterId !== order.clusterId) throw new RangeError('Unknown open order')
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
  const result: GtOrderRequest[] = []
  const historyDays = Math.min(day, HISTORY_DAYS)
  for (const outlet of [...content.outlets].sort((a, b) => compare(a.id, b.id))) {
    const pending = openOrders.filter(order => order.outletId === outlet.id)
    let room = Math.max(0, outlet.shelfCapacityPacks - sum(stock.filter(shelf => shelf.outletId === outlet.id).map(shelf => shelf.qty))
      - sum(pending.map(order => order.remainingQty)))
    // shortcut: the seam has no receivables; the runner must deduct outstanding invoices from available credit before calling.
    let credit = Math.max(0, outlet.creditLimitVnd - sum(pending.map(order => valueVnd(order.remainingQty, order.wholesalePriceVnd))))
    const outletOffers = [...uniqueOffers.values()].filter(offer => offer.outletId === outlet.id)
    for (const skuId of [...new Set(outletOffers.map(offer => offer.skuId))].sort(compare)) {
      const sku = skus.get(skuId)!
      if (content.categories.find(category => category.id === sku.categoryId)!.storage === 'chilled' && outlet.storage !== 'chilled') continue
      const suppliers = outletOffers.filter(offer => offer.skuId === skuId)
        .sort((a, b) => a.wholesalePriceVnd - b.wholesalePriceVnd || compare(a.companyId, b.companyId))
      const sold = sum(recentSales.filter(sale => sale.outletId === outlet.id && sale.skuId === skuId).map(sale => sale.qty))
      const target = sold === 0 ? TRIAL_PACKS : safe(Number((BigInt(sold) * BigInt(Math.min(TARGET_COVER_DAYS, sku.expiryDays))
        + BigInt(historyDays - 1)) / BigInt(historyDays)))
      const onHand = sum(stock.filter(shelf => shelf.outletId === outlet.id && shelf.skuId === skuId).map(shelf => shelf.qty))
      const onOrder = sum(pending.filter(order => order.skuId === skuId).map(order => order.remainingQty))
      let needed = Math.min(room, Math.max(0, target - onHand - onOrder))
      if (!needed) continue
      const beta = options.supplierBetaFromContent
        ? (content.market?.categories.find(row => row.categoryId === sku.categoryId)?.supplierBetaBps ?? BPS) / BPS : 1
      const shares = allocate(needed, priceWeights(suppliers.map(offer => offer.wholesalePriceVnd), suppliers.map(() => sku.wholesalePriceVnd), beta, options.supplierBetaFromContent), rng)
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
        qty: quantities[i], wholesalePriceVnd: suppliers[i].wholesalePriceVnd, shelfPriceVnd: shelfPrice(suppliers[i].wholesalePriceVnd, sku.categoryId),
      })
    }
  }
  return result
}

export const outletReorderDay = makeOutletReorderDay({})
