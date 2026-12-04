import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { hashToken, TOKEN_TTL_MS } from '../src/auth.ts'
import { adoptOwnerForAccount, checkMailLimit, consumeLoginToken, createLoginToken, createSession, createHourlyPurger, deleteSession, deleteSessionsForAccount, ensureAuthTables, inspectLoginToken, ownerForAccount, purgeExpired, sessionFor } from '../src/auth-store.ts'
import { sqliteDb, type Db } from '../src/db.ts'

const databases: { db: Db; dir: string }[] = []
afterEach(async () => {
  for (const { db, dir } of databases.splice(0)) {
    await db.close()
    await rm(dir, { recursive: true, force: true })
  }
})

async function database() {
  const dir = await mkdtemp(join(tmpdir(), 'auth-store-'))
  const db = sqliteDb(join(dir, 'test.sqlite'))
  databases.push({ db, dir })
  await ensureAuthTables(db)
  await ensureAuthTables(db)
  return db
}

it('ERROR login tokens are hashed, nonce-bound, single-use, expiring and independent', async () => {
  const db = await database()
  const { token } = await createLoginToken(db, ' Player@Example.com ', 100, 'nonce')
  const row = await db.get<{ hash: string; email: string; nonce_hash: string }>('SELECT hash, email, nonce_hash FROM login_tokens')
  expect(row).toEqual({ hash: hashToken(token), email: 'player@example.com', nonce_hash: hashToken('nonce') })
  expect(await consumeLoginToken(db, 'wrong', 101, 'nonce')).toEqual({ result: 'INVALID' })
  expect(await inspectLoginToken(db, token, 'wrong', 101)).toEqual({ result: 'WRONG_BROWSER' })
  expect(await consumeLoginToken(db, token, 101, 'wrong')).toEqual({ result: 'WRONG_BROWSER' })
  expect(await inspectLoginToken(db, token, 'nonce', 101)).toEqual({ result: 'OK', email: 'player@example.com' })
  expect(await consumeLoginToken(db, token, 101, 'nonce')).toEqual({ result: 'OK', email: 'player@example.com' })
  expect(await consumeLoginToken(db, token, 102, 'nonce')).toEqual({ result: 'USED' })
  const expired = await createLoginToken(db, 'player@example.com', 200, 'nonce')
  expect(await consumeLoginToken(db, expired.token, 200 + TOKEN_TTL_MS, 'nonce')).toEqual({ result: 'EXPIRED' })
  const first = await createLoginToken(db, 'player@example.com', 300, 'nonce')
  const current = await createLoginToken(db, 'player@example.com', 301, 'nonce')
  expect(await consumeLoginToken(db, first.token, 302, 'nonce')).toEqual({ result: 'OK', email: 'player@example.com' })
  expect(await consumeLoginToken(db, current.token, 302, 'nonce')).toEqual({ result: 'OK', email: 'player@example.com' })
  await expect(createLoginToken(db, 'invalid', 0)).rejects.toThrow('Invalid email')
})

it('ERROR purges expired tokens, old used tokens and expired sessions only', async () => {
  const db = await database()
  const day = 24 * 60 * 60_000, now = 10 * day
  await db.exec(`
    INSERT INTO login_tokens(hash,email,expires_at,used_at,nonce_hash) VALUES
      ('expired','expired@example.com',1,NULL,NULL),
      ('old-used','old@example.com',${now},${now - day - 1},NULL),
      ('recent-used','recent@example.com',${now + 1},${now - day + 1},NULL),
      ('live','live@example.com',${now + 1},NULL,NULL);
    INSERT INTO sessions(id_hash,account_id,owner_id,created_at,expires_at) VALUES
      ('expired-session','a','a',0,1), ('live-session','b','b',0,${now + 1});
  `)
  await purgeExpired(db, now)
  expect((await db.all<{ hash: string }>('SELECT hash FROM login_tokens ORDER BY hash')).map(row => row.hash)).toEqual(['live', 'recent-used'])
  expect((await db.all<{ id_hash: string }>('SELECT id_hash FROM sessions')).map(row => row.id_hash)).toEqual(['live-session'])
})

