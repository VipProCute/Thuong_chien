# T405 — Market model `logit-v3r`: outlet reorder that does not learn from its own stockouts

Read `AGENTS.md`, `docs/ENGINE-INTEGRATION.md` (how market models plug in), `docs/reviews/r32-market-noise.md` (§2, §5.2 lever 2), `docs/reviews/r27-b6-after-pivots.md` (§3, §8), then `packages/sim-core/src/market/reorder.ts`, `market/models/index.ts`, `market/models/logit-v3.ts`, `packages/contracts/src/state.ts` (`RecentSaleSchema`, `MatchStateSchema`), and `packages/test-harness/src/match.ts` (`BETA_PRESET`). Ponytail full. Model: gpt-6.1-sol. Branch `task/T405-reorder-recovery` (this worktree).
Owned: `packages/sim-core/src/market/**`, `packages/sim-core/src/round.ts` (only to record/pass the observation below), sim-core tests; `packages/contracts/src/state.ts` for **one optional field** (approved here by the coordinator) + contracts version 0.12.17 → 0.12.18 wherever it is pinned; `packages/test-harness/src/experiments/beta-ablation.ts`, `beta-npc-strength.ts` (CLI option only) and their tests.

## Why (decided by the coordinator, 2026-12-11)
64-seed B-4 pilot `b4p-1ea6121`: a market re-draw with the same player policy changes the player's final rank in **47 %** of matches (NPCs 62 %), median |Δscore| 2.7 %, q95 13.7 %. B-6 fails both ways: week-4 vs final rank correlation 0.17–0.34 (band 0.5–0.8) and mid-match last → top 2 only 4.5 % (band 10–25 %). R32 names the loop: shelf allocation → sell-out → outlet reorder → profit. `reorder.ts` sets an outlet's target from **observed sales**, which a stockout censors: a week out of stock records few or zero sales, the target falls (to `TRIAL_PACKS = 1` when zero), the shelf stays thin, the supplier stays small. That one loop both amplifies small random differences (luck) and traps companies that fall behind (no comebacks).

## What
- New market model id **`logit-v3r`** = `logit-v3` in every respect except outlet reorder: the target uses the **in-stock sell rate** — sales over the days that outlet×SKU had shelf stock in the history window, scaled to the window — instead of raw sales. A window with **no in-stock day** keeps the previous target (or the opening target), never collapses to the trial pack. A window with in-stock days and zero sales is real zero demand and may fall as today.
- The outlet may only use what an outlet sees: its own shelf stock and sales. If the state lacks per-day in-stock information, add **one optional** state field (e.g. per outlet×SKU in-stock day count for the history window, or a day-stamped shelf-empty marker) recorded in `round.ts`; absent field = today's behaviour; `logit-v1/v2/v3` read nothing new. Keep it integer, bounded, zod-validated.
- `logit-v3` and older: byte-identical outputs. **Do not touch goldens**: if any changes, your old path is not identical — fix the code.
- Harness: `--market-model <id>` on `beta-ablation` and `beta-npc-strength` (default = `BETA_PRESET.model`, outputs unchanged without the flag; manifest records it).

## Acceptance
- `npm test -w packages/contracts`, `npm test -w packages/sim-core`, `npx vitest run test/beta-ablation.test.ts test/beta-npc-strength.test.ts` (in `packages/test-harness`), `npm run typecheck`; paste `Test Files` and `Tests`. (Full sim-core may hit timing gates if the machine is busy; rerun a timing failure alone once before reporting it.)
- New tests: a week fully out of stock does not drop the `logit-v3r` target while `logit-v3` drops it (same fixture); in-stock zero-sales still lowers it; partial stockout scales the rate (integer arithmetic, one example by hand); old models ignore the new field; state with and without the field parses.
- Do not run experiments (cloud only).

## Report
AGENTS.md final report shape.
