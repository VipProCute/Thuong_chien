import { afterEach, expect, it, vi } from 'vitest'
import { hashToken } from '../src/auth.ts'
import { adoptOwnerForAccount, upsertGoogleAccount, createSession, createHourlyPurger, deleteSession, deleteSessionsForAccount, ensureAuthTables, ownerForAccount, purgeExpired, sessionFor } from '../src/auth-store.ts'
import { sqliteDb, type Db } from '../src/db.ts'

const databases: Db[] = []
afterEach(async () => {
  for (const db of databases.splice(0)) await db.close()
  vi.restoreAllMocks()
})
async function database() {
  const db = sqliteDb(':memory:')
  databases.push(db)
  await ensureAuthTables(db)
  await ensureAuthTables(db)
  return db
}

it('ERROR Google upsert links only unlinked email accounts and identifies later logins by sub', async () => {
  const db = await database()
  await db.run("INSERT INTO accounts(id,email,created_at,owner_id) VALUES ('legacy','player@example.com',0,'owner')")
  expect(await db.tx(t => upsertGoogleAccount(t, 'google-1', 'player@example.com', 1))).toBe('legacy')
  expect(await db.tx(t => upsertGoogleAccount(t, 'google-1', 'renamed@example.com', 2))).toBe('legacy')
  expect(await db.all('SELECT id,email,google_sub,owner_id FROM accounts')).toEqual([
    { id: 'legacy', email: 'renamed@example.com', google_sub: 'google-1', owner_id: 'owner' },
  ])
  await expect(db.tx(t => upsertGoogleAccount(t, 'google-2', 'renamed@example.com', 3))).rejects.toThrow()
  expect((await db.get<{ google_sub: string }>('SELECT google_sub FROM accounts'))?.google_sub).toBe('google-1')
  const id = await db.tx(t => upsertGoogleAccount(t, 'google-2', 'other@example.com', 4))
  expect(id).not.toBe('legacy')
  await expect(db.run("UPDATE accounts SET google_sub='google-1' WHERE id=?", id)).rejects.toThrow()
})

it('ERROR migration upgrades old SQLite accounts without google_sub and leaves legacy mail tables untouched', async () => {
  const db = sqliteDb(':memory:'); databases.push(db)
  await db.exec(`
    CREATE TABLE accounts(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
    CREATE TABLE sessions(id_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE login_tokens(hash TEXT PRIMARY KEY);
    CREATE TABLE mail_limits(key TEXT PRIMARY KEY);
    INSERT INTO login_tokens VALUES ('legacy'); INSERT INTO mail_limits VALUES ('legacy');
    INSERT INTO accounts VALUES ('a','a@example.com',0), ('b','b@example.com',0);
    INSERT INTO sessions VALUES ('1','a','old',1,2), ('2','a','new',2,3), ('3','a','tie-winner',2,3);
  `)
  await ensureAuthTables(db)
  expect(await db.all('SELECT id,google_sub,owner_id FROM accounts ORDER BY id')).toEqual([
    { id: 'a', google_sub: null, owner_id: 'tie-winner' }, { id: 'b', google_sub: null, owner_id: null },
  ])
  await purgeExpired(db, 100)
  expect(await db.all('SELECT * FROM login_tokens')).toEqual([{ hash: 'legacy' }])
  expect(await db.all('SELECT * FROM mail_limits')).toEqual([{ key: 'legacy' }])
  await ensureAuthTables(db)
  expect(await ownerForAccount(db, 'a')).toBe('tie-winner')
})

it('ERROR fresh auth schema contains no mail tables and purge deletes only expired sessions', async () => {
  const db = await database()
  expect(await db.all("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('login_tokens','mail_limits')")).toEqual([])
  await db.exec(`INSERT INTO sessions VALUES ('expired','a','a',0,1), ('live','b','b',0,101);`)
  await purgeExpired(db, 100)
  expect(await db.all('SELECT id_hash FROM sessions')).toEqual([{ id_hash: 'live' }])
})

it('ERROR hourly purge throttle allows one purge per hour', async () => {
  const db = await database(), purge = createHourlyPurger(db)
  await db.run("INSERT INTO sessions VALUES ('expired','a','a',0,1)")
  await purge(100)
  expect(await db.get('SELECT id_hash FROM sessions')).toBeUndefined()
  await db.run("INSERT INTO sessions VALUES ('new-expired','a','a',0,1)")
  await purge(100 + 60 * 60_000 - 1)
  expect(await db.get('SELECT id_hash FROM sessions')).toEqual({ id_hash: 'new-expired' })
  await purge(100 + 60 * 60_000)
  expect(await db.get('SELECT id_hash FROM sessions')).toBeUndefined()
})

