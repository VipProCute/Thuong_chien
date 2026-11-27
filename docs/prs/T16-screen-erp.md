T16 ERP screen: cash flow, purchase orders, locked replenishment
Scope: apps/web/src/screens/erp/, apps/web/test/erp.test.ts
What: Cash / receivables / payables from own state, PO list, new PO with one supplier, qty presets 0 / 1 week / 2 weeks and MOQ clamp, cash after draft; replenishment Locked "Can ERP 3 star"; Marketplace trigger disabled "Sap co". T22 typed the table rows.
Tests: npx vitest run apps/web/test/erp.test.ts -> 4 passed; web typecheck 0 errors; build ok (coordinator run)
Limits: visual comparison with 03-erp.html still to do
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
