# T125 — purge expired login tokens and sessions (R08 lower-priority follow-up)

Owner paths (touch nothing else): `server/src/auth-store.ts`, `server/src/app.ts` (one call site only), `server/test/auth-store.test.ts`. No dependencies. Ponytail **full**.
Add `purgeExpired(db, now)` deleting login tokens past expiry (and used ones older than 1 day) and sessions past expiry; run it once at startup and opportunistically inside `POST /api/auth/request` at most once per hour (in-memory timestamp; time from `deps.now()`). Add indexes on `login_tokens(expires_at)` and `sessions(expires_at)` for both dialects if missing. Test: expired rows removed, live rows kept, hourly throttle respected.
Acceptance: `npx vitest run --no-file-parallelism` inside `server`, `npm run typecheck -w server`. Do not commit. Final report in the AGENTS.md shape.
