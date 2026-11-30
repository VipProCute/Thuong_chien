import { randomBytes } from 'node:crypto'
import { hashToken, newLoginToken, normalizeEmail, TOKEN_TTL_MS, verifyToken } from './auth.ts'
import type { Db } from './db.ts'

// A 30-day lifetime keeps sign-in convenient while limiting stolen session exposure.
const SESSION_TTL_MS = 30 * 24 * 60 * 60_000

export async function ensureAuthTables(db: Db): Promise<void> {
  const integer = db.dialect === 'postgres' ? 'BIGINT' : 'INTEGER'
  await db.exec(`
    CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at ${integer} NOT NULL);
    CREATE TABLE IF NOT EXISTS login_tokens(hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at ${integer} NOT NULL, used_at ${integer});
    CREATE TABLE IF NOT EXISTS sessions(id_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at ${integer} NOT NULL, expires_at ${integer} NOT NULL);
  `)
  const columns = db.dialect === 'postgres' ? new Set<string>() : new Set((await db.all<{ name: string }>('PRAGMA table_info(accounts)')).map(column => column.name))
  if (!columns.has('owner_id')) await db.exec(`ALTER TABLE accounts ADD COLUMN ${db.dialect === 'postgres' ? 'IF NOT EXISTS ' : ''}owner_id TEXT`)
  await db.run('UPDATE accounts SET owner_id=(SELECT owner_id FROM sessions WHERE account_id=accounts.id ORDER BY created_at DESC, id_hash DESC LIMIT 1) WHERE owner_id IS NULL')
}

export async function createLoginToken(db: Db, email: string, now: number): Promise<{ token: string }> {
  const normalized = normalizeEmail(email)
  if (!normalized) throw new Error('Invalid email')
  const { token, hash } = newLoginToken()
  await db.tx(async t => {
    await t.run('DELETE FROM login_tokens WHERE email=? AND used_at IS NULL', normalized)
    await t.run('INSERT INTO login_tokens(hash, email, expires_at, used_at) VALUES (?, ?, ?, NULL)', hash, normalized, now + TOKEN_TTL_MS)
  })
  return { token }
}

export async function consumeLoginToken(db: Db, token: string, now: number): Promise<{ result: 'OK' | 'INVALID' | 'EXPIRED' | 'USED'; email?: string }> {
  return db.tx(async t => {
    const row = await t.get<{ hash: string; email: string; expires_at: number; used_at: number | null }>(
      'SELECT hash, email, expires_at, used_at FROM login_tokens WHERE hash=?', hashToken(token),
    )
    const result = verifyToken(row && { hash: row.hash, expiresAt: row.expires_at, usedAt: row.used_at }, token, now)
    if (result !== 'OK' || !row) return { result }
    await t.run('UPDATE login_tokens SET used_at=? WHERE hash=?', now, row.hash)
    await t.run('INSERT INTO accounts(id, email, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING', randomBytes(16).toString('hex'), row.email, now)
    return { result, email: row.email }
  })
}

export async function createSession(db: Db, accountId: string, ownerId: string, now: number): Promise<{ sessionToken: string }> {
  const sessionToken = randomBytes(32).toString('base64url')
  await db.run('INSERT INTO sessions(id_hash, account_id, owner_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    hashToken(sessionToken), accountId, ownerId, now, now + SESSION_TTL_MS)
  return { sessionToken }
}

export async function sessionFor(db: Db, sessionToken: string, now: number): Promise<{ accountId: string; email: string; ownerId: string } | null> {
  const row = await db.get<{ account_id: string; email: string; owner_id: string }>(
    'SELECT sessions.account_id, accounts.email, sessions.owner_id FROM sessions JOIN accounts ON accounts.id=sessions.account_id WHERE sessions.id_hash=? AND sessions.expires_at>?',
    hashToken(sessionToken), now,
  )
  return row ? { accountId: row.account_id, email: row.email, ownerId: row.owner_id } : null
}

export async function ownerForAccount(db: Db, accountId: string): Promise<string | null> {
  const row = await db.get<{ owner_id: string | null }>('SELECT owner_id FROM accounts WHERE id=?', accountId)
  return row?.owner_id ?? null
}

export async function deleteSession(db: Db, sessionToken: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE id_hash=?', hashToken(sessionToken))
}
