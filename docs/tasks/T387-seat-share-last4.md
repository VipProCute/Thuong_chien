# T387 — scoring v2 seat share over the last 4 trading weeks (PO ruling 2026-12-10)

Work in the repository you were started in (your current directory). Read `AGENTS.md`, `docs/content-beta/decisions.md` (section "PO ruling: scoring v2" and the 2026-12-10 entry), and the coordinator's review `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r23-rank-dynamics.md` (lever L2). Ponytail full. Model: gpt-6.1-sol.

**Owns only:** `packages/contracts/src/content.ts` (ScoringV2Schema), `packages/contracts/package.json` (version), contracts tests for that schema, `packages/sim-core/src/scoring.ts`, `packages/sim-core/test/scoring-v2*.test.ts`, `packages/content/src/an-phu-beta.ts` (the `scoringV2` line only). Nothing else; write other needs under Requests.

## Ruling
The PO approved (2026-12-10): the v2 **seat share** part uses the **last 4 trading weeks** instead of the mean over every trading week, as GDD §8.3 intended for share. Everything else in v2 stays: weights 50/20/15/15, profit vs par and EVA over the full history, clamp 0..2, insolvency and tie-breaks, tiers.

## Do
1. Contracts: add optional `seatShareWeeks: z.number().int().min(1).max(52)` to `ScoringV2Schema` (strict object stays strict). Absent = current full-history behaviour, so old content and saves replay byte-identically. Bump contracts patch 0.12.15 → 0.12.16. Contracts test: accepts 4, rejects 0 and 53, absent still parses.
2. Sim-core `v2Components` (`packages/sim-core/src/scoring.ts` ~line 59): when `config.seatShareWeeks` is set, the share average uses only the last N weeks **that have seat trading** (sold > 0), walking back from the final week; weeks with zero seat trade are skipped exactly as today; fewer than N trading weeks → average what exists; none → 0 as today. Par sum, profit and EVA still use every week. Integer/BigInt exactness as the existing code.
3. Content: `an-phu-beta.ts` `scoringV2: { costOfCapitalBps: 1000, seatShareWeeks: 4, seatPar: betaSeatPar }`. M1 content unchanged.
4. Tests (sim-core scoring-v2): a company with weak early share and strong last-4 share scores higher with N=4 than without; zero-trade weeks inside the window are skipped and the window reaches further back; absent field gives the old result byte-for-byte on an existing fixture.

## Checks (run exactly)
`npm test -w @tc/contracts`, `npm test -w @tc/sim-core -- scoring`, `npm test -w @tc/content`, `npm run typecheck`. Whole-content checksum pins in content/harness tests will change: do not re-pin them, list them in your report.

## Report
AGENTS.md shape.
