T109b Atomicity fixes from review R04
Scope: server/src/{app,db}.ts, server/test/{app,db,db-rollback}.test.ts
What: R04-01 match/room cap check and insert in one tx; R04-02 Ready builds state and report from the same transaction snapshot; R04-03 PvE deadline decided inside one tx with now() read there, with queue-interleaving tests; R04-04 a failed ROLLBACK logs a fixed message, rethrows the original error and leaves the queue usable; R04-05 nested tx documented as inline, with a test.
Tests: server 22 files, 173 passed, 4 skipped (Postgres); typecheck clean (coordinator).
Limits: rollback-failure tests use fake connections.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