it('ERROR hourly purge throttle allows one purge per hour', async () => {
  const db = await database()
  const purge = createHourlyPurger(db)
  await db.run('INSERT INTO sessions(id_hash,account_id,owner_id,created_at,expires_at) VALUES (?, ?, ?, ?, ?)', 'expired', 'a', 'a', 0, 1)
  await purge(100)
  expect(await db.get('SELECT id_hash FROM sessions')).toBeUndefined()
  await db.run('INSERT INTO sessions(id_hash,account_id,owner_id,created_at,expires_at) VALUES (?, ?, ?, ?, ?)', 'new-expired', 'a', 'a', 0, 1)
  await purge(100 + 60 * 60_000 - 1)
  expect(await db.get('SELECT id_hash FROM sessions')).toEqual({ id_hash: 'new-expired' })
  await purge(100 + 60 * 60_000)
  expect(await db.get('SELECT id_hash FROM sessions')).toBeUndefined()
})

it('ERROR repeated and concurrent consumption creates one account and uses each token once', async () => {
  const db = await database()
  const first = await createLoginToken(db, 'player@example.com', 0, 'nonce')
  const results = await Promise.all([consumeLoginToken(db, first.token, 1, 'nonce'), consumeLoginToken(db, first.token, 1, 'nonce')])
  expect(results.map(result => result.result).sort()).toEqual(['OK', 'USED'])
  const account = await db.get<{ id: string }>('SELECT id FROM accounts WHERE email=?', 'player@example.com')
  const second = await createLoginToken(db, 'PLAYER@example.com', 2, 'nonce')
  expect((await consumeLoginToken(db, second.token, 3, 'nonce')).result).toBe('OK')
  expect(await db.all('SELECT id FROM accounts')).toEqual([account])
})

it('ERROR mail limiter rejects new keys at capacity without evicting live counters', async () => {
  const db = await database()
  await db.exec(`WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<10000)
    INSERT INTO mail_limits(key,count,expires_at,last_at) SELECT 'existing:' || x, 1, 900000, 0 FROM n`)
  expect(await checkMailLimit(db, '127.0.0.1', 'player@example.com', 1)).toBe('CAPACITY')
  expect((await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM mail_limits'))?.count).toBe(10000)
})

it('ERROR mail address cooldown survives the fixed-window rollover', async () => {
  const db = await database()
  expect(await checkMailLimit(db, '127.0.0.1', 'player@example.com', 0)).toBe('OK')
  expect(await checkMailLimit(db, '127.0.0.1', 'player@example.com', 899_000)).toBe('OK')
  expect(await checkMailLimit(db, '127.0.0.1', 'player@example.com', 900_000)).toBe('ADDRESS_LIMIT')
  expect(await checkMailLimit(db, '127.0.0.1', 'player@example.com', 958_999)).toBe('ADDRESS_LIMIT')
  expect(await checkMailLimit(db, '127.0.0.1', 'player@example.com', 959_000)).toBe('OK')
})

it('ERROR backfill leaves claimed and ambiguous owners unlinked with count-only logging', async () => {
  const db = await database()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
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
    expect(await ownerForAccount(db, 'b')).toBeNull()
    expect(await ownerForAccount(db, 'c')).toBeNull()
  } finally { warn.mockRestore() }
})

it('ERROR duplicate persisted owners block migration without reassigning either account', async () => {
  const db = await database()
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    await db.exec(`DROP INDEX accounts_owner_idx;
      INSERT INTO accounts(id,email,created_at,owner_id) VALUES ('a','a@example.com',0,'shared'), ('b','b@example.com',0,'shared');`)
    await expect(ensureAuthTables(db)).rejects.toThrow('Auth owner migration requires reconciliation')
    expect(error.mock.calls).toEqual([['Auth owner migration blocked', { duplicateAccounts: 2 }]])
    expect(await db.all('SELECT id,owner_id FROM accounts ORDER BY id')).toEqual([
      { id: 'a', owner_id: 'shared' }, { id: 'b', owner_id: 'shared' },
    ])
  } finally { error.mockRestore() }
})

