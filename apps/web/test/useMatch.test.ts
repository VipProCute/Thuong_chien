import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureInventoryCase } from '@tc/contracts'
import type { OwnerMatchState } from '@tc/contracts'
import { renderHooks, resetHooks, unmountHooks } from './hook-runtime.ts'

vi.mock('react', async () => (await import('./hook-runtime.ts')).hooks)
const mocks = vi.hoisted(() => ({ getState: vi.fn() }))
vi.mock('../src/api/client.ts', () => ({ getStateWithServerTime: mocks.getState }))
import { useMatch } from '../src/api/useMatch.ts'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
const pvp = (): OwnerMatchState => ({
  ...snapshot, phase: 'PREPARE', round: 1, phaseDeadline: Date.now() + 60_000,
  company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0],
  room: { matchId: snapshot.matchId, status: 'ACTIVE', isHost: true, seats: [{ name: 'An', you: true, connected: true, ready: true }] },
})
const response = (state: OwnerMatchState) => ({ data: { state }, serverTime: null })
const render = () => renderHooks(() => useMatch(snapshot.matchId))
const settle = async () => { await vi.advanceTimersByTimeAsync(0) }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_800_000_000_000)
  mocks.getState.mockReset().mockResolvedValue(response(pvp()))
})
afterEach(() => { resetHooks(); vi.useRealTimers() })

describe('useMatch PvP polling', () => {
  it.each(['PREPARE', 'LOCKED', 'RESOLVING', 'REPORT'] as const)('polls %s every two seconds and clears timers on unmount', async phase => {
    const state = pvp()
    state.phase = phase
    if (phase !== 'PREPARE') state.phaseDeadline = null
    if (phase === 'REPORT') state.room!.reportDeadline = Date.now() + 30_000
    mocks.getState.mockResolvedValue(response(state))
    render()
    await settle()
    render()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(mocks.getState).toHaveBeenCalledTimes(2)
    render()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(mocks.getState).toHaveBeenCalledTimes(3)
    unmountHooks()
    await vi.advanceTimersByTimeAsync(32_000)
    expect(mocks.getState).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('polls PREPARE before Ready too: the poll is the PvP heartbeat', async () => {
    const state = pvp()
    state.room!.seats[0].ready = false
    mocks.getState.mockResolvedValue(response(state))
    render()
    await settle()
    render()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(mocks.getState).toHaveBeenCalledTimes(2)
  })

  it('stops polling a FINISHED PvP match', async () => {
    const state = pvp()
    state.phase = 'FINISHED'; state.phaseDeadline = null
    mocks.getState.mockResolvedValue(response(state))
    render()
    await settle()
    render()
    await vi.advanceTimersByTimeAsync(4_000)
    expect(mocks.getState).toHaveBeenCalledOnce()
  })

  it('backs off 2→4→8→16 seconds and recovers to two seconds', async () => {
    render()
    await settle()
    render()
    mocks.getState.mockRejectedValue(new TypeError('offline'))
    for (const delay of [2_000, 4_000, 8_000, 16_000]) await vi.advanceTimersByTimeAsync(delay)
    expect(mocks.getState).toHaveBeenCalledTimes(5)
    expect(render().errorCount).toBe(4)
    mocks.getState.mockResolvedValue(response(pvp()))
    await vi.advanceTimersByTimeAsync(15_999)
    expect(mocks.getState).toHaveBeenCalledTimes(5)
    await vi.advanceTimersByTimeAsync(1)
    expect(mocks.getState).toHaveBeenCalledTimes(6)
    expect(render().errorCount).toBe(0)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(mocks.getState).toHaveBeenCalledTimes(7)
  })

  it('does not restart polling when an in-flight poll completes after unmount', async () => {
    render()
    await settle()
    render()
    let resolve!: (value: ReturnType<typeof response>) => void
    mocks.getState.mockImplementation(() => new Promise(done => { resolve = done }))
    await vi.advanceTimersByTimeAsync(2_000)
    unmountHooks()
    resolve(response(pvp()))
    await settle()
    await vi.advanceTimersByTimeAsync(32_000)
    expect(mocks.getState).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('uses server-clock offset for the report countdown', async () => {
    const state = pvp()
    state.phase = 'REPORT'
    state.phaseDeadline = null
    state.room!.reportDeadline = Date.now() + 30_000
    mocks.getState.mockResolvedValue({ data: { state }, serverTime: Date.now() + 5_000 })
    render()
    await settle()
    render()
    expect(render().secondsLeft).toBe(25)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(render().secondsLeft).toBe(24)
    unmountHooks()
  })

  it.each(['PREPARE', 'REPORT'] as const)('refreshes once when the %s countdown expires', async phase => {
    const state = pvp()
    state.phase = phase
    state.room!.seats[0].ready = false
    state.phaseDeadline = phase === 'PREPARE' ? Date.now() + 1_000 : null
    if (phase === 'REPORT') state.room!.reportDeadline = Date.now() + 1_000
    mocks.getState.mockResolvedValue(response(state))
    render()
    await settle()
    render()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(render().secondsLeft).toBe(0)
    expect(mocks.getState).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(500)
    expect(mocks.getState).toHaveBeenCalledTimes(2)
  })

  it('keeps polling the next PREPARE before Ready, with the preparation timer visible', async () => {
    render()
    await settle()
    render()
    const state = pvp()
    state.round = 2
    state.room!.seats[0].ready = false
    mocks.getState.mockResolvedValue(response(state))
    await vi.advanceTimersByTimeAsync(2_000)
    render()
    expect(render().secondsLeft).toBe(58)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(mocks.getState).toHaveBeenCalledTimes(3)
  })

  it.each(['PREPARE', 'REPORT', 'LOCKED', 'RESOLVING'] as const)('keeps legacy PvE %s polling unchanged', async phase => {
    const { room: _room, ...state } = pvp()
    state.phase = phase
    if (phase !== 'PREPARE') state.phaseDeadline = null
    mocks.getState.mockResolvedValue(response(state))
    render()
    await settle()
    render()
    await vi.advanceTimersByTimeAsync(2_000)
    expect(mocks.getState).toHaveBeenCalledTimes(phase === 'LOCKED' || phase === 'RESOLVING' ? 2 : 1)
  })
})
