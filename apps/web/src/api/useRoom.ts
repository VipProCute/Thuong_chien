import { useCallback, useEffect, useRef, useState } from 'react'
import type { RoomView } from '@tc/contracts'
import { getRoom } from './client.ts'

const POLL_MS = 2_000
const MAX_POLL_MS = 16_000

export function useRoom(roomId: string) {
  const [room, setRoom] = useState<RoomView | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const delay = useRef(POLL_MS)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const response = await getRoom(roomId)
      setRoom(response.room)
      setError(null)
      delay.current = POLL_MS
      return response.room
    } catch (cause) {
      setError(cause)
      delay.current = Math.min(delay.current * 2, MAX_POLL_MS)
      throw cause
    } finally {
      setLoading(false)
    }
  }, [roomId])

  useEffect(() => {
    let mounted = true
    let timer: ReturnType<typeof setTimeout> | undefined
    delay.current = POLL_MS
    setRoom(null)
    setError(null)
    setLoading(true)

    const poll = async () => {
      try {
        const response = await getRoom(roomId)
        if (!mounted) return
        setRoom(response.room)
        setError(null)
        delay.current = POLL_MS
        setLoading(false)
        if (response.room.status === 'LOBBY' || response.room.status === 'SETUP') timer = globalThis.setTimeout(poll, POLL_MS)
      } catch (cause) {
        if (!mounted) return
        setError(cause)
        delay.current = Math.min(delay.current * 2, MAX_POLL_MS)
        setLoading(false)
        timer = globalThis.setTimeout(poll, delay.current)
      }
    }

    void poll()
    return () => {
      mounted = false
      if (timer !== undefined) globalThis.clearTimeout(timer)
    }
  }, [roomId])

  return { room, error, loading, refresh }
}
