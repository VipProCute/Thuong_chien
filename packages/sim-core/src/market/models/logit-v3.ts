import { z } from 'zod'
import { IdSchema, QtySchema, SimulationDaySchema } from '@tc/contracts'
import type { MarketModel, SellOutInput } from '../types.ts'
import { makeOutletReorderDay, shelfPrice } from '../reorder.ts'
import { compare, safe, shelfKey, sum, valueVnd } from '../allocation.ts'
import { chooseDay, choiceNeeds, key, splitSellers, type ChoiceNeed, type ChoiceResult } from './choice.ts'
import { advancePantryDay, preparePantryStockpiling } from './pantry.ts'
import { applyCampaignDemand } from '../campaigns.ts'

const LotSchema = z.strictObject({ id: IdSchema, qty: QtySchema, receivedDay: SimulationDaySchema, expiryDay: SimulationDaySchema })

/**
 * Extra pantry buys after today's choices: a household stockpiles a SKU only while its shelf price is below the
 * catalogue list price (temporary price cut, GDD Hendel & Nevo row), from remaining stock and the category's
 * remaining weekly envelope/wallet, within the per-pack transaction cap. Content pantry rules bound the amount.
 */
function stockpileDay(input: SellOutInput, choice: ChoiceResult, projected: ChoiceNeed[]): ChoiceResult {
  const { day, content, rng } = input
  const rules = new Map(content.market?.categories.flatMap(row => row.pantry?.maxWeeks ? [[row.categoryId, row.pantry] as const] : []))
  if (!rules.size) return choice
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const outlets = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  const stock = choice.stock.map(row => ({ ...row }))
  const byShelf = new Map<string, typeof input.shelves>()
  for (const shelf of input.shelves) {
    const id = shelfKey(shelf), rows = byShelf.get(id)
    if (rows) rows.push(shelf)
    else byShelf.set(id, [shelf])
  }
  const sources = stock.map(row => {
    if (!rules.has(skus.get(row.skuId)!.categoryId) || row.shelfPriceVnd >= skus.get(row.skuId)!.shelfPriceVnd) return []
    const shelves = byShelf.get(shelfKey(row))!
    const lots = shelves.flatMap((source, i) => {
      // shortcut: standalone legacy seam callers without lots retain catalogue lifetime; the runner always supplies provenance.
      const parsed = z.array(LotSchema).parse(source.lots ?? [{ id: `synthetic_${i}`, qty: source.qty, receivedDay: day,
        expiryDay: day + skus.get(row.skuId)!.expiryDays }])
      if (sum(parsed.map(lot => lot.qty)) !== source.qty || parsed.some(lot => lot.receivedDay > day || lot.expiryDay < day)) {
        throw new RangeError('Invalid shelf lot provenance')
      }
      return parsed
    }).sort((a, b) => a.expiryDay - b.expiryDay || a.receivedDay - b.receivedDay || compare(a.id, b.id))
    let consumed = sum(shelves.map(source => source.qty)) - row.qty
    for (const lot of lots) {
      const taken = Math.min(consumed, lot.qty)
      lot.qty -= taken
      consumed -= taken
    }
    return lots.filter(lot => lot.qty)
  })
  const carry = { ...choice.carry }
  const sales = new Map(choice.sales.map(row => [JSON.stringify([row.outletId, row.skuId, row.supplierCompanyId]), { ...row }]))
  let memory = choice.memory, bought = false
  let reserve: ReturnType<typeof preparePantryStockpiling> | undefined
  const week = Math.floor((day - 1) / 7)
  for (const cohort of [...content.cohorts].sort((a, b) => compare(a.id, b.id))) {
    const walletKey = key('wallet', week, cohort.id)
    for (const need of projected.filter(row => row.cohortId === cohort.id && row.units && rules.has(row.categoryId))) {
      const horizon = rules.get(need.categoryId)!.maxWeeks * 7
      const endDay = SimulationDaySchema.min(day).parse(input.endDay ?? day + horizon)
      // Future days repeat today's pre-pantry need; no RNG look-ahead.
      const futureNeeds = Array.from({ length: Math.min(horizon, endDay - day) }, (_, i) => ({ ...need, day: day + 1 + i }))
      const envelopeKey = key('envelope', week, cohort.id, need.categoryId)
      // Co-located outlets are one choice point, as in choice.ts, so seller/outlet clones split instead of queueing.
      const offers = new Map<string, number[]>()
      stock.forEach((row, i) => {
        const sku = skus.get(row.skuId)!, outlet = outlets.get(row.outletId)!
        if (!row.qty || sku.categoryId !== need.categoryId
          || (need.comparisonGroupId !== undefined && (sku.choice?.comparisonGroupId ?? sku.categoryId) !== need.comparisonGroupId)
          || outlet.clusterId !== cohort.clusterId || row.shelfPriceVnd >= sku.shelfPriceVnd
          || row.shelfPriceVnd > (cohort.maxTransactionVnd ?? Number.MAX_SAFE_INTEGER)) return
        const id = JSON.stringify([outlet.position.x, outlet.position.y, row.skuId, row.shelfPriceVnd])
        offers.set(id, [...offers.get(id) ?? [], i])
      })
      // Cheapest price per standard unit first; ties by offer key.
      const units = (i: number) => BigInt(skus.get(stock[i].skuId)!.pack.standardUnits)
      const ordered = [...offers].sort(([a, [i]], [b, [j]]) => {
        const left = BigInt(stock[i].shelfPriceVnd) * units(j), right = BigInt(stock[j].shelfPriceVnd) * units(i)
        return left < right ? -1 : left > right ? 1 : compare(a, b)
      })
      for (const [, rows] of ordered) {
        const { skuId, shelfPriceVnd: price } = stock[rows[0]]
        const available = new Set(rows.filter(i => sources[i].length))
        while (available.size) {
          const expiryDay = Math.min(...[...available].map(i => sources[i][0].expiryDay))
          const heads = [...available].filter(i => sources[i][0].expiryDay === expiryDay)
          const funds = Math.min(carry[walletKey], carry[envelopeKey])
          const maxQty = Math.min(sum(heads.map(i => sources[i][0].qty)), price ? Math.floor(funds / price) : Number.MAX_SAFE_INTEGER)
          if (!maxQty) break
          reserve ??= preparePantryStockpiling(content, memory)
          const reserved = reserve({ day, endDay, cohortId: cohort.id, skuId, maxQty, expiryDay, futureNeeds })
          memory = reserved.memory
          if (!reserved.qty) {
            // A younger lot cannot leapfrog an unpurchased FEFO head on this shelf.
            heads.forEach(i => available.delete(i))
            continue
          }
          bought = true
          carry[walletKey] -= valueVnd(reserved.qty, price)
          carry[envelopeKey] -= valueVnd(reserved.qty, price)
          const sellers = [...new Set(heads.map(i => stock[i].supplierCompanyId))].sort(compare)
          const split = splitSellers(reserved.qty, sellers.map(seller => sum(heads.filter(i => stock[i].supplierCompanyId === seller).map(i => sources[i][0].qty))), rng)
          sellers.forEach((seller, n) => {
            let rest = split[n]
            for (const i of heads.filter(i => stock[i].supplierCompanyId === seller)) {
              const shelf = stock[i], lot = sources[i][0], taken = Math.min(rest, lot.qty)
              if (!taken) continue
              rest -= taken
              shelf.qty -= taken
              lot.qty -= taken
              if (!lot.qty) sources[i].shift()
              if (!sources[i].length) available.delete(i)
              const id = JSON.stringify([shelf.outletId, shelf.skuId, seller])
              const previous = sales.get(id)
              sales.set(id, { outletId: shelf.outletId, clusterId: cohort.clusterId, skuId, supplierCompanyId: seller,
                qty: safe((previous?.qty ?? 0) + taken), shelfValueVnd: safe((previous?.shelfValueVnd ?? 0) + valueVnd(taken, price)) })
            }
          })
        }
      }
    }
  }
  if (!bought) return choice
  return { ...choice, carry, memory, stock, sales: [...sales].sort(([a], [b]) => compare(a, b)).map(([, row]) => row) }
}

