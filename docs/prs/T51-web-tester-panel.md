T51 Web tester panel at ?tester=1
Scope: apps/web/src/main.tsx (mount switch), apps/web/src/api/client.ts (runPlan), apps/web/src/tester/ (TesterPanel.tsx, plan.ts, styles.css), apps/web/test/tester.test.ts
What: "Che do tester - Mo phong phuong an": plan form (open regions, category, price index presets + stepper, days of cover, delivery limit, week-1 hires, 10/50/200 seeds, weeks), run with loading/busy/404 states, KPI row, weekly table (phone cards), inline SVG profit chart with p10-p90 band, comparison of the last 3 runs, copy request as JSON. Product look via tc- classes and @tc/ui.
Tests: npx vitest run apps/web/test -> 47 passed; build ok (coordinator run); worker verified rendering in the browser with a stubbed result
Limits: a real run was not verified end to end in the browser because the synchronous route blocks the dev server (T50 limit); firstSeed fixed at 1
Worker: claude-sonnet (Ponytail lite) - Reviewer: coordinator
