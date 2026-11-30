import { afterEach, describe, expect, it, vi } from 'vitest'

const effects = vi.hoisted(() => ({ cleanups: [] as Array<() => void>, state: [] as unknown[], cursor: 0 }))
vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const index = effects.cursor++
    if (!(index in effects.state)) effects.state[index] = initial
    return [effects.state[index], (value: unknown) => { effects.state[index] = typeof value === 'function' ? (value as (old: unknown) => unknown)(effects.state[index]) : value }]
  },
  useRef: (current: unknown) => ({ current }),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void | (() => void)) => { const cleanup = effect(); if (cleanup) effects.cleanups.push(cleanup) },
}))
import { useRoom } from '../src/api/useRoom.ts'

const payload = (status: 'LOBBY' | 'SETUP' | 'ACTIVE') => ({ room: { matchId: 'match1', status, isHost: true, seats: [{ name: 'Host', ready: false, connected: true, you: true }] } })

afterEach(() => {
  effects.cleanups.splice(0).forEach(cleanup => cleanup())
  effects.state = []
  effects.cursor = 0
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useRoom polling', () => {
  it('polls every two seconds and stops when the room becomes active', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(payload('LOBBY')))).mockResolvedValueOnce(new Response(JSON.stringify(payload('ACTIVE'))))
    vi.stubGlobal('fetch', fetchMock)
    useRoom('match1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await vi.advanceTimersByTimeAsync(2_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(16_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('backs off to 4, 8 and 16 seconds after failures and clears the pending timer', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', fetchMock)
    useRoom('match1')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await vi.advanceTimersByTimeAsync(3_999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(8_000)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(16_000)
    expect(fetchMock).toHaveBeenCalledTimes(4)
    effects.cleanups.forEach(cleanup => cleanup())
    await vi.advanceTimersByTimeAsync(32_000)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })
})
