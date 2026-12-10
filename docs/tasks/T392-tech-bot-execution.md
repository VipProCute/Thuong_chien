# T392 — tech bot: no stranded DMS expansion staff; HRMS training only when fulfilment survives (R26 ranks 1–2)

Work in the repository you were started in (your current directory). Read `AGENTS.md`, then the coordinator's review `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r26-tech-loses.md` (whole file; §3 A–D and §4 ranks 1–2 are the spec) and `docs/prs/T385-tech-player-dms-crm.md`. Ponytail full. Model: gpt-6.1-sol. **Owns only `packages/test-harness/src/tech-player.ts` and `packages/test-harness/test/tech-player*.test.ts`.**

## Why
B-2 is 4–5/16 (target 9–11/16). After T385 the bot buys, but: (A) it hires sales for a DMS expansion, loses picking headroom, never expands and keeps paying the extra wages (residential seed 1: 531M projected, zero incremental sales, −96M); it also swaps the target region mid-plan while keeping the old forecast; (B) where the expansion completes, home-delivery extrapolation overstates target demand; (D) an HRMS-only central seat loses 412M (training downtime / lost fulfilment not priced).

## Do
1. **DMS plan lifecycle (rank 1):** store the chosen plan (target region, outlets, hires) in the bot's own per-match memory (pure, keyed by company/match, no globals that leak across matches; follow how the file already keeps state between weeks, or derive it from `dms.expansions` + workforce). Re-validate each week before hiring/expanding; if the plan is no longer executable (headroom, cash, staff) cancel it: stop further hires and release surplus sales staff with the engine's normal layoff/severance command if the cost of keeping them for the remaining weeks exceeds severance. Never substitute a different target while valuing it with the old forecast; a new target needs a fresh valuation.
2. **Deliverable target contribution (rank 1):** value the target using its public outlet count × the bot's own observed per-outlet contribution after procurement margin and freight (not total home deliveries), capped by the picking headroom that remains after the home backlog at execution time.
3. **HRMS feasibility (rank 2):** before buying HRMS/upgrading for training, price the downtime as lost fulfilment at the bot's realized margin for the course days; skip/defer training when remaining picking capacity cannot sustain the baseline orders; include the upgrade wait.
4. Keep every decision recorded with reason + detail (the T385 telemetry); add reasons for CANCELLED plans.
5. Tests: plan cancelled and staff released when headroom vanishes; no target swap with an old forecast; HRMS deferred when downtime loss > gain; unchanged decisions on an existing passing fixture where the plan stays executable. No 52-week matches.

## Checks (run exactly)
`npx vitest run --root packages/test-harness test/tech-player.test.ts test/beta-tech-value-arms.test.ts` and `npm run typecheck`.

## Report
AGENTS.md shape; under Known limits, which losses from R26 §3 you expect to turn positive vs only to a tie.
