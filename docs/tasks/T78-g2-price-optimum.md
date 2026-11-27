# T78 — pass the last G2 check (interior price optimum) with the T77 levers

Owner paths (touch nothing else): `packages/content/src/an-phu-m1.ts` (numbers and the two new optional fields only), `docs/seed-rationale.md`, `packages/test-harness/test/g2-balance.test.ts` (un-skip only) and test files that assert a content number you changed (expected number only, say which).
Do not touch sim-core source, contracts, server or web.

Read first: `AGENTS.md` (Ponytail **full**), `docs/seed-rationale.md` sections "T57 — G2 measurement definitions", "T57 before/after" and "T57 calibration limits and requested owner experiments", `docs/PLAN-MARKET.md` §2 gate **G2**, `packages/contracts/src/content.ts` (new in 0.5.0: `market.categories[].outletMarkupBps`, cohort `priceSensitivityByCategoryBps`), `packages/test-harness/src/experiments/g2-balance.ts`.

## Where we are
T57 content passes G2.1–4 and G2.6 on 50 seeds. G2.5 (cover 14: the price with the highest median 12-week profit must be 100 or 105) fails in three seats:
- industrial C06: 110 beats 105 by 1.01M VND; residential C06: 110 beats 105 by 6.75M VND (yogurt shelf is cheap: outlet markup 15 % against a 25–28.6 % reference ratio);
- residential C01: 95 beats 100 by 8.21M VND (water elasticity −7.36, too elastic).

## Do
1. Start from T57's hypotheses: C06 `outletMarkupBps` ≈ 2500; residential cohorts `priceSensitivityByCategoryBps: { C01: ≈80000 }`. Iterate on seeds 1–20 (`--seeds 20`), smallest change first. You may also use the new β override on other cohort × category pairs, but leave industrial C07 (the G1 control) and its numbers alone.
2. Every changed number gets a row in `docs/seed-rationale.md` (old → new, why, "assumption"). Add a "T78 before/after" section with the 50-seed G2 summary.
3. Keep the other five checks passing. Max net margin is at 24.98 % (limit 25 %): watch it.
4. When the 50-seed run passes all six, un-skip `'G2 balance (enable when T57 passes)'` (rename the title to `'G2 balance'`) and run the full acceptance. The golden-hash tests (harness `conformance.test.ts` golden-*/injected-default, sim-core `perf.test.ts`) will fail because content changed: leave them, the coordinator regenerates them at merge. Every other test must pass.

## Acceptance (run these, paste the summary lines)
- `npm run experiment -w packages/test-harness -- g2-balance` (50 seeds) — all six PASS
- `npm run experiment -w packages/test-harness -- price-response --seeds 8` — `v2-base` falls at every step, elasticity in [−3.5, −0.7]
- `npm test -w packages/content`, `npm test -w packages/test-harness`, `npm test -w server`, `npm test -w packages/sim-core`
- `npm run sweep -w packages/test-harness` — 0 violations

If G2.5 cannot pass, stop at the best version and report which seats fail and by how much. Do not commit. Final report in the AGENTS.md shape.

## Resume note (coordinator)
A previous run of this task stopped on a GPT usage limit (429). Its partial edits are still in the working tree: read `git status` and `git diff` of your owner paths first, then continue from there, without starting over or reverting unless the partial work is wrong.
