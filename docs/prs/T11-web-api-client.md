T11 Web API client, draft store and match hook
Scope: apps/web/src/api/, apps/web/test/api.test.ts
What: One typed function per M1 endpoint, every response parsed with the contract zod schema, ApiError on {error} bodies or schema mismatch. Draft store keeps one command per type+target, undo before lock, saves with expectedVersion + fresh idempotency key, 409 -> conflict, unsaved draft kept in sessionStorage. useMatch polls only while LOCKED/RESOLVING; countdown uses server deadline and the server clock offset from the Date header.
Tests: npx vitest run apps/web/test -> 6 passed; typecheck clean (coordinator run)
Limits: sessionStorage failures are swallowed (draft then lives only in memory)
Worker: gpt-6-luna - Reviewer: coordinator
