import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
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
