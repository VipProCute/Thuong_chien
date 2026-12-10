import { z } from 'zod'

const snapshots = new WeakSet<object>()

/** Only privately owned parsed copies may be frozen; caller-owned state and content stay mutable. */
export function freezeSnapshot<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !snapshots.has(value)) {
    for (const child of Object.values(value)) freezeSnapshot(child)
    Object.freeze(value)
    snapshots.add(value)
  }
  return value
}

export function isImmutableSnapshot(value: unknown): value is object {
  return value !== null && typeof value === 'object' && snapshots.has(value)
}

/** Cache by schema and exact deep-frozen snapshot, never by mutable state identity or JSON fingerprints. */
export function cachedSchema<S extends z.ZodType>(schema: S): z.ZodType<z.output<S>> {
  const parsed = new WeakMap<object, z.output<S>>()
  return z.unknown().transform((value, ctx) => {
    const immutable = isImmutableSnapshot(value)
    if (immutable && parsed.has(value)) return parsed.get(value)!
    const result = schema.safeParse(value)
    if (!result.success) {
      for (const issue of result.error.issues) ctx.addIssue({ ...issue })
      return z.NEVER
    }
    if (immutable) parsed.set(value, freezeSnapshot(result.data))
    return result.data
  })
}
