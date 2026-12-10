# T385 — tech bot uses DMS for real; CRM-only catalogue arm (B-2)

Work in the repository you were started in (your current directory). Read `AGENTS.md`, then `docs/reviews/r24-tech-value.md` from the coordinator's worktree `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r24-tech-value.md` (whole file: it is the analysis behind this task), GDD §5.4 (payback) and row B-2 of §12.5. Ponytail full. Model: gpt-6.1-sol. **Owns only `packages/test-harness/**`** (source + tests). No sim-core, content, contracts or server edits; if you need one, write it under Requests.

## Why
B-2 (tech vs no tech, 8 seeds × 4 seats) wins 10/32 (target 55–70 %). R24: 11 ties are seats where the `tech` bot buys nothing; DMS is valued only through an expansion plan whose staffing gate fails at starter scale (`packages/test-harness/src/tech-player.ts:119-130,271,296-305`), so DMS1's paid controls are never used; CRM 15M / 300k per week never pays back, while the T367 candidate row (1.5M / 30k) pays back in ~5.6 weeks.

## Do
1. **DMS policy (R24 fix 3):** in the harness tech player, value one *actual* paid DMS control path so DMS is bought only when it earns money: either a feasible expansion plan that includes the extra sales hire(s), their wages, hire lead time, capacity and expansion cash, or a bounded DMS1 SKU-price/discount use backed by the bot's own past observations (public + own reports only; never hidden demand). Keep the service2 base orders and the control arm's price index identical, keep cash protection, never buy a family with no valued use. After buying, the bot must actually issue the DMS commands it valued (the engine validates them).
2. **CRM-only catalogue arm:** `beta-tech-value --catalogue t367-crm` = current catalogue with only the CRM row replaced by the T367 CRM row (price and weekly fees), everything else current. Reuse the existing `t367` catalogue plumbing in `packages/test-harness/src/experiments/beta-tech-value.ts`; build the variant from the content objects (no content-package edit).
3. **Decision telemetry:** make sure `--decisions` records, per family and week, BOUGHT / NO_OFFER / NOT_PROFITABLE / NO_LIVE_GAIN / PATH_UNFUNDED / BLOCKED (with detail) for the DMS path too, so the next cloud run can explain every tie.
4. Tests: one small test per new branch (DMS plan accepted when the plan's contribution covers wages + fees; rejected when not; `t367-crm` differs from current only in the CRM row; DMS commands issued after purchase pass engine validation on a tiny fixture). No 52-week matches in tests.

## Checks (run exactly)
`npm test -w @tc/test-harness` and `npm run typecheck`. Do not run experiments (cloud only).

## Report
AGENTS.md shape. Under Known limits, say which DMS path you chose and why, and the expected change in ties.
