T53 Contracts 0.4.0: market model seam fields
Scope: packages/contracts, docs/contracts.md, packages/content/src/public.ts, apps/web/src/screens/types.ts (hide `market` like cohorts), scripts/agents/accept-task.sh (merge into the current session branch), docs/tasks/T52-experiment-runner.md (brief only)
What: MatchConfig.marketModel (missing = logit-v1 forever, so old saves replay), shelf lot shelfPriceVnd, MatchState.marketCarry (engine-only), content `market` {categories[noBuyWeightBps, supplierBetaBps], localSupply[cluster × category price + packs/SKU/day]} hidden from public content, report clusterSku.demandServedBps. All optional: no state hash or behaviour change.
Tests: contracts 143 passed; sim-core 370, content 9, server 23, web 47 passed; typecheck clean in all four.
Limits: deviation from PLAN-MARKET wording: noBuy/supplier β live in hidden content.market, not on public categories (they reveal demand); optional instead of defaults so a future default model never reinterprets old saves.
Worker: Claude Opus (coordinator) · Reviewer: coordinator
