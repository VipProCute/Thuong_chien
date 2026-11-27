T48 One idempotency key per draft revision; server binds to localhost
Scope: apps/web/src/api/draft.ts, apps/web/test/api.test.ts, server/src/main.ts
What: Review #19 - the draft keeps one idempotency key per revision (new key on add/replace/undo/clear, reused by retries), so a retry after a lost response no longer fails as a conflict. Review #11 (bind only) - the local single-player server listens on 127.0.0.1 unless HOST is set.
Tests: npx vitest run apps/web/test -> 43 passed (coordinator); POST /api/matches through the Vite proxy -> 200 after the bind change (coordinator)
Limits: the Ready request in App.tsx still makes a fresh key per click (server already returns the stored report for a repeated Ready); key not persisted across reloads; cookie Secure/Max-Age and rate limit not in this task
Worker: claude-haiku - Reviewer: coordinator
