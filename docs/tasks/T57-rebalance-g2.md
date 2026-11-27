# T57 — rebalance An Phú on `logit-v2` until gate G2 passes

Owner paths (touch nothing else): `packages/content/src/an-phu-m1.ts` (numbers only, no new fields), `docs/seed-rationale.md`, `packages/test-harness/src/experiments/g2-balance.ts` (new), `packages/test-harness/test/g2-balance.test.ts` (new), and test files that assert a content number you changed (update the expected number only, say which in the report).
Do not touch sim-core, contracts, server or web. If a lever you need is not in content (e.g. NPC cover days `COVER_DAYS` in `sim-core/src/npc`, outlet markup, stock-out splits), list it under Requests with the number you would want and why.

Read first: `AGENTS.md` (Ponytail **full**), `docs/PLAN-MARKET.md` §2 (gate **G2**) and §5, `docs/PROGRESS.md` "Balance status" and "Session 3 findings", `docs/model/logit-v2.md`, `docs/seed-rationale.md` (how numbers are documented), `packages/contracts/src/content.ts` (every field; note `market` and `logisticsPerPackVnd`, missing = 300), `packages/content/src/an-phu-m1.ts`, `packages/test-harness/src/{experiment.ts,plan.ts,match.ts}`, `src/experiments/price-response.ts` (pattern to copy). The default market model is `logit-v2` everywhere (server and harness).

## Why
No plan makes money: on 8 paired seeds every price arm of industrial · C07 loses 80–230M over 12 weeks. Known causes: weekly payroll (~18M) + rent (4.2M) + logistics exceed the gross margin; the company warehouse (12,000 units) and warehouse staff (~14,000 packs/week) cap sales; demand is several times what the channel can carry, so price hardly matters on base content (PLAN-MARKET §1). G2 makes the economy playable and the price decision meaningful.

## Part A — measure G2 (write this first, run it on today's content, paste the "before" table)
`src/experiments/g2-balance.ts` (default export `Experiment`, plus a `summary` that prints one line per check with PASS/FAIL and the number). Seeds 1–20 for iteration (`--seeds`), the final run on 1–50. Seats = every open region × category (2 × 4 = 8). Player policy = `playerCommands(state, content, previous, cover)` with `SET_PRICE_INDEX` in week 1 (copy price-response). Operational definitions (write them in the file header and in `docs/seed-rationale.md`):
1. **Channel capacity ≥ 1.2 × reachable demand** in every seat: reachable demand = Σ cohorts of the region `count × weeklyDemandUnits[cat]` × (1 − no-buy share at reference) converted to packs with the category's mean `pack.standardUnits`; channel capacity per week = Σ outlets of the region min(shelf turnover = `shelfCapacityPacks` per week (assume a shelf turns over once a week; split across categories by the region's demand mix), credit turnover = `creditLimitVnd` / mean wholesale price × 7 / `receivableDays`) + local supply `dailyPacksPerSku × SKUs × 7`. A static content check (no match needed).
2. **Player fill rate 60–90 %**: median over seeds of the packs-weighted `clusterSku.demandServedBps` in the player's rows, weeks 4–12, default plan (cover 14, price 100).
3. **A sensible plan is profitable from about week 6**: default plan, every seat: median weekly profit > 0 for each of weeks 6–12 (allow at most one seat to start at week 8; report all eight).
4. **Best plan ≤ ~25 % net margin**: over the grid price {95,100,105,110} × cover {7,14,21}, every seat: max over plans of median(12-week profit / 12-week revenue) ≤ 0.25.
5. **Profit-maximising price strictly inside 95–110 %**: cover 14, every seat: the price with the highest median 12-week profit is 100 or 105.
6. **No NPC profile wins > 40 %** (GDD §12.5 B-1): default plan, all seeds, all seats: "win" = highest 12-week sum of weekly profit among the four companies; each NPC profile's win rate ≤ 40 %.
Also print per seat: median 12-week profit, revenue, gross margin, payroll+rent+logistics, packs sold, share, demand-served, and arc elasticity 95→110 (must stay negative — G1 must not break).

`test/g2-balance.test.ts`: the six checks as assertions on seeds 1–20, `it.skip` with title `'G2 balance (enable when T57 passes)'` while it fails; un-skip it once the final 50-seed run passes. Plus a fast unit test of the static capacity check (1).

## Part B — tune content until G2 passes
Levers, in this order of preference (smallest believable change first; keep SKU reference prices — they come from the GDD — and keep the content schema):
- costs: role wages and daily capacities, starting workforce, region rent, `logisticsPerPackVnd` (set it explicitly now), supplier unit costs (wholesale margin);
- capacity: `startingWarehouseCapacityUnits`, outlet `shelfCapacityPacks` and `creditLimitVnd`, `receivableDays`;
- demand: cohort `count`/`weeklyDemandUnits`/`weeklyEnvelopeVnd` (region `households` must stay equal to the cohort sum — the schema checks it), `priceSensitivityBps`;
- market block: `noBuyWeightBps`, `supplierBetaBps`, local supply `priceBps`/`dailyPacksPerSku` (PLAN-MARKET §5.3: local supply ≈ a third of category sales at reference prices).
Every changed number gets a row (or an updated row) in `docs/seed-rationale.md`: old → new, why, "assumption" unless a source exists. Add a "T57 before/after" section with the Part A summary before and after, plus `npm run plan -w packages/test-harness -- --region industrial --category C07 --price 100 --cover 14 --seeds 50` before and after.

## Acceptance (run these, paste the summary lines)
- `npm run experiment -w packages/test-harness -- g2-balance` (50 seeds, final) — all six PASS
- `npm run experiment -w packages/test-harness -- price-response --seeds 8` — `v2-base` still falls at every step, elasticity in [−3.5, −0.7]
- `npm test -w packages/content`, `npm test -w packages/test-harness`, `npm test -w server`, `npm test -w packages/sim-core`
- `npm run sweep -w packages/test-harness` — 0 violations

If G2 cannot pass with content alone, stop at the best version, say which checks fail and by how much, and what engine lever would fix it. Do not commit. Final report in the AGENTS.md shape.
