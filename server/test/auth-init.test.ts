import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { Pool } from 'pg'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as engine from '@tc/sim-core'
import { loadContent } from '@tc/content'
import { buildServer } from '../src/app.ts'
import { ensureAuthTables } from '../src/auth-store.ts'
import { postgresDb, sqliteDb, type Db } from '../src/db.ts'

function server(db: Db) {
  return buildServer({ engine, loadContent, db, dbPath: ':memory:', now: () => 100 })
}

// Reject root queries so PostgreSQL schema, backfill and purge must all use the scoped connection.
function initializationDb(db: Db): Db {
  const outside = async (): Promise<never> => { throw new Error('Initialization query outside transaction') }
  return {
    ...db,
    get: outside, all: outside, run: outside,
    exec: sql => sql === 'PRAGMA journal_mode=WAL;' && db.dialect === 'sqlite' ? db.exec(sql) : outside(),
    close: async () => {},
  }
}

async function simultaneousInitializers(first: Db, second: Db) {
  const apps = [server(initializationDb(first)), server(initializationDb(second))]
  try {
    await Promise.all(apps.map(app => app.ready()))
  } finally { await Promise.all(apps.map(app => app.close())) }
}

async function expectInitialized(db: Db) {
  for (const table of ['matches', 'rooms', 'room_seats', 'drafts', 'round_results', 'ledger_entries', 'round_reports', 'ready_requests', 'accounts', 'sessions']) {
    expect(await db.get(`SELECT COUNT(*) AS count FROM ${table}`)).toEqual({ count: 0 })
  }
  await db.run('INSERT INTO accounts(id,email,created_at,owner_id) VALUES (?, ?, ?, ?)', 'a', 'a@example.com', 0, 'owner')
  await expect(db.run('INSERT INTO accounts(id,email,created_at,owner_id) VALUES (?, ?, ?, ?)', 'b', 'b@example.com', 0, 'owner')).rejects.toThrow()
  await db.run('UPDATE accounts SET google_sub=? WHERE id=?', 'google-sub', 'a')
  await expect(db.run('INSERT INTO accounts(id,email,created_at,google_sub) VALUES (?, ?, ?, ?)', 'b', 'b@example.com', 0, 'google-sub')).rejects.toThrow()
  expect(await db.get('SELECT google_sub FROM accounts WHERE id=?', 'a')).toEqual({ google_sub: 'google-sub' })
}

it('ERROR simultaneous SQLite auth initializers serialize on the shared connection and startup keeps WAL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'auth-init-'))
  const db = sqliteDb(join(dir, 'test.sqlite'))
  const app = server({ ...db, close: async () => {} })
  try {
    await Promise.all([ensureAuthTables(db), ensureAuthTables(db)])
    await app.ready()
    expect(await db.get('PRAGMA journal_mode')).toEqual({ journal_mode: 'wal' })
    await expectInitialized(db)
  } finally {
    await app.close()
    await db.close()
    await rm(dir, { recursive: true, force: true })
  }
})

it('ERROR SQLite keeps nontransactional game initialization but rolls back a failed auth migration', async () => {
  const db = sqliteDb(':memory:')
  const scopedDb: Db = {
    ...db,
    close: async () => {},
    tx: work => db.tx(t => work({ ...t, run: async (sql, ...args) => {
      if (sql.startsWith('WITH candidates')) throw new Error('Injected initialization failure')
      await t.run(sql, ...args)
    } })),
  }
  const app = server(scopedDb)
  try {
    await expect(app.ready()).rejects.toThrow('Injected initialization failure')
    expect(await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='accounts'")).toBeUndefined()
    expect(await db.get("SELECT name FROM sqlite_master WHERE type='table' AND name='matches'")).toEqual({ name: 'matches' })
  } finally {
    await app.close()
    await db.close()
  }
})

describe.skipIf(!process.env.TC_TEST_PG_URL)('PostgreSQL auth initialization', () => {
  let admin: Pool
  let schema: string
  let first: Db
  let second: Db

  beforeEach(async () => {
    admin = new Pool({ connectionString: process.env.TC_TEST_PG_URL })
    schema = `tc_test_${randomBytes(8).toString('hex')}`
    await admin.query(`CREATE SCHEMA ${schema}`)
    const url = new URL(process.env.TC_TEST_PG_URL!)
    url.searchParams.set('options', `${url.searchParams.get('options') ?? ''} -c search_path=${schema}`.trim())
    first = postgresDb(url.toString())
    second = postgresDb(url.toString())
  })
  afterEach(async () => {
    try { await Promise.all([first?.close(), second?.close()]) }
    finally {
      try { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`) }
      finally { await admin.end() }
    }
  })

  it('ERROR two independent PostgreSQL pools initialize an empty schema under the writer lock', async () => {
    await simultaneousInitializers(first, second)
    await expectInitialized(first)
  })

  it('ERROR concurrent PostgreSQL initialization backfills legacy owners once and indexes account session queries', async () => {
    await first.exec(`
      CREATE TABLE accounts(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at BIGINT NOT NULL);
      CREATE TABLE sessions(id_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL);
      INSERT INTO accounts VALUES ('a','a@example.com',0), ('b','b@example.com',0);
      INSERT INTO sessions VALUES ('old','a','old-owner',0,1000), ('latest','a','latest-owner',1,1000);
    `)
    await simultaneousInitializers(first, second)
    expect(await first.all('SELECT id,owner_id FROM accounts ORDER BY id')).toEqual([
      { id: 'a', owner_id: 'latest-owner' }, { id: 'b', owner_id: null },
    ])
    await first.exec(`INSERT INTO sessions SELECT 'session-'||n, 'account-'||n, 'owner-'||n, n, 1000 FROM generate_series(1,1000) n;
      ANALYZE sessions;`)
    const definition = await first.get<{ indexdef: string }>('SELECT indexdef FROM pg_indexes WHERE schemaname=current_schema() AND indexname=?', 'sessions_account_created_idx')
    expect(definition?.indexdef).toContain('(account_id, created_at DESC, id_hash DESC)')
    for (const query of [
      'SELECT owner_id FROM sessions WHERE account_id=? ORDER BY created_at DESC, id_hash DESC LIMIT 1',
      'DELETE FROM sessions WHERE account_id=?',
    ]) {
      const plan = await first.all<{ 'QUERY PLAN': string }>(`EXPLAIN ${query}`, 'account-500')
      expect(plan.some(row => row['QUERY PLAN'].includes('sessions_account_created_idx'))).toBe(true)
    }
  })
})
