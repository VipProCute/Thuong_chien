import { afterEach, describe, expect, it, onTestFailed } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { GetStateResponseSchema, ReadyResponseSchema, RoomResponseSchema } from '@tc/contracts'
import { buildServer } from '../src/app.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const pickA = { regionId: 'industrial', categoryId: 'C07' }
const pickB = { regionId: 'residential', categoryId: 'C01' }
const cookieOf = (header: string | string[] | undefined) => {
  expect(header).toBeDefined()
  return (Array.isArray(header) ? header[0]! : header!).split(';')[0]!
}

function harness(failResolve = false) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-pvp-round-')); dirs.push(dir)
  const dbPath = join(dir, 'test.sqlite')
  let now = 1_800_000_000_000, resolves = 0, seed = 0, week = 0
  onTestFailed(({ task }) => { console.error(`ERROR ${task.name} seed=${seed} week=${week}`) })
  const app = buildServer({
    engine: { ...engine,
      createInitialState: (...args) => { seed = args[0].seed; return engine.createInitialState(...args) },
      startMatch: (...args) => { const state = engine.startMatch(...args); week = state.round; return state },
      resolveWeek: (...args: Parameters<typeof engine.resolveWeek>) => {
        resolves++; week = args[0].round
        if (failResolve) throw new Error('private engine detail')
        return engine.resolveWeek(...args)
      },
    },
    loadContent, dbPath, now: () => now,
  })
  return { app, dbPath, now: () => now, advance: (ms: number) => { now += ms }, resolves: () => resolves }
}
type Harness = ReturnType<typeof harness>

async function room(h: Harness) {
  const created = await h.app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Alice' } })
  expect(created.statusCode).toBe(200)
  const view = RoomResponseSchema.parse(created.json()).room
  const a = cookieOf(created.headers['set-cookie'])
  const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: view.inviteCode, displayName: 'Bob' } })
  expect(joined.statusCode).toBe(200)
  const b = cookieOf(joined.headers['set-cookie'])
  const id = view.matchId
  const started = await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: a } })
  expect(started.statusCode).toBe(200)
  return { id, a, b }
}
async function confirm(h: Harness, id: string, cookie: string, pick: typeof pickA) {
  return h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })
}
async function state(h: Harness, id: string, cookie: string) {
  const response = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
  expect(response.statusCode).toBe(200)
  return GetStateResponseSchema.parse(response.json()).state
}
async function setup(h: Harness) {
  const r = await room(h)
  expect((await confirm(h, r.id, r.a, pickA)).statusCode).toBe(200)
  expect((await confirm(h, r.id, r.b, pickB)).statusCode).toBe(200)
  return r
}
async function draft(h: Harness, id: string, cookie: string, indexBps: number, key: string) {
  const current = await state(h, id, cookie)
  const response = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: {
    round: 1, expectedVersion: current.version, idempotencyKey: key, commands: [{ type: 'SET_PRICE_INDEX', indexBps }],
  } })
  return response
}
async function ready(h: Harness, id: string, cookie: string, key: string) {
  const current = await state(h, id, cookie)
  return h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: current.version, idempotencyKey: key } })
}
function rows(h: Harness, sql: string, id: string) {
  const db = new DatabaseSync(h.dbPath)
  try { return db.prepare(sql).all(id) } finally { db.close() }
}

