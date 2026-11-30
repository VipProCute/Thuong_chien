import { expect, it, onTestFailed } from 'vitest'
import { performance } from 'node:perf_hooks'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import type { LedgerEntry, MatchConfig, MatchState, ValidatedCommand } from '@tc/contracts'
import { buildServer } from '../src/app.ts'
import { sqliteDb, type Db } from '../src/db.ts'

const now = 1_800_000_000_000
const pick = { regionId: 'industrial', categoryId: 'C07' }
const cookieOf = (header: string | string[] | undefined) => String(header).split(';')[0]!

function harness(transformLedger = (ledger: LedgerEntry[]) => ledger) {
  const db = sqliteDb(':memory:')
  const inserts: { rows: number; ms: number }[] = []
  let seed = 0, week = 0
  onTestFailed(({ task }) => console.error(`ERROR ${task.name} seed=${seed} week=${week}`))
  const trace = (connection: Db): Db => ({
    ...connection,
    async run(sql, ...args) {
      if (!sql.startsWith('INSERT INTO ledger_entries')) return connection.run(sql, ...args)
      const started = performance.now()
      try { await connection.run(sql, ...args) }
      finally { inserts.push({ rows: args.length / 5, ms: performance.now() - started }) }
    },
    tx: work => connection.tx(t => work(trace(t))),
  })
  const app = buildServer({
    engine: { ...engine,
      createInitialState: (...args) => { seed = args[0].seed; return engine.createInitialState(...args) },
      resolveWeek: (...args) => {
        week = args[0].round
        const resolved = engine.resolveWeek(...args)
        return { ...resolved, ledger: transformLedger(resolved.ledger) }
      },
    },
    loadContent, db: trace(db), dbPath: ':memory:', now: () => now,
  })
  return { app, db, inserts }
}
type Harness = ReturnType<typeof harness>

async function start(h: Harness, mode: 'PVE' | 'PVP') {
  const created = await h.app.inject({ method: 'POST', url: mode === 'PVE' ? '/api/matches' : '/api/rooms', payload: {
    contentVersion: 'an-phu-m1', ...(mode === 'PVP' ? { displayName: 'Host' } : {}),
  } })
  expect(created.statusCode).toBe(200)
  const id: string = mode === 'PVE' ? created.json().state.matchId : created.json().room.matchId
  const cookies = [cookieOf(created.headers['set-cookie'])]
  if (mode === 'PVP') {
    const joined = await h.app.inject({ method: 'POST', url: '/api/rooms/join', payload: { inviteCode: created.json().room.inviteCode, displayName: 'Guest' } })
    expect(joined.statusCode).toBe(200)
    cookies.push(cookieOf(joined.headers['set-cookie']))
    expect((await h.app.inject({ method: 'POST', url: `/api/rooms/${id}/start`, headers: { cookie: cookies[0] } })).statusCode).toBe(200)
  }
  for (const cookie of cookies) {
    expect((await h.app.inject({ method: 'POST', url: `/api/matches/${id}/start`, headers: { cookie }, payload: pick })).statusCode).toBe(200)
  }
  return { id, cookies }
}

async function ready(h: Harness, id: string, cookies: string[], week: number, expectedVersion?: number) {
  const state = await h.app.inject({ method: 'GET', url: `/api/matches/${id}/state`, headers: { cookie: cookies[0] } })
  expect(state.statusCode).toBe(200)
  let response
  for (const cookie of cookies) {
    response = await h.app.inject({ method: 'POST', url: `/api/matches/${id}/rounds/${week}/ready`, headers: { cookie }, payload: {
      expectedVersion: expectedVersion ?? state.json().state.version, idempotencyKey: `batch-ready-${week}`,
    } })
  }
  return response!
}

it('ERROR creates owner-leading indexes and uses them for owner lookups', async () => {
  const h = harness()
  try {
    await h.app.ready()
    for (const [table, index, columns, query] of [
      ['matches', 'matches_owner_idx', ['owner_id'], 'SELECT id FROM matches WHERE owner_id=?'],
      ['room_seats', 'room_seats_owner_match_idx', ['owner_id', 'match_id'], 'SELECT match_id FROM room_seats WHERE owner_id=?'],
      ['rooms', 'rooms_host_owner_match_idx', ['host_owner_id', 'match_id'], 'SELECT match_id FROM rooms WHERE host_owner_id=?'],
    ] as const) {
      expect(await h.db.get("SELECT tbl_name FROM sqlite_master WHERE type='index' AND name=?", index)).toEqual({ tbl_name: table })
      const info = await h.db.all<{ name: string }>(`PRAGMA index_info(${index})`)
      expect(info.map(column => column.name)).toEqual(columns)
      const plan = await h.db.all<{ detail: string }>(`EXPLAIN QUERY PLAN ${query}`, 'owner')
      expect(plan.some(row => row.detail.includes(`SEARCH ${table} USING`) && row.detail.includes(index))).toBe(true)
    }
  } finally { await h.app.close() }
})

