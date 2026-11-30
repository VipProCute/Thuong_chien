T106a Server storage behind an async Db interface (SQLite adapter, pure refactor)
Scope: server/src/{db,app,rooms,main}.ts, server/test/plan.test.ts
What: New Db interface (get/all/run/exec/tx/close) with a SQLite adapter that queues every operation and runs tx as BEGIN IMMEDIATE ... COMMIT/ROLLBACK, with transaction-scoped calls bypassing the queue. All ~110 synchronous db calls and 13 transactions in app.ts/rooms.ts now await the interface; behaviour unchanged. Prepares the Postgres adapter (T106b).
Tests: server 19 files, 133 passed; typecheck clean; PvP lobby load 5 rooms x 8 and PvE load 10 x 2 against the refactored server: 0 errors (coordinator).
Limits: SQLite still uses the sync driver behind the async interface.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
