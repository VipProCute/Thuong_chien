# T364 — B-2 tech value: why the tech player rarely buys, and a content candidate

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/beta-gates.md` B-2/S19/Q06, `docs/content-beta/tech-value-smoke.md` (T346/T348/T353 sections), `docs/content-beta/tech-catalog.md`, `docs/content-beta/decisions.md` (T345/T348 records), `packages/test-harness/src/tech-player.ts`, `packages/test-harness/src/experiments/beta-tech-value.ts`, `packages/content/src/**` tech catalogue (`grep -rln "techOperatingBases\|families" packages/content/src`), sim-core tech effects (`packages/sim-core/src/tech/**`). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/content/src/**` tech catalogue values only, `packages/content/test/**`, `packages/test-harness/src/tech-player.ts` (only to fix a proven policy bug), `packages/test-harness/test/tech-player.test.ts`, `docs/content-beta/tech-value-smoke.md` (append T364), `docs/content-beta/decisions.md` (append T364).

## Measured today (Colab, main e131fbe, `beta-tech-value --seeds 8`, 4 seats, 52 weeks, utility-v3 NPCs)
Raw rows: `I:/AnhTu/Side_Project/_tc_colab_out/tc-tv8/results/beta-tech-value/rows.csv` (read-only data; never run anything from that folder), log `.../tc-tv8/run.log`.

| tech vs none | profit Δ median | wins | no purchase |
|---|---:|---:|---:|
| central_market-C03 | −85.5M | 3/8 | 0/8 |
| industrial-C01 | 0 | 0/8 (8 ties) | 8/8 |
| new_urban-C04 | **−17.2M with no purchase** | 0/8 | 8/8 |
| residential-C02 | +45.8M | 7/8 (payback median 25.5 w) | 0/8 |
| ALL | 0 | 10/32 = 31 % | 16/32 |

`tech1` (tier-1 only) bought **nothing in 32/32 runs**. B-2 needs same-policy tech beating no-tech in **55–70 %** of pairs and tier-1 median payback **≤ 6 weeks**.

## Do
1. **new_urban-C04 anomaly first:** with no purchase, `tech` and `none` should issue identical commands. Find from the rows and code why profit differs by −17.2M (reserved cash, a rejected command with a cost, an RNG stream, a fee). If it is a policy bug, fix it with a regression test; if it is the engine, stop and report.
2. **Why tier-1 is never bought:** for each family's 1★ (WMS, TMS, HRMS, DMS, ERP, CRM, …), compute from the rows/content the gain check the policy uses vs price + fees over the remaining weeks, per seat. Is the policy's gain model too narrow (e.g. WMS only counts backlog, TMS only freight), or is 1★ value really below its cost in content?
3. **Content candidate** (only if (2) shows content is the cause): change 1★ prices/fees/effect sizes so that in suitable seats a 1★ app pays back within ~6 weeks, tier 2/3 still need a reason, and tech does **not** win everywhere (target 55–70 % pairs, not 100 %). Every changed value in a decisions.md table (old → new, why, "game assumption, to measure"). Content tests.
4. Write the exact cloud commands for the coordinator (Kaggle/Colab/Modal; `beta-tech-value --seeds 8`, and the T360 `--arms` direct CLI).

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc` or the experiment CLIs here: the user's PC must stay free. Only `npm test -w @tc/content`, focused `npx vitest run <file>`, `npm run typecheck`. Beta golden hashes may change if content changes: say so; the coordinator regenerates them.
