T30 DMS cluster table as one grid
Scope: apps/web/src/screens/dms/index.tsx, styles.css, apps/web/test/dms.test.ts
What: One table with cluster group rows replaces one table per cluster with hidden headers, so every cluster shares the column grid; the per-column width hacks are gone; the "toi da N/ngay" hint sits on one line under the stepper; alert -> cluster focus still highlights the group.
Tests: npx vitest run apps/web/test/dms.test.ts -> 11 passed; checked at 1440x900 in the browser: columns aligned across clusters (coordinator)
Limits: none
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
