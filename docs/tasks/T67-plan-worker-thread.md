# T67 — run the dev plan simulator in a worker thread

Owner paths (touch nothing else): `server/src/plan-worker.ts` (new), `server/src/main.ts` (one import + the `runPlan` argument), `server/test/plan-worker.test.ts` (new).
Read first: `AGENTS.md` (Ponytail **full**), `server/src/app.ts` lines 25–35 and 215–230 (the route already awaits `runPlan` and already rejects a second request with 429), `server/src/main.ts`, `packages/test-harness/src/plan.ts` (`runPlan(input, content)`). Do not change `app.ts` or the harness.

## Why
`runPlan` takes ~0.5 s per seed (50 seeds ≈ 35 s) on the server's only thread, so every other request (the game itself) freezes while a tester runs a plan.

## Do exactly this
1. `server/src/plan-worker.ts` exports `runPlanInWorker(request: PlanRequest, content: Content): Promise<PlanResult>`: starts `new Worker(new URL(import.meta.url))` (same file; when `!isMainThread`, the worker branch imports `runPlan` from `@tc/test-harness`, runs it on `workerData`, posts the result) with `workerData: { request, content }`; resolves on `message`, rejects on `error` and on `exit` with a non-zero code. One worker per call, it exits after posting (the route allows one plan at a time, no pool needed). The result is re-validated by the route already (`PlanResultSchema.parse`).
2. `main.ts`: pass `runPlan: runPlanInWorker` instead of the harness `runPlan` (drop that import).
3. `server/test/plan-worker.test.ts`: (a) `runPlanInWorker` on a 1-seed, 1-week request for `an-phu-m1` returns the same `weeks`/`summary` as calling harness `runPlan` directly (ignore `elapsedMs`); (b) while it runs, the main thread is not blocked: a `setInterval` tick counter started before the call advances at least a few times before the promise resolves (use 2 seeds × 2 weeks so it lasts long enough); (c) an invalid request (e.g. `seeds: 0`) rejects.

Node 25 runs `.ts` natively; check that a worker started from a `.ts` URL works in vitest (if vitest's transform gets in the way, point `new Worker` at the file path with `fileURLToPath`, and say what you found in the report).

## Acceptance (run these, paste the summary lines)
- `npm test -w server`
- `npm run typecheck -w server`

Do not commit. Final report in the AGENTS.md shape.
