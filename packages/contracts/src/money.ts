import { z } from 'zod'

export const MoneyVndSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
export const SignedMoneyVndSchema = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER)
export const QtySchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
export const BpsSchema = z.number().int().min(0).max(10_000)
export type MoneyVnd = z.infer<typeof MoneyVndSchema>
export type Qty = z.infer<typeof QtySchema>
// Built once: building it per call was ~40 % of a 52-week logit-v3 match (profile, 2026-12-01).
const PositiveQtySchema = QtySchema.positive()

// Floor to whole đồng; lot cost/allocation remainders stay in state wherever conservation requires them.
export function mulDivFloor(a: number, b: number, c: number): number {
  const left = QtySchema.parse(a)
  const right = QtySchema.parse(b)
  const divisor = PositiveQtySchema.parse(c)
  const result = BigInt(left) * BigInt(right) / BigInt(divisor)
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('mulDivFloor overflow')
  return Number(result)
}
