import { MarketMemorySchema, type MarketMemory } from '@tc/contracts'
import type { MarketCarry, MarketModel, SellOutInput } from '../types.ts'
import { makeOutletReorderDay } from '../reorder.ts'
import { compare, safe, sum, valueVnd } from '../allocation.ts'
import { chooseDay, choiceNeeds, key, splitSellers, type ChoiceNeed, type ChoiceResult } from './choice.ts'
import { advancePantryDay, stockpilePantry } from './pantry.ts'

const PREFIX = 'v3-memory:'

/** Numeric carry remains the runner seam until T271 propagates typed marketMemory. */
export function decodeChoiceMemory(carry: MarketCarry): MarketMemory {
  const memory: MarketMemory = { pantry: [], futureDemandDebits: [], deferredNeeds: [], loyalty: [] }
  for (const [key, value] of Object.entries(carry)) {
    if (!key.startsWith(PREFIX)) continue
    if (value !== 1) throw new RangeError('Invalid choice memory marker')
    const [kind, row] = JSON.parse(key.slice(PREFIX.length)) as [keyof MarketMemory, never]
    if (!Object.hasOwn(memory, kind)) throw new RangeError('Invalid choice memory kind')
    memory[kind].push(row)
  }
  return MarketMemorySchema.parse(memory)
}

export function encodeChoiceMemory(carry: MarketCarry, memory: MarketMemory): MarketCarry {
  const result = Object.fromEntries(Object.entries(carry).filter(([key]) => !key.startsWith(PREFIX)))
  for (const [kind, rows] of Object.entries(MarketMemorySchema.parse(memory))) {
    for (const row of rows) result[`${PREFIX}${JSON.stringify([kind, row])}`] = 1
  }
  return result
}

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
  const carry = { ...choice.carry }
  const sales = new Map(choice.sales.map(row => [JSON.stringify([row.outletId, row.skuId, row.supplierCompanyId]), { ...row }]))
  let memory = choice.memory, bought = false
  const week = Math.floor((day - 1) / 7)
  for (const cohort of [...content.cohorts].sort((a, b) => compare(a.id, b.id))) {
    const walletKey = key('wallet', week, cohort.id)
    for (const need of projected.filter(row => row.cohortId === cohort.id && row.units && rules.has(row.categoryId))) {
      const horizon = rules.get(need.categoryId)!.maxWeeks * 7
      // shortcut: future days repeat today's pre-pantry need and the window ignores match end; T271 can pass the real horizon.
      const futureNeeds = Array.from({ length: horizon }, (_, i) => ({ ...need, day: day + 1 + i }))
      const envelopeKey = key('envelope', week, cohort.id, need.categoryId)
      // Co-located outlets are one choice point, as in choice.ts, so seller/outlet clones split instead of queueing.
      const offers = new Map<string, number[]>()
      stock.forEach((row, i) => {
        const sku = skus.get(row.skuId)!, outlet = outlets.get(row.outletId)!
        if (!row.qty || sku.categoryId !== need.categoryId || outlet.clusterId !== cohort.clusterId || row.shelfPriceVnd >= sku.shelfPriceVnd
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
        const funds = Math.min(carry[walletKey], carry[envelopeKey])
        const maxQty = Math.min(sum(rows.map(i => stock[i].qty)), price ? Math.floor(funds / price) : Number.MAX_SAFE_INTEGER)
        if (!maxQty) continue
        const reserved = stockpilePantry({ content, memory, day, endDay: day + horizon, cohortId: cohort.id, skuId, maxQty,
          expiryDay: day + skus.get(skuId)!.expiryDays, futureNeeds })
        memory = reserved.memory
        if (!reserved.qty) continue
        bought = true
        carry[walletKey] -= valueVnd(reserved.qty, price)
        carry[envelopeKey] -= valueVnd(reserved.qty, price)
        const sellers = [...new Set(rows.map(i => stock[i].supplierCompanyId))].sort(compare)
        const split = splitSellers(reserved.qty, sellers.map(seller => sum(rows.filter(i => stock[i].supplierCompanyId === seller).map(i => stock[i].qty))), rng)
        sellers.forEach((seller, n) => {
          let rest = split[n]
          for (const i of rows.filter(i => stock[i].supplierCompanyId === seller)) {
            const shelf = stock[i], taken = Math.min(rest, shelf.qty)
            if (!taken) continue
            rest -= taken
            shelf.qty -= taken
            const id = JSON.stringify([shelf.outletId, shelf.skuId, seller])
            const previous = sales.get(id)
            sales.set(id, { outletId: shelf.outletId, clusterId: cohort.clusterId, skuId, supplierCompanyId: seller,
              qty: safe((previous?.qty ?? 0) + taken), shelfValueVnd: safe((previous?.shelfValueVnd ?? 0) + valueVnd(taken, price)) })
          }
        })
      }
    }
  }
  if (!bought) return choice
  return { ...choice, carry, memory, stock, sales: [...sales].sort(([a], [b]) => compare(a, b)).map(([, row]) => row) }
}

export const logitV3: MarketModel = {
  id: 'logit-v3',
  // Order per day: pantry consumes due reservations → choice on the reduced needs → extra pantry buys.
  sellOutDay: input => {
    const daily = choiceNeeds(input)
    const pantry = advancePantryDay({ day: input.day, content: input.content, memory: decodeChoiceMemory(input.carry), needs: daily.needs })
    const chosen = chooseDay({ ...input, memory: pantry.memory, needs: pantry.needs })
    const result = stockpileDay(input, chosen, daily.needs)
    return { sales: result.sales, unmet: result.unmet, carry: encodeChoiceMemory(result.carry, result.memory) }
  },
  outletReorderDay: makeOutletReorderDay({ supplierBetaFromContent: true }),
  // Integer packing, wallets and one retry do not promise per-seller monotonicity after rounding.
  claims: { priceMonotone: false },
}
