# T408 — B-10 diagnostic: why four Hợp categories never open, and what they would earn if they did

Read `AGENTS.md` (**run only the test files named below; never full suites or experiments on this machine**), `docs/tasks/T406-b10-coldstart.md`, `packages/test-harness/src/channel-player.ts` (forecast `:37–56`, opening gate `:240–305`), `packages/test-harness/src/experiments/beta-channels.ts` (CLI `runCli`, B-10 summary, manifest). Ponytail full. Model: gpt-6.1-sol. Branch `task/T408-b10-forced-open` (this worktree).
Owned: `packages/test-harness/src/channel-player.ts`, `packages/test-harness/src/experiments/beta-channels.ts` and their two test files. No engine/content/contract changes.

## Why (coordinator, run `b10t-3d2020b`, seeds 1–8, after T406)
- C05, C16, C17, C20: both kinds rejected on `forecast` in 416/416 weeks (D2C: 399 forecast + 17 no-tech). C03 opens marketplace only (4/8 paired wins, median +0.8M). T406's bulk basket did not change these four.
- C18 marketplace, C19 marketplace and C19 D2C now beat GT-only on **every** seed (C19 MP median +475M). B-10 non-dominance fails.
- We cannot tell whether the four closed categories are a bot that is too cautious or content where online truly does not pay. The `forecast` label lumps four different causes together.

## What
1. **Split the rejection reason.** Replace the single `'forecast'` rejection with the first failing term, in this order:
   - `unit-loss`: no eligible SKU has `forecast.net > 0`.
   - `no-demand`: weekly demand is 0.
   - `no-stock-fit`: surplus + inbound + PO qty is below packs.
   - `payback`: the projected contribution × remaining weeks is below fixed + setup.
   Keep `no-tech` and `cash`. Update the telemetry type, the summary and the tests. Summary counts by reason per category and kind.
2. **`--force-open` diagnostic flag** (beta-channels CLI, B-10 only), recorded in the manifest:
   - The online arms open in week 1, or as soon as no-tech and cash allow, regardless of the forecast. They provision on the T404 rule using the cold-start basket, so a no-demand or unit-loss SKU provisions nothing new and only sells surplus.
   - The T406 6-week trial and the history close rule still apply.
   - Telemetry gains `forcedOpen: true`.
   - Never the default: without the flag, behaviour and output must be byte-identical to today (a test proves it on one seed/week fixture).
3. Nothing else: no threshold tuning, no content change.

## Acceptance
- Run `npx vitest run test/channel-player.test.ts test/beta-channels.test.ts` and `npx tsc -p . --noEmit` in `packages/test-harness`. Paste the `Test Files` and `Tests` lines.
- New tests:
  - Each rejection reason is produced by a minimal fixture.
  - Force-open opens when the forecast is negative and still closes after the trial on own history.
  - Flag off: output is unchanged.

## Report
Use the AGENTS.md final report shape. State the exact CLI the coordinator should run on Actions, for example: `node src/experiment-cli.ts beta-channels --b10 --force-open --seed-from {from} --seeds 1 --output-dir results/b10f/s{i}`.
