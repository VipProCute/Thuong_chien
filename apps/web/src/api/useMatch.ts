import { useCallback, useEffect, useRef, useState } from 'react'
import type { OwnerMatchState } from '@tc/contracts'
import { getStateWithServerTime } from './client.ts'

export function useMatch(matchId: string) {
  const [state, setState] = useState<OwnerMatchState | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [serverOffset, setServerOffset] = useState(0)
  const [errorCount, setErrorCount] = useState(0)
  const refreshedDeadline = useRef<number | null>(null)
  const delay = useRef(2_000)
  const mounted = useRef(false)
  const requests = useRef({ matchId, next: 0, applied: 0, version: -1, generation: 0 })
  if (requests.current.matchId !== matchId) requests.current = { matchId, next: 0, applied: 0, version: -1, generation: requests.current.generation + 1 }

  const refresh = useCallback(async () => {
    const tracker = requests.current
    const generation = tracker.generation
    const sequence = ++tracker.next
    try {
      const response = await getStateWithServerTime(matchId)
      if (mounted.current && requests.current === tracker && tracker.generation === generation && sequence >= tracker.applied && response.data.state.version >= tracker.version) {
        tracker.applied = sequence
        tracker.version = response.data.state.version
        setState(response.data.state)
        if (response.serverTime !== null) setServerOffset(response.serverTime - Date.now())
        setError(null)
        setErrorCount(0)
        delay.current = 2_000
      }
      return response.data.state
    } catch (cause) {
      if (mounted.current && requests.current === tracker && tracker.generation === generation && sequence >= tracker.applied) {
        tracker.applied = sequence
        setError(cause)
        setErrorCount(count => count + 1)
        delay.current = Math.min(delay.current * 2, 16_000)
      }
      throw cause
    }
  }, [matchId])

  useEffect(() => {
    mounted.current = true
    void refresh().catch(() => {})
    return () => { mounted.current = false; requests.current.generation++ }
  }, [refresh])

  const resolving = state?.phase === 'LOCKED' || state?.phase === 'RESOLVING'
  // PvP polls in every live phase: the poll is the heartbeat, and a seat silent for 10 s is handed to its NPC.
  const pvpPolling = Boolean(state?.room && state.phase !== 'FINISHED')
  const pvePolling = !state?.room && resolving
  useEffect(() => {
    let active = true
    let generation = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const schedule = () => {
      if (pvpPolling || pvePolling) timer = globalThis.setTimeout(poll, pvePolling ? 2_000 : delay.current)
    }
    const poll = async () => {
      const current = generation
      try { await refresh() } catch { /* The next poll retries with backoff. */ }
      if (active && current === generation) schedule()
    }
    const resume = () => {
      generation++
      globalThis.clearTimeout(timer)
      delay.current = 2_000
      void refresh().catch(() => {})
      schedule()
    }
    const visible = () => { if (document.visibilityState === 'visible') resume() }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visible)
    if (typeof window !== 'undefined') window.addEventListener('focus', resume)
    schedule()
    return () => {
      active = false
      globalThis.clearTimeout(timer)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visible)
      if (typeof window !== 'undefined') window.removeEventListener('focus', resume)
    }
  }, [refresh, pvpPolling, pvePolling])

  useEffect(() => {
    const deadline = state?.phase === 'PREPARE' ? state.phaseDeadline : state?.phase === 'REPORT' ? state.room?.reportDeadline ?? null : null
    const update = () => {
      if (deadline === null) { setSecondsLeft(null); return }
      const seconds = Math.max(0, Math.ceil((deadline - (Date.now() + serverOffset)) / 1000))
      setSecondsLeft(seconds)
      if (seconds === 0 && refreshedDeadline.current !== deadline) {
        refreshedDeadline.current = deadline
        void refresh().catch(() => {})
      }
    }
    update()
    const timer = globalThis.setInterval(update, 250)
    return () => globalThis.clearInterval(timer)
  }, [refresh, serverOffset, state])

  return { state, secondsLeft, error, errorCount, refresh }
}