it('ERROR backfill leaves claimed and ambiguous owners unlinked with count-only logging', async () => {
  const db = await database(), warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await db.exec(`
    INSERT INTO accounts(id,email,created_at,owner_id) VALUES
      ('linked','linked@example.com',0,'claimed'), ('a','a@example.com',0,NULL),
      ('b','b@example.com',0,NULL), ('c','c@example.com',0,NULL), ('d','d@example.com',0,NULL);
    INSERT INTO sessions VALUES ('a','a','claimed',0,1), ('b','b','shared',0,1),
      ('c','c','shared',0,1), ('d','d','free',0,1);
  `)
  await ensureAuthTables(db)
  expect(await db.all('SELECT id,owner_id FROM accounts ORDER BY id')).toEqual([
    { id: 'a', owner_id: null }, { id: 'b', owner_id: null }, { id: 'c', owner_id: null },
    { id: 'd', owner_id: 'free' }, { id: 'linked', owner_id: 'claimed' },
  ])
  expect(warn.mock.calls).toEqual([['Auth owner backfill skipped collisions', { accounts: 3 }]])
  await expect(db.run("UPDATE accounts SET owner_id='claimed' WHERE id='a'")).rejects.toThrow()
  await ensureAuthTables(db)
  expect(await ownerForAccount(db, 'a')).toBeNull()
})

it('ERROR duplicate persisted owners block migration without reassigning either account', async () => {
  const db = await database(), error = vi.spyOn(console, 'error').mockImplementation(() => {})
  await db.exec(`DROP INDEX accounts_owner_idx;
    INSERT INTO accounts(id,email,created_at,owner_id) VALUES ('a','a@example.com',0,'shared'), ('b','b@example.com',0,'shared');`)
  await expect(ensureAuthTables(db)).rejects.toThrow('Auth owner migration requires reconciliation')
  expect(error.mock.calls).toEqual([['Auth owner migration blocked', { duplicateAccounts: 2 }]])
  expect(await db.all('SELECT id,owner_id FROM accounts ORDER BY id')).toEqual([
    { id: 'a', owner_id: 'shared' }, { id: 'b', owner_id: 'shared' },
  ])
})

it('ERROR session account index covers latest-session ordering and account deletion', async () => {
  const db = await database()
  expect(await db.all('PRAGMA index_xinfo(sessions_account_created_idx)')).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'account_id', desc: 0 }), expect.objectContaining({ name: 'created_at', desc: 1 }),
    expect.objectContaining({ name: 'id_hash', desc: 1 }),
  ]))
  for (const sql of ['SELECT owner_id FROM sessions WHERE account_id=? ORDER BY created_at DESC, id_hash DESC LIMIT 1', 'DELETE FROM sessions WHERE account_id=?']) {
    const plan = await db.all<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, 'a')
    expect(plan.some(row => row.detail.includes('sessions_account_created_idx'))).toBe(true)
  }
})

it('ERROR sessions retain the owner across devices, expire and can be deleted', async () => {
  const db = await database(), accountId = await db.tx(t => upsertGoogleAccount(t, 'sub', 'player@example.com', 0))
  expect(await ownerForAccount(db, accountId)).toBeNull()
  expect(await adoptOwnerForAccount(db, accountId, 'owner-first')).toBe(true)
  expect(await adoptOwnerForAccount(db, accountId, 'other')).toBe(false)
  expect(await adoptOwnerForAccount(db, 'missing', 'owner-first')).toBe(false)
  const other = await db.tx(t => upsertGoogleAccount(t, 'other-sub', 'other@example.com', 0))
  expect(await adoptOwnerForAccount(db, other, 'owner-first')).toBe(false)
  const first = await createSession(db, accountId, 'owner-first', 10)
  expect(await db.get('SELECT id_hash FROM sessions')).toEqual({ id_hash: hashToken(first.sessionToken) })
  expect(await sessionFor(db, first.sessionToken, 11)).toEqual({ accountId, email: 'player@example.com', ownerId: 'owner-first' })
  const second = await createSession(db, accountId, (await ownerForAccount(db, accountId))!, 20)
  expect(await sessionFor(db, second.sessionToken, 21)).toEqual({ accountId, email: 'player@example.com', ownerId: 'owner-first' })
  expect(await sessionFor(db, first.sessionToken, 10 + 30 * 24 * 60 * 60_000)).toBeNull()
  await deleteSession(db, second.sessionToken)
  expect(await sessionFor(db, second.sessionToken, 21)).toBeNull()
  await deleteSessionsForAccount(db, accountId)
  expect(await db.all('SELECT * FROM sessions')).toEqual([])
  expect(await ownerForAccount(db, accountId)).toBe('owner-first')
})
