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

  const refresh = useCallback(async () => {
    try {
      const response = await getStateWithServerTime(matchId)
      if (mounted.current) {
        setState(response.data.state)
        if (response.serverTime !== null) setServerOffset(response.serverTime - Date.now())
        setError(null)
        setErrorCount(0)
        delay.current = 2_000
      }
      return response.data.state
    } catch (cause) {
      if (mounted.current) {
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
    return () => { mounted.current = false }
  }, [refresh])

  const resolving = state?.phase === 'LOCKED' || state?.phase === 'RESOLVING'
  // PvP polls in every live phase: the poll is the heartbeat, and a seat silent for 10 s is handed to its NPC.
  const pvpPolling = Boolean(state?.room && state.phase !== 'FINISHED')
  const pvePolling = !state?.room && resolving
  useEffect(() => {
    if (pvePolling) {
      const timer = globalThis.setInterval(() => { void refresh().catch(() => {}) }, 2_000)
      return () => globalThis.clearInterval(timer)
    }
    if (!pvpPolling) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try { await refresh() } catch { /* The next poll retries with backoff. */ }
      if (active) timer = globalThis.setTimeout(poll, delay.current)
    }
    timer = globalThis.setTimeout(poll, delay.current)
    return () => { active = false; globalThis.clearTimeout(timer) }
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
