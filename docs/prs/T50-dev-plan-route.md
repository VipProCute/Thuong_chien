T50 Dev-only server route POST /api/dev/plan
Scope: server/src/app.ts (route), server/src/main.ts, server/package.json, server/test/plan.test.ts
What: Registered only when dev tools are on (TC_DEV_TOOLS=1 or NODE_ENV != production); body parsed with PlanRequestSchema, seeds > 200 rejected with 400, one run at a time (429 PLAN_BUSY), result checked with PlanResultSchema; never touches the matches database.
Tests: npm test -w server -> 23 passed incl. 6 route tests with a fake runPlan (coordinator run)
Limits: runPlan is synchronous, so a 50-seed run (~30 s) blocks the whole dev server, including createMatch - move it to a worker thread (D3 follow-up); use 10 seeds in the panel until then
Worker: claude-haiku - Reviewer: coordinator
