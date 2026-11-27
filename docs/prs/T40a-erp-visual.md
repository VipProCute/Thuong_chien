T40a ERP screen closer to the mockup
Scope: apps/web/src/screens/erp/ (index.tsx, styles.css), apps/web/test/erp.test.ts
What: KPI hints and danger tone from real receivables/payables (overdue amount, nearest due), cash-flow card built from the draft with bar rows, PO table with status, draft rows ("Nhap", "dang sua"), in-flight POs and a draft total footer, locked replenishment switches with "Can ERP 3 star", due badges, one-line "toi da" hints.
Tests: npx vitest run apps/web/test -> 42 passed; build ok (coordinator); worker checked 1440 and 375 in the browser via DOM
Limits: collections/shipping/rent rows and break-even bars wait for data the state does not carry; no per-row delete (draft API has add/undo only)
Worker: claude-sonnet (Ponytail lite) - Reviewer: coordinator
