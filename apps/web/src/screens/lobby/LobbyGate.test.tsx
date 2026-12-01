import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LobbyScreenProps } from './LobbyScreen.tsx'
import type { RoomView } from '@tc/contracts'

const mocks = vi.hoisted(() => ({
  createRoom: vi.fn(), joinRoom: vi.fn(), startRoom: vi.fn(),
  room: null as RoomView | null,
  screenProps: null as LobbyScreenProps | null,
  assign: vi.fn(),
  state: [] as unknown[],
  stateIndex: 0,
}))

vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)): [T, (value: T | ((current: T) => T)) => void] => {
      const index = mocks.stateIndex++
      if (!(index in mocks.state)) mocks.state[index] = typeof initial === 'function' ? (initial as () => T)() : initial
      return [mocks.state[index] as T, value => {
        const current = mocks.state[index] as T
        mocks.state[index] = typeof value === 'function' ? (value as (current: T) => T)(current) : value
      }]
    },
    useEffect: (effect: () => void | (() => void)) => { effect() },
  }
})
vi.mock('../../api/client.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/client.ts')>()
  return { ...actual, createRoom: mocks.createRoom, joinRoom: mocks.joinRoom, startRoom: mocks.startRoom }
})
vi.mock('../../api/useRoom.ts', () => ({ useRoom: () => ({ room: mocks.room, error: null, loading: false, refresh: vi.fn() }) }))
vi.mock('./LobbyScreen.tsx', () => ({ default: (props: LobbyScreenProps) => {
  mocks.screenProps = props
  return createElement('div', null, 'lobby')
} }))

import LobbyGate from './LobbyGate.tsx'

const room: RoomView = { matchId: 'match-123', status: 'LOBBY', isHost: true, inviteCode: 'ABCD2345', seats: [{ name: 'An', ready: false, connected: true, you: true }] }

function render(url = 'http://localhost/?pvp=1') {
  mocks.stateIndex = 0
  vi.stubGlobal('location', { href: url, assign: mocks.assign })
  vi.stubGlobal('history', { state: null, replaceState: vi.fn((_state, _title, next) => { (location as Location).href = new URL(String(next), location.href).href }) })
  renderToStaticMarkup(createElement(LobbyGate))
  return mocks.screenProps!
}

describe('LobbyGate', () => {
  beforeEach(() => {
    mocks.createRoom.mockReset()
    mocks.joinRoom.mockReset()
    mocks.startRoom.mockReset()
    mocks.room = null
    mocks.screenProps = null
    mocks.state = []
    mocks.stateIndex = 0
    mocks.assign.mockReset()
    vi.unstubAllGlobals()
  })

  it('creates a room and replaces the URL before showing its polled room', async () => {
    mocks.createRoom.mockResolvedValue({ room })
    const props = render()
    props.onCreate('An')
    await vi.waitFor(() => expect(location.href).toBe('http://localhost/?room=match-123'))
    expect(mocks.createRoom).toHaveBeenCalledWith({ contentVersion: 'an-phu-beta', weeks: 52, displayName: 'An' })
    mocks.room = room
    expect(render(location.href).room).toEqual(room)
  })

  it('R07-16 announces clipboard success and explains manual selection on failure', async () => {
    mocks.room = room
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const props = render('http://localhost/?room=match-123')
    props.onCopyCode()
    await vi.waitFor(() => expect(render('http://localhost/?room=match-123').copyStatus).toBe('Đã sao chép mã mời.'))
    writeText.mockRejectedValueOnce(new Error('denied'))
    render('http://localhost/?room=match-123').onCopyCode()
    await vi.waitFor(() => expect(render('http://localhost/?room=match-123').copyStatus).toContain('Hãy chọn mã mời để sao chép thủ công.'))
    expect(writeText).toHaveBeenCalledWith('ABCD2345')
  })

  it('passes API error codes to LobbyScreen', async () => {
    const { ApiError } = await import('../../api/client.ts')
    mocks.joinRoom.mockRejectedValue(new ApiError(409, 'ROOM_FULL', 'full'))
    const props = render()
    props.onJoin('An', 'ABCD2345')
    await vi.waitFor(() => expect(mocks.joinRoom).toHaveBeenCalledOnce())
    await vi.waitFor(() => { render(); expect(mocks.screenProps?.error).toEqual({ code: 'ROOM_FULL' }) })
    expect(mocks.joinRoom).toHaveBeenCalledWith({ inviteCode: 'ABCD2345', displayName: 'An' })
  })

  it.each(['SETUP', 'ACTIVE', 'FINISHED'] as const)('hands off a %s room to the match app', status => {
    mocks.room = { ...room, status }
    render('http://localhost/?room=match-123')
    expect(mocks.assign).toHaveBeenCalledWith('?match=match-123')
  })
})
