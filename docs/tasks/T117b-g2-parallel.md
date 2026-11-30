# T117b — run G2 (and other policy-closure experiments) in parallel worker threads

Owner paths (touch nothing else): `packages/test-harness/src/experiment.ts`, `packages/test-harness/src/experiments/g2-balance.ts`, `g3-events.ts`, `price-response.ts`, `npc-strength.ts` (only how arms/plans are declared), `packages/test-harness/test/experiment.test.ts`. Do NOT touch `g4-information.ts`, `conformance.test.ts`, `opening-orders.test.ts`, `tune-npc.ts`, sim-core, content. No dependencies. Ponytail **full**.

## Why
T117 made the runner parallel-capable, but G2's arms are closures (`policy` functions), which cannot cross a worker boundary, so G2 still runs serially (10 seeds: ~619 s). The fix (T117's request): declare arms as **data** — e.g. `{ planId: 'cover-price', params: { priceIndexBps: 10000, coverDays: 14 } }` — and build the policy function inside the worker from a registry keyed by `planId` in the experiment module.

## Do exactly this
1. Add a small plan registry: experiments export `plans: Record<string, (params) => PlayerPolicy>`; arms reference `planId` + JSON `params`. The worker imports the experiment module by name (the CLI already loads `./experiments/${name}.ts`) and rebuilds the policy. Keep closures working for experiments that stay serial (fallback), but convert g2-balance, g3-events, price-response and npc-strength to data arms.
2. Rows and manifests must be identical (deep-equal, same order) to the serial path: add a test comparing `TC_THREADS=1` vs `TC_THREADS=8` on a 3-seed g2 run.
3. Measure: `npm run experiment -w packages/test-harness -- g2-balance --seeds 10` with `TC_THREADS=1` and default threads; paste both summaries (identical) and wall times. Then run `npm run test:slow -w packages/test-harness` once and paste its time.

## Acceptance (run, paste summary lines)
- `npx vitest run test/experiment.test.ts` inside `packages/test-harness`, `npm run typecheck -w packages/test-harness`
- the two g2 timings + identical summaries; the slow-suite wall time
Do not commit. Final report in the AGENTS.md shape.
