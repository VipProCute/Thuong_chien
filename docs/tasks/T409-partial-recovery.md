# T409 — Market model `logit-v3h`: outlet reorder recovers halfway toward the in-stock rate

Read:
- `AGENTS.md`: run only the test files named below, never full suites or experiments on this machine.
- `docs/ENGINE-INTEGRATION.md`.
- `docs/tasks/T405-reorder-recovery.md`.
- `packages/sim-core/src/market/reorder.ts`: the `makeOutletReorderDay` target block, about lines 150–170.
- `packages/sim-core/src/market/models/logit-v3.ts`: `makeLogitV3` and its exports.
- `packages/sim-core/src/market/models/index.ts`.
- `packages/sim-core/test/market/reorder-recovery.test.ts`.

Ponytail full. Model: gpt-6.1-sol. Branch `task/T409-partial-recovery`, in this worktree.
Owned:
- `packages/sim-core/src/market/reorder.ts`, `market/models/logit-v3.ts` and `market/models/index.ts`.
- `packages/sim-core/test/market/reorder-recovery.test.ts`.

No contract or content change. Do not change `logit-v3` or `logit-v3r` behaviour.

## Why (coordinator measurements; B-4 `--controls`, seeds 17–80 × 4 seats, the same 256 player pairs per arm)

| | v3 (`b4p-1ea6121`) | v3r (`b4r-dc211d6`) |
|---|---|---|
| Re-draw jitter, median \|Δscore\| | 2.7 % | **1.13 %** [0.82, 1.43] |
| Player final rank changes | 47 % | **28 %** |
| no-wms | −4.9 % | **+0.3 %** (WMS loses all value) |
| no-reallocation | −4.6 % | −15.3 % (one system dominates) |

Reading the table:
- Full recovery removes the luck, but also removes the cost of a stockout.
- With no stockout cost, WMS stops mattering.
- The game wants a stockout to cost something without collapsing the outlet's orders forever.

## What
- Add an option `inStockWeightBps` (0–10,000) to `makeOutletReorderDay`. It sets the target to `v3Target + (v3rTarget − v3Target) × w / 10,000`.
  - Use integer math, rounded half-up; both targets are the integers the code already computes.
  - `inStockRate: true` keeps meaning w = 10,000.
- Register a new model `logit-v3h` with w = 5,000 (constant `HALF_RECOVERY_BPS`, with a one-line why).
- Tests, in the reorder-recovery test file:
  - w = 0 equals v3 and w = 10,000 equals v3r on the existing fixture.
  - The w = 5,000 target is between them and equals the half-up integer midpoint.
  - `logit-v3h` is selectable via `marketModels`, and is deterministic for a seed.

## Acceptance
In `packages/sim-core`, run:
- `npx vitest run test/market/reorder-recovery.test.ts test/market/reorder.test.ts`
- `npx tsc -p . --noEmit`

Paste the `Test Files` and `Tests` lines.

## Report
Use the AGENTS.md final report shape. Give the exact env the coordinator uses on Actions: `TC_MARKET_MODEL=logit-v3h`.
