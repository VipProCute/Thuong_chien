import { afterEach, describe, expect, it, onTestFailed } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { GetStateResponseSchema, RoomResponseSchema } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-rooms-')); dirs.push(dir)
  const dbPath = join(dir, 'rooms.sqlite')
  let now = 1_800_000_000_000
  const app = buildServer({ engine, loadContent, dbPath, now: () => now })
  return { app, dbPath, advance: (ms: number) => { now += ms } }
}
const cookieOf = (header: string | string[] | undefined) => {
  expect(header).toBeDefined()
  return (Array.isArray(header) ? header[0]! : header!).split(';')[0]!
}
async function create(h: ReturnType<typeof harness>) {
  const response = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Host' } })
  expect(response.statusCode).toBe(200)
  const { room } = RoomResponseSchema.parse(response.json())
  expect(room.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/)
  return { room, cookie: cookieOf(response.headers['set-cookie']), inviteCode: room.inviteCode! }
}
async function joinRoom(h: ReturnType<typeof harness>, inviteCode: string, displayName: string, cookie?: string) {
  return h.app.inject({ method: 'POST', url: '/api/rooms/join', headers: cookie ? { cookie } : {}, payload: { inviteCode, displayName } })
}

describe('PvP rooms', () => {
  it.each([undefined, 12, 26, 52, 'legacy'] as const)('preserves lobby duration %s through restart and setup', async weeks => {
    onTestFailed(({ task }) => { console.error(`ERROR ${task.name} week=0`) })
    const h = harness()
    let reopened: ReturnType<typeof buildServer> | undefined
    try {
      const created = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Host', ...(typeof weeks === 'number' ? { weeks } : {}) } })
      expect(created.statusCode).toBe(200)
      const room = RoomResponseSchema.parse(created.json()).room, cookie = cookieOf(created.headers['set-cookie'])
      expect(room.weeks).toBe(typeof weeks === 'number' ? weeks : 52)
      await h.app.close()
      if (weeks === 'legacy') {
        const db = new DatabaseSync(h.dbPath)
        try { db.exec('ALTER TABLE rooms DROP COLUMN weeks') } finally { db.close() }
      }
      reopened = buildServer({ engine, loadContent, dbPath: h.dbPath, now: () => 1_800_000_000_000 })
      const view = await reopened.inject({ method: 'GET', url: `/api/rooms/${room.matchId}`, headers: { cookie } })
      expect(view.statusCode).toBe(200)
      expect(view.json().room.weeks).toBe(weeks === 'legacy' ? undefined : room.weeks)
      const started = await reopened.inject({ method: 'POST', url: `/api/rooms/${room.matchId}/start`, headers: { cookie } })
      expect(started.statusCode).toBe(200)
      const expectedWeeks = weeks === 'legacy' ? 12 : room.weeks
      expect(started.json().room.weeks).toBe(expectedWeeks)
      const state = await reopened.inject({ method: 'GET', url: `/api/matches/${room.matchId}/state`, headers: { cookie } })
      expect(state.json().state).toMatchObject({ weeks: expectedWeeks, room: { weeks: expectedWeeks } })
      const db = new DatabaseSync(h.dbPath)
      try {
        const row = db.prepare('SELECT config_json FROM matches WHERE id=?').get(room.matchId) as { config_json: string }
        expect(JSON.parse(row.config_json)).toMatchObject({ weeks: expectedWeeks, stateRules: 'v2' })
      } finally { db.close() }
    } finally { if (reopened) await reopened.close(); else await h.app.close() }
  })
  it('shows each member their own seat and only the host the invite', async () => {
    const h = harness(); try {
      const host = await create(h)
      const joined = await joinRoom(h, host.inviteCode, 'Guest')
      expect(joined.statusCode).toBe(200)
      const guestCookie = cookieOf(joined.headers['set-cookie'])
      const guestJoin = RoomResponseSchema.parse(joined.json()).room
      expect(guestJoin).not.toHaveProperty('inviteCode')
      for (const [cookie, name, isHost] of [[host.cookie, 'Host', true], [guestCookie, 'Guest', false]] as const) {
        const response = await h.app.inject({ method: 'GET', url: `/api/rooms/${host.room.matchId}`, headers: { cookie } })
        expect(response.statusCode).toBe(200)
        const { room } = RoomResponseSchema.parse(response.json())
        expect(room).toMatchObject({ matchId: host.room.matchId, status: 'LOBBY', isHost })
        expect(room.seats).toHaveLength(2)
        expect(room.seats.find(seat => seat.you)?.name).toBe(name)
        expect(room.seats.every(seat => seat.ready === false && seat.connected)).toBe(true)
        if (isHost) expect(room.inviteCode).toBe(host.inviteCode)
        else expect(room).not.toHaveProperty('inviteCode')
      }
      const outsider = await h.app.inject({ method: 'GET', url: `/api/rooms/${host.room.matchId}`, headers: { cookie: 'owner=outsider' } })
      expect(outsider.statusCode).toBe(404)
      const denied = await h.app.inject({ method: 'POST', url: `/api/rooms/${host.room.matchId}/start`, headers: { cookie: guestCookie } })
      expect(denied.statusCode).toBe(403); expect(denied.json().error.code).toBe('NOT_HOST')
    } finally { await h.app.close() }
  })

  it('rejoins idempotently and rejects a ninth owner', async () => {
    const h = harness(); try {
      const host = await create(h)
      const joined = await joinRoom(h, host.inviteCode, 'Guest')
      expect(joined.statusCode).toBe(200)
      const guestCookie = cookieOf(joined.headers['set-cookie'])
      const again = await joinRoom(h, host.inviteCode, 'Different name', guestCookie)
      expect(again.statusCode).toBe(200)
      expect(RoomResponseSchema.parse(again.json()).room.seats).toEqual(RoomResponseSchema.parse(joined.json()).room.seats)
      for (let i = 3; i <= 8; i++) expect((await joinRoom(h, host.inviteCode, `Guest ${i}`)).statusCode).toBe(200)
      const full = await joinRoom(h, host.inviteCode, 'Ninth')
      expect(full.statusCode).toBe(409); expect(full.json().error.code).toBe('ROOM_FULL')
      const retry = await joinRoom(h, host.inviteCode, 'Guest', guestCookie)
      expect(retry.statusCode).toBe(200)
      expect(RoomResponseSchema.parse(retry.json()).room.seats).toHaveLength(8)
    } finally { await h.app.close() }
  })

  it('limits failed invite guesses per owner and resets after a minute', async () => {
    const h = harness(); try {
      const host = await create(h)
      const badCode = host.inviteCode === 'AAAAAAAA' ? 'BBBBBBBB' : 'AAAAAAAA'
      for (let i = 0; i < 10; i++) {
        const response = await joinRoom(h, badCode, 'Guesser', `owner=${'a'.repeat(32)}`)
        expect(response.statusCode).toBe(404); expect(response.json().error.code).toBe('ROOM_NOT_FOUND')
      }
      const limited = await joinRoom(h, badCode, 'Guesser', `owner=${'a'.repeat(32)}`)
      expect(limited.statusCode).toBe(429); expect(limited.json().error.code).toBe('JOIN_LIMIT')
      const other = await joinRoom(h, badCode, 'Other', 'owner=other')
      expect(other.statusCode).toBe(404)
      h.advance(60_000)
      const reset = await joinRoom(h, badCode, 'Guesser', `owner=${'a'.repeat(32)}`)
      expect(reset.statusCode).toBe(404); expect(reset.json().error.code).toBe('ROOM_NOT_FOUND')
    } finally { await h.app.close() }
  })

  it('starts eight companies and projects each member independently', async () => {
    const h = harness(); try {
      const host = await create(h)
      const joined = await joinRoom(h, host.inviteCode, 'Guest')
      expect(joined.statusCode).toBe(200)
      const guestCookie = cookieOf(joined.headers['set-cookie'])
      const url = `/api/rooms/${host.room.matchId}/start`
      const started = await h.app.inject({ method: 'POST', url, headers: { cookie: host.cookie } })
      expect(started.statusCode).toBe(200)
      expect(RoomResponseSchema.parse(started.json()).room.status).toBe('SETUP')
      const repeated = await h.app.inject({ method: 'POST', url, headers: { cookie: host.cookie } })
      expect(repeated.statusCode).toBe(200); expect(repeated.json()).toEqual(started.json())
      const closed = await joinRoom(h, host.inviteCode, 'Late')
      expect(closed.statusCode).toBe(409); expect(closed.json().error.code).toBe('ROOM_CLOSED')
      const db = new DatabaseSync(h.dbPath)
      try {
        const row = db.prepare('SELECT config_json, state_json FROM matches WHERE id=?').get(host.room.matchId) as { config_json: string; state_json: string }
        const config = JSON.parse(row.config_json), state = JSON.parse(row.state_json)
        expect(config.mode).toBe('PVP')
        expect(state.companies).toHaveLength(8)
        expect(state.companies.filter((company: { profile: string }) => company.profile === 'PLAYER')).toHaveLength(2)
        expect(state.companies.map((company: { profile: string }) => company.profile)).toEqual(['PLAYER', 'PLAYER', 'COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'])
      } finally { db.close() }
      const states = []
      for (const cookie of [host.cookie, guestCookie]) {
        const response = await h.app.inject({ method: 'GET', url: `/api/matches/${host.room.matchId}/state`, headers: { cookie } })
        expect(response.statusCode).toBe(200)
        const { state } = GetStateResponseSchema.parse(response.json())
        expect(state.competitors).toHaveLength(7)
        states.push(state)
      }
      expect(states[0]!.company).toMatchObject({ id: 'player_1', name: 'Host' })
      expect(states[1]!.company).toMatchObject({ id: 'player_2', name: 'Guest' })
      expect(states[0]!.company.id).not.toBe(states[1]!.company.id)
      const outsider = await h.app.inject({ method: 'GET', url: `/api/matches/${host.room.matchId}/state`, headers: { cookie: 'owner=outsider' } })
      expect(outsider.statusCode).toBe(404)
    } finally { await h.app.close() }
  })

  it('counts unstarted rooms and started matches toward the same owner cap', async () => {
    const h = harness(); try {
      const host = await create(h)
      const started = await h.app.inject({ method: 'POST', url: `/api/rooms/${host.room.matchId}/start`, headers: { cookie: host.cookie } })
      expect(started.statusCode).toBe(200)
      for (let i = 0; i < 19; i++) {
        const response = await h.app.inject({ method: 'POST', url: '/api/rooms', headers: { cookie: host.cookie }, payload: { contentVersion: 'an-phu-m1', displayName: 'Host' } })
        expect(response.statusCode).toBe(200)
      }
      for (const [url, payload] of [
        ['/api/rooms', { contentVersion: 'an-phu-m1', displayName: 'Host' }],
        ['/api/matches', { contentVersion: 'an-phu-m1' }],
      ] as const) {
        const response = await h.app.inject({ method: 'POST', url, headers: { cookie: host.cookie }, payload })
        expect(response.statusCode).toBe(429); expect(response.json().error.code).toBe('MATCH_LIMIT')
      }
    } finally { await h.app.close() }
  })

  it('expires a connection at ten seconds and renews the polling member', async () => {
    const h = harness(); try {
      const host = await create(h)
      const joined = await joinRoom(h, host.inviteCode, 'Guest')
      expect(joined.statusCode).toBe(200)
      const guestCookie = cookieOf(joined.headers['set-cookie'])
      h.advance(9_999)
      const before = await h.app.inject({ method: 'GET', url: `/api/rooms/${host.room.matchId}`, headers: { cookie: host.cookie } })
      expect(RoomResponseSchema.parse(before.json()).room.seats.find(seat => seat.name === 'Guest')?.connected).toBe(true)
      h.advance(1)
      const expired = await h.app.inject({ method: 'GET', url: `/api/rooms/${host.room.matchId}`, headers: { cookie: host.cookie } })
      const seats = RoomResponseSchema.parse(expired.json()).room.seats
      expect(seats.find(seat => seat.name === 'Guest')?.connected).toBe(false)
      expect(seats.find(seat => seat.name === 'Host')?.connected).toBe(true)
      const reconnected = await h.app.inject({ method: 'GET', url: `/api/rooms/${host.room.matchId}`, headers: { cookie: guestCookie } })
      expect(RoomResponseSchema.parse(reconnected.json()).room.seats.find(seat => seat.name === 'Guest')?.connected).toBe(true)
    } finally { await h.app.close() }
  })
})
