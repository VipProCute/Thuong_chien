T17 HRMS screen: headcount by group, wage locked at 0 star
Scope: apps/web/src/screens/hrms/, apps/web/test/hrms.test.ts, .gitignore (server/data)
What: Roles sales / warehouse / admin with headcount, read-only weekly wage, daily capacity, weekly cost; hire / layoff by group via draft commands with layoff capped at headcount and the projected wage bill after the draft; wage change shown Locked "Can HRMS 1 star" (GDD 3.3).
Tests: npx vitest run apps/web/test/hrms.test.ts -> passed; typecheck clean for this screen (coordinator run)
Limits: visual comparison with docs/design/screens/04-hrms.html still to do in the browser (pane was hidden this session)
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
