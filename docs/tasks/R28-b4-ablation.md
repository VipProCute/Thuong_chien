# R28 — B-4: why WMS, TMS and synergy barely move the score

Read `AGENTS.md`, GDD row B-4 (§12.5) and the sections on WMS, TMS, synergy, pantry ("dự trữ") and stock-out reallocation, `docs/content-beta/ablation-smoke.md`, `packages/test-harness/src/experiments/beta-ablation.ts`, `packages/test-harness/src/tech-player.ts`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r28-b4-ablation.md`; no code/content edits, no experiments, no match-simulating tests.

## Evidence (GitHub Actions `b4-7ed90eb`, main 7ed90eb, 2 seeds × 4 seats × 52 weeks, techPlayer, events/risks off)
Logs: `I:/AnhTu/Side_Project/_tc_gha_out/b4-7ed90eb/b4-7ed90eb-{0..3}/run-{0..3}.log` (strip ANSI codes when reading) and result folders next to them.
- Mean score delta vs base: no-wms −39 bps (5/8 ties), no-tms 0 (8/8 ties), no-synergy −0.4 bps, no-pantry −281, no-reallocation +445 (huge, sign flips by seat: central_market +9344, industrial −5512).
- Gate: every system must move the score by more than 2 %, none may hold more than half of the summed absolute change. Both FAIL.

## Do
1. For each ablation arm: does the techPlayer own and equip the system in the base arm at all (weeks, stars)? Is "off" a real change, or is the arm a no-op because the bot never buys it? Cite rows.
2. If a system is owned but has ~0 effect: which engine/content numbers make it small (cite file:line), and what is the smallest content change that gives it a >2 % effect without breaking B-2 (tech beats none 55–70 %, now 18/32) or B-8.
3. Reallocation: why does turning it off *raise* profit at central_market by ~1 bn VND? Bug, or a real trade-off (cite code).
4. Say whether B-4 should be measured with a policy that actually owns every system (a different player arm), and what that arm is.

## Report
`docs/reviews/r28-b4-ablation.md`, then the AGENTS.md report shape in your final message.
