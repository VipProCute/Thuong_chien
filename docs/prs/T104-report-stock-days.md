T104 Weekly report carries stock days; the HUD shows it (contracts 0.9.2)
Scope: packages/contracts/src/report.ts (+ test, version, docs line), packages/sim-core/src/round.ts (buildReport), packages/sim-core/test/report-stock-days.test.ts, apps/web/src/App.tsx (HUD prop)
What: kpi.stockDays (optional, 0-999, null when nothing sold) = floor(own warehouse + own shelf packs x 7 / own shelf packs sold this week); report-only, state and hash untouched. HUD reads it instead of a hard-coded 0.
Tests: contracts 242 passed; stock-days + per-company reports 13 passed; sim-core and web typecheck clean (coordinator).
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
