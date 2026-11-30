# T106a — server storage behind an async `Db` interface (SQLite adapter only, pure refactor)

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/rooms.ts`, new `server/src/db.ts`, `server/test/**` (only where a test needs `await` or the new constructor), `server/src/main.ts` (construct the adapter).
No new dependencies (`pg` is installed but NOT used in this task). Do not touch packages or web. Ponytail **full**.

## Why
The user approved PostgreSQL for go-live (`pg` driver). `pg` is async; today every route calls `node:sqlite` synchronously (≈110 `db.prepare/exec` calls, 13 `BEGIN IMMEDIATE` transactions). This task only makes the server async-ready with the **same SQLite behaviour**; T106b adds the Postgres adapter.

## Do exactly this
1. `server/src/db.ts`:
   ```ts
   export interface Db {
     get<T>(sql: string, ...args: unknown[]): Promise<T | undefined>
     all<T>(sql: string, ...args: unknown[]): Promise<T[]>
     run(sql: string, ...args: unknown[]): Promise<void>
     exec(sql: string): Promise<void>          // DDL / multi-statement
     tx<T>(work: (t: Db) => Promise<T>): Promise<T>  // serialized writer transaction (SQLite: BEGIN IMMEDIATE … COMMIT / ROLLBACK on throw)
     close(): Promise<void>
   }
   export function sqliteDb(path: string): Db
   ```
   SQLite `tx` must serialize: keep one in-process promise queue so two concurrent `tx` calls never interleave on the single connection (today `BEGIN IMMEDIATE` on one sync connection did that implicitly). Nested `tx` inside `tx` runs inline (no second BEGIN).
2. `app.ts` / `rooms.ts`: replace every direct `db.prepare(...).get/all/run` and `db.exec` with `await` on the `Db` methods; every `db.exec('BEGIN IMMEDIATE') … COMMIT / rollback()` block becomes `await db.tx(async t => { … })` using `t` inside. Early `return`s inside a transaction become returns from the callback (commit) or throws (rollback) — keep exactly the same commit/rollback outcome per path as today (read each carefully: some paths ROLLBACK and return an error response; express those as returning a value from a callback that you mark as rollback, e.g. throw a small `Rollback(value)` and catch it outside `tx` — choose one clear pattern and use it everywhere).
   `buildServer` takes `deps.db?: Db` and falls back to `sqliteDb(deps.dbPath)` so existing tests keep passing `dbPath`. DDL/migrations (`CREATE TABLE`, `PRAGMA table_info` checks) run once at startup: `buildServer` becomes async **or** registers them in a Fastify `onReady` hook — pick the one that keeps tests simplest and say which.
3. `rooms.ts` `roomView` takes the `Db` and becomes async.
4. Behaviour must be identical: same responses, same status codes, same rows.

## Tests
- All existing server tests pass (update only for `await`/construction). Tests that open the sqlite file with `DatabaseSync` to inspect rows may keep doing so.
- New `server/test/db.test.ts`: `tx` rolls back on throw; two concurrent `tx` calls run one after the other (assert order with an array); nested `tx` does not deadlock.

## Acceptance (run, paste summary lines)
- `npm test -w server` (all files; the 12-week e2e tests have explicit timeouts)
- `npm run typecheck -w server`
- `node scripts/load/pvp-lobby-load.ts --base http://127.0.0.1:8787 --rooms 3 --players 4` — only if you can start the server; otherwise say so (the coordinator runs it).
Do not commit. Final report in the AGENTS.md shape.
