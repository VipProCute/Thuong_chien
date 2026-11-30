T90 One resolve, one private report per human company (PvP)
Scope: packages/sim-core/src/round.ts (report building), packages/contracts/src/engine.ts (RoundResult.reports, optional), packages/sim-core/test/per-company-reports.test.ts
What: Report accumulators (revenue, cash collected, wages, wage shortfall, alert activity, stock-out keys) are keyed by company; one buildReport(companyId) runs for every PLAYER company from the same resolve; report stays the first player's (legacy). After review R02, reports is optional on RoundResult so external engines keep compiling (consumers use reports ?? [report]).
Tests: per-company + npc 324 passed; coordinator parity check (temporary test, deleted): HEAD resolver vs new resolver on 3 seeds x logit-v1/v2 x 12 weeks -> identical stateHash, ledger and report.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator), gpt-6.1-terra (R02)
