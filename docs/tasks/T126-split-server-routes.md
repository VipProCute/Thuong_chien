# T126 — split `server/src/app.ts` into route modules (pure move, no behaviour change)

Owner paths (touch nothing else): `server/src/app.ts` and new files `server/src/routes/{matches,rooms,auth,dev}.ts` (names may vary), `server/src/rooms.ts` if its helpers move. No test changes except imports if a test imports an internal symbol. No dependencies. Ponytail **full**.

## Why
R08 lower-priority follow-up: `app.ts` mixes PvE matches, PvP rooms and rounds, auth, my-matches and dev tools in one very large function, which makes every server task collide on one file.

## Do exactly this
1. Keep `buildServer(deps)` as the entry point and owner of shared state (db, limiters, cookie helpers, projection, transaction helpers). Move route registrations into modules that each export `register<Group>(app, ctx)` where `ctx` is one object of the shared helpers they need (no new abstraction layers beyond that object).
2. Pure move: no logic, SQL, status code or message changes. Deduplicate only exact duplicate helpers (e.g. repeated owner/seat lookups) if the review `docs/reviews/r08-repo-audit.md` names them.
3. Each module stays under ~400 lines.

## Acceptance (run, paste summary lines)
- `npx vitest run --no-file-parallelism` inside `server` — same pass count as before your change (record before and after)
- `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape.
