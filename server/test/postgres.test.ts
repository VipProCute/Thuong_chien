import { afterEach, beforeEach, describe, expect, it, onTestFailed } from 'vitest'
import { randomBytes } from 'node:crypto'
import { Pool } from 'pg'
import type { FastifyInstance } from 'fastify'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { CreateMatchResponseSchema, GetReportResponseSchema, NextWeekResponseSchema, ReadyResponseSchema, RoomResponseSchema, StartMatchResponseSchema } from '@tc/contracts'
import type { MatchConfig, MatchState, ValidatedCommand } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { postgresDb, postgresSql, sqliteDb, type Db } from '../src/db.ts'
import { stateDigest, verifyRoundIntegrity } from '../src/state-digest.ts'
import { expectBetaStateSaveReload } from './beta-persistence.ts'

it('ERROR PostgreSQL placeholders are numbered per statement, including multiline SQL', () => {
  expect(postgresSql('SELECT 1')).toBe('SELECT 1')
  expect(postgresSql('INSERT INTO items VALUES(?, ?)\nON CONFLICT(id) DO UPDATE SET name=?'))
    .toBe('INSERT INTO items VALUES($1, $2)\nON CONFLICT(id) DO UPDATE SET name=$3')
  expect(postgresSql('SELECT * FROM items WHERE id=?')).toBe('SELECT * FROM items WHERE id=$1')
})

it('ERROR company_id ordering preserves all eight SQLite seats in insertion order', async () => {
  const db = sqliteDb(':memory:')
  const app = buildServer({ engine, loadContent, db, dbPath: ':memory:', now: () => 1_800_000_000_000 })
  try {
    const created = await app.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Host' } })
    expect(created.statusCode).toBe(200)
    const { room } = RoomResponseSchema.parse(created.json())
    for (let i = 2; i <= 8; i++) {
      const joined = await app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.inviteCode, displayName: `Guest ${i}` } })
      expect(joined.statusCode).toBe(200)
      expect(RoomResponseSchema.parse(joined.json()).room.seats.map(seat => seat.name)).toEqual(['Host', ...Array.from({ length: i - 1 }, (_, n) => `Guest ${n + 2}`)])
    }
    expect(await db.all('SELECT company_id FROM room_seats ORDER BY company_id'))
      .toEqual(await db.all('SELECT company_id FROM room_seats ORDER BY rowid'))
  } finally { await app.close() }
})

function gate() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

const cookieOf = (header: string | string[] | undefined) => String(header).split(';')[0]!
const now = 1_800_000_000_000
const pick = { regionId: 'industrial', categoryId: 'C07' }

