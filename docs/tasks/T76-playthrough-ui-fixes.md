# T76 — UI fixes from the 12-week browser play-through

Owner paths (touch nothing else): `apps/web/src/screens/setup/**`, `apps/web/src/screens/report/**`, `apps/web/src/App.tsx`, `apps/web/src/api/client.ts` (error message only), `apps/web/test/**` (new or existing tests for these changes).
Other workers are editing `packages/content` and `packages/test-harness`; do not touch them, `packages/ui`, contracts, sim-core or server.

Read first: `AGENTS.md` — **Ponytail level lite** (it must look like part of the product: same tokens, `tc-` classes, `@tc/ui` components). `docs/design/README.md`, `docs/design/screens/01-setup-map.html` and `05-week-report.html` (the look to match), `apps/web/src/screens/report/index.tsx`, `setup/index.tsx`, `App.tsx`.

The coordinator played a full match on 2026-11-27 (industrial · noodles, server + web dev). The flow works SETUP → 12 × (Ready → report → Tuần tiếp) → FINISHED. Fix exactly these four findings:

1. **Setup map: legend overlapped.** At a ~800 px wide viewport the note "Vị trí đối thủ chỉ hiện sau khi mọi bên chốt" sits on top of the legend row ("…hóa) · Kho xuất phát · Khu chưa mở") at the bottom of the map card. Lay them out so neither overlaps at any width from 360 px to 1440 px (e.g. note on its own line above or below the legend). Check 375, 800 and 1280 px.
2. **Stale toast.** After pressing "Sẵn sàng" the report screen shows the toast "Đã lưu bản nháp" (it comes from the draft save that fires as the week locks). A toast about a draft must not appear once the round is no longer PREPARE; the report should open without it.
3. **Match summary shows only week 12.** When the phase is FINISHED the screen titled "Tổng kết trận đấu" shows week-12 KPIs ("Lợi nhuận tuần" of the last week). Show the whole match instead: KPI row = **Tổng lợi nhuận 12 tuần** (sum of `kpi.profitLastWeek` over the 12 reports), **Tiền mặt cuối trận** (week-12 cash) with the change against the starting cash (`content.startingCashVnd`), **Thị phần tuần cuối**; below it a compact table, one row per week: lợi nhuận, tiền mặt, thị phần, số cảnh báo (fetch the 12 reports with the existing `getReport(matchId, round)`; loading and error states in the house style). Keep the per-week report screens as they are.
4. **Raw error text.** When the server is not reachable the start screen says "Không thể tạo trận đấu · Response was not valid JSON". Show a Vietnamese message for that case ("Không kết nối được máy chủ. Kiểm tra máy chủ đã chạy rồi thử lại.") — keep the `ApiError` code `INVALID_RESPONSE` unchanged for code that checks it.

Tests: pure helpers for (3) (totals from a list of reports, cash delta) and (2) (when a draft toast may show), plus whatever existing tests your change touches.

## Acceptance (run these, paste the summary lines)
- `npx vitest run apps/web/test`
- `npm run typecheck -w apps/web`
- `npm run build -w apps/web`

The coordinator checks the look in the browser. Do not commit. Final report in the AGENTS.md shape.
