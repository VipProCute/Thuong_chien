# T55 — runner: shelf price on lots, market memory across weeks, local supply, demand-served rate

Owner paths (touch nothing else): `packages/sim-core/src/round.ts`, `packages/sim-core/src/market/types.ts` (delete the stale `// shortcut: carry resets every week` comment only), `packages/sim-core/test/round.test.ts` and new `packages/sim-core/test/local-supply.test.ts`, `packages/test-harness/src/invariants.ts`, `packages/test-harness/src/match.ts` (two `MatchResult` fields, see step 6), `packages/test-harness/test/conformance.test.ts` (golden hashes only), `packages/sim-core/src/market/README.md` (stale weekly-memory text only).
Do not touch `market/sellOut.ts`, `reorder.ts`, `allocation.ts`, `models/**` (the model is unchanged in this task), contracts, content, server, web.

Read first: `AGENTS.md` (Ponytail **full**), `docs/ENGINE-INTEGRATION.md` "Who owns what", `docs/PLAN-MARKET.md` §1 (causes) and §3.1, `packages/contracts/src/{state,content,report}.ts` (0.4.0 fields: `InventoryLot.shelfPriceVnd?`, `MatchState.marketCarry?`, `Content.market?.localSupply`, `ClusterSkuReport.demandServedBps?`), `packages/sim-core/src/round.ts`, `market/sellOut.ts`, `packages/test-harness/src/invariants.ts`.

## Do exactly this (in `round.ts` unless said)
1. **Shelf price kept on lots.** When goods move to a shelf, the new shelf lot gets `shelfPriceVnd: order.shelfPriceVnd`. When building shelves, a lot's price is `lot.shelfPriceVnd ?? sku.shelfPriceVnd`. Remove the side map `lotShelfPrices` and its `// shortcut` comment if it becomes unused.
2. **Market memory across weeks.** Start the week with `carry = state.marketCarry ?? {}` instead of `{}`, and store the final carry in `state.marketCarry`. The model owns which keys live (logit-v1 drops stale wallet keys itself); add a test that the key count stays bounded over 12 weeks (e.g. ≤ 4 × cohorts × SKUs).
3. **Local supply as shelves of seller `local`.** For each row of `content.market?.localSupply ?? []`, every day, for each SKU of that category: one shelf `{ outletId: 'local_<clusterId>', skuId, supplierCompanyId: 'local', qty: dailyPacksPerSku, shelfPriceVnd: mulDivFloor(sku.shelfPriceVnd, priceBps, 10000) }`. Pass the model a content copy whose `outlets` also contains one pseudo-outlet per such cluster (`id 'local_<clusterId>'`, that cluster, position {0,0}, shelf capacity = huge, credit 0, the category's storage or 'ambient', receivableDays 7) — built once per week. Local stock does not carry over (fresh each day). Local sales: no lots consumed, no ledger, **not** added to `recentSales`; not passed to `outletReorderDay` (filter local shelves out of `shelves()` there). Throw if a company id equals `'local'` (guard in one line).
4. **Share denominator includes local supply** (contracts.md already says so): a company's share = its sell-out value / (sell-out value of companies in its region × category + local sell-out value in that region's clusters for that category). Keep `null` only when the denominator is 0.
5. **Demand-served rate** in every player `clusterSku` row: `demandServedBps = floor(10000 × soldPacks / (soldPacks + lostPacks))` for that cluster × SKU over the week, where `soldPacks` counts sales by **any** seller incl. local and `lostPacks` is the sum of `unmet` with `branch: 'LOST'`; `null` when both are 0. (Deferred demand is not counted: it comes back the next day.)
6. **Invariants** (`invariants.ts`): first fix a T54 gap — the per-company reprojection calls the default `resolveWeek` with `matchConfig(seed, content)`, so a match run with `model`/`models` is checked against the wrong model. Store the match's `model` and `models` on `MatchResult` (you may add those two fields in `match.ts`, nothing else there) and resolve with `makeResolveWeek(result.models ?? marketModels)` and `matchConfig(seed, content, result.model)`. Then make every existing check still hold with local supply (local sales create no stock movement or money). Add: a shelf lot's `shelfPriceVnd`, once set, never changes; `marketCarry` values are safe integers.
7. Tests:
   - `round.test.ts`: a lot delivered at a non-reference shelf price keeps that price into the next week (sales value of the next week uses it); carry from week 1 is present at the start of week 2 (e.g. a deferred key from day 7 is consumed on day 8).
   - `local-supply.test.ts` (use `fixtureContentMini` or `an-phu-m1` with `market.localSupply` added in the test): with no local supply rows the result equals the current behaviour except the two memory fixes; with local supply, local sells, ledger and lots are unchanged by local sales, share denominator includes local value (one company alone now has share < 10000), `demandServedBps` is set and in range; a company id `'local'` throws.
   - Golden hashes in `test-harness/test/conformance.test.ts`: they **will** change (lots carry a price, state carries `marketCarry`). Regenerate them and say so in the report — this is the expected, recorded hash change.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/sim-core`
- `npm test -w packages/test-harness`
- `npm run typecheck -w packages/sim-core`
- `npm run typecheck -w packages/test-harness`
- `npm test -w server`
- `npm run sweep -w packages/test-harness` (1000 seeds, ~8–10 min): paste its last lines; must report 0 violations.
- `npm run experiment -w packages/test-harness -- price-response --seeds 4`: paste the summary (with no local supply in content, only the memory fixes change results).

Do not commit. Final report in the AGENTS.md shape.
