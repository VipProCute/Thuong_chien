# T69 — tell the player when their commands were dropped

Owner paths (touch nothing else): `server/src/app.ts` (the `finish` fallback only), `server/test/app.test.ts`, `apps/web/src/screens/report/index.tsx`, `apps/web/src/screens/report/styles.css`, `apps/web/test/report*.test.ts` (existing or new).
Another worker is editing `packages/sim-core` and `packages/test-harness`; do not touch them, contracts or `packages/ui`.

Read first: `AGENTS.md` — server part Ponytail **full**, web part **lite** (it must look like part of the product: same tokens, `tc-` classes, `@tc/ui` components; read `docs/design/README.md` and `docs/design/screens/05-week-report.html`). `packages/contracts/src/report.ts` (`commandsDropped?: boolean`, new in 0.4.0), `server/src/app.ts` `finish()` (the E12 fallback: when resolving with the player's commands throws, the week is re-run with no player commands and the player is not told).

## Do exactly this
1. Server: in the fallback branch, set `commandsDropped: true` on the report that is stored and returned (parse it with `WeeklyReportSchema` as today). Normal weeks leave the field absent.
2. Server test: an engine stub whose `resolveWeek` throws when the player's commands are non-empty and succeeds with none → the Ready response and `GET …/report` both have `commandsDropped: true`; a normal week has no such field.
3. Web report screen: when `report.commandsDropped`, show at the top of the report (above the KPI row) a warning card in the house style (reuse `AlertCard` if it fits without changing `packages/ui`, otherwise a `tc-` styled block with the warning tokens and an icon from the sprite), `role="alert"`, text: title **"Lệnh tuần này không được áp dụng"**, body "Máy chủ không xử lý được các lệnh bạn gửi nên đã chạy tuần với lệnh trống. Kiểm tra lại đơn nhập, giá và giới hạn giao rồi đặt lại ở tuần sau." No dismiss button needed. Works at phone width.
4. Web test: the notice renders only when the flag is true (pure helper or a render test, whichever the existing report tests use).

## Acceptance (run these, paste the summary lines)
- `npm test -w server`
- `npx vitest run apps/web/test`
- `npm run typecheck -w apps/web`
- `npm run build -w apps/web`

The coordinator checks the look in the browser. Do not commit. Final report in the AGENTS.md shape.
