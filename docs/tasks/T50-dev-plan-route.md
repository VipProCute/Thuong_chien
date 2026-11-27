# T50 — dev-only server route for the plan simulator (owner: `server/src/app.ts` one route, `server/src/main.ts` wiring, `server/test/plan.test.ts`)

Read `AGENTS.md` (Ponytail **full**), `packages/contracts/src/plan.ts` (do not change it), `server/src/app.ts`. Another agent is writing `runPlan(request, content): PlanResult` in `packages/test-harness/src/plan.ts` right now; it will be exported from `@tc/test-harness`. Inject it: `buildServer({ ..., runPlan? })` so tests pass a fake and `main.ts` passes the real one (add `@tc/test-harness` as a dependency of `server/package.json` with `"*"` like the other internal packages; the coordinator runs `npm install`).

## Do exactly this
- `POST /api/dev/plan` exists **only** when `deps.devTools === true`; `main.ts` sets it from `process.env.TC_DEV_TOOLS === '1'` or when `NODE_ENV !== 'production'`. When off, the route is not registered (404).
- Body parsed with `PlanRequestSchema`; the server caps `seeds` at 200 and `weeks` at 12 (reject above with 400 and a clear message, do not silently cut). Loads content by `contentVersion`. Returns `PlanResult`. No cookie/ownership needed (no match involved), but it never reads or writes the matches database.
- One run at a time: if a plan is running, a second request gets 429 `PLAN_BUSY` (simple in-process flag).
- Tests with a fake `runPlan`: route absent when devTools is off; 400 on a bad body and on seeds > 200; 200 with the fake result; 429 while busy; matches table untouched.

Run `npm test -w server`, `npm run typecheck -w server` (if `@tc/test-harness` cannot resolve until install, say so — the coordinator installs). Do not touch other packages. Do not commit.