const HALF_RECOVERY_BPS = 5000 // Recover from stockouts without removing their cost.

const makeLogitV3 = (id: string, inStockWeightBps: number): MarketModel => {
  const reorderDay = makeOutletReorderDay({ supplierBetaFromContent: true, inStockWeightBps })
  return {
    id,
    ...(inStockWeightBps > 0 ? { stockHistory: true as const } : {}),
    // Order per day: pantry consumes due reservations → choice on the reduced needs → extra pantry buys.
    sellOutDay: input => {
      input = applyCampaignDemand(input)
      const daily = choiceNeeds(input)
      const pantry = advancePantryDay({ day: input.day, content: input.content, memory: input.memory, needs: daily.needs })
      const chosen = chooseDay({ ...input, memory: pantry.memory, needs: pantry.needs })
      const result = stockpileDay(input, chosen, daily.needs)
      return { sales: result.sales, unmet: result.unmet, carry: result.carry, memory: result.memory }
    },
    outletReorderDay: input => reorderDay(input).map(order => {
      const sku = input.content.skus.find(row => row.id === order.skuId)!
      return sku.outletMarkupBps === undefined ? order
        : { ...order, shelfPriceVnd: shelfPrice(order.wholesalePriceVnd, sku.categoryId, sku.outletMarkupBps) }
    }),
    // Integer packing, wallets and one retry do not promise per-seller monotonicity after rounding.
    claims: { priceMonotone: false },
  }
}

export const logitV3 = makeLogitV3('logit-v3', 0)
export const logitV3r = makeLogitV3('logit-v3r', 10_000)
export const logitV3h = makeLogitV3('logit-v3h', HALF_RECOVERY_BPS)
