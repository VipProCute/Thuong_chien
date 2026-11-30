// The web test environment has no DOM; keep hook state and effect cleanup across explicit renders.
let values: unknown[] = []
let cursor = 0
let effects: Array<() => void> = []
const cleanups = new Map<number, () => void>()
const same = (a: readonly unknown[] | undefined, b: readonly unknown[]) => a?.length === b.length && a.every((value, index) => Object.is(value, b[index]))

export const hooks = {
  useState<T>(initial: T | (() => T)): [T, (value: T | ((old: T) => T)) => void] {
    const index = cursor++
    if (!(index in values)) values[index] = typeof initial === 'function' ? (initial as () => T)() : initial
    return [values[index] as T, value => { values[index] = typeof value === 'function' ? (value as (old: T) => T)(values[index] as T) : value }]
  },
  useRef<T>(current: T) {
    const index = cursor++
    if (!(index in values)) values[index] = { current }
    return values[index] as { current: T }
  },
  useCallback<T>(callback: T, deps: readonly unknown[]) {
    const index = cursor++
    const previous = values[index] as { deps: readonly unknown[]; callback: T } | undefined
    if (!previous || !same(previous.deps, deps)) values[index] = { deps, callback }
    return (values[index] as { callback: T }).callback
  },
  useEffect(effect: () => void | (() => void), deps?: readonly unknown[]) {
    const index = cursor++
    if (deps && same(values[index] as readonly unknown[] | undefined, deps)) return
    values[index] = deps
    effects.push(() => {
      cleanups.get(index)?.()
      cleanups.delete(index)
      const cleanup = effect()
      if (cleanup) cleanups.set(index, cleanup)
    })
  },
}

export function renderHooks<T>(render: () => T): T {
  cursor = 0
  const result = render()
  const pending = effects
  effects = []
  pending.forEach(effect => effect())
  return result
}

export function unmountHooks() {
  cleanups.forEach(cleanup => cleanup())
  cleanups.clear()
}

export function resetHooks() {
  unmountHooks()
  values = []
  cursor = 0
  effects = []
}
