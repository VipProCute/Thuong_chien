# T51 — web tester panel `?tester=1` (owner: `apps/web/src/tester/**`, `apps/web/src/api/client.ts` one function `runPlan`, `apps/web/src/main.tsx` (mount switch only), `apps/web/test/tester.test.ts`)

Read `AGENTS.md` — **Ponytail level lite: it must look like part of the product** (same tokens, `tc-` classes and `@tc/ui` components; read `docs/design/README.md` and `docs/design/screens/05-week-report.html` for the KPI row, tables and chart look). Read `packages/contracts/src/plan.ts` (do not change it). The server route `POST /api/dev/plan` (body `PlanRequest`, response `PlanResult`, 429 `PLAN_BUSY`, 404 when dev tools are off) is being written by another agent right now.

## Do exactly this
1. `main.tsx`: if the URL has `?tester=1`, render `<TesterPanel/>` instead of `<App/>` (keep `IconSprite` and styles). Nothing else in the app changes.
2. `apps/web/src/tester/TesterPanel.tsx` (+ small files under `tester/`): a page "Chế độ tester · Mô phỏng phương án" with
   - a plan form: khu and ngành pickers fed by the public content returned by `createMatch({ contentVersion: 'an-phu-m1' })` (call it once on load; its response already carries public content — never import `@tc/content` in the browser), only open regions selectable; chỉ số giá (Segmented 95/100/105 + Stepper 95–110 %), số ngày phủ hàng (Stepper 0–28), giới hạn giao/ngày (Stepper or "không giới hạn"), tuyển thêm tuần 1 (sales/kho/admin Steppers), số seed (10/50/200), số tuần (12);
   - "Chạy mô phỏng" (primary, loading state, disabled while running; 429 → toast "Đang chạy một phương án khác");
   - results: KPI row (tổng lợi nhuận median with p10–p90, tiền mặt cuối, seed khủng hoảng tiền, vi phạm bất biến, thời gian chạy), a weekly table (median profit / cash / share % / alerts / stock-out days / NPC shares), and an inline SVG line chart of median profit per week with a p10–p90 band (no chart library);
   - "So sánh": keep the last 3 results side by side (label = plan summary) so the tester sees which plan is better; "Sao chép JSON" button copies the request.
   - 404 from the route → an EmptyState explaining "Bật dev tools: chạy server với TC_DEV_TOOLS=1".
3. `client.ts`: `runPlan(request)` posting to `/api/dev/plan`, parsed with `PlanResultSchema`.
4. Tests `apps/web/test/tester.test.ts`: pure helpers only — plan summary label, chart path builder (points and band from a `PlanResult`), percent ↔ bps conversion.

Run `npx vitest run apps/web/test`, `npm run typecheck -w apps/web`, `npm run build -w apps/web`. The coordinator checks the look in the browser. Do not touch other web files. Do not commit.
