import { describe, expect, it } from 'vitest'
import { CommandSchema, DraftSchema, MAX_COMMAND_HEADCOUNT, MAX_COMMAND_MONEY_VND, MAX_COMMAND_QTY } from '../src/index.ts'
import type { Command } from '../src/index.ts'

const commands: Command[] = [
  { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 10_000 },
  { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 60 },
  { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 100 },
  { type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 20, targetQty: 100, maxSpendVnd: 1_000_000 },
  { type: 'EXPAND_OUTLETS', regionId: 'industrial', budgetVnd: 1_000_000 },
  { type: 'HIRE', role: 'sales', count: 2 },
  { type: 'LAYOFF', role: 'warehouse', count: 1 },
  { type: 'SET_WAGE', role: 'admin', weeklyVnd: 1_000_000 },
  { type: 'SET_PRICE_INDEX', indexBps: 10_000 },
]

for (const command of commands) {
  describe(command.type, () => {
    it('accepts the M1 payload', () => expect(CommandSchema.parse(command)).toEqual(command))
    it('rejects an unknown discriminant', () => expect(CommandSchema.safeParse({ ...command, type: 'BUY_OFFER' }).success).toBe(false))
    it('rejects economics injected into the payload', () => expect(CommandSchema.safeParse({ ...command, companyId: 'other', cash: 1 }).success).toBe(false))
    for (const [field, value] of Object.entries(command)) {
      if (typeof value !== 'number') continue
      const max = field === 'indexBps' ? 11000 : field === 'count' ? MAX_COMMAND_HEADCOUNT : field.endsWith('Vnd') ? MAX_COMMAND_MONEY_VND : MAX_COMMAND_QTY
      for (const invalid of [-1, 0.5, max + 1, Number.NaN, Number.POSITIVE_INFINITY, '1']) {
        it(`rejects ${field}=${invalid}`, () => expect(CommandSchema.safeParse({ ...command, [field]: invalid }).success).toBe(false))
      }
    }
  })
}

it('accepts inclusive command caps', () => {
  for (const command of commands) {
    const capped = { ...command }
    for (const [field, value] of Object.entries(command)) {
      if (typeof value === 'number') Object.assign(capped, { [field]: field === 'indexBps' ? 11000 : field === 'count' ? MAX_COMMAND_HEADCOUNT : field.endsWith('Vnd') ? MAX_COMMAND_MONEY_VND : MAX_COMMAND_QTY })
    }
    expect(CommandSchema.safeParse(capped).success).toBe(true)
  }
})
it('allows zero policies but not zero PO or headcount operations', () => {
  for (const command of commands) {
    const zero = { ...command }
    for (const [field, value] of Object.entries(command)) if (typeof value === 'number') Object.assign(zero, { [field]: 0 })
    expect(CommandSchema.safeParse(zero).success).toBe(!['PLACE_PO', 'HIRE', 'LAYOFF', 'SET_PRICE_INDEX'].includes(command.type))
  }
})
it('ERROR bounds price indices inclusively', () => {
  for (const indexBps of [9500, 10000, 11000]) {
    expect(CommandSchema.safeParse({ type: 'SET_PRICE_INDEX', indexBps }).success).toBe(true)
  }
  for (const indexBps of [9499, 11001, 9999.5, undefined]) {
    expect(CommandSchema.safeParse({ type: 'SET_PRICE_INDEX', indexBps }).success).toBe(false)
  }
})
it('rejects replenishment targets below the minimum', () => {
  expect(CommandSchema.safeParse({ ...commands[3], minQty: 101, targetQty: 100 }).success).toBe(false)
})
it('rejects missing fields, invalid ids and non-M1 roles', () => {
  expect(CommandSchema.safeParse({ type: 'SET_PRICE', priceVnd: 100 }).success).toBe(false)
  expect(CommandSchema.safeParse({ ...commands[0], skuId: '../secret' }).success).toBe(false)
  expect(CommandSchema.safeParse({ type: 'HIRE', role: 'executive', count: 1 }).success).toBe(false)
})
it('bounds drafts, rounds, versions and idempotency keys', () => {
  const draft = { round: 1, expectedVersion: 0, idempotencyKey: 'draft_01', commands }
  expect(DraftSchema.parse(draft)).toEqual(draft)
  expect(DraftSchema.safeParse({ ...draft, commands: [] }).success).toBe(true)
  expect(DraftSchema.safeParse({ ...draft, commands: Array(50).fill(commands[0]) }).success).toBe(true)
  for (const patch of [
    { commands: Array(51).fill(commands[0]) }, { round: 0 }, { round: 53 }, { round: 1.5 },
    { expectedVersion: -1 }, { expectedVersion: 0.5 }, { expectedVersion: Number.MAX_SAFE_INTEGER + 1 },
    { idempotencyKey: '' }, { idempotencyKey: 'x'.repeat(81) }, { phaseDeadline: 0 },
  ]) expect(DraftSchema.safeParse({ ...draft, ...patch }).success).toBe(false)
})
