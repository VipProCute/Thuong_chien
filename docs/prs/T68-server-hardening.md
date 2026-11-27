T68 Server hardening: error bodies, owner cookie, match cap, draft idempotency
Scope: server/src/app.ts, server/test/app.test.ts, docs/tasks/T68-server-hardening.md
What: review findings #11, #12, #18. Errors log server-side and return fixed messages (codes unchanged); owner cookie gets Max-Age (Secure in production); 21st match per owner -> 429 MATCH_LIMIT; draft idempotency key checked first: same body replays even after Ready, different body -> 409 IDEMPOTENCY_MISMATCH.
Tests: npm test -w server -> 30 passed (coordinator run); typecheck clean.
Limits: match cap has no time window (shortcut comment).
Worker: gpt-6-luna · Reviewer: Claude Opus
