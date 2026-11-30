export function createLimiter({ windowMs, max, maxKeys }: { windowMs: number; max: number; maxKeys: number }) {
  const keys = new Map<string, { start: number; count: number }>()
  const limited = (key: string, now: number) => {
    const entry = keys.get(key)
    return !!entry && now - entry.start < windowMs && entry.count >= max
  }
  return {
    limited,
    get size() { return keys.size },
    hit(key: string, now: number) {
      let entry = keys.get(key)
      if (entry && now - entry.start >= windowMs) { keys.delete(key); entry = undefined }
      if (!entry) {
        if (keys.size >= maxKeys) {
          for (const [oldKey, old] of keys) if (now - old.start >= windowMs) keys.delete(oldKey)
          if (keys.size >= maxKeys) keys.delete(keys.keys().next().value!)
        }
        entry = { start: now, count: 0 }
        keys.set(key, entry)
      }
      if (entry.count >= max) return false
      entry.count++
      return true
    },
  }
}
