T109a PvP server fixes from review R03 (barrier, lease, idempotency, own pick), contracts 0.9.4
Scope: server/src/{app,rooms}.ts, server/test/{pvp-round,pvp-ack}.test.ts, packages/contracts (RoomView.yourPick, 0.9.4, test, docs line), package-lock.json (workspace version)
What: R03-01 SETUP finalization re-checked on every PvP read, so a disconnected last blocker no longer stalls it. R03-02 every PvP action renews the seat lease inside its transaction. R03-04 REPORT advance re-evaluated on every read. R03-07 a repeated Ready with the same key for a resolved round returns the stored outcome. R03-08 RoomView.yourPick returns only the caller's own confirmed SETUP pick.
Tests: server 20 files, 156 passed, 4 skipped (Postgres); typecheck clean; contracts 245 passed (coordinator).
Limits: web does not yet restore the map from yourPick (follow-up); Postgres paths still unverified on a real database.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
