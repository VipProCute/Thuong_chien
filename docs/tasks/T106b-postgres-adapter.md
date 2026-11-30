# T106b — PostgreSQL adapter for the server `Db` (pg driver)

Owner paths (touch nothing else): `server/src/db.ts` (add `postgresDb`), `server/src/app.ts` (SQL dialect spots and DDL/migrations only), `server/src/rooms.ts` (SQL only), `server/src/main.ts` (choose adapter), new `server/test/postgres.test.ts`, `render.yaml` (add a Render PostgreSQL database and `DATABASE_URL` wiring), `docs/DEPLOY.md` (Postgres section).
`pg@8.23.1` and `@types/pg@8.23.1` are already installed in `server` (user approved). No other dependencies. Ponytail **full**.

## Read first
`server/src/db.ts` (the `Db` interface and the SQLite adapter's queue + `tx` semantics), `server/src/app.ts` and `rooms.ts` SQL (≈10 dialect spots: `PRAGMA table_info`, `json_extract`, `rowid` ordering, `INSERT … ON CONFLICT`, `?` placeholders, `INTEGER` epoch ms), `docs/DEPLOY.md`, `render.yaml`.

## Do exactly this
1. `postgresDb(connectionString): Db` with `pg.Pool`:
   - placeholders: convert `?` to `$1…$n` in one small function (no `?` inside string literals in our SQL — check, and keep it that way);
   - `get` / `all` / `run` / `exec` on the pool;
   - `tx(work)`: take one client, `BEGIN`, then `SELECT pg_advisory_xact_lock(42)` so writer transactions are serialized exactly like SQLite's `BEGIN IMMEDIATE` (one line why), run `work` with a `Db` bound to that client (nested `tx` inline), `COMMIT` / `ROLLBACK`, release the client;
   - numbers: epoch-ms and counts come back as `bigint`/string from pg — parse `INT8` (type 20) to JS number via `pg.types.setTypeParser` (safe: all our values are < 2^53), and `COUNT(*)` results likewise.
2. Dialect: one `dialect: 'sqlite' | 'postgres'` field on `Db` (or a tiny helper) used only where SQL must differ:
   - DDL: `CREATE TABLE IF NOT EXISTS` with `BIGINT` for epoch-ms/round columns in Postgres; migrations use `ALTER TABLE … ADD COLUMN IF NOT EXISTS` in Postgres instead of `PRAGMA table_info`;
   - `json_extract(config_json,'$.mode')` → `(config_json::json->>'mode')`;
   - ordering by `rowid` → add an explicit insertion-order column (e.g. `seat_no` / `created_at`) used by both dialects, or `ORDER BY company_id` if that is equivalent — keep seat order identical to today on SQLite.
3. `main.ts`: `DATABASE_URL` set → `postgresDb`, else SQLite at `TC_DB_PATH` / default. `render.yaml`: a `databases:` entry (Singapore, smallest plan) and `DATABASE_URL` from `fromDatabase … connectionString`; drop the disk and `TC_DB_PATH` from the service. `docs/DEPLOY.md`: Postgres section (what Render creates, backups are the Render plan's, local dev stays SQLite).
4. `server/test/postgres.test.ts`: runs only when `TC_TEST_PG_URL` is set (`describe.skipIf(!process.env.TC_TEST_PG_URL)`); when set, builds the server on Postgres and runs a short PvE week + a 2-human PvP week through `inject`, plus the `tx` serialization test from `db.test.ts`. Also add a **always-on** unit test for the `?`→`$n` converter.
5. All existing (SQLite) server tests must still pass unchanged.

## Acceptance (run, paste summary lines)
- `npm test -w server` (Postgres tests skipped — there is no local Postgres on this machine; say so)
- `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape; list exactly what still needs a real Postgres to verify.
