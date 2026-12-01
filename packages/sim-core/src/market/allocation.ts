import { MoneyVndSchema, QtySchema, mulDivFloor as checkedMulDivFloor } from '@tc/contracts'
import type { Content, Rng } from '@tc/contracts'
import type { ShelfStock } from './types.ts'

export const WEIGHT_SCALE = 1_000_000

// Fast path for valid inputs; anything else goes through the schema so errors stay identical.
export function safe(value: number): number {
  return Number.isSafeInteger(value) && value >= 0 ? value : QtySchema.parse(value)
}

/** Same result as contracts mulDivFloor, without building zod schemas per call (hot in choice.ts). */
export function mulDivFloor(a: number, b: number, c: number): number {
  const product = a * b
  if (Number.isSafeInteger(a) && Number.isSafeInteger(b) && Number.isSafeInteger(c) && a >= 0 && b >= 0 && c > 0 && product <= 2 ** 52) {
    const q = Math.floor(product / c)
    return q * c > product ? q - 1 : (q + 1) * c <= product ? q + 1 : q
  }
  return checkedMulDivFloor(a, b, c)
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

// 24 decimal places keep truncation far below half a weight, including the 1e9 anchored cap.
const FIXED = 1_000_000_000_000_000_000_000_000n
const LN2 = 693_147_180_559_945_309_417_232n
const LN1000 = 6_907_755_278_982_137_052_053_974n
// Bound retained memoised values in long-lived workers; clearing only costs recomputation.
const MAX_CACHE_ENTRIES = 50_000
const lnRatioCache = new Map<string, bigint>()
const expWeightCache = new Map<string, number>()

function lnRatio(price: bigint, reference: bigint): bigint {
  const key = `${price}:${reference}`
  const cached = lnRatioCache.get(key)
  if (cached !== undefined) return cached
  // Reducing the ratio to [1, 2) makes ln = 2 atanh(z) converge with 0 <= z < 1/3.
  let shifts = 0n
  while (price < reference) { price *= 2n; shifts-- }
  while (price >= reference * 2n) { reference *= 2n; shifts++ }
  const z = (price - reference) * FIXED / (price + reference)
  const squared = z * z / FIXED
  let term = z, series = z
  for (let divisor = 3n; term !== 0n; divisor += 2n) {
    term = term * squared / FIXED
    series += term / divisor
  }
  const result = 2n * series + shifts * LN2
  lnRatioCache.set(key, result)
  if (lnRatioCache.size > MAX_CACHE_ENTRIES) lnRatioCache.clear()
  return result
}

function expWeight(utility: bigint): number {
  const key = utility.toString()
  const cached = expWeightCache.get(key)
  if (cached !== undefined) return cached
  let result: number
  if (utility >= LN1000) result = 1000 * WEIGHT_SCALE
  else if (utility <= -32n * FIXED) result = 1
  else {
    // Reduce by ln(2) so the exp Taylor series has |remainder| < ln(2).
    const shifts = utility / LN2
    const remainder = utility - shifts * LN2
    let term = FIXED, series = FIXED
    for (let divisor = 1n; term !== 0n; divisor++) {
      term = term * remainder / (FIXED * divisor)
      series += term
    }
    const value = shifts < 0n ? series / (1n << -shifts) : series * (1n << shifts)
    result = Math.max(1, Number((value * BigInt(WEIGHT_SCALE) + FIXED / 2n) / FIXED))
  }
  expWeightCache.set(key, result)
  if (expWeightCache.size > MAX_CACHE_ENTRIES) expWeightCache.clear()
  return result
}

/** Additive logit utility in integer basis points; shares the integer price-math quantization. */
export function integerUtilityWeight(utilityBps: number): number {
  if (!Number.isSafeInteger(utilityBps)) throw new RangeError('Unsafe market utility')
  return expWeight(BigInt(utilityBps) * FIXED / 10_000n)
}

/** Beta is integer basis points, never a rounded decimal beta; rejects fractional/unsafe inputs. */
export function integerPriceWeights(prices: number[], references: number[], betaBps: number, anchored = false): number[] {
  safe(betaBps)
  if (prices.length !== references.length) throw new RangeError('Price/reference length mismatch')
  const utilities = prices.map((price, i) => {
    const p = BigInt(Math.max(1, MoneyVndSchema.parse(price)))
    const r = BigInt(MoneyVndSchema.parse(references[i]))
    if (r === 0n) throw new RangeError('Price reference must be positive')
    return -BigInt(betaBps) * lnRatio(p, r) / 10_000n
  })
  const max = anchored ? 0n : utilities.reduce((a, b) => a > b ? a : b, utilities[0] ?? 0n)
  return utilities.map(utility => expWeight(utility - max))
}

// Requests must be in canonical identity order before seeded remainder ties are resolved.
export function allocateSharedCapacity(requests: { qty: number; price: number }[], packs: number, credit: number, rng: Rng): number[] {
  let room = BigInt(safe(packs)), budget = BigInt(MoneyVndSchema.parse(credit))
  const remaining = requests.map(request => BigInt(safe(request.qty)))
  const prices = requests.map(request => BigInt(MoneyVndSchema.parse(request.price)))
  const result = requests.map(() => 0)
  const rotation = requests.length ? rng.nextInt(requests.length) : 0
  while (room > 0n) {
    const active = remaining.map((qty, i) => i).filter(i => remaining[i] > 0n && prices[i] <= budget)
    if (!active.length) break
    const totalQty = active.reduce((total, i) => total + remaining[i], 0n)
    const totalValue = active.reduce((total, i) => total + remaining[i] * prices[i], 0n)
    let numerator = room < totalQty ? room : totalQty, denominator = totalQty
    if (totalValue > 0n && budget * denominator < numerator * totalValue) { numerator = budget; denominator = totalValue }
    const fractions = new Map<number, bigint>()
    for (const i of active) {
      const scaled = remaining[i] * numerator
      const qty = scaled / denominator
      fractions.set(i, scaled % denominator)
      result[i] += Number(qty); remaining[i] -= qty; room -= qty; budget -= qty * prices[i]
    }
    active.sort((a, b) => {
      const left = fractions.get(a)!, right = fractions.get(b)!
      return left === right ? (a - rotation + requests.length) % requests.length - (b - rotation + requests.length) % requests.length
        : left > right ? -1 : 1
    })
    for (const i of active) if (room > 0n && remaining[i] > 0n && prices[i] <= budget) {
      result[i]++; remaining[i]--; room--; budget -= prices[i]
    }
    // Re-apportion residual room/credit after an indivisible expensive pack no longer fits.
  }
  return result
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
