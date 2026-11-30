# T108g — login storage on the `Db` interface (accounts, login tokens, sessions)

Owner paths (touch nothing else): new `server/src/auth-store.ts`, new `server/test/auth-store.test.ts`. Do NOT touch `app.ts` (another worker edits it), `auth.ts`, `db.ts`, packages, web. No dependencies. Ponytail **full**.

## Read first
`server/src/db.ts` (`Db`, `dialect`, `tx`), `server/src/auth.ts` (`newLoginToken`, `hashToken`, `verifyToken`, `TOKEN_TTL_MS`, `normalizeEmail`), `server/src/app.ts` (read only: how tables are created per dialect and how the owner cookie id looks — `newId()` 32 hex), `docs/PLAN-PVP.md` open question 5 (losing the cookie loses the seat — login fixes this).

## Build `auth-store.ts` (all functions take a `Db`; time is passed in)
- `ensureAuthTables(db)`: `accounts(id TEXT PK, email TEXT UNIQUE, created_at BIGINT/INTEGER)`, `login_tokens(hash TEXT PK, email TEXT, expires_at, used_at NULL)`, `sessions(id_hash TEXT PK, account_id TEXT, owner_id TEXT, created_at, expires_at)` — SQLite and Postgres variants via `db.dialect` (BIGINT for times in Postgres).
- `createLoginToken(db, email, now)` → `{ token }`: stores only the hash, expiry `now + TOKEN_TTL_MS`; deletes this email's older unused tokens.
- `consumeLoginToken(db, token, now)` → `{ result: 'OK'|'INVALID'|'EXPIRED'|'USED', email? }` inside one `tx`: verify with `verifyToken`, mark used, find-or-create the account.
- `createSession(db, accountId, ownerId, now)` → `{ sessionToken }` (32 random bytes base64url; store only its sha256; 30-day expiry, one-line why). The session links the account to the browser's existing **owner id**, so seats and matches created before login stay with the player.
- `sessionFor(db, sessionToken, now)` → `{ accountId, email, ownerId } | null` (expired → null).
- `ownerForAccount(db, accountId)` → the owner id of the newest session, so a second device that signs in adopts the same owner id (seats follow the account).
- `deleteSession(db, sessionToken)`.

## Tests (`server/test/auth-store.test.ts`, SQLite `sqliteDb` on a temp file)
- token round trip OK; second use USED; after TTL EXPIRED; wrong token INVALID; only hashes stored (assert no plain token in the table).
- consume creates the account once; same email twice → same account id.
- session: create → sessionFor returns account + owner; expired → null; delete → null; `ownerForAccount` returns the first device's owner id for a second device.

## Acceptance (run, paste summary lines)
- `npx vitest run test/auth-store.test.ts` inside `server`
- `npm run typecheck -w server` (if the only errors are in files another worker is editing, say so)
Do not commit. Final report in the AGENTS.md shape.
