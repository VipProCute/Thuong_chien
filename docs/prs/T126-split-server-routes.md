T126 Split server/src/app.ts into route modules (pure move)
Scope: server/src/app.ts (749 -> 295 lines), server/src/routes/{matches,rooms,rounds,auth,dev}.ts
What: buildServer keeps shared state and helpers (db, limiters, cookies, projection, transactions) and calls register<Group>(app, ctx) per module. No logic, SQL, status or message changes.
Tests: server 26 files, 203 passed, 5 skipped — same as before (serial); typecheck clean; PvP rounds and PvE load smoke on the refactored server: 0 failures (coordinator).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
