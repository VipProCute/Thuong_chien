T116 Versioned SHA-256 digest for persisted round state (finding #17)
Scope: server/src/state-digest.ts, server/src/app.ts (round persistence part), server/test/{persistence,state-digest}.test.ts
What: New round results store sha256:<hex> of the canonical persisted state next to the 32-bit FNV hash and check it on read/replay; legacy rows without a digest stay readable; SQLite and Postgres migrations. Simulation goldens unchanged. Merged together with T108i because both edited server/src/app.ts.
Tests: server 25 files, 193 passed, 4 skipped (serial); typecheck clean (coordinator).
Limits: Postgres migration not run on a real database.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
