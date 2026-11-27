T20 Next week: REPORT -> PREPARE transition
Scope: packages/contracts/src/api.ts, packages/contracts/test/schemas.test.ts, server/src/app.ts, server/test/app.test.ts, apps/web/src/api/client.ts, apps/web/test/api.test.ts
What: POST /api/matches/:id/next moves an owned match from REPORT (round < 12) to PREPARE round + 1 with a fresh 30 s server deadline in one transaction; any other phase -> 409 WRONG_PHASE, so a double click cannot skip a week; nextWeek(matchId) in the web client. GDD 10.3: the server never starts a new week by itself.
Tests: npm test -w server -> 8 passed; contracts and web suites green (coordinator run)
Limits: none known
Worker: gpt-6-luna - Reviewer: coordinator
