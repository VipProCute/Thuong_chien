T40b HRMS screen closer to the mockup
Scope: apps/web/src/screens/hrms/ (index.tsx, styles.css), apps/web/test/hrms.test.ts
What: Table with sortable weekly cost and a total footer, capacity cells with an empty bar and "chua co", pending-change rows highlighted, "Chua tuyen" badge, locked wage stepper in millions, undo with icon, draft list "Admin 1 -> 2 nguoi (vao tuan N)", positive wage delta marked bad.
Tests: npx vitest run apps/web/test -> 42 passed; build ok (coordinator)
Limits: headcount steppers stay in the side rail (one HIRE/LAYOFF per role in the draft API); load percentage, transport row and hiring fees need content data; locked wage shows a dot decimal (Stepper prints raw numbers)
Worker: claude-sonnet (Ponytail lite) - Reviewer: coordinator
