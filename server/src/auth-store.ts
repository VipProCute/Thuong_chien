import { randomBytes } from 'node:crypto'
import { hashToken } from './auth.ts'
import type { Db } from './db.ts'

// A 30-day lifetime keeps sign-in convenient while limiting stolen session exposure.
const SESSION_TTL_MS = 30 * 24 * 60 * 60_000
const PURGE_INTERVAL_MS = 60 * 60_000

export async function ensureAuthTables(db: Db): Promise<void> {
  await db.tx(async db => {
    const integer = db.dialect === 'postgres' ? 'BIGINT' : 'INTEGER'
    await db.exec(`
      CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at ${integer} NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(id_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at ${integer} NOT NULL, expires_at ${integer} NOT NULL);
      CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);
      CREATE INDEX IF NOT EXISTS sessions_account_created_idx ON sessions(account_id, created_at DESC, id_hash DESC);
    `)
    const columns = db.dialect === 'postgres' ? new Set<string>() : new Set((await db.all<{ name: string }>('PRAGMA table_info(accounts)')).map(column => column.name))
    if (!columns.has('owner_id')) await db.exec(`ALTER TABLE accounts ADD COLUMN ${db.dialect === 'postgres' ? 'IF NOT EXISTS ' : ''}owner_id TEXT`)
    if (!columns.has('google_sub')) await db.exec(`ALTER TABLE accounts ADD COLUMN ${db.dialect === 'postgres' ? 'IF NOT EXISTS ' : ''}google_sub TEXT`)
    await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS accounts_google_sub_idx ON accounts(google_sub) WHERE google_sub IS NOT NULL')
    const duplicates = await db.get<{ count: number }>(`SELECT COUNT(*) AS count FROM accounts WHERE owner_id IN (
      SELECT owner_id FROM accounts WHERE owner_id IS NOT NULL GROUP BY owner_id HAVING COUNT(*)>1)`)
    if (duplicates!.count > 0) {
      // Existing shared capabilities require an explicit reconciliation policy, not an arbitrary winner.
      console.error('Auth owner migration blocked', { duplicateAccounts: duplicates!.count })
      throw new Error('Auth owner migration requires reconciliation')
    }
    await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS accounts_owner_idx ON accounts(owner_id) WHERE owner_id IS NOT NULL')
    const candidates = `WITH candidates AS (
      SELECT id, (SELECT owner_id FROM sessions WHERE account_id=accounts.id ORDER BY created_at DESC, id_hash DESC LIMIT 1) AS owner_id
      FROM accounts WHERE owner_id IS NULL
    ), eligible AS (
      SELECT id, owner_id FROM candidates c WHERE owner_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.owner_id=c.owner_id)
        AND NOT EXISTS (SELECT 1 FROM candidates other WHERE other.owner_id=c.owner_id AND other.id<>c.id)
    )`
    const collisions = await db.get<{ count: number }>(`${candidates}
      SELECT COUNT(*) AS count FROM candidates WHERE owner_id IS NOT NULL AND id NOT IN (SELECT id FROM eligible)`)
    await db.run(`${candidates} UPDATE accounts SET owner_id=(SELECT owner_id FROM eligible WHERE eligible.id=accounts.id)
      WHERE id IN (SELECT id FROM eligible)`)
    if (collisions!.count > 0) console.warn('Auth owner backfill skipped collisions', { accounts: collisions!.count })
  })
}

export async function purgeExpired(db: Db, now: number): Promise<void> {
  await db.run('DELETE FROM sessions WHERE expires_at<=?', now)
}

export function createHourlyPurger(db: Db): (now: number) => Promise<void> {
  let lastPurgeAt = Number.NEGATIVE_INFINITY
  return async now => {
    if (now - lastPurgeAt < PURGE_INTERVAL_MS) return
    lastPurgeAt = now
    await purgeExpired(db, now)
  }
}

// Call inside the session transaction so account linking and owner adoption roll back together.
export async function upsertGoogleAccount(db: Db, sub: string, email: string, now: number): Promise<string> {
  const existing = await db.get<{ id: string }>('SELECT id FROM accounts WHERE google_sub=?', sub)
    ?? await db.get<{ id: string }>('SELECT id FROM accounts WHERE email=? AND google_sub IS NULL', email)
  if (existing) {
    await db.run('UPDATE accounts SET email=?, google_sub=? WHERE id=?', email, sub, existing.id)
    return existing.id
  }
  const id = randomBytes(16).toString('hex')
  await db.run('INSERT INTO accounts(id,email,created_at,google_sub) VALUES (?, ?, ?, ?)', id, email, now, sub)
  return id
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

// Call inside the sign-in transaction; a conflicting owner must not be adopted.
export async function adoptOwnerForAccount(db: Db, accountId: string, ownerId: string): Promise<boolean> {
  return db.tx(async t => {
    const account = await t.get<{ owner_id: string | null }>('SELECT owner_id FROM accounts WHERE id=?', accountId)
    if (!account || (account.owner_id !== null && account.owner_id !== ownerId)) return false
    const conflict = await t.get<{ id: string }>('SELECT id FROM accounts WHERE owner_id=? AND id<>?', ownerId, accountId)
    if (conflict) return false
    await t.run('UPDATE accounts SET owner_id=? WHERE id=?', ownerId, accountId)
    return true
  })
}

export async function deleteSession(db: Db, sessionToken: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE id_hash=?', hashToken(sessionToken))
}

export async function deleteSessionsForAccount(db: Db, accountId: string): Promise<void> {
  await db.run('DELETE FROM sessions WHERE account_id=?', accountId)
}
