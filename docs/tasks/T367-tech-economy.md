# T367 — tech economy: value all live benefits, log decisions, and a content candidate (B-2, B-3, S19)

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/beta-gates.md` B-2/B-3/S19/Q03/Q06, `docs/content-beta/decisions.md` (T345, T348, T352, T364 records), `docs/content-beta/tech-value-smoke.md` (T364 section), `docs/content-beta/tech-arms.md`, `docs/content-beta/tech-catalog.md`, `packages/content/src/beta-tech.ts`, `packages/test-harness/src/tech-player.ts`, `packages/test-harness/src/experiments/beta-tech-value.ts`, `packages/sim-core/src/tech/**`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/test-harness/src/tech-player.ts`, `packages/test-harness/src/experiments/beta-tech-value.ts`, their tests, `packages/content/src/beta-tech.ts`, `packages/content/test/**`, `docs/content-beta/tech-value-smoke.md` (append T367), `docs/content-beta/decisions.md` (append T367).

## Measured (Modal 0d34d4c, 16 seeds × 4 seats × 5 arms, 52 w; before the T364 fix, utility-v2 opponents)
- No arm ever reached a 3★ product in 52 weeks (320 matches).
- `reroll-one` spent **260M** a year on rerolls (5M each, `rerollCostVnd`), `reroll-max` **780M**; neither produced a 3★; they lose every pair to `tech`.
- `tech` vs `none` profit wins **20/64 (31 %)**; `tech1` (tier-1 at 1★) never bought anything in C01/C04/C02 and only DMS in C03. B-2 target: **55–70 %** pairs, tier-1 median payback **≤ 6 weeks**.
- B-7 weights never reverse the sign (PASS); B-3 max-vs-one PASS trivially.

## Coordinator rulings (CTO, 2026-12-08)
- Approved: the tech player values **every live benefit** T352 added (CRM repeat-order retention, WMS receiving-loss reduction, Camera AI theft reduction, RPA admin minutes) from report data it can observe, and `tech1` may include tier-1 families whose 1★ has a live benefit (CRM included).
- Approved: per-week decision telemetry in experiment rows: for each family considered, estimated gain, price + fees over remaining weeks, decision (BUY/SKIP and why). Optional columns; old CSV bytes unchanged when the flag is off.
- Content targets (game assumptions, to measure): a suitable 1★ pays back in **≤ 6 weeks** of its own measured gain; tech wins **55–70 %** of paired matches, not all; a focused player can reach one 3★ around week **20–35** (S19), not never; a reroll costs about **one week of a 1★ fee or less**, so one reroll per week is a choice, not ruin.

## Do
1. Policy: value the live benefits; include eligible tier-1 families in `tech1`; telemetry flag `--decisions` on `beta-tech-value`.
2. Content candidate in `beta-tech.ts` from the content numbers and the measured seat economics (rows: `I:/AnhTu/Side_Project/_tc_colab_out/tc-tv8/results/beta-tech-value/rows.csv`; data only, never run anything from there): reroll cost, 1★ prices/fees or effect sizes, star-progress odds or price ladder so 3★ is reachable mid-match. Every changed value in a decisions.md table (old → new, why, target).
3. Tests: telemetry off = old bytes; telemetry on has the columns; each new valued benefit on a fixture; content values validate.
4. Exact cloud commands for the coordinator: `beta-tech-value --seeds 8 --npc-model utility-v3 --decisions` and the T360 `--arms` direct CLI (with `--npc-model utility-v3` if it accepts one; add it if not).

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc` or the experiment CLIs here: the user's PC must stay free. Only focused `npx vitest run <file>` (one worker), `npm test -w @tc/content`, `npm run typecheck`. Beta golden hashes will change if content changes: say so; the coordinator regenerates them on the cloud.
