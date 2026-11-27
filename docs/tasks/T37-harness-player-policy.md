# T37 — harness scripted player orders sensibly (owner: `packages/test-harness/src/match.ts`, `packages/test-harness/test/acceptance.test.ts` only if an assertion depends on the old policy)

Read `AGENTS.md` (Ponytail **full**) and `docs/reviews/economy-m1.md` §3 (first bullet) and fix #6.

Today `playerCommands` in `packages/test-harness/src/match.ts` (lines ~37–43): skips the PO in week 1 because `stock >= weeklyUse` (100 ≥ 100), only looks at one SKU, and doubles `prevDelivered` every week.

## Do exactly this (one small function, no other file)
- For **every SKU of the player's category**: target cover = 10 days of the last week's delivered packs for that SKU (week 1: the SKU's opening stock ÷ 7 × 10, or MOQ if opening stock is 0). Order `max(0, target − warehouse − open POs)`, rounded up to the supplier MOQ, from the supplier offering that SKU; skip if cash after the PO would fall below 2 weeks of wages.
- Keep `SET_PRICE_INDEX` at 10000 (no change of price policy).

Run `npm test -w packages/test-harness`, `npm run typecheck -w packages/test-harness`, `node packages/test-harness/src/cli.ts --seed 1 --weeks 12` and paste the 12 week lines in your report.
