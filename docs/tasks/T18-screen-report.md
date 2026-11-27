# T18 — Weekly report screen (route `report`, mockup `docs/design/screens/05-week-report.html`)

Follow `docs/tasks/SCREEN-RULES.md`. GDD §2 REPORT row (110), §12.3 (1111–1119) — the report must make the sell-in / sell-out / stock split obvious.

- 3 KPI with `StatDelta` (cash, profit, market share) from `report.kpi` (delta vs the previous report if the shell passes it; otherwise no delta).
- Top 3 issues = `report.alerts` as `AlertCard`s; clicking one → `navigate('dms', { clusterId })`.
- 1–2 opportunities block as in the mockup, derived only from public data in the report (e.g. a cluster with stock-out days and open demand) — no hidden demand.
- Table per cluster × SKU: giao (delivered), bán tại quầy (shelfSold), tồn kho DN (warehouseStock), tồn tại quầy (shelfStock), ngày hết hàng; totals row.
- Money block: doanh thu (sell-in at wholesale) vs giá trị bán tại kệ (market-share numerator) vs tiền đã thu vs phải thu còn mở — with the one-line explanation the mockup uses.
- Competitors: public signals only.
- "Tuần tiếp" button: if phase is REPORT and round < 12, call `nextWeek(view.state.matchId)` from `apps/web/src/api/client.ts` (added by task T20 in parallel — import it; the coordinator merges T20 first), then `props.refresh()`. Pending + error states. FINISHED shows the final summary state from the mockup.
- `report === null` → `EmptyState`.
- Selectors to test: totals row, opportunity rule, delivered − sold = shelf stock change on the §12.3 numbers (60 delivered, 40 sold ⇒ +20 shelf).
