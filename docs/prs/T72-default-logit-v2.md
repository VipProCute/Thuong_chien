T72 New matches use market model logit-v2
Scope: server/src/app.ts (DEFAULT_MARKET_MODEL in the created config), server/test/app.test.ts, docs/PROGRESS.md (Decisions)
What: user approved the default switch after G1 passed (T56b). New server matches store marketModel 'logit-v2'; old saves without the field still replay on logit-v1 (round.ts fallback unchanged).
Tests: npm test -w server -> 32 passed, incl. the 12-week real-engine e2e on logit-v2; typecheck clean (coordinator run).
Limits: harness/plan simulator default switches after T71 (it is comparing hashes against the current harness default).
Worker: Claude Opus (coordinator) · Reviewer: coordinator
