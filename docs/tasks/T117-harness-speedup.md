# T117 — make the test-harness suite fast on a 16-thread CPU (results unchanged)

Owner paths (touch nothing else): `packages/test-harness/src/experiment.ts` (parallel seed execution only), `packages/test-harness/package.json` (scripts), new `packages/test-harness/vitest.config.ts`, and these tests (split/re-tag only, no expectation changes): `test/g2-balance.test.ts`, `test/g3-events.test.ts`, `test/plan.test.ts`, `test/npc-strength.test.ts`, `test/experiment.test.ts`, `test/price-response.test.ts`, `test/cli.test.ts`. Do NOT touch `conformance.test.ts`, `opening-orders.test.ts`, `g4-information.*`, `tune-npc.ts` (other workers own them right now), sim-core, content. No dependencies (Node `worker_threads`, `os.availableParallelism()`). Ponytail **full**.

## Why (measured 2026-11-30)
`npm test -w packages/test-harness` takes ~1 h serially and ~25–55 min in parallel on this 16-thread laptop; a few files run hundreds of 12-week matches in one thread. `plan-speed` took 119 s (budget 40 s). The machine has 16 threads; the server's plan route already runs simulations in a worker (`server/src/plan-worker.ts`) and `tune-npc` uses worker threads — reuse those patterns.

## Do exactly this
1. **Measure first:** run `npx vitest run --reporter=verbose` inside `packages/test-harness` once and record per-file wall time (paste the 5 slowest).
2. **Parallel seeds in the experiment runner:** `runExperiment` evaluates (seed × arm) cells in a pool of worker threads (`os.availableParallelism() - 1`, min 1; env `TC_THREADS` overrides; `TC_THREADS=1` keeps the in-process path). Rows must be **identical and in the same order** as today (sort by the existing key after collecting). Add a test: same experiment with `TC_THREADS=1` and `TC_THREADS=4` gives deep-equal rows and manifest (except timing fields).
3. **Split slow suites:** move the heavy gate/acceptance cases (50-seed G2/G3, plan-speed, npc-strength, CLI end-to-end) into files named `*.slow.test.ts`; `vitest.config.ts` excludes `**/*.slow.test.ts` by default; `npm run test:slow -w packages/test-harness` runs only them. Keep a fast smoke case (2–3 seeds) of each in the normal suite so nothing loses coverage entirely. Set `testTimeout` 60 s in the config.
4. Report before/after wall time for `npm test -w packages/test-harness` and `npm run test:slow -w packages/test-harness`.

## Acceptance (run, paste summary lines)
- `npm test -w packages/test-harness` (target: a few minutes)
- `npm run test:slow -w packages/test-harness` (target: well under 15 min)
- `npm run typecheck -w packages/test-harness`
- `npm run experiment -w packages/test-harness -- g2-balance --seeds 10` before and after: identical summary lines
Do not commit. Final report in the AGENTS.md shape.
