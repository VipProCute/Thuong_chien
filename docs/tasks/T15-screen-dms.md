# T15 — DMS screen: run the week's sales (route `dms`, mockups `docs/design/screens/02-dms-week.html` desktop + `06-mobile-dms.html` phone)

Follow `docs/tasks/SCREEN-RULES.md` (**Ponytail lite**). GDD §3.1 row 0★ `dms.basic` (128–144), §2.1 (112–122), §9 "Điều hành trong tuần" (772, 778), §12.3 step 2 (1114). Use only the merged `@tc/ui` props (read `packages/ui/src/composites/**/*.tsx`; do not edit `packages/ui`).

- **Alerts first:** the top 3 alerts from the latest report (`report.alerts`) as `AlertCard`s, priority order. Clicking one focuses its cluster: scroll + highlight the cluster's rows and select its pin on the minimap. Arriving with `props.focusClusterId` does the same.
- **Cluster × SKU table** (`DataTable`, phone `CardList`): for each partner cluster of the company and each SKU of its category: đơn chờ (open GT order packs from `view.state.gtOrders`), giới hạn giao/ngày (Stepper, max = packs requested per day = open order packs ÷ 7 rounded up, show "tối đa N/ngày"), tồn tại quầy (shelf stock from own-supplied shelf lots), ngày hết hàng from the last report. Changing a limit = `draft.add({ type: 'SET_GT_DELIVERY_LIMIT', clusterId, skuId, maxPacksPerDay })`.
- **Price index card:** presets Tiết kiệm 95% / Cân bằng 100% / Cao cấp 105% (`Segmented`) + % Stepper 95–110 → `draft.add({ type: 'SET_PRICE_INDEX', indexBps })`; example resulting wholesale price for one SKU (reference × index, floored to 100đ — same rule as the server, put it in `selectors.ts`). Per-SKU price shown read-only with `Locked` "Cần DMS 1★".
- **Open outlets card:** "Mở thêm cụm ở <khu>" enabled, "Mở sang khu khác" `Locked` "Cần DMS 1★", exactly as the mockup. (EXPAND_OUTLETS in-region is still rejected by the server until acquisition cost exists — show the server's rejection toast; do not fake success.)
- **Minimap** beside the panel on desktop (pins from `content.outlets`, states: selected, stock-out from report, competitor present from public signals); on phone the "Bản đồ" button opens a full-screen map drawer and closing returns to the same tab with the draft intact.
- Draft commands already added show as changed (`Stepper changed` state) and are undoable through the shell.
- Selectors to test (`apps/web/test/dms.test.ts`): open-order packs per cluster/SKU, the per-day cap, the price-index example price on the §2.2 numbers (reference 10.000đ × 105% = 10.500đ), alert ordering.

Done when `npx vitest run apps/web/test/dms.test.ts` passes, `npm run typecheck -w apps/web` shows no error in `screens/dms`, and `npm run build -w apps/web` succeeds.
