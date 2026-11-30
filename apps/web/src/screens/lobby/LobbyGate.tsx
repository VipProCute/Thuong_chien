import { useCallback, useEffect, useState } from 'react'
import { ApiError, createRoom, joinRoom, startRoom } from '../../api/client.ts'
import { useRoom } from '../../api/useRoom.ts'
import LobbyScreen, { type LobbyScreenProps } from './LobbyScreen.tsx'

export default function LobbyGate() {
  const [roomId, setRoomId] = useState(() => new URL(location.href).searchParams.get('room') || null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ code: string }>()

  const perform = useCallback(async (operation: () => Promise<string>) => {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      const id = await operation()
      const url = `?room=${encodeURIComponent(id)}`
      history.replaceState(history.state, '', url)
      setRoomId(id)
    } catch (cause) {
      setError({ code: cause instanceof ApiError ? cause.code : 'NETWORK' })
    } finally {
      setBusy(false)
    }
  }, [busy])

  if (!roomId) {
    const onCreate: LobbyScreenProps['onCreate'] = name => {
      void perform(async () => (await createRoom({ contentVersion: 'an-phu-m1', displayName: name })).room.matchId)
    }
    const onJoin: LobbyScreenProps['onJoin'] = (name, code) => {
      void perform(async () => (await joinRoom({ inviteCode: code, displayName: name })).room.matchId)
    }
    const onCopyCode: LobbyScreenProps['onCopyCode'] = () => {}
    return <LobbyScreen busy={busy} error={error} onCreate={onCreate} onJoin={onJoin} onStart={() => {}} onCopyCode={onCopyCode} />
  }

  return <RoomLobby roomId={roomId} busy={busy} error={error} onBusyChange={setBusy} onError={setError} />
}

function RoomLobby({ roomId, busy, error, onBusyChange, onError }: {
  roomId: string
  busy: boolean
  error?: { code: string }
  onBusyChange(value: boolean): void
  onError(value: { code: string } | undefined): void
}) {
  const { room, error: pollError } = useRoom(roomId)
  useEffect(() => {
    if (room?.status === 'SETUP' || room?.status === 'ACTIVE' || room?.status === 'FINISHED') location.assign(`?match=${encodeURIComponent(roomId)}`)
  }, [room?.status, roomId])

  const onStart: LobbyScreenProps['onStart'] = () => {
    if (busy) return
    onBusyChange(true)
    onError(undefined)
    void startRoom(roomId).catch(cause => {
      onError({ code: cause instanceof ApiError ? cause.code : 'NETWORK' })
    }).finally(() => onBusyChange(false))
  }
  const onCopyCode: LobbyScreenProps['onCopyCode'] = () => {
    try {
      const code = room?.inviteCode
      if (code) void navigator.clipboard.writeText(code).catch(() => {})
    } catch {}
  }
  const visibleError = error ?? (pollError instanceof ApiError ? { code: pollError.code } : pollError ? { code: 'NETWORK' } : undefined)
  return <LobbyScreen room={room ?? undefined} busy={busy} error={visibleError} onCreate={() => {}} onJoin={() => {}} onStart={onStart} onCopyCode={onCopyCode} />
}
