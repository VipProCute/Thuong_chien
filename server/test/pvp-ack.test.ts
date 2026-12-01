import { afterEach, describe, expect, it, onTestFailed } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { GetStateResponseSchema, NextWeekResponseSchema, ReadyResponseSchema, RoomResponseSchema } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

function harness() {
  const dir = mkdtempSync(join(tmpdir(), 'tc-pvp-ack-')); dirs.push(dir)
  let now = 1_800_000_000_000, seed = 0, week = 0
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  const app = buildServer({
    engine: { ...engine,
      createInitialState: (...args) => { seed = args[0].seed; return engine.createInitialState(...args) },
      startMatch: (...args) => { const state = engine.startMatch(...args); week = state.round; return state },
      resolveWeek: (...args) => { week = args[0].round; return engine.resolveWeek(...args) },
    },
    loadContent, dbPath: join(dir, 'test.sqlite'), now: () => now,
  })
  return { app, now: () => now, advance: (ms: number) => { now += ms } }
}
type Harness = ReturnType<typeof harness>
const cookieOf = (header: string | string[] | undefined) => {
  expect(header).toBeDefined()
  return (Array.isArray(header) ? header[0]! : header!).split(';')[0]!
}

async function setup(h: Harness) {
  const created = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Alice', weeks: 12 } })
  expect(created.statusCode).toBe(200)
  const room = RoomResponseSchema.parse(created.json()).room, a = cookieOf(created.headers['set-cookie']), id = room.matchId
  const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.inviteCode, displayName: 'Bob' } })
  expect(joined.statusCode).toBe(200)
  const b = cookieOf(joined.headers['set-cookie'])
  expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: a } })).statusCode).toBe(200)
  for (const [cookie, pick] of [[a, { regionId: 'industrial', categoryId: 'C07' }], [b, { regionId: 'residential', categoryId: 'C01' }]] as const) {
    expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })).statusCode).toBe(200)
  }
  return { id, a, b }
}
async function state(h: Harness, id: string, cookie: string) {
  const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
  expect(response.statusCode).toBe(200)
  return GetStateResponseSchema.parse(response.json()).state
}
async function resolve(h: Harness, id: string, a: string, b: string, round: number) {
  for (const [cookie, key] of [[a, 'a'], [b, 'b']] as const) {
    const current = await state(h, id, cookie)
    expect(current).toMatchObject({ phase: 'PREPARE', round })
    const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ready`, headers: { cookie }, payload: { expectedVersion: current.version, idempotencyKey: `ready-${round}-${key}` } })
    expect(response.statusCode).toBe(200)
    ReadyResponseSchema.parse(response.json())
  }
  return state(h, id, a)
}
async function ack(h: Harness, id: string, cookie: string, round: number, bodyRound = round) {
  return h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${round}/ack`, headers: { cookie }, payload: { round: bodyRound } })
}
function ackState(response: Awaited<ReturnType<typeof ack>>) {
  expect(response.statusCode).toBe(200)
  return NextWeekResponseSchema.parse(response.json()).state
}