it.each(['PVE', 'PVP'] as const)('ERROR %s batches two weeks of exact replay ledger rows without duplicates', async mode => {
  const h = harness()
  try {
    const { id, cookies } = await start(h, mode)
    const config = JSON.parse((await h.db.get<{ config_json: string }>('SELECT config_json FROM matches WHERE id=?', id))!.config_json) as MatchConfig
    for (let week = 1; week <= 2; week++) {
      const firstInsert = h.inserts.length
      const response = await ready(h, id, cookies, week)
      expect(response.statusCode).toBe(200)
      expect(response.json().state.phase).toBe('REPORT')
      const saved = (await h.db.get<{ prepare_state_json: string; commands_json: string }>('SELECT prepare_state_json,commands_json FROM round_results WHERE match_id=? AND round=?', id, week))!
      const replay = engine.resolveWeek(JSON.parse(saved.prepare_state_json) as MatchState, JSON.parse(saved.commands_json) as ValidatedCommand[], config, loadContent('an-phu-m1'))
      const expected = replay.ledger.map(entry => ({ match_id: id, tx_id: entry.txId, round: week, company_id: entry.companyId, entry_json: JSON.stringify(entry) }))
      const rows = await h.db.all<{ tx_id: string }>('SELECT * FROM ledger_entries WHERE match_id=? AND round=?', id, week)
      expect(rows).toHaveLength(expected.length)
      expect(new Map(rows.map(row => [row.tx_id, row]))).toEqual(new Map(expected.map(row => [row.tx_id, row])))
      expect(expected.length).toBeGreaterThan(0)
      const batches = h.inserts.slice(firstInsert)
      expect(batches).toHaveLength(Math.ceil(expected.length / 1000))
      expect(batches.reduce((sum, batch) => sum + batch.rows, 0)).toBe(expected.length)
      console.info(`${mode} week=${week}: ledger rows=${expected.length}, insert statements=${batches.length} (previous=${expected.length}), insert ms=${batches.reduce((sum, batch) => sum + batch.ms, 0).toFixed(2)}`)
      expect((await ready(h, id, cookies, week, JSON.parse(saved.prepare_state_json).version - 1)).statusCode).toBe(200)
      expect(h.inserts).toHaveLength(firstInsert + batches.length)
      if (week === 1) {
        for (const cookie of mode === 'PVE' ? cookies.slice(0, 1) : cookies) {
          const next = await h.app.inject({ method: 'POST', url: mode === 'PVE' ? `/api/matches/${id}/next` : `/api/matches/${id}/rounds/1/ack`, headers: { cookie }, ...(mode === 'PVP' ? { payload: { round: 1 } } : {}) })
          expect(next.statusCode).toBe(200)
        }
      }
    }
  } finally { await h.app.close() }
})

it.each([0, 1000, 1001])('ERROR persists a ledger with %i entries across batch boundaries', async count => {
  const h = harness(ledger => Array.from({ length: count }, (_, i) => ({ ...ledger[0]!, txId: `batch-${i}` })))
  try {
    const { id, cookies } = await start(h, 'PVE')
    expect((await ready(h, id, cookies, 1)).statusCode).toBe(200)
    expect(h.inserts.map(insert => insert.rows)).toEqual(count === 0 ? [] : count === 1000 ? [1000] : [1000, 1])
    expect(await h.db.get('SELECT COUNT(*) AS count FROM ledger_entries WHERE match_id=?', id)).toEqual({ count })
  } finally { await h.app.close() }
})

it.each(['PVE', 'PVP'] as const)('ERROR %s rolls back all batches and round writes on a duplicate tx ID in a later batch', async mode => {
  let duplicate = true
  const h = harness(ledger => Array.from({ length: 1001 }, (_, i) => ({ ...ledger[0]!, txId: `batch-${duplicate && i === 1000 ? 0 : i}` })))
  try {
    const { id, cookies } = await start(h, mode)
    const before = await h.db.get('SELECT * FROM matches WHERE id=?', id)
    expect((await ready(h, id, cookies, 1)).statusCode).toBe(500)
    expect(h.inserts.map(insert => insert.rows)).toEqual([1000, 1])
    expect(await h.db.get('SELECT * FROM matches WHERE id=?', id)).toEqual(before)
    for (const table of ['ledger_entries', 'round_results', 'round_reports']) {
      expect(await h.db.all(`SELECT * FROM ${table} WHERE match_id=?`, id)).toEqual([])
    }
    duplicate = false
    expect((await ready(h, id, cookies, 1)).statusCode).toBe(200)
    expect(await h.db.get('SELECT COUNT(*) AS count FROM ledger_entries WHERE match_id=?', id)).toEqual({ count: 1001 })
  } finally { await h.app.close() }
})
