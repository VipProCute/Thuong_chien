T18 Weekly report screen
Scope: apps/web/src/screens/report/, apps/web/test/report.test.ts
What: 3 KPI, top 3 issues linking to DMS clusters, opportunities from public report data, cluster x SKU table (delivered / shelf sold / warehouse / shelf / stock-out days) with totals, sell-in revenue vs shelf value vs cash collected vs open receivables, competitor public signals, Tuan tiep via nextWeek. T22 mapped it onto the reviewed AlertCard/StatDelta/DataTable props.
Tests: npx vitest run apps/web/test/report.test.ts -> 3 passed; web typecheck 0 errors; build ok (coordinator run)
Limits: no KPI deltas yet (the report has no previous-week values); visual comparison with 05-week-report.html still to do
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
