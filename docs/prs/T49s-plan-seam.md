T49s Tester plan simulator seam: PlanRequest / PlanResult
Scope: packages/contracts/src/plan.ts, packages/contracts/src/index.ts
What: Coordinator-owned schemas shared by the harness runPlan (T49), the dev server route (T50) and the web tester panel (T51): a plan (region, category, price index, days of cover, delivery limit, week-1 hires, seeds, weeks) and its result (per-week p10/median/p90 of profit, cash, revenue, share, alerts, stock-out days, NPC median shares; summary with cash-crisis seeds, invariant violations, best/worst seed, elapsed ms).
Tests: contracts typecheck clean, contract tests green (coordinator)
Limits: dev tool only; not part of the player API
Worker: coordinator (Opus) - Reviewer: coordinator
