T29 Setup screen closer to the mockup
Scope: apps/web/src/screens/setup/ (index.tsx, selectors.ts), apps/web/test/setup.test.ts
What: Page head "Chon khu va nganh" with the hint and the green Ready + Enter top-right (was a grey button bottom-right); region panel keeps every mockup row and shows a dash where public data is missing; category cards with buying pattern / wholesale margin / fit tag slots; pin counts per cluster and a warehouse marker.
Tests: npx vitest run apps/web/test/setup.test.ts -> 5 passed; web typecheck clean; checked at 1440x900 in the browser (coordinator)
Limits: most new rows show a dash until content exposes public region traits, customer groups, warehouse, category buying pattern and margin (follow-up T38); warehouse marker position is illustrative
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
