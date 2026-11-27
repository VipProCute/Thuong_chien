# T29 — setup screen: match the mockup (owner: `apps/web/src/screens/setup/**`, `apps/web/test/setup.test.ts`)

Read `AGENTS.md` (**Ponytail lite: full fidelity**), `docs/tasks/SCREEN-RULES.md`, `docs/design/screens/01-setup-map.html`. Coordinator's side-by-side review at 1440×900:

1. Missing page head: mockup has "Chọn khu và ngành" title, the hint "Các bên chốt kín, công bố đồng thời. Bạn được đổi cả hai lựa chọn trước khi bấm Sẵn sàng." and the green **Sẵn sàng `Enter`** button top-right. The app puts a small grey button bottom-right. Move it to the head exactly as the mockup (Enter shortcut while on this screen).
2. Region panel: mockup shows "Kho xuất phát", "Điều kiện giao hàng", "Nhóm khách" bars, "Đặc điểm thị trường" bars and "Đối thủ NPC". The app shows a sentence "Thẻ đặc điểm chi tiết chưa có…". Render every row the public content supports with the mockup's bar component; for rows with no data, keep the row with "—" instead of a sentence, so the layout matches. Request any missing public fields under Requests (do not edit content).
3. Category cards: mockup shows a one-line buying pattern + wholesale margin and a fit tag for the selected region ("Hợp khu này" / "Rủi ro: …"). Show what the public content has; same card layout and tag styles.
4. Outlet cluster pins: show pin counts like the mockup (number of outlets per cluster) and the warehouse "K" marker for the selected region.

Run `npx vitest run apps/web/test/setup.test.ts`, `npm run typecheck -w apps/web`. The coordinator re-checks in the browser.
