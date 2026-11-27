# T05 — game API server (owner: `server/**`)

Read `AGENTS.md`, `docs/PLAN-M1.md`, `docs/contracts.md`, `packages/contracts/src/api.ts`, `state.ts`, `commands.ts`, `engine.ts`. Ponytail level **full**.
GDD sections (use offsets): §2 phases + §2.1 timer rules (90–122), §10.3 API (856–871), §10.5 security (919–922), §11.2 test matrix rows about API/round (935–986).

`@tc/sim-core` (resolveWeek, validateCommands, createInitialState, startMatch) and `@tc/content` (loadContent) are being written right now by other agents. Code against the contract types; in your tests inject a fake engine (`{resolveWeek, validateCommands, createInitialState, startMatch}` passed into `buildServer(deps)`), so you never wait on them.

## Implement (Fastify, already installed; persistence with Node's built-in `node:sqlite` `DatabaseSync` — no new dependency)
1. `server/src/app.ts` → `buildServer({ engine, loadContent, dbPath, now })` (inject `now()` so tests control the clock). `server/src/main.ts` wires the real modules, db file `server/data/game.sqlite`.
2. Tables: `matches(id, owner_id, config_json, state_json, version, phase, round, deadline)`, `drafts(match_id, round, company_id, draft_json, idempotency_key, version)`, `round_results(match_id, round, report_json, state_hash, UNIQUE(match_id, round))`. One transaction per write.
3. Endpoints exactly as `api.ts`: POST /api/matches · POST /api/matches/:id/start · GET /api/matches/:id/state · PUT /api/matches/:id/rounds/:n/draft · POST /api/matches/:id/rounds/:n/ready · GET /api/matches/:id/rounds/:n/report. Validate every body/param with the zod schemas; error shape `{error:{code,message}}`, 4xx for client errors.
4. Rules: owner = a random `owner` cookie (httpOnly, sameSite=lax) set on first create; every route checks match ownership (no IDOR). Draft upsert is atomic with `expectedVersion` (409 on mismatch) and idempotency key (same key ⇒ same response). Ready locks the round exactly once: LOCKED → run NPC commands (the engine export `decideNpcCommands(state, companyId, content, rng)` may not exist yet — call it if present, else no NPC commands) → validate → `resolveWeek` → store result → REPORT. Duplicate ready returns the stored report. Lazy deadline: on any read of a PREPARE match past `deadline`, finalize it exactly once with the confirmed draft. No timer from the client is trusted. State responses hide other companies' drafts and anything not public.
5. Tests `server/test/*.test.ts` with `app.inject` and a temp db: create → start → draft → ready → report happy path; 409 on stale version; same idempotency key twice; ready twice returns the same report and runs resolve once; another owner gets 404; deadline passed ⇒ finalized once on read; bad body ⇒ 400.
Run `npm test -w server` and `npm run typecheck -w server`.