describe('PvP report acknowledgements', () => {
  it.each(['state', 'room', 'report'] as const)('R03-04: advances on a %s read when the last unacked seat disconnects', async route => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      const report = await resolve(h, id, a, b, 1)
      h.advance(1_000)
      expect(ackState(await ack(h, id, a, 1)).phase).toBe('REPORT')
      const poll = () => h.app.inject({ method: 'GET', url: route === 'state' ? `/api/matches/${id}/state` : route === 'room' ? `/api/rooms/${id}` : `/api/matches/${id}/rounds/1/report`, headers: { cookie: a } })
      h.advance(8_999)
      expect((await poll()).statusCode).toBe(200)
      expect((await state(h, id, a)).phase).toBe('REPORT')
      h.advance(1)
      const response = await poll()
      expect(response.statusCode).toBe(200)
      if (route === 'report') expect(response.json().report.companyId).toBe('player_1')
      const next = await state(h, id, a)
      expect(next).toMatchObject({ phase: 'PREPARE', round: 2, phaseDeadline: h.now() + 30_000, version: report.version + 1 })
      expect(next.room?.seats.find(seat => seat.name === 'Bob')?.connected).toBe(false)
    } finally { await h.app.close() }
  })

  it('R03-04: renews a reconnecting unacked reader before evaluating the REPORT barrier', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      await resolve(h, id, a, b, 1)
      expect(ackState(await ack(h, id, a, 1)).phase).toBe('REPORT')
      h.advance(10_000)
      const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie: b } })
      expect(response.statusCode).toBe(200)
      expect(response.json().report.companyId).toBe('player_2')
      expect((await state(h, id, a)).phase).toBe('REPORT')
      expect(ackState(await ack(h, id, b, 1))).toMatchObject({ phase: 'PREPARE', round: 2 })
    } finally { await h.app.close() }
  })

  it('R03-04: serializes ACK and state/room polls at the REPORT deadline into one advance', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      const report = await resolve(h, id, a, b, 1)
      h.advance(30_000)
      const [acknowledged, polled, room] = await Promise.all([
        ack(h, id, a, 1), state(h, id, b),
        h.app.inject({ method: 'GET', url: `/api/rooms/${id}`, headers: { cookie: a } }),
      ])
      expect(acknowledged.statusCode).toBe(200)
      expect(room.statusCode).toBe(200)
      expect(polled).toMatchObject({ phase: 'PREPARE', round: 2, version: report.version + 1 })
      expect(await state(h, id, a)).toMatchObject({ phase: 'PREPARE', round: 2, version: report.version + 1 })
    } finally { await h.app.close() }
  })

  it('waits for both connected players and resets readiness for the next week', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      const report = await resolve(h, id, a, b, 1)
      expect(report).toMatchObject({ phase: 'REPORT', round: 1, room: { reportDeadline: h.now() + 30_000 } })
      const bobReport = await state(h, id, b)
      expect(bobReport).toMatchObject({ phase: 'REPORT', room: { reportDeadline: h.now() + 30_000 } })
      const first = ackState(await ack(h, id, a, 1))
      expect(first).toMatchObject({ phase: 'REPORT', round: 1, company: { id: 'player_1' } })
      expect(first.room?.seats.map(s => [s.name, s.ready])).toEqual([['Alice', true], ['Bob', false]])
      const next = ackState(await ack(h, id, b, 1))
      expect(next).toMatchObject({ phase: 'PREPARE', round: 2, phaseDeadline: h.now() + 30_000, version: report.version + 1, company: { id: 'player_2' } })
      expect(next.room?.seats.every(s => !s.ready)).toBe(true)
      expect(next.room?.reportDeadline).toBeUndefined()
      expect((await state(h, id, a)).room?.seats.every(s => !s.ready)).toBe(true)
    } finally { await h.app.close() }
  })

  it('does not wait for a disconnected player', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      await resolve(h, id, a, b, 1)
      h.advance(10_001)
      await state(h, id, a)
      const next = ackState(await ack(h, id, a, 1))
      expect(next).toMatchObject({ phase: 'PREPARE', round: 2 })
      expect(next.room?.seats.find(s => s.name === 'Bob')?.connected).toBe(false)
    } finally { await h.app.close() }
  })

  it('lazily advances at the report deadline without acknowledgements', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      const report = await resolve(h, id, a, b, 1)
      expect(report.room?.reportDeadline).toBe(h.now() + 30_000)
      h.advance(29_999)
      expect(await state(h, id, a)).toMatchObject({ phase: 'REPORT', round: 1 })
      h.advance(1)
      const next = await state(h, id, b)
      expect(next).toMatchObject({ phase: 'PREPARE', round: 2, phaseDeadline: h.now() + 30_000, version: report.version + 1 })
      expect(next.room?.seats.every(s => !s.ready)).toBe(true)
    } finally { await h.app.close() }
  })

  it('treats repeat and old acknowledgements as no-ops and rejects invalid or unauthorized calls', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      await resolve(h, id, a, b, 1)
      expect((await ack(h, id, a, 1, 2)).statusCode).toBe(400)
      expect((await ack(h, id, 'owner=outsider', 1)).statusCode).toBe(404)
      for (const cookie of [a, b]) {
        const response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie } })
        expect(response.statusCode).toBe(409)
        expect(response.json().error.code).toBe('USE_ACK')
      }
      const first = ackState(await ack(h, id, a, 1))
      expect(ackState(await ack(h, id, a, 1))).toEqual(first)
      const next = ackState(await ack(h, id, b, 1))
      expect(next).toMatchObject({ phase: 'PREPARE', round: 2 })
      const old = ackState(await ack(h, id, b, 1))
      expect(old).toEqual(next)
      expect(old.room?.seats.every(s => !s.ready)).toBe(true)
    } finally { await h.app.close() }
  })

  it('leaves the finished match and room finished after week 12 acknowledgements', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      for (let round = 1; round <= 12; round++) {
        const result = await resolve(h, id, a, b, round)
        if (round < 12) {
          expect(result.phase).toBe('REPORT')
          ackState(await ack(h, id, a, round))
          expect(ackState(await ack(h, id, b, round))).toMatchObject({ phase: 'PREPARE', round: round + 1 })
        } else {
          expect(result).toMatchObject({ phase: 'FINISHED', round: 12, room: { status: 'FINISHED' } })
          for (const cookie of [a, b]) {
            const finished = ackState(await ack(h, id, cookie, round))
            expect(finished).toMatchObject({ phase: 'FINISHED', round: 12, room: { status: 'FINISHED' }, version: result.version })
          }
        }
      }
    } finally { await h.app.close() }
  }, 60_000)
})
