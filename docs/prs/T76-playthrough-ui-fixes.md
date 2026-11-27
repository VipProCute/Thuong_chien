T76 UI fixes from the 12-week browser play-through
Scope: apps/web/src/App.tsx, api/client.ts, screens/setup/{index.tsx,styles.css}, screens/report/{index.tsx,summary.tsx,selectors.ts}, apps/web/test/{api,report,shell}.test.ts, docs/tasks/T76-playthrough-ui-fixes.md
What: (1) setup map note and legend in a footer below the map, no overlap 375-1280 px; (2) draft toasts hidden once the phase is not PREPARE; (3) FINISHED shows a match summary: total 12-week profit, final cash vs starting cash, last-week share, one row per week (12 getReport calls, loading/error states); (4) unreachable server shows a Vietnamese message, code INVALID_RESPONSE kept. Coordinator: total profit value red when negative, like the week report.
Tests: vitest apps/web/test -> 52 passed; typecheck clean; build OK. Seen in the browser (coordinator): summary 12 rows, -263.4 tr total = sum of weeks, no stray toast; setup footer at 800 px and 375 px, no horizontal overflow.
Limits: the server-down message was checked by unit test only.
Worker: gpt-6.1-terra · Reviewer: Claude Opus
