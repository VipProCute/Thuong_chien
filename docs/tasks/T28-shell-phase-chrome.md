# T28 — shell chrome per phase (owner: `apps/web/src/App.tsx`, `apps/web/src/shell/**`, `apps/web/test/shell.test.ts`)

Read `AGENTS.md` (**Ponytail lite**), `docs/design/screens/01-setup-map.html`, `02-dms-week.html`, `05-week-report.html`. Coordinator's visual review (2026-11-27, real app at 1440×900 and 375×812):

1. In **SETUP**, **REPORT** and **FINISHED** the shell still shows the PREPARE sub-bar ("Hết giờ: lệnh đã xác nhận tự chốt") and a `ReadyButton` in its *locked* state ("Đã chốt lệnh"), also as the phone bottom button. The mockups show no shell Ready in those phases: setup has its own "Sẵn sàng" in the page head, report has "Tuần tiếp". Show the sub-bar, tabs and `ReadyButton` only in PREPARE / LOCKED / RESOLVING.
2. HUD in SETUP reads "Tuần 0/12 · Thiết lập"; the mockup reads "Tuần 1/12 · Chọn khu". Use round `max(1, round)` and phase label "Chọn khu" for SETUP.
3. Keyboard: pressing `2` on DMS did not switch to ERP on the first press during review; verify `1/2/3` switch on the first key press when focus is on the page body (not in an input) and add a test for the key → route map.

Keep pure decision logic in `shell/routing.ts` and test it. Run `npx vitest run apps/web/test`, `npm run typecheck -w apps/web`.
