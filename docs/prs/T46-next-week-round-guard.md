T46 Web sends the next-week round guard; contract guide back under its limit
Scope: apps/web/src/api/client.ts, apps/web/src/screens/report/index.tsx (call site), apps/web/test/api.test.ts, docs/contracts.md
What: nextWeek(matchId, round) sends ?round=N so a double click or retry cannot skip a week (server T43); the client reuses PublicContentSchema from contracts instead of its own copy. docs/contracts.md change notes merged into one "Changes" list (the T34 merge had taken this file mid-edit at 88 lines and broke the 85-line guide test on main; coordinator fix).
Tests: npm test -w packages/contracts -> 141 passed (main green again); npx vitest run apps/web/test -> 42 passed; web typecheck clean (coordinator run)
Limits: none
Worker: claude-haiku - Reviewer: coordinator
