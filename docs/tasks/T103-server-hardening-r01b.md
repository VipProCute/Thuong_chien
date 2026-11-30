# T103 — server hardening part 2 (R01 F03, F10, F11)

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/main.ts`, `server/src/plan-worker.ts`, new `server/test/hardening-2.test.ts`, and existing server tests only where they build the owner cookie string (update them to the new helper if the cookie name changes).
No dependencies. Ponytail **full**. Read `docs/reviews/security-server-pvp.md` F03, F10, F11 (each has the smallest fix) and `server/src/app.ts` (`parseOwner`, `setOwner`, dev-tool/plan route).

## Do exactly this
1. **F03 cookie:** when `process.env.NODE_ENV === 'production'` the owner cookie is named `__Host-owner` (`Secure; HttpOnly; SameSite=Lax; Path=/`, no Domain); otherwise `owner` (local HTTP dev keeps working). `parseOwner` reads only the cookie name for the current mode and accepts only the exact generated format (32 lowercase hex chars — check `newId()`); anything else counts as no cookie. No fallback to the other name. Put the name choice in one place (a `deps`-free constant computed once in `buildServer`, or a `cookieName` option on `ServerDeps` defaulting from `NODE_ENV` — pick the one that keeps tests simplest).
2. **F10 dev tools:** dev tools (plan route) register only when `TC_DEV_TOOLS === '1'` — no longer by default outside production (change in `main.ts`). Document it in one line in `docs/DEPLOY.md` is NOT yours — put it under Requests instead. The web tester panel (`?tester=1`) calls the plan route: list in Requests that local dev now needs `TC_DEV_TOOLS=1`; and update `.claude/launch.json`? No — not yours; Requests.
3. **F11 plan deadline:** `runPlanInWorker` gets a deadline (60 s constant with a one-line why): on expiry `worker.terminate()` and reject with a fixed error; clear the timer on every completion path; the route's `finally` still releases the busy flag (check it does).
4. Keep every existing test passing.

## Tests (`server/test/hardening-2.test.ts`)
- with production mode on, responses set `__Host-owner=<32 hex>; ... Secure`; a request carrying `owner=<valid>` (wrong name) or `__Host-owner=abc` (bad format) is treated as anonymous (e.g. GET state of an existing match → 404).
- in dev mode, `owner` still works end to end (create → state).
- plan route absent (404) unless `devTools` is passed as true — whatever `buildServer` already uses; make sure `main.ts` passes it only for `TC_DEV_TOOLS=1` (unit-test the small expression if it lives in a function, otherwise say so).
- plan worker deadline: with an injected tiny deadline or a fake worker, an expired job rejects and releases the busy flag (follow how plan-worker can be tested without spawning heavy work; if it truly cannot be tested without a real worker, test the timer/cleanup helper you extract).

## Acceptance (run, paste summary lines)
- `npm test -w server`
- `npm run typecheck -w server` (a type error in `server/test/app.test.ts` from another in-flight task (T89) about `roundCommands` may appear; if it is the only error, say so)
Do not commit. Final report in the AGENTS.md shape.
