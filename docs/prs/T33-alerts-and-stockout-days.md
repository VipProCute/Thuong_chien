T33 Weekly alerts and stock-out days
Scope: packages/sim-core/src/alerts.ts, packages/sim-core/src/round.ts (report/alerts part), packages/sim-core/test/alerts.test.ts
What: stockoutDays counted once per cluster x SKU per day from sellOutDay unmet demand on the player shelves; pure buildAlerts with one rule each for STOCKOUT, LOW_STOCK, RECEIVABLE_DUE, DELIVERY_LIMIT, CAPACITY, EXPIRY, CASH_SHORTFALL, ranked by severity then quantity then ids (stable replay), max 3, specific Vietnamese messages ("3 tap hoa o Cong Nha May sap het Mi ly 65g; kho con 0 goi, can them 69 goi").
Tests: npx vitest run packages/sim-core -> 358 passed; 12-week runMatch on An Phu: every report parses, max stockoutDays 7, alerts every week (coordinator run)
Limits: receivable alerts attach to the first SKU (invoices carry no SKU, marked shortcut); sell-in history is this week only until T34 persists it; first fix pass counted one day per unmet branch (10 days in a week) - caught in review and fixed
Worker: claude-sonnet (alerts.ts first drafted by gpt-6.1-sol before its quota ran out) - Reviewer: coordinator
