import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { hashToken, TOKEN_TTL_MS } from '../src/auth.ts'
import { consumeLoginToken, createLoginToken, createSession, deleteSession, ensureAuthTables, ownerForAccount, sessionFor } from '../src/auth-store.ts'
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

it('ERROR login tokens are hashed, single-use, expiring and replaced per email', async () => {
  const db = await database()
  const { token } = await createLoginToken(db, ' Player@Example.com ', 100)
  const row = await db.get<{ hash: string; email: string }>('SELECT hash, email FROM login_tokens')
  expect(row).toEqual({ hash: hashToken(token), email: 'player@example.com' })
  expect(row?.hash).not.toBe(token)
  expect(await consumeLoginToken(db, 'wrong', 101)).toEqual({ result: 'INVALID' })
  expect(await consumeLoginToken(db, token, 101)).toEqual({ result: 'OK', email: 'player@example.com' })
  expect(await consumeLoginToken(db, token, 102)).toEqual({ result: 'USED' })
  const expired = await createLoginToken(db, 'player@example.com', 200)
  expect(await consumeLoginToken(db, expired.token, 200 + TOKEN_TTL_MS)).toEqual({ result: 'EXPIRED' })
  const replaced = await createLoginToken(db, 'player@example.com', 300)
  const current = await createLoginToken(db, 'player@example.com', 301)
  expect(await consumeLoginToken(db, replaced.token, 302)).toEqual({ result: 'INVALID' })
  expect(await consumeLoginToken(db, current.token, 302)).toEqual({ result: 'OK', email: 'player@example.com' })
  await expect(createLoginToken(db, 'invalid', 0)).rejects.toThrow('Invalid email')
})

it('ERROR repeated and concurrent consumption creates one account and uses each token once', async () => {
  const db = await database()
  const first = await createLoginToken(db, 'player@example.com', 0)
  const results = await Promise.all([consumeLoginToken(db, first.token, 1), consumeLoginToken(db, first.token, 1)])
  expect(results.map(result => result.result).sort()).toEqual(['OK', 'USED'])
  const account = await db.get<{ id: string }>('SELECT id FROM accounts WHERE email=?', 'player@example.com')
  const second = await createLoginToken(db, 'PLAYER@example.com', 2)
  expect((await consumeLoginToken(db, second.token, 3)).result).toBe('OK')
  expect(await db.all('SELECT id FROM accounts')).toEqual([account])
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
  const login = await createLoginToken(db, 'player@example.com', 0)
  await consumeLoginToken(db, login.token, 1)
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
