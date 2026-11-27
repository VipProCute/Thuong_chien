T05 Game API server: Fastify + node:sqlite
Scope: server/src/app.ts, server/src/main.ts, server/test/
What: The six M1 endpoints with zod-validated input, {error:{code,message}} errors, httpOnly owner cookie and an ownership check on every route (no IDOR), drafts upserted in one transaction with expectedVersion (409) and idempotency keys, Ready locks and resolves exactly once (NPC commands if exported), duplicate Ready returns the stored report, lazy finalisation of an expired PREPARE on read, state view hides other companies' private data.
Tests: npm test -w server -> 4 passed covering happy path, 409, idempotent replay, double Ready, foreign owner, expired deadline, bad body; typecheck clean (coordinator run)
Limits: single local owner cookie, no auth; deadline worker is lazy (on read)
Worker: gpt-6-luna - Reviewer: coordinator
