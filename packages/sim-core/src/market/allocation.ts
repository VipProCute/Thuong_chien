import { MoneyVndSchema, QtySchema } from '@tc/contracts'
import type { Content, Rng } from '@tc/contracts'
import type { ShelfStock } from './types.ts'

export const WEIGHT_SCALE = 1_000_000

export function safe(value: number): number {
  return QtySchema.parse(value)
}

export function sum(values: number[]): number {
  return values.reduce((total, value) => safe(total + value), 0)
}

export function valueVnd(qty: number, price: number): number {
  const result = safe(qty) * safe(price)
  if (!Number.isSafeInteger(result)) throw new RangeError('mulDivFloor overflow')
  return result === 0 ? 0 : result
}

export function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function shelfKey(shelf: ShelfStock): string {
  return `${shelf.outletId}:${shelf.skuId}:${shelf.supplierCompanyId}:${shelf.shelfPriceVnd}`
}

export function shelvesSnapshot(content: Content, shelves: ShelfStock[]): ShelfStock[] {
  const result = new Map<string, ShelfStock>()
  const outlets = new Set(content.outlets.map(outlet => outlet.id))
  const skus = new Set(content.skus.map(sku => sku.id))
  for (const shelf of shelves) {
    if (!outlets.has(shelf.outletId) || !skus.has(shelf.skuId)) throw new RangeError('Unknown market shelf')
    safe(shelf.qty)
    MoneyVndSchema.parse(shelf.shelfPriceVnd)
    const key = shelfKey(shelf)
    const previous = result.get(key)
    result.set(key, { ...shelf, qty: safe((previous?.qty ?? 0) + shelf.qty) })
  }
  return [...result.entries()].sort(([a], [b]) => compare(a, b)).map(([, shelf]) => shelf)
}

export function priceWeights(prices: number[], references: number[], beta: number, anchored = false): number[] {
  const utilities = prices.map((price, i) => -beta * Math.log(Math.max(price, 1) / references[i]))
  if (anchored) return utilities.map(utility => Math.max(1, Math.round(Math.exp(Math.min(utility, Math.log(1000))) * WEIGHT_SCALE)))
  const max = Math.max(...utilities)
  return utilities.map(utility => Math.max(1, Math.round(Math.exp(utility - max) * WEIGHT_SCALE)))
}

// GDD §4.2: integer largest remainders, with seeded rotation only for equal remainders.
export function allocate(qty: number, weights: number[], rng: Rng): number[] {
  if (weights.length === 0) return []
  const total = weights.reduce((acc, weight) => acc + BigInt(weight), 0n)
  const numerators = weights.map(weight => BigInt(qty) * BigInt(weight))
  const result = numerators.map(numerator => Number(numerator / total))
  const rotation = rng.nextInt(weights.length)
  const order = weights.map((_, i) => i).sort((a, b) => {
    const left = numerators[a] % total
    const right = numerators[b] % total
    return left === right ? (a - rotation + weights.length) % weights.length - (b - rotation + weights.length) % weights.length
      : left > right ? -1 : 1
  })
  const remainder = qty - sum(result)
  for (let i = 0; i < remainder; i++) result[order[i]]++
  return result
}
