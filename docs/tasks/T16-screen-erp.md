# T16 — ERP screen: cash flow and purchase orders (route `erp`, mockup `docs/design/screens/03-erp.html`)

Follow `docs/tasks/SCREEN-RULES.md`. GDD §3.2 (145–157, row 0★ `erp.manual` only), §4.4 (230–238), §2.1 presets (116).

- Cash flow card: tiền mặt (`view.state.company.cash`), phải thu (sum of own `receivables.outstandingVnd`), phải trả (own `payables`), break-even note as the mockup; values from state/report only.
- PO list: own `purchaseOrders` with SKU name, supplier, qty, ETA day, value.
- New PO form: SKU (company category only), one supplier per PO from `content.suppliers` offers, qty with presets 0 / đủ 1 tuần / đủ 2 tuần (a week = last report's shelf sales for that SKU, fallback = MOQ) and a Stepper respecting MOQ; shows unit cost, total and "tiền mặt sau đơn" (cash minus all PO commands already in the draft). Submit = `draft.add({ type: 'PLACE_PO', supplierId, skuId, qty })`.
- Replenishment rule: rendered `Locked` "Cần ERP 3★" exactly as the mockup.
- Marketplace drawer trigger: disabled "Sắp có" as the mockup; no working shop.
- Selectors to test: receivable/payable totals, qty presets, cash-after-draft, MOQ clamp.
