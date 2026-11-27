# T68 — server hardening: error bodies, owner cookie, match cap, draft idempotency

Owner paths (touch nothing else): `server/src/app.ts`, `server/test/app.test.ts` (or a new `server/test/hardening.test.ts`).
Another worker is editing `packages/sim-core` right now; do not touch it, contracts, the harness or web. Do not add dependencies.

Read first: `AGENTS.md` (Ponytail **full**), `docs/reviews/architecture-qa-m1.md` findings **#11, #12, #18** (the spec), `server/src/app.ts`, existing `server/test/app.test.ts` for how tests build the server.

## Do exactly this
1. **#12 no internals in error bodies.** Every `bad(reply, …, String(e))` returns a fixed, short Vietnamese-free English message per code (e.g. `'Could not create the match'`, `'Could not resolve the week'`) and logs the error server-side with `app.log.error({ err: e, code }, …)`. Keep the codes unchanged (clients depend on them). Exception: zod validation failures that already return their own 400 bodies stay as they are.
2. **#11 owner cookie and cap.** Cookie gets `Max-Age=31536000`; add `; Secure` only when `process.env.NODE_ENV === 'production'` (local http dev must keep working). Cap matches per owner: the 21st `POST /api/matches` from one owner cookie returns `429 { error: { code: 'MATCH_LIMIT', message } }` — count rows in the existing matches table for that owner; a constant `MAX_MATCHES_PER_OWNER = 20` with a `// shortcut:` comment (no time window; replace with real rate limiting when the server is public). Binding to 127.0.0.1 is already done in `main.ts`; leave it.
3. **#18 draft idempotency.** Store a hash of the draft body with the idempotency key (reuse the existing `drafts.draft_json` column: it already stores `{ draft, response }`, so compare the stored `draft` with the new body by stable JSON). Check the key **first**: same key + same body → return the stored response even after the phase moved on (no 409); same key + different body → `409 { code: 'IDEMPOTENCY_MISMATCH' }`.
4. Tests: a forced engine throw (inject an engine whose `resolveWeek` throws a message like `'secret internals'`) returns a body without that text; cookie has `Max-Age` and no `Secure` when NODE_ENV is not production; 21st create → 429 `MATCH_LIMIT`; draft replay with the same key after Ready returns the cached response; same key different body → 409 `IDEMPOTENCY_MISMATCH`.

## Acceptance (run these, paste the summary lines)
- `npm test -w server`
- `npm run typecheck -w server` (errors coming from `packages/sim-core` are another worker's work in progress; list them but do not fix them)

Do not commit. Final report in the AGENTS.md shape.
