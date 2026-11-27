# T33 — weekly alerts and stock-out days (owner: `packages/sim-core/src/round.ts` — only the report/alerts part — plus a new `packages/sim-core/src/alerts.ts`, `packages/sim-core/test/alerts.test.ts`)

Read `AGENTS.md` (Ponytail **full**), `docs/reviews/economy-m1.md` §2 and fix #3, `packages/contracts/src/report.ts` (`AlertKindSchema`, `AlertSchema`, `ClusterSkuReportSchema.stockoutDays`), GDD §2.1 (114: max 3 priority alerts), §2.2 (125), §9 (772: "ba tạp hóa sắp hết mì ly").

Today `stockoutDays` is never incremented and only `CASH_SHORTFALL` has a rule, so every report has 0 alerts.

## Do exactly this
1. Count `stockoutDays` per cluster × SKU from the daily `sellOutDay(...).unmet` (a day counts if any demand in that cluster for that SKU went unmet because the player's shelves were empty).
2. `src/alerts.ts` — pure `buildAlerts(input): Alert[]` (max 3) with these rules, each a small named function and a `// GDD §…` comment: `STOCKOUT` (stock-out days ≥ 2), `LOW_STOCK` (warehouse cover < supplier lead time + 1 day, using the last 7 days of sell-in), `RECEIVABLE_DUE` (receivables due within 2 days), `DELIVERY_LIMIT` (delivery limit held back ≥ 20% of requested packs), `CAPACITY` (staff capacity was the binding limit on any day), `EXPIRY` (lots expiring within 3 days), `CASH_SHORTFALL` (existing rule). Rank by a fixed severity order, then larger quantity, then cluster id, so replay hashes stay stable. Messages in Vietnamese, specific, e.g. "3 tạp hóa ở Cổng Nhà Máy sắp hết Mì ly 65g".
3. `round.ts`: call `buildAlerts` with data the runner already has; no other behaviour change.
4. Tests: one per rule (fires / does not fire), ranking + max 3, determinism, and the GDD §9 example (3 outlets of one cluster short on cups ⇒ a STOCKOUT or LOW_STOCK alert naming that cluster).

Run `npx vitest run packages/sim-core`, `npm run typecheck -w packages/sim-core`, `node packages/test-harness/src/cli.ts --seed 1 --weeks 12` (alerts must now be non-zero in weeks with stock-outs).
