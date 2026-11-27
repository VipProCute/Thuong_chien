# T32 — content balance so a sensible player can profit (owner: `packages/content/src/an-phu-m1.ts`, `packages/content/test/**`, `docs/seed-rationale.md`)

Read `AGENTS.md` (Ponytail **full**), `docs/reviews/economy-m1.md` (fixes #1 and #6), `docs/seed-rationale.md`, GDD §2.2 (123–126), §4.1 (182–202), §4.4 (230–238), §4.13 (415–432). Change **content numbers only**.

Problem (measured): payroll 18M/week, but outlet credit (67M industrial, 92M residential) with 14-day terms caps sell-in at ≈33.5M/week, so maximum regional gross profit ≈10M/week < payroll. Only `c07_noodle_cup` has opening stock (100 packs ≈ one day).

## Do exactly this
1. Credit and terms: raise outlet `creditLimitVnd` and/or shorten `receivableDays` (7–10) so the regional sell-in ceiling is at least ~3× payroll + rent, keeping some working-capital tension. State the arithmetic in `docs/seed-rationale.md`.
2. Opening stock: every SKU of every slice category gets opening warehouse stock worth about 7 days of the region's expected demand share for one of four sellers (show the formula).
3. Starting workforce and wages: keep GDD-plausible VND values; if you lower headcount, keep enough daily capacity for the opening stock to be delivered in a week (`dailyCapacity`).
4. Do not change ids, regions, outlet positions or the schema.
5. Measure: run `node packages/test-harness/src/experiments/economy.ts` before and after, paste both 50-seed median lines in `docs/seed-rationale.md` (target: at least one of the three policies has a positive median weekly profit by weeks 6–12; none should be absurdly high — say > 30% net margin).

Run `npm test -w packages/content`, `npm test -w packages/test-harness`, `npx vitest run packages/sim-core`, `npm run typecheck`. Some sim-core/harness tests may assert old fixture numbers — if they read An Phú content (not `fixtureContentMini`), list them under Requests instead of editing them.
