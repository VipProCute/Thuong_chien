# T406 — B-10: cold-start on a bulk basket with a bounded trial; economic small-order check (R33)

Read `AGENTS.md` (**run only the test files named below; never full suites or experiments on this machine**), `docs/reviews/r33-b10-content.md` (all of it, esp. §2–§4), `packages/test-harness/src/channel-player.ts` (T401/T404 forecast: `:18–51`, `:225–300`), `packages/test-harness/src/experiments/beta-channels.ts` (`smallOrderEvidence`, B-10 summary), `packages/sim-core/src/channels/online.ts` (fees) and how the engine forms online order lines (`packages/sim-core/src/market/models/choice.ts`). Ponytail full. Model: gpt-6.1-sol. Branch `task/T406-b10-coldstart` (this worktree).
Owned: `packages/test-harness/src/channel-player.ts`, `packages/test-harness/src/experiments/beta-channels.ts`, their tests, and one new test file `packages/test-harness/test/b10-order-economics.test.ts`. No engine/content/contract changes.

## Decisions (coordinator, from R33)
1. **"Đơn nhỏ" = economically small (low VND value), per GDD §4.12** ("Cước cố định trên mỗi đơn khiến đơn nhỏ lỗ"; large packs suit online). Not "one sale pack". A 388,800 VND diaper pack is not a small order.
2. **Cold start must not be judged on a one-pack order.** Today `F0` (one pack, one order, new customer, no return COGS recovery) rejects C03/C05/C16/C17/C20 forever (416/416 weeks), while a two-pack basket is positive in all seven categories (R33 §2 table). An owner tries a channel; the T401 close rule already stops one that does not pay.

## What
- **Cold-start basket:** before own history exists, forecast with the packs/order the engine actually produces for that category/kind if it is derivable from content + engine code (cite where); otherwise use a two-pack basket of the SKU. Return COGS recovery as the engine does it (usable returns go back to stock). Admin per order as today.
- **Bounded trial:** if that forecast is positive and setup/fixed costs fit cash, open; then for the first `TRIAL_WEEKS = 6` weeks after activation do not close on the forecast alone; after that, the existing own-history close rule decides. Record `trialWeeks` / `closedAfterTrial` in telemetry.
- **Small-order telemetry:** keep the existing one-pack columns; add value-band columns: orders with gross value below `SMALL_ORDER_VND = 100_000` (one line comment: GDD §4.12 example basket 120,000; shortcut: fixed threshold, revisit per category if R33 targets change), their count and how many lost money. B-10 summary reports both.
- **Static economics check** (`test/b10-order-economics.test.ts`, no simulation): for each Hợp category (C03, C05, C16, C17, C18, C19, C20) and each kind, using the real content terms and the engine's own fee functions where exported: a low-value one-pack order (the cheapest eligible SKU, at catalogue price) has negative lifecycle contribution, and a two-pack bulk basket of the largest eligible SKU is positive. Print the table in the test name/expect messages. If some category fails, **do not change content**: mark that case `it.fails` with a one-line reason and list it in your report (that is the content finding for the coordinator).

## Acceptance
- `npx vitest run test/channel-player.test.ts test/beta-channels.test.ts test/b10-order-economics.test.ts` and `npx tsc -p . --noEmit` (in `packages/test-harness`); paste `Test Files` and `Tests`.
- New tests: cold start opens on a fixture where one-pack F0 < 0 but the basket forecast > 0; trial does not close before 6 weeks, the history rule closes after; value-band small-order counting.

## Report
AGENTS.md final report shape; include the static economics table.
