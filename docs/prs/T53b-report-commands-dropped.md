T53b Contracts: WeeklyReport.commandsDropped
Scope: packages/contracts/src/report.ts, packages/contracts/test/schemas.test.ts, docs/contracts.md
What: optional boolean so the server can tell the player that the week was re-run without their commands (E12 fallback). PROGRESS step 7 item.
Tests: npm test -w packages/contracts -> 144 passed; typecheck clean.
Limits: none.
Worker: Claude Opus (coordinator) · Reviewer: coordinator
