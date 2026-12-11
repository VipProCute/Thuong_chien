# T404 — B-10 channel player: stock for online instead of waiting for GT surplus

Read `AGENTS.md`, `docs/reviews/r30-b10-hop.md` (§4, §6), `packages/test-harness/src/channel-player.ts` (the `onlineOnly` / `--b10` path: surplus, `bps`, forecast, opening/closing, `servicePlayer(..., 14)` replenishment) and `test/channel-player.test.ts`, `test/beta-channels.test.ts`. Ponytail full. Model: gpt-6.1-sol. Branch `task/T404-online-stock` (this worktree).
Owned: `packages/test-harness/src/channel-player.ts`, `packages/test-harness/test/channel-player.test.ts` (and `beta-channels.test.ts` only if a fixture breaks). No engine, content or contract changes.

## Why
B-10 rerun `b10r-1063cb5` (T401 policy, seeds 1–8, 7 industrial Hợp seats; merged summary `I:/AnhTu/Side_Project/_tc_gha_out/b10r-1063cb5/merged/summary.json`):
- 5/7 seats never open online. Opening rejections are mostly `no-surplus` (C03 132, C05 244, C16 390, C17 414, C20 354 rejection-weeks per arm): `surplus = durable − committed − 2 × weekly demand`, while replenishment keeps only 14 days of GT cover. So surplus is ≈ 0 by construction and online is never tried. That tests the bot, not the game.
- C18 opens marketplace (157 orders, 2/8 wins, median −0.4M). C19 opens both and wins 8/8 (+307.6M). D2C opens only for C19.
A real owner who expects online to pay buys stock for it. The gate (online profitable in Hợp categories, small orders lose, no category online beats GT on every seed) needs that player.

## What
- When the T401 per-SKU forecast says a SKU's online contribution is positive **at a hypothetical online stock of one week of its forecast online demand**, the player provisions that stock: replenishment for that SKU targets GT cover plus the online forecast. Keep using the existing `servicePlayer` / `PLACE_PO` path; do not hand-build PO commands if a cover/target parameter does the job.
- The opening decision then no longer requires pre-existing surplus: `no-surplus` becomes "forecast at provisioned stock ≤ 0" (`forecast`) or "cannot afford setup + provisioning" (`cash`). Keep the rejection telemetry; add the provisioned packs per week to the rows, so we see the working capital tied up.
- Closing rule unchanged (close when the channel stops paying back): provisioning stops with it, so stock does not pile up for a closed channel.
- Cash safety: provisioning never spends cash needed for payables/wages already counted in `operations()`.

## Acceptance
- `npx vitest run test/channel-player.test.ts test/beta-channels.test.ts` and `npx tsc -p . --noEmit` (in `packages/test-harness`) green; paste `Test Files` and `Tests`.
- New tests: a fixture with zero surplus and a positive forecast now opens and orders the online packs; negative forecast still refuses with `forecast`; unaffordable → `cash`; after `CLOSE_ONLINE_CHANNEL` no online provisioning.
- Do not run experiments (cloud only).

## Report
AGENTS.md final report shape.

## Ownership addendum (coordinator, after the worker asked)
Also owned: `packages/test-harness/src/service-player.ts` (an optional per-SKU extra stock target; when absent, every existing caller's commands must be byte-identical — prove it with a test that compares old and new output on an existing fixture) and `packages/test-harness/src/experiments/beta-channels.ts` (provisioned-packs telemetry column + its validation). Run `npx vitest run test/service-player.test.ts` too if it exists, and any test file that imports `service-player`.
