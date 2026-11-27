import { useCallback, useEffect, useRef, useState } from 'react'
import type { OwnerMatchState } from '@tc/contracts'
import { getStateWithServerTime } from './client.ts'

export function useMatch(matchId: string) {
  const [state, setState] = useState<OwnerMatchState | null>(null)
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [serverOffset, setServerOffset] = useState(0)
  const refreshedDeadline = useRef<number | null>(null)

  const refresh = useCallback(async () => {
    try {
      const response = await getStateWithServerTime(matchId)
      setState(response.data.state)
      if (response.serverTime !== null) setServerOffset(response.serverTime - Date.now())
      setError(null)
      return response.data.state
    } catch (cause) {
      setError(cause)
      throw cause
    }
  }, [matchId])

  useEffect(() => {
    void refresh().catch(() => {})
  }, [refresh])

  useEffect(() => {
    if (state?.phase !== 'LOCKED' && state?.phase !== 'RESOLVING') return
    const timer = globalThis.setInterval(() => { void refresh().catch(() => {}) }, 2_000)
    return () => globalThis.clearInterval(timer)
  }, [refresh, state?.phase])

  useEffect(() => {
    const update = () => {
      if (state?.phase !== 'PREPARE' || state.phaseDeadline === null) { setSecondsLeft(null); return }
      const seconds = Math.max(0, Math.ceil((state.phaseDeadline - (Date.now() + serverOffset)) / 1000))
      setSecondsLeft(seconds)
      if (seconds === 0 && refreshedDeadline.current !== state.phaseDeadline) {
        refreshedDeadline.current = state.phaseDeadline
        void refresh().catch(() => {})
      }
    }
    update()
    const timer = globalThis.setInterval(update, 250)
    return () => globalThis.clearInterval(timer)
  }, [refresh, serverOffset, state])

  return { state, secondsLeft, error, refresh }
}
