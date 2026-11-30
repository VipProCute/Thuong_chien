T110a "My matches" API + trustProxy from env (contracts 0.9.5)
Scope: server/src/{app,main}.ts, server/test/{my-matches,plan}.test.ts, packages/contracts (MyMatch DTOs, 0.9.5, test, docs line), render.yaml (TC_TRUST_PROXY=1), docs/DEPLOY.md
What: GET /api/my/matches lists the caller's PvE matches and PvP seats (newest first, max 20, finished last, nothing about other players; empty without a cookie); matches gain updated_at. ServerDeps.trustProxy from TC_TRUST_PROXY (Render: 1 hop) so per-IP limits see real client IPs; the old shortcut comment is gone. Coordinator named the columns in plan.test's raw insert (the new column broke it).
Tests: server 24 files, 193 passed, 4 skipped (run serially; in parallel 6 real-engine tests timed out while 3 CPU-heavy workers ran); contracts 246 passed; typecheck clean (coordinator).
Limits: existing matches show updatedAt 0 until their next write; trust one hop only behind a sanitizing proxy.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
