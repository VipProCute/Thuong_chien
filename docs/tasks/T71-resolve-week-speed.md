# T71 — make `resolveWeek` fast (pure performance, results must not change)

Owner paths (touch nothing else): `packages/sim-core/src/round.ts`, `packages/sim-core/src/market/{sellOut,reorder,allocation}.ts`, `packages/sim-core/src/inventory/**`, `packages/sim-core/src/alerts.ts`, `packages/sim-core/test/perf.test.ts` (new), `packages/test-harness/test/plan.test.ts` (the two `shortcut` timeout lines only).
Do not touch contracts, content, models' options/behaviour, the harness sources, server or web.

Read first: `AGENTS.md` (Ponytail **full**), `packages/sim-core/src/round.ts`, `market/sellOut.ts`, `market/reorder.ts`, `market/allocation.ts`, `inventory/index.ts`.

## Why
A 12-week match now takes ~0.9 s on `logit-v1` and ~1.1 s on `logit-v2` (`an-phu-m1`, 4 companies, local supply on). The plan simulator runs 50 seeds per click and the coming rebalance (T57) runs it hundreds of times. Target: **≤ 0.35 s per match on `logit-v2`**, so 50 seeds finish in < 20 s.

## Rules
- **Byte-identical results.** Before any edit, record the 12 weekly `stateHash` values of `runMatch` (`packages/test-harness/src/match.ts`) for seeds 1–10 with no model and with `model: 'logit-v2'` (a throwaway script under `packages/sim-core/` or a temporary test; delete it after). After your changes all 240 must be identical. The golden hashes in `test-harness/test/conformance.test.ts` must keep passing untouched.
- Keep sim-core pure (no clock in sim-core code; timing lives in the test). No caches that survive between calls (module-level mutable state) — per-call indexes only.
- Same structure and readability: replace repeated linear scans with per-call `Map` indexes; do not rewrite the algorithms.

## Where the time likely goes (measure first, then fix the top items)
Profile with `node --cpu-prof packages/test-harness/src/cli.ts --seed 1 --weeks 12` (or a small timing script) and read the top self-time functions. Suspects, from reading the code:
- `round.ts` `shelves()`: for every known shelf it filters **all** `state.inventoryLots`, runs `pickFefo` over all lots, then `inventoryLots.find` — called twice per day. Index lots by `outletId|skuId|supplier` once per call.
- `round.ts` delivery loop: per order it re-filters lots for shelf used, receivables for credit used, and `content.outlets.find` / `content.skus.find` inside loops; `consume(...)` per sale scans all lots; `canSupply` scans all lots per company × SKU × outlet; `recentSales` remaps history with `content.outlets.find` per row every day.
- `sellOut.ts`: `stock.map(...).filter(...)` over all shelves per cohort × category and again per shortage branch; `content.skus.filter` per cohort; `weightsFor` recomputes `Math.log/exp` for the same shelves repeatedly.
- `reorder.ts`: per outlet × SKU it filters `recentSales`, `stock`, `pending` linearly.

## Tests
- `test/perf.test.ts`: one 12-week `logit-v2` match of `an-phu-m1` (build it the way the harness does, or import from `@tc/test-harness` if the package graph allows; otherwise replicate the minimal loop with `createInitialState`/`startMatch`/`resolveWeek` and no player commands) finishes in < 1.5 s (a loose guard against regressions; real target measured in the report).
- In `test-harness/test/plan.test.ts` restore: plan-determinism back to the default timeout (remove the `20_000` and its comment) and plan-speed back to `60_000` (or lower if you reach it comfortably), removing the `shortcut` comment.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/sim-core`
- `npm test -w packages/test-harness`
- `npm run typecheck -w packages/sim-core`
- `npm run plan -w packages/test-harness -- --region industrial --category C07 --price 95 --cover 14 --seeds 50` (paste the elapsed time line; this runs the default model)
- In the report: ms per match before/after for `logit-v1` and `logit-v2`, the top 5 profile entries before and after, and "hashes seeds 1–10 × 2 models identical: yes/no".

Do not commit. Final report in the AGENTS.md shape.
