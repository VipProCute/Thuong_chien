T122 Owner-lookup indexes and batched ledger inserts (R08-10, R08-09/11 part 1)
Scope: server/src/app.ts (schema init, ledger insert), server/test/{indexes-batching,postgres}.test.ts
What: CREATE INDEX IF NOT EXISTS for owner, seat and session lookups (SQLite and Postgres); ledger entries of a round are inserted in one batched statement instead of one round trip each. Lock scope unchanged.
Tests: server 26 files, 201 passed, 5 skipped (Postgres), serial; typecheck clean; PvP rounds load 5 rooms x 4 players x 2 weeks on the updated server: 0 errors (coordinator).
Limits: Postgres paths not run on a real database.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
