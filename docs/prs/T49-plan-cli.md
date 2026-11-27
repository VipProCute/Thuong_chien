T49 Tester plan simulator: runPlan + npm run plan
Scope: packages/test-harness/src/{plan,plan-cli,index,match,invariants}.ts, packages/test-harness/test/plan.test.ts, packages/test-harness/package.json, packages/test-harness/README.md
What: runPlan(request, content) runs a PlanRequest over many seeds headless (no timer) and returns per-week p10/median/p90 of profit, cash, revenue, share, alerts, stock-out days, NPC shares, plus cash-crisis seeds, invariant violations, best/worst seed. `npm run plan -w packages/test-harness -- --region industrial --category C07 --price 95 --cover 14 --seeds 50` prints a Vietnamese weekly table. runMatch gained an optional player plan and rerun() so invariants replay the same plan (match.ts reused, not copied).
Tests: npm test -w packages/test-harness -> 35 passed; typecheck clean (coordinator run). Example: 50 seeds x 12 weeks in 35 s, 0 invariant violations
Limits: about 0.5 s per match (resolveWeek + zod), so 50 seeds take 25-35 s, not the 20 s target; invariants are checked on the first 3 seeds only (shortcut); runPlan is synchronous
Worker: claude-sonnet - Reviewer: coordinator