describe('PvP setup and rounds', () => {
  it.each(['state', 'room'] as const)('R03-01: finalizes SETUP on a %s poll at the blocker lease boundary', async route => {
    const h = harness(); try {
      const { id, a, b } = await room(h)
      await confirm(h, id, a, pickA)
      const poll = () => h.app.inject({ method: 'GET', url: route === 'state' ? `/api/matches/${id}/state` : `/api/rooms/${id}`, headers: { cookie: a } })
      h.advance(9_999)
      expect((await poll()).statusCode).toBe(200)
      expect(rows(h, 'SELECT phase FROM matches WHERE id=?', id)).toEqual([{ phase: 'SETUP' }])
      h.advance(1)
      expect((await poll()).statusCode).toBe(200)
      expect(rows(h, 'SELECT phase FROM matches WHERE id=?', id)).toEqual([{ phase: 'PREPARE' }])
      const started = await state(h, id, b)
      expect(started.company.regionId).not.toBeNull()
      expect(started.room?.yourPick).toBeUndefined()
    } finally { await h.app.close() }
  })

  it('R03-01: serializes reconnect, confirmation and polling without starting twice', async () => {
    const h = harness(); try {
      const { id, a, b } = await room(h)
      await confirm(h, id, a, pickA)
      h.advance(9_999)
      await state(h, id, b)
      h.advance(1)
      expect((await state(h, id, a)).phase).toBe('SETUP')
      const [confirmed, polled] = await Promise.all([confirm(h, id, b, pickB), state(h, id, a)])
      expect(confirmed.statusCode).toBe(200)
      const final = await state(h, id, b)
      expect(final.phase).toBe('PREPARE')
      expect(final.company).toMatchObject(pickB)
      expect(polled.version).toBeLessThanOrEqual(final.version)
      expect((await state(h, id, a)).version).toBe(final.version)
    } finally { await h.app.close() }
  })

  it('R03-08: restores only the caller’s confirmed pick on both SETUP reads', async () => {
    const h = harness(); try {
      const { id, a, b } = await room(h)
      const confirmed = await confirm(h, id, a, pickA)
      expect(confirmed.json().state.room.yourPick).toEqual(pickA)
      for (const cookie of [a, b]) {
        const own = cookie === a ? pickA : undefined
        const current = await state(h, id, cookie)
        const response = await h.app.inject({ method: 'GET', url: `/api/rooms/${id}`, headers: { cookie } })
        expect(response.statusCode).toBe(200)
        const view = RoomResponseSchema.parse(response.json()).room
        expect(current.room?.yourPick).toEqual(own)
        expect(view.yourPick).toEqual(own)
        expect(view.seats.every(seat => Object.keys(seat).sort().join(',') === 'connected,name,ready,you')).toBe(true)
        expect(current.competitors.every(c => c.regionId === null && c.categoryId === null)).toBe(true)
      }
      await confirm(h, id, a, pickB)
      expect((await state(h, id, a)).room?.yourPick).toEqual(pickB)
      await confirm(h, id, b, pickA)
      expect((await state(h, id, a)).room?.yourPick).toBeUndefined()
      expect((await state(h, id, b)).room?.yourPick).toBeUndefined()
    } finally { await h.app.close() }
  })

  it.each(['setup', 'draft', 'draft-retry', 'ready', 'ready-retry', 'ack', 'old-ack', 'report'] as const)('R03-02: renews the lease for %s at exactly 10 seconds without a state poll', async action => {
    const h = harness(); try {
      const { id, a, b } = action === 'setup' ? await room(h) : await setup(h)
      const initial = await state(h, id, a)
      if (['ack', 'old-ack', 'report'].includes(action)) {
        await ready(h, id, a, 'lease-ready-a')
        await ready(h, id, b, 'lease-ready-b')
        if (action === 'old-ack') for (const cookie of [a, b]) {
          expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ack`, headers: { cookie }, payload: { round: 1 } })).statusCode).toBe(200)
        }
      }
      const send = () => action === 'setup' ? confirm(h, id, a, pickA)
        : action === 'draft' || action === 'draft-retry' ? h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie: a }, payload: { round: 1, expectedVersion: initial.version, idempotencyKey: 'lease-draft', commands: [] } })
        : action === 'ready' || action === 'ready-retry' ? h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload: { expectedVersion: initial.version, idempotencyKey: 'lease-ready' } })
        : action === 'report' ? h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie: a } })
        : h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ack`, headers: { cookie: a }, payload: { round: 1 } })
      if (action === 'draft-retry' || action === 'ready-retry') expect((await send()).statusCode).toBe(200)
      h.advance(10_000)
      const response = await send()
      expect(response.statusCode).toBe(200)
      expect(rows(h, "SELECT last_seen_at FROM room_seats WHERE match_id=? AND company_id='player_1'", id)).toEqual([{ last_seen_at: h.now() }])
    } finally { await h.app.close() }
  })

  it('R03-02: keeps a freshly saved draft human-controlled when another seat triggers the barrier', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      const initial = await state(h, id, a)
      h.advance(10_000)
      const saved = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie: a }, payload: { round: 1, expectedVersion: initial.version, idempotencyKey: 'active-draft', commands: [{ type: 'SET_PRICE_INDEX', indexBps: 9600 }] } })
      expect(saved.statusCode).toBe(200)
      const waiting = await ready(h, id, b, 'other-ready')
      expect(waiting.json().state.phase).toBe('PREPARE')
      expect(waiting.json().report).toBeNull()
      expect((await ready(h, id, a, 'active-ready')).statusCode).toBe(200)
      expect((await state(h, id, a)).company.policies.priceIndexBps).toBe(9600)
    } finally { await h.app.close() }
  })

  it('R03-02: late draft and Ready cannot revive offline inputs at the PREPARE deadline', async () => {
    for (const action of ['draft', 'ready'] as const) {
      const h = harness(); try {
        const { id, a, b } = await setup(h)
        expect((await draft(h, id, a, 9600, 'before-deadline')).statusCode).toBe(200)
        const initial = await state(h, id, a)
        h.advance(30_000)
        const response = await h.app.inject({ method: action === 'draft' ? 'PUT' : 'POST', url: `/api/matches/${id}/rounds/1/${action}`, headers: { cookie: a }, payload: action === 'draft'
          ? { round: 1, expectedVersion: initial.version, idempotencyKey: 'late-draft', commands: [{ type: 'SET_PRICE_INDEX', indexBps: 9500 }] }
          : { expectedVersion: initial.version, idempotencyKey: 'late-ready' } })
        expect(response.statusCode).toBe(action === 'draft' ? 409 : 200)
        expect((await state(h, id, a)).company.policies.priceIndexBps).not.toBe(9600)
        expect((await state(h, id, b)).phase).toBe('REPORT')
        expect(h.resolves()).toBe(1)
      } finally { await h.app.close() }
    }
  })

  it('R03-07: backfills an existing seat’s Ready commitment when upgrading storage', async () => {
    const h = harness(); let reopened: ReturnType<typeof buildServer> | undefined
    try {
      const { id, a } = await setup(h)
      const initial = await state(h, id, a)
      const payload = { expectedVersion: initial.version, idempotencyKey: 'legacy-ready' }
      expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload })).statusCode).toBe(200)
      await h.app.close()
      const db = new DatabaseSync(h.dbPath)
      try { db.exec('DROP TABLE ready_requests') } finally { db.close() }
      reopened = buildServer({ engine, loadContent, dbPath: h.dbPath, now: h.now })
      const retry = await reopened.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload })
      expect(retry.statusCode).toBe(200)
      expect(retry.json().report).toBeNull()
      expect(rows(h, 'SELECT * FROM ready_requests WHERE match_id=?', id)).toHaveLength(1)
      const mismatch = await reopened.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload: { ...payload, expectedVersion: initial.version + 1 } })
      expect(mismatch.statusCode).toBe(409)
      expect(mismatch.json().error.code).toBe('IDEMPOTENCY_MISMATCH')
    } finally { if (reopened) await reopened.close(); else await h.app.close() }
  })

  it('R03-07: retains Ready payload checks and private outcomes after advancement, another Ready and restart', async () => {
    const h = harness(); let reopened: ReturnType<typeof buildServer> | undefined
    try {
      const { id, a, b } = await setup(h)
      const initial = await state(h, id, a)
      const payload = { expectedVersion: initial.version, idempotencyKey: 'durable-ready' }
      expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload })).statusCode).toBe(200)
      await ready(h, id, b, 'resolve-ready')
      const original = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie: a } })
      for (const cookie of [a, b]) expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ack`, headers: { cookie }, payload: { round: 1 } })).statusCode).toBe(200)
      const check = async (app = h.app) => {
        const retry = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload })
        expect(retry.statusCode).toBe(200)
        expect(retry.json().report).toEqual(original.json().report)
        expect(retry.json().report.companyId).toBe('player_1')
        const mismatch = await app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload: { ...payload, expectedVersion: payload.expectedVersion + 1 } })
        expect(mismatch.statusCode).toBe(409)
        expect(mismatch.json().error.code).toBe('IDEMPOTENCY_MISMATCH')
      }
      await check()
      const next = await state(h, id, a)
      expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/2/ready`, headers: { cookie: a }, payload: { expectedVersion: next.version, idempotencyKey: 'next-ready' } })).statusCode).toBe(200)
      await check()
      expect(h.resolves()).toBe(1)
      await h.app.close()
      reopened = buildServer({ engine, loadContent, dbPath: h.dbPath, now: h.now })
      await check(reopened)
    } finally { if (reopened) await reopened.close(); else await h.app.close() }
  })

  it('keeps picks private until all connected seats confirm, including changed picks', async () => {
    const h = harness(); try {
      const { id, a, b } = await room(h)
      const first = await confirm(h, id, a, pickB)
      expect(first.statusCode).toBe(200)
      expect(first.json().state.phase).toBe('SETUP')
      expect((await confirm(h, id, a, pickA)).json().state.phase).toBe('SETUP')
      const waiting = await state(h, id, b)
      expect(waiting.phase).toBe('SETUP')
      expect(waiting.competitors.every(c => c.regionId === null && c.categoryId === null)).toBe(true)
      expect(waiting.room?.seats.find(s => s.name === 'Alice')?.ready).toBe(true)
      expect(waiting.room?.seats.find(s => s.name === 'Bob')?.ready).toBe(false)
      const second = await confirm(h, id, b, pickB)
      expect(second.statusCode).toBe(200)
      expect(second.json().state.phase).toBe('PREPARE')
      expect((await state(h, id, a)).company).toMatchObject(pickA)
      const bob = await state(h, id, b)
      expect(bob.company).toMatchObject(pickB)
      expect(bob.room?.status).toBe('ACTIVE')
    } finally { await h.app.close() }
  })

  it('assigns an NPC setup pick to an unconfirmed disconnected seat', async () => {
    const h = harness(); try {
      const { id, a, b } = await room(h)
      h.advance(10_001)
      const response = await confirm(h, id, a, pickA)
      expect(response.statusCode).toBe(200)
      expect(response.json().state.phase).toBe('PREPARE')
      const bob = await state(h, id, b)
      expect(bob.company.regionId).not.toBeNull()
      expect(bob.company.categoryId).not.toBeNull()
      expect(bob.company.profile).toBe('PLAYER')
    } finally { await h.app.close() }
  })

  it('locks separate drafts once and returns only the caller’s report', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      for (const [cookie, price, key] of [[a, 9600, 'draft-a'], [b, 11000, 'draft-b']] as const) {
        const response = await draft(h, id, cookie, price, key)
        expect(response.statusCode).toBe(200)
        expect(response.json().accepted).toContainEqual({ type: 'SET_PRICE_INDEX', indexBps: price })
      }
      const first = await ready(h, id, a, 'ready-a')
      expect(first.statusCode).toBe(200)
      expect(ReadyResponseSchema.parse(first.json()).report).toBeNull()
      const mismatch = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload: { expectedVersion: first.json().state.version + 1, idempotencyKey: 'ready-a' } })
      expect(mismatch.statusCode).toBe(409); expect(mismatch.json().error.code).toBe('IDEMPOTENCY_MISMATCH')
      const frozen = await draft(h, id, a, 9500, 'draft-after-ready')
      expect(frozen.statusCode).toBe(409); expect(frozen.json().error.code).toBe('ALREADY_READY')
      const second = await ready(h, id, b, 'ready-b')
      expect(second.statusCode).toBe(200)
      const bob = ReadyResponseSchema.parse(second.json())
      expect(bob.report?.companyId).toBe('player_2')
      const aliceRetry = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie: a }, payload: { expectedVersion: first.json().state.version, idempotencyKey: 'ready-a' } })
      expect(aliceRetry.statusCode).toBe(200)
      const alice = ReadyResponseSchema.parse(aliceRetry.json())
      expect(alice.report?.companyId).toBe('player_1')
      for (const [cookie, report] of [[a, alice.report], [b, bob.report]] as const) {
        const fetched = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie } })
        expect(fetched.statusCode).toBe(200); expect(fetched.json().report).toEqual(report)
      }
      expect((await state(h, id, a)).company.policies.priceIndexBps).toBe(9600)
      expect((await state(h, id, b)).company.policies.priceIndexBps).toBe(11000)
      expect(h.resolves()).toBe(1)
      expect(rows(h, 'SELECT * FROM round_results WHERE match_id=? AND round=1', id)).toHaveLength(1)
      expect(rows(h, 'SELECT * FROM round_reports WHERE match_id=? AND round=1', id)).toHaveLength(2)
      const denied = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie: b } })
      expect(denied.statusCode).toBe(409); expect(denied.json().error.code).toBe('USE_ACK') // T93b: PvP advances by report acks
    } finally { await h.app.close() }
  })

  it('uses NPC commands instead of an offline unready draft at the deadline', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      expect((await draft(h, id, a, 9600, 'offline-draft')).statusCode).toBe(200)
      h.advance(30_000)
      expect((await state(h, id, b)).phase).toBe('REPORT')
      expect((await state(h, id, a)).company.policies.priceIndexBps).not.toBe(9600)
      expect(h.resolves()).toBe(1)
    } finally { await h.app.close() }
  })

  it('keeps a ready seat’s committed draft when it disconnects before the deadline', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      expect((await draft(h, id, a, 9600, 'committed-draft')).statusCode).toBe(200)
      expect((await ready(h, id, a, 'committed-ready')).json().report).toBeNull()
      h.advance(30_000)
      expect((await state(h, id, b)).phase).toBe('REPORT')
      expect((await state(h, id, a)).company.policies.priceIndexBps).toBe(9600)
      expect(h.resolves()).toBe(1)
    } finally { await h.app.close() }
  })

  it('renews the lease on state polling and rejects a draft at the deadline', async () => {
    const h = harness(); try {
      const { id, a, b } = await setup(h)
      const initial = await state(h, id, a)
      h.advance(9_000)
      await state(h, id, b)
      h.advance(2_000)
      const view = await h.app.inject({ method: 'GET', url: `/api/rooms/${id}`, headers: { cookie: b } })
      expect(view.json().room.seats.find((seat: { name: string }) => seat.name === 'Bob').connected).toBe(true)
      h.advance(19_000)
      const late = await h.app.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie: a }, payload: { round: 1, expectedVersion: initial.version, idempotencyKey: 'late-draft', commands: [{ type: 'SET_PRICE_INDEX', indexBps: 9600 }] } })
      expect(late.statusCode).toBe(409)
      expect(rows(h, 'SELECT * FROM drafts WHERE match_id=?', id)).toHaveLength(0)
      expect(rows(h, 'SELECT * FROM round_results WHERE match_id=?', id)).toHaveLength(1)
    } finally { await h.app.close() }
  })

  it('returns 404 to outsiders on every match route', async () => {
    const h = harness(); try {
      const { id } = await setup(h), cookie = 'owner=outsider'
      const requests = [
        { method: 'GET' as const, url: `/api/matches/${id}/state` },
        { method: 'GET' as const, url: `/api/matches/${id}/content` },
        { method: 'POST' as const, url: `/api/matches/${id}/start`, payload: pickA },
        { method: 'PUT' as const, url: `/api/matches/${id}/rounds/1/draft`, payload: { round: 1, expectedVersion: 0, idempotencyKey: 'outsider-draft', commands: [] } },
        { method: 'POST' as const, url: `/api/matches/${id}/rounds/1/ready`, payload: { expectedVersion: 0, idempotencyKey: 'outsider-ready' } },
        { method: 'POST' as const, url: `/api/matches/${id}/next` },
        { method: 'GET' as const, url: `/api/matches/${id}/rounds/1/report` },
      ]
      for (const request of requests) expect((await h.app.inject({ ...request, headers: { cookie } })).statusCode, request.url).toBe(404)
    } finally { await h.app.close() }
  })

  it('rolls back a failed PvP resolve without retrying with dropped commands', async () => {
    const h = harness(true); try {
      const { id, a, b } = await setup(h)
      expect((await draft(h, id, a, 9600, 'failure-draft')).statusCode).toBe(200)
      expect((await ready(h, id, a, 'failure-a')).json().report).toBeNull()
      const response = await ready(h, id, b, 'failure-b')
      expect(response.statusCode).toBe(500); expect(response.json().error.code).toBe('RESOLVE_FAILED')
      expect(JSON.stringify(response.json())).not.toContain('private engine detail')
      expect(h.resolves()).toBe(1)
      expect(rows(h, 'SELECT * FROM round_results WHERE match_id=?', id)).toHaveLength(0)
      expect(rows(h, 'SELECT * FROM round_reports WHERE match_id=?', id)).toHaveLength(0)
      expect((await state(h, id, b)).phase).toBe('PREPARE')
    } finally { await h.app.close() }
  })
})
