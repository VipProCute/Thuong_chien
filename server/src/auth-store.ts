import { randomBytes, timingSafeEqual } from 'node:crypto'
import { hashToken, newLoginToken, normalizeEmail, TOKEN_TTL_MS, verifyToken } from './auth.ts'
import type { Db } from './db.ts'

// A 30-day lifetime keeps sign-in convenient while limiting stolen session exposure.
const SESSION_TTL_MS = 30 * 24 * 60 * 60_000
const MAX_ACTIVE_LINKS = 5
const MAIL_WINDOW_MS = 15 * 60_000
const MAIL_COOLDOWN_MS = 60_000
const MAIL_CAPACITY = 10_000
const USED_TOKEN_RETENTION_MS = 24 * 60 * 60_000
const PURGE_INTERVAL_MS = 60 * 60_000

export async function ensureAuthTables(db: Db): Promise<void> {
  await db.tx(async db => {
    const integer = db.dialect === 'postgres' ? 'BIGINT' : 'INTEGER'
    await db.exec(`
      CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at ${integer} NOT NULL);
      CREATE TABLE IF NOT EXISTS login_tokens(hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at ${integer} NOT NULL, used_at ${integer});
      CREATE TABLE IF NOT EXISTS sessions(id_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at ${integer} NOT NULL, expires_at ${integer} NOT NULL);
      CREATE TABLE IF NOT EXISTS mail_limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at ${integer} NOT NULL, last_at ${integer} NOT NULL);
      CREATE INDEX IF NOT EXISTS login_tokens_expires_at_idx ON login_tokens(expires_at);
      CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);
      CREATE INDEX IF NOT EXISTS sessions_account_created_idx ON sessions(account_id, created_at DESC, id_hash DESC);
    `)
    const columns = db.dialect === 'postgres' ? new Set<string>() : new Set((await db.all<{ name: string }>('PRAGMA table_info(accounts)')).map(column => column.name))
    if (!columns.has('owner_id')) await db.exec(`ALTER TABLE accounts ADD COLUMN ${db.dialect === 'postgres' ? 'IF NOT EXISTS ' : ''}owner_id TEXT`)
    const tokenColumns = db.dialect === 'postgres' ? new Set<string>() : new Set((await db.all<{ name: string }>('PRAGMA table_info(login_tokens)')).map(column => column.name))
    if (!tokenColumns.has('nonce_hash')) await db.exec(`ALTER TABLE login_tokens ADD COLUMN ${db.dialect === 'postgres' ? 'IF NOT EXISTS ' : ''}nonce_hash TEXT`)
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
  await db.run('DELETE FROM login_tokens WHERE expires_at<=? OR (used_at IS NOT NULL AND used_at<=?)', now, now - USED_TOKEN_RETENTION_MS)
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

type LoginResult = { result: 'OK' | 'INVALID' | 'EXPIRED' | 'USED' | 'WRONG_BROWSER'; email?: string }
type TokenRow = { hash: string; email: string; expires_at: number; used_at: number | null; nonce_hash: string | null }

export async function createLoginToken(db: Db, email: string, now: number, nonce?: string): Promise<{ token: string }> {
  const normalized = normalizeEmail(email)
  if (!normalized) throw new Error('Invalid email')
  // Missing nonce is deliberately unrecoverable for legacy callers, not an unbound link.
  const nonceHash = hashToken(nonce || randomBytes(32).toString('base64url'))
  const { token, hash } = newLoginToken()
  await db.tx(async t => {
    await t.run('DELETE FROM login_tokens WHERE expires_at<=?', now - TOKEN_TTL_MS)
    const count = await t.get<{ count: number }>('SELECT COUNT(*) AS count FROM login_tokens WHERE email=? AND used_at IS NULL AND expires_at>?', normalized, now)
    if ((count?.count ?? 0) >= MAX_ACTIVE_LINKS) throw new Error('Too many active login links')
    await t.run('INSERT INTO login_tokens(hash, email, expires_at, used_at, nonce_hash) VALUES (?, ?, ?, NULL, ?)', hash, normalized, now + TOKEN_TTL_MS, nonceHash)
  })
  return { token }
}

async function inspect(t: Db, token: string, nonce: string | undefined, now: number): Promise<LoginResult> {
  const row = await t.get<TokenRow>('SELECT hash, email, expires_at, used_at, nonce_hash FROM login_tokens WHERE hash=?', hashToken(token))
  const result = verifyToken(row && { hash: row.hash, expiresAt: row.expires_at, usedAt: row.used_at }, token, now)
  if (result !== 'OK' || !row) return { result }
  const actual = Buffer.from(hashToken(nonce ?? ''), 'hex')
  const expected = Buffer.from(row.nonce_hash ?? '', 'hex')
  if (!nonce || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return { result: 'WRONG_BROWSER' }
  return { result: 'OK', email: row.email }
}

export async function inspectLoginToken(db: Db, token: string, nonce: string | undefined, now: number): Promise<LoginResult> {
  return inspect(db, token, nonce, now)
}

export async function consumeLoginToken(db: Db, token: string, now: number, nonce?: string): Promise<LoginResult> {
  return db.tx(async t => {
    const result = await inspect(t, token, nonce, now)
    if (result.result !== 'OK' || !result.email) return result
    await t.run('UPDATE login_tokens SET used_at=? WHERE hash=?', now, hashToken(token))
    await t.run('INSERT INTO accounts(id, email, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING', randomBytes(16).toString('hex'), result.email, now)
    return result
  })
}

// Every attempt consumes IP/global budget, including address-suppressed attempts.
export async function checkMailLimit(db: Db, ip: string, email: string, now: number): Promise<'OK' | 'IP_LIMIT' | 'GLOBAL_LIMIT' | 'ADDRESS_LIMIT' | 'CAPACITY'> {
  const normalized = normalizeEmail(email)
  if (!normalized) throw new Error('Invalid email')
  return db.tx(async t => {
    await t.run("DELETE FROM mail_limits WHERE expires_at<=? AND (key NOT LIKE 'address:%' OR last_at<=?)", now, now - MAIL_COOLDOWN_MS)
    const keys = ['global', `ip:${hashToken(ip)}`, `address:${hashToken(normalized)}`]
    type Limit = { count: number; expires_at: number; last_at: number }
    const rows = await Promise.all(keys.map(key => t.get<Limit>('SELECT count, expires_at, last_at FROM mail_limits WHERE key=?', key)))
    if ((rows[0]?.count ?? 0) >= 1000) return 'GLOBAL_LIMIT'
    if ((rows[1]?.count ?? 0) >= 20) return 'IP_LIMIT'
    const size = await t.get<{ count: number }>('SELECT COUNT(*) AS count FROM mail_limits')
    if ((size?.count ?? 0) + rows.filter(row => !row).length > MAIL_CAPACITY) return 'CAPACITY'
    const addressLimited = !!rows[2] && ((rows[2].expires_at > now && rows[2].count >= 5) || now - rows[2].last_at < MAIL_COOLDOWN_MS)
    for (let i = 0; i < (addressLimited ? 2 : 3); i++) {
      const row = rows[i]
      if (row) await t.run('UPDATE mail_limits SET count=count+1, last_at=? WHERE key=?', now, keys[i])
      else await t.run('INSERT INTO mail_limits(key, count, expires_at, last_at) VALUES (?, 1, ?, ?)', keys[i], now + MAIL_WINDOW_MS, now)
    }
    return addressLimited ? 'ADDRESS_LIMIT' : 'OK'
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

// Call inside the confirmation transaction; a conflicting owner must not be adopted.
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
