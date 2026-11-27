# T34 — market flow: stale GT orders, empty offers, 7-day sales history (owner: `packages/contracts/src/state.ts` + fixtures + contract tests, `packages/sim-core/src/round.ts`, `packages/sim-core/test/round.test.ts`)

Read `AGENTS.md` (Ponytail **full**), `docs/reviews/economy-m1.md` §3 and fix #2, `packages/sim-core/src/market/README.md`, `packages/sim-core/src/market/types.ts` (do not change the seam), GDD §4.3 (219–229).

Measured problems: `salesByDay` is reset every week, so outlets fall back to a 1-pack trial order every Monday; GT orders that will never be delivered stay in `state.gtOrders` forever and block reorders from other suppliers (`reorder.ts` counts on-order across all suppliers); offers are emitted for SKUs the company has no stock of and no PO for.

## Do exactly this
1. Contracts → **0.3.0**: add `MatchState.recentSales` (array of `{ day, outletId, skuId, supplierCompanyId, qty }`, only the last 7 simulated days kept) with a default of `[]`; update fixtures, contract tests and a 3-line note in `docs/contracts.md`. Bump `packages/contracts/package.json`.
2. `round.ts`: seed the week's sales history from `state.recentSales`, write the last 7 days back at the end of the week. Expire a GT order that is still undelivered 2 days after its `deliveryDay` (remove it; no ledger effect since nothing was invoiced). Emit an offer for a SKU only if the company has warehouse stock of it or an open PO arriving within 3 days.
3. Tests: sales history survives across two `resolveWeek` calls (week 2 day 1 reorder is not a 1-pack trial when week 1 sold); a stale order expires and the outlet can order from the other supplier the next day; no offer for a SKU with no stock and no PO; determinism (same inputs ⇒ same `stateHash`).

Run `npm test -w packages/contracts`, `npx vitest run packages/sim-core`, `npm test -w server`, `npm test -w packages/test-harness`, `npm run typecheck`, and `node packages/test-harness/src/experiments/economy.ts` (paste the three 50-seed median lines; content balance task T32 may be changing numbers at the same time — say so if the lines move for that reason).
Other agents edit `packages/content/src/an-phu-m1.ts` and web screens right now — do not touch them. Do not commit.
