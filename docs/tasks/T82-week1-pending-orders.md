# T82 — week 1 opens with pending GT orders (GDD §12.3 step 2)

Owner paths (touch nothing else): `packages/sim-core/src/setup.ts`, `packages/sim-core/src/market/reorder.ts` (only if you reuse its order-sizing code by exporting a helper), `packages/sim-core/test/**` (new tests; do not edit golden hash arrays), `packages/test-harness/test/**` (new tests only).
Do not touch contracts, content, server, web, `round.ts` or `npc/**`. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**; purity);
- GDD §12.3 step 2: "the warehouse has noodle cups and the outlet cluster already has pending orders; the player opens the alert, adjusts the delivery limit, reviews the draft, presses Ready";
- `packages/sim-core/src/setup.ts` (`startMatch`);
- `packages/sim-core/src/market/reorder.ts` (how outlets size orders: `TARGET_COVER_DAYS`, `TRIAL_PACKS`, shelf price, `GtOrderRequest`);
- `packages/contracts/src/state.ts` (`GtOrderSchema`);
- `round.ts` (how GT orders are delivered and expire 2 days after `deliveryDay`).

## Why
Today week 1 starts with no GT orders, so the DMS screen has nothing to decide until week 2. The first-week test of GDD §12.3 needs pending orders on day 1.

## Do exactly this
1. In `startMatch`, after picks are applied, create opening GT orders for **every company the same way** (fairness):
   - for each partnered outlet and each SKU of the company's category, add one order with `deliveryDay` 1;
   - the wholesale price and shelf price are what the outlet would accept today (company price policy, the same shelf-price rounding as `reorder.ts`);
   - `receivableDays` comes from the outlet; quantities come from the outlet's shelf capacity.
   - Pick a small, documented size, for example the packs that fill the outlet's shelf share for this category for 3 days of `TARGET_COVER_DAYS` logic, split evenly between the companies that partner the outlet. Round down, minimum `TRIAL_PACKS` when the shelf allows one.
   - Use no RNG; order ids are deterministic.
2. Total opening orders per company must not exceed its opening warehouse stock of that SKU, so week 1 can fill them. Cap at the stock.
3. Nothing else changes. These orders are delivered by the existing day-1 delivery code and respect the delivery limit and staff capacity.

