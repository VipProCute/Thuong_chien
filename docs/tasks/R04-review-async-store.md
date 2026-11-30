# R04 — review of the async storage refactor (read-only)

Owner paths: create `docs/reviews/r04-async-store.md` only. Read-only everywhere else; never edit code. Note: another worker is editing `server/src/db.ts` / `app.ts` right now for the Postgres adapter (T106b) — review the committed version: `git show HEAD:server/src/db.ts`, `git show HEAD:server/src/app.ts`, `git show HEAD:server/src/rooms.ts`, and the diff of commit `427f5b5` (`git show 427f5b5 --stat`, `git diff 427f5b5^1 427f5b5 -- server/src`).

## Look for (each: severity bug/risk/nit, file:line, concrete failing scenario, smallest fix)
- **Deadlock:** inside a `tx(async t => …)` callback, any call through the outer `db` (or a helper that captured it, e.g. `roomView(db, …)`, `projection`, `lazyFinish`, `privateReport`) waits on the queue held by the transaction → the request hangs forever. List every such call path.
- **Lost atomicity:** read-then-write sequences that used to sit inside one `BEGIN IMMEDIATE` and are now split across `await`s outside `tx`, letting another request interleave (Ready vs deadline, join seat numbering, ack advance, setup finalize).
- **Rollback paths:** every early-return error response that previously ROLLBACKed — is it still rolled back (not committed)?
- **Error handling:** an exception inside `tx` after `BEGIN` always ends in `ROLLBACK`; a failed `ROLLBACK` cannot wedge the queue.
- **Postgres readiness:** spots where the code still relies on SQLite-only behaviour (sync semantics, `rowid`, `PRAGMA`, `json_extract`, integer affinity) that T106b must handle.
End with a ranked "fix now" list.

Final report in the AGENTS.md shape (Tests: none, review only).
