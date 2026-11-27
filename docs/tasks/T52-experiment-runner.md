# T52 — experiment runner + `price-response` experiment + G1 test

Owner paths (touch nothing else): `packages/test-harness/src/experiment.ts`, `packages/test-harness/src/experiment-cli.ts`, `packages/test-harness/src/experiments/price-response.ts`, `packages/test-harness/test/price-response.test.ts`, `packages/test-harness/test/experiment.test.ts`, `packages/test-harness/package.json` (one script line), `.gitignore` (one line `results/`).

Read first: `AGENTS.md` (Ponytail **full**), `docs/PLAN-MARKET.md` §1, §2 (gate G1), `docs/ENGINE-INTEGRATION.md` "Research use", `packages/test-harness/src/match.ts`, `plan.ts`, `plan-cli.ts` (copy its loader style). Do not change `match.ts`, `plan.ts`, sim-core or contracts; if you need a change there, write it under Requests.

## Why
On 8 paired seeds the price index (95–110 %) did not change units sold. We need a reusable, reproducible tool that shows this (and later shows the fix), with raw rows and a manifest so results are research-grade.

## Do exactly this
1. `src/experiment.ts`
   - Types: `Arm = { id: string; content?: (base: Content) => Content; player?: PlayerOptions }` and `Experiment = { name: string; seeds: number[]; weeks: number; arms: Arm[]; summary?: (rows: Row[]) => string }`. (A `model` field is added later by T54 — do not add it.)
   - `runExperiment(experiment, base: Content): { rows: Row[]; manifest: Manifest }`. Every arm runs on **the same seeds** via `runMatch`. Arm content goes through `ContentSchema.parse` (runMatch already does).
   - `Row` = one per arm × seed × week × company: `arm, seed, week, companyId, profile, packsSold, shelfValueVnd, marketShareBps` (from `publicSignals` of the state after that week, `''` when null) plus, **for the player only**, `revenueVnd, profitVnd, cashVnd, delivered, stockoutDays` (empty for NPCs). `packsSold`/`shelfValueVnd` per company come from `state.recentSales` of the state after that week, filtered to that week's days (days `7(w−1)+1 … 7w`) and `supplierCompanyId`; shelf value = qty × that SKU's shelf price is **not** available there, so take `shelfValueVnd` only for the player (report `shelfValueSold`) and leave it empty for NPCs.
   - `Manifest` = `{ name, gitCommit, contractsVersion, contentVersion, seeds, weeks, arms: arm ids, startedAt (ISO), elapsedMs, node: process.version }`. `gitCommit` and time are read by the CLI and passed in (keep `runExperiment` pure except `performance.now()` for elapsed).
   - `toCsv(rows)`: header row + one line per row, comma-separated, no quoting needed (ids have no commas — assert it).
2. `src/experiment-cli.ts`: `node src/experiment-cli.ts <name> [--seeds N]` imports `./experiments/<name>.ts` (default export `Experiment`), loads `an-phu-m1`, runs, writes `packages/test-harness/results/<name>/rows.csv` and `manifest.json` (mkdir recursive), prints the experiment's `summary(rows)` (or a default median table per arm: player packs sold, 12-week profit, final share). `gitCommit` via `execFileSync('git', ['rev-parse', '--short', 'HEAD'])`, `'unknown'` on error. `--seeds N` keeps the first N seeds. Add `"experiment": "node src/experiment-cli.ts"` to package.json scripts; add `results/` to the root `.gitignore`.
3. `src/experiments/price-response.ts`: industrial · C07 · player cover 14 days (use `playerCommands(state, content, previous, 14)`) · price index set in week 1 with `SET_PRICE_INDEX` · seeds 1–8 · 12 weeks. Arms = 3 content variants × prices 95/100/105/110 (ids like `base-95`):
   - `base`: content unchanged;
   - `credit-shelf-x5`: every outlet `creditLimitVnd` and `shelfCapacityPacks` × 5;
   - `households-div20`: every cohort `count` ÷ 20 (floor, min 1) and each region's `households` recomputed to the new sum (the schema requires it).
   - Plus diagnostic arms `credit-shelf-wh-x5-{95,110}`: as `credit-shelf-x5` and `startingWarehouseCapacityUnits` × 5. Purpose: name the second supply ceiling seen in PLAN-MARKET §1 (packs sold identical 106,632 at every price). If that arm still sells the same at every price, add one more diagnostic arm of your choice (e.g. delivery staff capacity via `startingWorkforce`, or opening inventory) until you find the binding limit, and state it with numbers in your final report.
   - `summary`: table per arm with medians across seeds of the player's 12-week packs sold, 12-week profit, week-12 share, and the arc elasticity of each variant 95→110 (`(ΔQ/Q̄)/(ΔP/P̄)` on medians).
4. `test/experiment.test.ts`: on a tiny experiment (2 arms, 2 seeds, 2 weeks) — same seeds across arms, row count = arms × seeds × weeks × 4 companies, deterministic (two runs deep-equal apart from `elapsedMs`), CSV header + line count, player packs sold equals the sum of its report `clusterSku[].shelfSold` for that week.
5. `test/price-response.test.ts`: the **G1 test**, written now and `it.skip`ped with the reason in the title: `'G1 price response (skipped until T56 logit-v2)'`. Body: run `price-response` `base` arms on seeds 1–8, assert median player packs sold strictly fall 95 → 100 → 105 → 110 and arc elasticity 95→110 is in [−3.5, −0.7]. It must compile and would run if un-skipped.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/test-harness`
- `npm run typecheck -w packages/test-harness`
- `npm run experiment -w packages/test-harness -- price-response` (takes ~1–2 min; paste the printed summary table in the final report and say which ceiling binds in `credit-shelf-x5`)

Do not commit. Final report in the AGENTS.md shape.
