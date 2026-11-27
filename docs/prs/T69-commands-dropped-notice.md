T69 Tell the player when their commands were dropped
Scope: server/src/app.ts (E12 fallback), server/test/app.test.ts, apps/web/src/screens/report/{index.tsx,styles.css}, apps/web/test/report.test.ts, docs/tasks/T69-commands-dropped-notice.md
What: when the week re-runs without the player's commands, the stored/returned report has commandsDropped: true; the report screen shows a P2 warning card (role=alert) "Lệnh tuần này không được áp dụng" above the KPIs.
Tests: npm test -w server -> 31 passed; vitest apps/web/test -> 48 passed; web build OK (coordinator run).
Limits: not seen in the browser (the fallback needs a forced engine failure); classes/tokens/icon verified to exist in @tc/ui. The fallback also re-runs without NPC commands (pre-existing).
Worker: gpt-6.1-terra · Reviewer: Claude Opus
