T31 Report: money tone by sign, real reading example, sticky next week on phone
Scope: apps/web/src/screens/report/ (index.tsx, selectors.ts, styles.css), apps/web/test/report.test.ts
What: moneyTone(value) gives danger/profit/neutral for every money KPI (negative profit was green); the "cach doc so lieu" block uses the real cluster x SKU row with the most deliveries and hides when nothing was delivered; Tuan tiep sticks to the bottom on phone.
Tests: npx vitest run apps/web/test/report.test.ts -> 5 passed; web typecheck and build passed (worker), tests rerun by the coordinator
Limits: visual re-check in the browser together with T28 (the shell still shows a locked Ready in REPORT until then)
Worker: gpt-6.1-terra (Ponytail lite; first attempt on Gemini stopped on quota) - Reviewer: coordinator
