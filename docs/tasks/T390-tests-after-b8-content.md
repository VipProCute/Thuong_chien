# T390 — update tests that pinned the pre-T388 Beta economics

Work in the repository you were started in (your current directory). Read `AGENTS.md`, `docs/prs/T388-b8-risk-content.md`, `docs/prs/T387-seat-share-last4.md`, `docs/prs/T389-seat-par-t379.md`. Ponytail full. Model: gpt-6.1-sol.

**Owns only test files:** `packages/*/test/**`, `server/test/**`, `apps/web/test/**`. No source or content edits. If a failure shows a real source bug (not a pinned old value), stop editing that test and describe it under Requests.

## Why
Content changed on purpose: Beta consultant fee (shop reroll) 5,000,000 → 175,000 VND; security families (`anti_ddos`, `waf`, `edr`, `backup_dr`, `ngfw`, `soc_siem`) at 12.5 % of their price and weekly fees; disruption card `recoveryFeeVnd` ×3; new 4-seed seat par; `scoringV2.seatShareWeeks: 4`. Tests that hard-coded the old numbers, or hashes of states built from Beta content, now fail. CI logs (ANSI stripped) at
`I:/AnhTu/Side_Project/_tc_gha_out/v12c-3b1281e/v12c-0.clean.log` (sim-core), `v12c-1.clean.log` (harness; tech-golden already re-pinned by the coordinator), `v12c-2.clean.log` (server), `v12c-3.clean.log` (web; contracts/content did not run there).

Failing now: sim-core `beta-perf`, `finance-round-command`, `npc-tech-policy` (3), `risk-hazard-scope`, `scoring-v2-replay`, `t248-risk-gates` (3), `t248-vendor-gates`, `t321-tech-gates` (2), `tech-round` (2); harness `beta-risk-arms` (T377 scale test); server `reroll-commit` (12), `tech`; web `tech-shop` (expects "Thuê tư vấn 2 lần · 10 tr", now 350.000đ); content whole-content checksums (`beta-tech.test.ts` T370, `t369-owned-store-economics.test.ts`).

## Do
1. For each failing test decide: (a) it asserts a behaviour that still holds but used the old price/fee as a literal → read the value from content (preferred) or update the literal; (b) the test's scenario needs an expensive reroll/security product to exercise a branch (e.g. "cannot afford a reroll") → build that fixture explicitly with `structuredClone(content)` and the old value, so the test keeps testing the branch; (c) a hash of a Beta-content state → re-pin to the received value from the log or your local run, with a one-line comment `// T388/T389 content`.
2. Keep every test's intent. Never delete a test or weaken an assertion to make it pass.
3. `scoring-v2-replay` (v1 replay on an-phu-beta seed=316): check whether the failure is the expected `seatShareWeeks` change; if v1 scoring on Beta content changed, that is a source bug → Requests.

## Checks (run exactly, one at a time)
`npm test -w @tc/content`, `npm test -w @tc/contracts`, `npm test -w @tc/web`, `npm test -w @tc/server`, `npx vitest run --root packages/sim-core test/beta-perf.test.ts test/finance-round-command.test.ts test/npc-tech-policy.test.ts test/risk-hazard-scope.test.ts test/scoring-v2-replay.test.ts test/t248-risk-gates.test.ts test/t248-vendor-gates.test.ts test/t321-tech-gates.test.ts test/tech-round.test.ts`, `npx vitest run --root packages/test-harness test/beta-risk-arms.test.ts`, `npm run typecheck`. Do not run the whole harness suite (52-week goldens; the coordinator runs it in CI).

## Report
AGENTS.md shape, with one line per test file: which case (a/b/c) and why.
