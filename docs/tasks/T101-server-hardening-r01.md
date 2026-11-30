# T101 — server hardening from review R01 (F02, F04, F05, F12)

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/rooms.ts`, new `server/src/limits.ts`, new `server/test/hardening.test.ts`.
Do NOT touch packages, web, `pvp-barrier.ts`. No dependencies (Node built-ins only). Ponytail **full**.

## Read first
`docs/reviews/security-server-pvp.md` findings **F02, F04, F05, F12** (each has a failure scenario and smallest fix) and the "Ranked top 5"; `server/src/app.ts`; `server/test/` (how tests build the server with `inject` and an injected `now`).

## Do exactly this
1. `limits.ts`: one tiny fixed-window limiter `createLimiter({ windowMs, max, maxKeys })` → `hit(key, now): boolean` (true = allowed). Bounded memory: when `maxKeys` is reached, drop expired keys first, then the oldest key. Time comes from the caller (`deps.now()`), never `Date.now()`.
2. F02/F05: key limits by **client IP** (`req.ip`) in addition to the owner cookie, so omitting/rotating the cookie does not reset them: match + room creation ≤ 30 per IP per hour; failed joins ≤ 20 per IP per minute (keep the existing 10 per owner per minute); a global cap of 2 000 failed joins per minute. 429 with the existing fixed error codes (`MATCH_LIMIT`, `JOIN_LIMIT`). Fastify `trustProxy` stays off (document in a one-line comment that Render needs `trustProxy: 1` at deploy, under a `// shortcut:` comment).
3. F04: for every state-changing route (`POST`, `PUT`, `DELETE` under `/api/`), reject with 403 `BAD_ORIGIN` when an `Origin` header is present and its host differs from the request `Host` header; allow requests with no `Origin` (curl, server tests). One `onRequest` hook, a few lines.
4. F12: a Fastify `setErrorHandler` that returns the fixed `ApiErrorSchema` envelope (`{ error: { code: 'INTERNAL', message: 'Internal error' } }`, status 500, or 400 `BAD_REQUEST` for Fastify validation/parse errors such as invalid JSON) and logs the error without request bodies or cookies.
5. Keep every existing behaviour and test passing.

## Tests (`server/test/hardening.test.ts`)
- creating matches/rooms without a cookie from one IP hits 429 at the 31st within the hour and succeeds again after the window (advance injected `now`).
- 21 failed joins from one IP with rotating cookies → 429 `JOIN_LIMIT`.
- limiter memory stays ≤ `maxKeys` after 10 000 distinct keys.
- POST with `Origin: http://evil.example` and `Host: localhost` → 403 `BAD_ORIGIN`; same-host Origin and no Origin → allowed.
- invalid JSON body → 400 with the fixed envelope; a thrown error inside a route → 500 `INTERNAL` envelope, no stack in the body.

## Acceptance (run, paste summary lines)
- `npm test -w server`
- `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape.