describe.skipIf(!process.env.TC_TEST_PG_URL)('PostgreSQL Db and API', () => {
  let admin: Pool
  let schema: string
  let connectionString: string
  let db: Db
  let app: FastifyInstance | undefined
  let seed = 0

  beforeEach(async () => {
    app = undefined
    seed = 0
    admin = new Pool({ connectionString: process.env.TC_TEST_PG_URL })
    schema = `tc_test_${randomBytes(8).toString('hex')}`
    await admin.query(`CREATE SCHEMA ${schema}`)
    const url = new URL(process.env.TC_TEST_PG_URL!)
    url.searchParams.set('options', `${url.searchParams.get('options') ?? ''} -c search_path=${schema}`.trim())
    connectionString = url.toString()
    db = postgresDb(connectionString)
  })
  afterEach(async () => {
    try {
      if (app) await app.close()
      else await db?.close()
    } finally {
      try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`) }
      finally { await admin.end() }
    }
  })

  function server() {
    app = buildServer({
      engine: { ...engine, createInitialState: (...args) => {
        seed = args[0].seed
        return engine.createInitialState(...args)
      } },
      loadContent, db, dbPath: ':memory:', now: () => now,
    })
    return app
  }

  async function expectReplayLedger(id: string) {
    const config = JSON.parse((await db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', id))!.config_json) as MatchConfig
    const saved = (await db.get<{ prepare_state_json: string; commands_json: string }>('SELECT prepare_state_json,commands_json FROM round_results WHERE match_id=? AND round=1', id))!
    const replay = engine.resolveWeek(JSON.parse(saved.prepare_state_json) as MatchState, JSON.parse(saved.commands_json) as ValidatedCommand[], config, loadContent('an-phu-m1'))
    const rows = await db.all<{ tx_id: string; entry_json: string }>('SELECT tx_id,entry_json FROM ledger_entries WHERE match_id=? AND round=1', id)
    expect(new Map(rows.map(row => [row.tx_id, row.entry_json]))).toEqual(new Map(replay.ledger.map(entry => [entry.txId, JSON.stringify(entry)])))
    expect(rows).toHaveLength(replay.ledger.length)
  }

  it('ERROR preserves nonempty Beta slices byte-identically across a mid-season PostgreSQL restart', async () => {
    await expectBetaStateSaveReload(server(), db, async () => {
      await app!.close()
      db = postgresDb(connectionString)
      return { api: server(), db }
    })
  })

  it('ERROR creates owner-leading indexes used by PostgreSQL owner lookups', async () => {
    const api = server()
    await api.ready()
    await db.exec(`
      INSERT INTO matches(id,owner_id,config_json,state_json,version,phase,round,deadline,updated_at)
        SELECT 'match-'||n, 'owner-'||n, '{}', '{}', 0, 'SETUP', 0, NULL, 0 FROM generate_series(1,1000) n;
      INSERT INTO rooms(match_id,host_owner_id,invite_hash,host_invite,status,content_version,created_at)
        SELECT 'match-'||n, 'owner-'||n, 'hash-'||n, 'invite-'||n, 'OPEN', 'an-phu-m1', 0 FROM generate_series(1,1000) n;
      INSERT INTO room_seats(match_id,company_id,owner_id,display_name,last_seen_at)
        SELECT 'match-'||n, 'player', 'owner-'||n, 'Player', 0 FROM generate_series(1,1000) n;
      ANALYZE matches; ANALYZE rooms; ANALYZE room_seats;
    `)
    for (const [index, columns, query] of [
      ['matches_owner_idx', '(owner_id)', 'SELECT id FROM matches WHERE owner_id=?'],
      ['room_seats_owner_match_idx', '(owner_id, match_id)', 'SELECT match_id FROM room_seats WHERE owner_id=?'],
      ['rooms_host_owner_match_idx', '(host_owner_id, match_id)', 'SELECT match_id FROM rooms WHERE host_owner_id=?'],
    ] as const) {
      const definition = await db.get<{ indexdef: string }>('SELECT indexdef FROM pg_indexes WHERE schemaname=current_schema() AND indexname=?', index)
      expect(definition?.indexdef).toContain(columns)
      const plan = await db.all<{ 'QUERY PLAN': string }>(`EXPLAIN ${query}`, 'owner-500')
      expect(plan.some(row => row['QUERY PLAN'].includes(index))).toBe(true)
    }
  })

  it('ERROR plays a PvE week with upserts, numeric epochs/counts and a saved report', async () => {
    onTestFailed(() => { console.error(`ERROR postgres-pve seed=${seed} week=1`) })
    const api = server()
    const created = await api.inject({ method: 'POST', url: '/api/matches', payload: { contentVersion: 'an-phu-m1' } })
    expect(created.statusCode).toBe(200)
    const id = CreateMatchResponseSchema.parse(created.json()).state.matchId
    const cookie = cookieOf(created.headers['set-cookie'])
    const started = await api.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })
    expect(started.statusCode).toBe(200)
    let state = StartMatchResponseSchema.parse(started.json()).state
    expect(state.phaseDeadline).toBe(now + 30_000)
    expect(await db.get('SELECT deadline, round FROM matches WHERE id=?', id)).toEqual({ deadline: now + 30_000, round: 1 })
    for (let i = 0; i < 2; i++) {
      const draft = await api.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: {
        round: 1, expectedVersion: state.version, idempotencyKey: `draft-${i}`, commands: [{ type: 'SET_PRICE_INDEX', indexBps: 9600 }],
      } })
      expect(draft.statusCode).toBe(200)
      expect(draft.json().accepted).toHaveLength(1)
      state = { ...state, version: draft.json().version }
    }
    const ready = await api.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: state.version, idempotencyKey: 'ready' } })
    expect(ready.statusCode).toBe(200)
    const resolved = ReadyResponseSchema.parse(ready.json())
    expect(resolved.state.phase).toBe('REPORT')
    expect(resolved.state.company.policies.priceIndexBps).toBe(9600)
    expect(resolved.report?.companyId).toBe('player')
    const report = await api.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie } })
    expect(report.statusCode).toBe(200)
    expect(GetReportResponseSchema.parse(report.json()).report).toEqual(resolved.report)
    expect(await db.get('SELECT COUNT(*) AS count FROM round_results WHERE match_id=?', id)).toEqual({ count: 1 })
    expect((await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM ledger_entries WHERE match_id=?', id))!.count).toBeGreaterThan(0)
    await expectReplayLedger(id)
    const next = await api.inject({ method: 'POST', url: `/api/matches/${id}/next`, headers: { cookie } })
    expect(next.statusCode).toBe(200)
    expect(NextWeekResponseSchema.parse(next.json()).state).toMatchObject({ phase: 'PREPARE', round: 2, phaseDeadline: now + 30_000 })
  }, 30_000)

  it('ERROR plays a two-human PvP week, reopens migrations and acknowledges private reports', async () => {
    onTestFailed(() => { console.error(`ERROR postgres-pvp seed=${seed} week=1`) })
    let api = server()
    const created = await api.inject({ method: 'POST', url: '/api/rooms', payload: { contentVersion: 'an-phu-m1', displayName: 'Host' } })
    expect(created.statusCode).toBe(200)
    const { room } = RoomResponseSchema.parse(created.json()), id = room.matchId
    const a = cookieOf(created.headers['set-cookie'])
    const joined = await api.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: room.inviteCode, displayName: 'Guest' } })
    expect(joined.statusCode).toBe(200)
    const b = cookieOf(joined.headers['set-cookie'])
    expect(RoomResponseSchema.parse(joined.json()).room.seats.map(seat => seat.name)).toEqual(['Host', 'Guest'])
    expect((await api.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: a } })).statusCode).toBe(200)
    let version = 0
    for (const cookie of [a, b]) {
      const started = await api.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })
      expect(started.statusCode).toBe(200)
      version = StartMatchResponseSchema.parse(started.json()).state.version
    }
    for (const [cookie, indexBps] of [[a, 9600], [b, 11000]] as const) {
      for (let i = 0; i < 2; i++) {
        const draft = await api.inject({ method: 'PUT', url: `/api/matches/${id}/rounds/1/draft`, headers: { cookie }, payload: {
          round: 1, expectedVersion: version, idempotencyKey: `draft-${i}`, commands: [{ type: 'SET_PRICE_INDEX', indexBps }],
        } })
        expect(draft.statusCode).toBe(200)
        expect(draft.json().accepted).toHaveLength(1)
      }
    }
    for (const [cookie, companyId] of [[a, 'player_1'], [b, 'player_2']] as const) {
      const ready = await api.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: { expectedVersion: version, idempotencyKey: 'ready' } })
      expect(ready.statusCode).toBe(200)
      const response = ReadyResponseSchema.parse(ready.json())
      if (companyId === 'player_1') expect(response.report).toBeNull()
      else expect(response.report?.companyId).toBe(companyId)
    }
    expect(await db.get('SELECT COUNT(*) AS count FROM round_reports WHERE match_id=?', id)).toEqual({ count: 2 })
    await expectReplayLedger(id)
    for (const [cookie, companyId] of [[a, 'player_1'], [b, 'player_2']] as const) {
      const report = await api.inject({ method: 'GET', url: `/api/matches/${id}/rounds/1/report`, headers: { cookie } })
      expect(report.statusCode).toBe(200)
      expect(GetReportResponseSchema.parse(report.json()).report.companyId).toBe(companyId)
    }
    await db.run('UPDATE rooms SET report_deadline=NULL WHERE match_id=?', id)
    await api.close()
    db = postgresDb(connectionString)
    api = server()
    await api.ready()
    expect(await db.get('SELECT report_deadline FROM rooms WHERE match_id=?', id)).toEqual({ report_deadline: now + 30_000 })
    for (const cookie of [a, b]) {
      const ack = await api.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ack`, headers: { cookie }, payload: { round: 1 } })
      expect(ack.statusCode).toBe(200)
      expect(NextWeekResponseSchema.parse(ack.json()).state.phase).toBe(cookie === a ? 'REPORT' : 'PREPARE')
    }
    expect(await db.get('SELECT round, deadline FROM matches WHERE id=?', id)).toEqual({ round: 2, deadline: now + 30_000 })
  }, 30_000)

  it('round-trips Beta tech and pending drafts across PostgreSQL restarts with identical replay hashes', async () => {
    onTestFailed(() => { console.error(`ERROR postgres-tech-restart seed=${seed} week=1`) })
    let api = server()
    const created = await api.inject({ method: 'POST', url: '/api/matches', payload: {} })
    expect(created.statusCode).toBe(200)
    const id = CreateMatchResponseSchema.parse(created.json()).state.matchId
    const cookie = cookieOf(created.headers['set-cookie'])
    const started = await api.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })
    expect(started.statusCode).toBe(200)
    const draftUrl = `/api/matches/${id}/rounds/1/draft`
    const payload = { round: 1, expectedVersion: started.json().state.version, idempotencyKey: 'pg-tech-draft',
      commands: [{ type: 'REROLL_SHOP' }, { type: 'BUY_DIRECT_ACTIVE', productId: 'misa_dms', equip: true }] }
    const draft = await api.inject({ method: 'PUT', url: draftUrl, headers: { cookie }, payload })
    expect(draft.statusCode).toBe(200)
    expect(draft.json().rejected).toEqual([])
    const preview = await api.inject({ method: 'GET', url: `${draftUrl}/preview`, headers: { cookie } })
    expect(preview.statusCode).toBe(200)
    const row = (await db.get<{ config_json: string; state_json: string }>('SELECT config_json,state_json FROM matches WHERE id=?', id))!
    const config: MatchConfig = JSON.parse(row.config_json), before: MatchState = JSON.parse(row.state_json)
    const content = loadContent('an-phu-beta')
    const replay = engine.resolveWeek({ ...before, phase: 'LOCKED', phaseDeadline: null, version: before.version + 1 },
      engine.roundCommands(before, config, content, draft.json().accepted), config, content)
    await api.close()
    db = postgresDb(connectionString)
    api = server()
    const retried = await api.inject({ method: 'PUT', url: draftUrl, headers: { cookie }, payload })
    expect(retried.json()).toEqual(draft.json())
    const reopenedPreview = await api.inject({ method: 'GET', url: `${draftUrl}/preview`, headers: { cookie } })
    expect(reopenedPreview.json()).toEqual(preview.json())
    const ready = await api.inject({ method: 'POST', url: `/api/matches/${id}/rounds/1/ready`, headers: { cookie }, payload: {
      expectedVersion: draft.json().version, idempotencyKey: 'pg-tech-ready',
    } })
    expect(ready.statusCode).toBe(200)
    const result = (await db.get<any>('SELECT * FROM round_results WHERE match_id=? AND round=1', id))!
    verifyRoundIntegrity(result, replay)
    const saved = JSON.parse((await db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json) as MatchState
    expect(saved.techState).toEqual(replay.state.techState)
    await api.close()
    db = postgresDb(connectionString)
    api = server()
    const loaded = await api.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie } })
    expect(loaded.json().state).toEqual(ready.json().state)
    expect(stateDigest(JSON.parse((await db.get<{ state_json: string }>('SELECT state_json FROM matches WHERE id=?', id))!.state_json))).toBe(stateDigest(saved))
  }, 30_000)

  it('ERROR serializes writer transactions across pools and async yields', async () => {
    await db.exec('CREATE TABLE items(id INTEGER PRIMARY KEY, name TEXT)')
    const other = postgresDb(connectionString)
    const started = gate(), release = gate(), order: string[] = []
    const first = db.tx(async t => {
      order.push('first:start')
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'first')
      started.resolve()
      await release.promise
      order.push('first:end')
    })
    try {
      await started.promise
      const second = other.tx(async t => {
        order.push('second:start')
        expect(await t.get('SELECT name FROM items WHERE id=?', 1)).toEqual({ name: 'first' })
        order.push('second:end')
      })
      // Wait until the second backend is actually blocked, rather than only checking a microtask.
      let waiting = false
      for (let i = 0; i < 100 && !waiting; i++) {
        waiting = (await admin.query("SELECT 1 FROM pg_locks WHERE locktype='advisory' AND objid=42 AND NOT granted")).rows.length > 0
      }
      const whilePaused = [...order]
      release.resolve()
      await Promise.all([first, second])
      expect(waiting).toBe(true)
      expect(whilePaused).toEqual(['first:start'])
      expect(order).toEqual(['first:start', 'first:end', 'second:start', 'second:end'])
    } finally {
      release.resolve()
      await first
      await other.close()
    }
  })

  it('ERROR rolls back nested failures and releases the client and advisory lock', async () => {
    await db.exec('CREATE TABLE items(id INTEGER PRIMARY KEY, name TEXT)')
    const error = new Error('abort')
    await expect(db.tx(async t => {
      expect(t.dialect).toBe('postgres')
      await t.run('INSERT INTO items VALUES (?, ?)', 1, 'discarded')
      await t.tx(async nested => {
        await nested.run('INSERT INTO items VALUES (?, ?)', 2, 'also discarded')
        throw error
      })
    })).rejects.toBe(error)
    expect(await db.all('SELECT * FROM items')).toEqual([])
    expect(await db.get('SELECT * FROM items WHERE id=?', 1)).toBeUndefined()
    expect(await db.tx(t => t.tx(async nested => {
      await nested.run('INSERT INTO items VALUES (?, ?)', 3, 'kept')
      return 'committed'
    }))).toBe('committed')
    expect(await db.all('SELECT * FROM items')).toEqual([{ id: 3, name: 'kept' }])
  })
})