## Tests
- After `startMatch`, every company has ≥ 1 pending GT order per partnered outlet × SKU with stock, `deliveryDay` 1, quantities ≤ stock, and the same rule for every company: swapping company order changes nothing per company id.
- **The GDD 100/60/40 inventory test still passes unchanged** (find it in the sim-core tests; if it builds its own state, leave it).
- **Week 1 changes:** a 12-week match on An Phú (`runMatch`) delivers > 0 packs in week 1 for the player.
- With a delivery limit of 0 in week 1, the opening orders stay pending and expire on day 3, as today's expiry rule says, with no ledger effect.
- The invariant checker passes on 20 seeds (`checkInvariants`).

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/sim-core` (the golden/perf hash tests will fail because week 1 changes: expected; list them, do not edit them)
- `npm test -w packages/test-harness` (same for the conformance golden tests)
- `npm run sweep -w packages/test-harness` — 0 violations
- `npm run typecheck -w packages/sim-core`

The coordinator regenerates the golden hashes and re-runs G1/G2 after merging. Do not commit. Final report in the AGENTS.md shape.

## Resume note (2026-11-30, coordinator) — finish and make it mergeable
The code above is already in the working tree (`setup.ts`, `reorder.ts`, both `opening-orders.test.ts`); all 34 new tests passed and the sweep had 0 violations. Opening orders are 1 shelf-day. Measured problem: with this, residential C06's profit-max price index moves to 110 % (G2 check "optimum strictly inside 95–110 %" fails on 20 seeds). Do this, in order:
1. Extra owned paths for this resume: `packages/content/src/an-phu-m1.ts` (only the two residential C06 `localSupply` rows: `res_market_square`, `res_central_avenue`), `docs/seed-rationale.md` (one line explaining the new value), `packages/sim-core/test/perf.test.ts` and `packages/test-harness/test/conformance.test.ts` (golden hash arrays only), and the two old tests that assumed "no trade without reorders" in week 1 (find them: `packages/sim-core/test/local-supply.test.ts` and the injected-model test in `packages/test-harness/test/`; update their expectation to the new week-1 behaviour, keep what they prove).
2. Raise residential C06 local supply `priceBps` from 8700 toward 9000 (try 9000 first; smallest step that works). Run `npm run experiment -w packages/test-harness -- g2-balance --seeds 50`. G2 must pass 6/6 (max margin ≤ 25 %, optimum strictly inside 95–110 % in every seat). If 9000 is not enough, try 9300; if margin goes over 25 %, report numbers and stop.
3. Run `npm run experiment -w packages/test-harness -- price-response --seeds 8`: G1 must still pass (v2 packs fall at every step 95→110 %).
4. Regenerate golden hashes: write a temporary test file `packages/test-harness/test/tmp-golden.test.ts` that prints `runMatch({ seed, weeks: 12, content, model }).stateHashes` for seeds 1–3 × `logit-v2`/`logit-v1` (look at how `conformance.test.ts` builds them), run it with `npx vitest run test/tmp-golden.test.ts` inside `packages/test-harness`, paste the values into `goldenV2`/`goldenHashes` in `conformance.test.ts` and `goldenV2` in `sim-core/test/perf.test.ts`, then delete the temporary file.
5. Run `npm test -w packages/sim-core`, `npm test -w packages/test-harness`, `npm test -w packages/content`, `npm run sweep -w packages/test-harness`, `npm run typecheck -w packages/sim-core`. Timing tests (perf, plan-speed) may fail under CPU load: re-run that one file alone before reporting it.
Final report: paste the G1/G2 summary lines, the chosen `priceBps`, and each suite's summary line.

## Resume note 2 (2026-11-30, coordinator) — fix two review bugs (R02, `docs/reviews/r02-sim-core-session5.md` findings 1–2)
1. **Chilled storage:** opening orders must skip outlets that the normal reorder path refuses for that category's storage (see the eligibility check near `reorder.ts:86`); reuse that rule, do not copy it with a different condition.
2. **Shared outlet credit:** opening orders must respect the outlet's `creditLimitVnd` shared by all suppliers, like `reorder.ts:82-83,100-109` reserves credit. Split the available credit between the companies partnering the outlet evenly (deterministic, independent of company-id order: equal shares, remainder by a documented rule that is the same for everyone), then cap each order by its share / wholesale price.
3. Tests: an outlet with both ambient and chilled partners gets no chilled opening order where reorder would refuse it; an outlet whose credit covers one pack total gets fillable orders that all deliver in week 1 (check actual week-1 deliveries), and swapping company order does not change who gets what.
4. Re-run G2 (50 seeds) and G1, regenerate the golden hashes again (same temporary-test method), re-run all suites listed above. Paste the new numbers.

## Resume note 3 (2026-11-30 11:35, coordinator) — after the GPT usage limit stopped the run
State in the tree: residential C06 local supply `priceBps` 9300 (unaccepted), goldens regenerated for that, opening orders = 1 shelf-day. Measured: G1 PASS (elasticity −2.85); G2 5/6 at both 9000 and 9300 — G2.5 residential C06 optimum stays at 110 %. **Raising local supply price does not move it.** Hypothesis: R02 finding 1 — opening orders ship chilled C06 (yogurt) to ambient outlets that normal reordering refuses, so C06 starts with stock where it can never be restocked, which distorts its price curve. Order of work:
1. Do resume note 2 (chilled eligibility + shared credit) first.
2. Put residential C06 `priceBps` back to **8700** (the original) and re-run G2 (50 seeds). Only if G2.5 still fails, try 9000 again. Update `docs/seed-rationale.md` to the value you keep.
3. Then G1, golden regeneration, all suites, sweep — as in the original acceptance list. The timing tests (`perf`, `plan-speed`) may fail under shared CPU: re-run alone.

## Resume note (2026-11-30 15:20, coordinator)
The GPT usage limit stopped the previous run mid-task. Your partial changes are still in the working tree: run `git diff` on your owned paths first, keep what is right, and continue from there instead of starting over. Then do the acceptance steps.

## Resume note 4 (2026-11-30 22:40, coordinator) — after the user's pause
Your WIP is restored in the working tree. Since the pause the session branch gained: `packages/sim-core/vitest.config.ts` (20 s timeout), the perf budget in `perf.test.ts` set to **4 s** (keep 4 s when you regenerate its golden array), re-pinned hashes in `per-seat-round.test.ts`, and three tests skipped because they need week-1 GT orders: in `packages/sim-core/test/per-company-reports.test.ts` re-add `'DELIVERY_LIMIT', 'CAPACITY'` to the `it.each` list, and in `packages/sim-core/test/report-stock-days.test.ts` change `it.skip(` back to `it(` for "returns null, not zero…". Those three tests and `per-seat-round.test.ts` (its pinned hashes change with your content) are in your owned paths now. Run long suites with `npx vitest run --no-file-parallelism` if timing tests fail under load.

## Resume note 5 (2026-12-01 01:50, coordinator) — find the mechanism before changing numbers
Local-supply price (8700 → 9000 → 9300) does not move residential C06's optimum off 110 %, so stop tuning that knob. Put it back to the value that best matches `docs/seed-rationale.md` (8700 unless you find a reason) and diagnose:
1. **Paired diagnosis** (write a temporary script/test, delete it after): residential C06, cover 14, price 105 % vs 110 %, seeds 1–20, **with and without opening orders** (toggle in the script by clearing `state.gtOrders` after `startMatch`). Print per-week medians of: packs sold (company), revenue, COGS, spoilage, logistics, wages/rent, receivables collected, and the player's shelf/warehouse stock. State in 5 lines which component makes 110 % win **only when opening orders exist**.
2. **Fix the cause with the smallest rule that is the same for every company**, e.g. if chilled stock pushed to shelves on day 1 spoils and a higher price throttles how much the outlets reorder, size chilled opening orders by shelf life / expected sell-through instead of shelf share; or price opening orders at the policy in force when they are delivered. Do not special-case a category id; use content fields (storage, shelf life) like the rest of the engine.
3. Re-run G2 (50 seeds) and G1; regenerate goldens (now including the two `packages/sim-core/test/events-wiring.test.ts` pins — they are yours for this task); full suites (`npx vitest run --no-file-parallelism` for sim-core; harness fast suite `npm test -w packages/test-harness` and `npm run test:slow -w packages/test-harness`), sweep.
Report the diagnosis table and the G2 lines.

## Resume note 6 (2026-12-01 02:12)
The GPT limit stopped resume 5 mid-run; continue it from the working tree (`git diff` your owned paths first).