it('ERROR session account index covers latest-session ordering and account deletion', async () => {
  const db = await database()
  expect(await db.all('PRAGMA index_xinfo(sessions_account_created_idx)')).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'account_id', desc: 0 }),
    expect.objectContaining({ name: 'created_at', desc: 1 }),
    expect.objectContaining({ name: 'id_hash', desc: 1 }),
  ]))
  for (const sql of [
    'SELECT owner_id FROM sessions WHERE account_id=? ORDER BY created_at DESC, id_hash DESC LIMIT 1',
    'DELETE FROM sessions WHERE account_id=?',
  ]) {
    const plan = await db.all<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`, 'a')
    expect(plan.some(row => row.detail.includes('sessions_account_created_idx'))).toBe(true)
  }
})

it('ERROR migration backfills the newest session once and preserves linked owners', async () => {
  const db = sqliteDb(':memory:')
  try {
    await db.exec(`
      CREATE TABLE accounts(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL);
      CREATE TABLE sessions(id_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
      INSERT INTO accounts VALUES ('a', 'a@example.com', 0), ('b', 'b@example.com', 0);
      INSERT INTO sessions VALUES ('1', 'a', 'old', 1, 2), ('2', 'a', 'new', 2, 3), ('3', 'a', 'tie-winner', 2, 3);
    `)
    await ensureAuthTables(db)
    expect(await ownerForAccount(db, 'a')).toBe('tie-winner')
    expect(await ownerForAccount(db, 'b')).toBeNull()
    await db.run('DELETE FROM sessions')
    await ensureAuthTables(db)
    expect(await ownerForAccount(db, 'a')).toBe('tie-winner')
  } finally {
    await db.close()
  }
})

it('ERROR sessions retain the owner across devices, expire and can be deleted', async () => {
  const db = await database()
  const login = await createLoginToken(db, 'player@example.com', 0, 'nonce')
  await consumeLoginToken(db, login.token, 1, 'nonce')
  const account = await db.get<{ id: string }>('SELECT id FROM accounts')
  expect(account).toBeDefined()
  const accountId = account!.id
  expect(await ownerForAccount(db, accountId)).toBeNull()
  await db.run('UPDATE accounts SET owner_id=? WHERE id=?', 'owner-first', accountId)
  const first = await createSession(db, accountId, 'owner-first', 10)
  expect(await db.get('SELECT id_hash FROM sessions')).toEqual({ id_hash: hashToken(first.sessionToken) })
  expect(await sessionFor(db, first.sessionToken, 11)).toEqual({ accountId, email: 'player@example.com', ownerId: 'owner-first' })
  const adoptedOwner = await ownerForAccount(db, accountId)
  expect(adoptedOwner).toBe('owner-first')
  const second = await createSession(db, accountId, adoptedOwner!, 20)
  expect(await sessionFor(db, second.sessionToken, 21)).toEqual({ accountId, email: 'player@example.com', ownerId: 'owner-first' })
  const later = await createSession(db, accountId, 'owner-newest', 30)
  expect(await ownerForAccount(db, accountId)).toBe('owner-first')
  expect(await sessionFor(db, first.sessionToken, 10 + 30 * 24 * 60 * 60_000)).toBeNull()
  await deleteSession(db, second.sessionToken)
  expect(await sessionFor(db, second.sessionToken, 21)).toBeNull()
  await deleteSession(db, later.sessionToken)
  expect(await ownerForAccount(db, accountId)).toBe('owner-first')
})
