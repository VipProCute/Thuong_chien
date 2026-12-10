import { expect, it, vi } from 'vitest'
import { z } from 'zod'
import { cachedSchema, freezeSnapshot, isImmutableSnapshot } from '../src/immutable-validation.ts'

it('ERROR immutable cache parses each exact snapshot once and isolates its result', () => {
  const schema = z.strictObject({ rows: z.array(z.strictObject({ amount: z.number().int().nonnegative() })) })
  const cached = cachedSchema(schema)
  const parse = vi.spyOn(schema, 'safeParse')
  const original = { rows: [{ amount: 1 }] }
  const snapshot = freezeSnapshot(structuredClone(original))
  const first = cached.parse(snapshot)
  expect(cached.parse(snapshot)).toBe(first)
  expect(first).toEqual(original)
  expect(parse).toHaveBeenCalledTimes(1)
  expect(first).not.toBe(snapshot)
  expect(isImmutableSnapshot(first.rows[0])).toBe(true)
  expect(() => { first.rows[0].amount = -1 }).toThrow(TypeError)
  original.rows[0].amount = 2
  expect(first.rows[0].amount).toBe(1)
  cached.parse(freezeSnapshot(structuredClone(original)))
  expect(parse).toHaveBeenCalledTimes(2)
})

it('ERROR mutable and shallow-frozen external objects are revalidated after nested mutation', () => {
  const schema = z.strictObject({ row: z.strictObject({ amount: z.number().int().nonnegative() }) })
  const cached = cachedSchema(schema)
  for (const input of [{ row: { amount: 1 } }, Object.freeze({ row: { amount: 1 } })]) {
    expect(isImmutableSnapshot(input)).toBe(false)
    expect(cached.parse(input)).toEqual(input)
    input.row.amount = -1
    expect(cached.safeParse(input)).toEqual(schema.safeParse(input))
  }
})

it('ERROR cached validation preserves defaults, transformations and original issue paths', () => {
  const schema = z.strictObject({ amount: z.number().int().default(1).transform(value => value + 1) })
  const cached = cachedSchema(schema)
  const snapshot = freezeSnapshot({})
  expect(cached.parse(snapshot)).toEqual({ amount: 2 })
  expect(cached.parse(snapshot)).toEqual({ amount: 2 })
  expect(cached.parse(cached.parse(snapshot))).toEqual({ amount: 3 })
  const invalid = freezeSnapshot({ amount: 'bad', extra: true })
  expect(cached.safeParse(invalid)).toEqual(schema.safeParse(invalid))
  expect(cached.safeParse(invalid)).toEqual(schema.safeParse(invalid))
})

it('ERROR deep snapshot registration walks children even under an already frozen root', () => {
  const value = Object.freeze({ row: { amount: 1 } })
  freezeSnapshot(value)
  expect(isImmutableSnapshot(value.row)).toBe(true)
  expect(() => { value.row.amount = 2 }).toThrow(TypeError)
})
