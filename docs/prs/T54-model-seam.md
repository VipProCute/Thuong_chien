T54 MarketModel seam, registry and conformance suite
Scope: packages/sim-core/src/market/{types.ts,index.ts,models/**}, src/round.ts (model lookup only), src/index.ts, test/market/models.test.ts; packages/test-harness/src/match.ts (model/models options), test/conformance.test.ts; docs/ENGINE-INTEGRATION.md (status rows); docs/tasks/T54-model-seam.md
What: today's market is model `logit-v1` in a registry; `makeResolveWeek(models)` picks `config.marketModel ?? 'logit-v1'`, unknown id throws. Conformance suite runs per registered model: determinism, no mutation, order independence, stock/value/budget bounds, reorder rules, priceMonotone claim, 3 full matches through checkInvariants. Golden hashes seeds 1–3.
Tests: sim-core 377 passed; test-harness 129 passed | 21 skipped; server 31 passed; typecheck clean (sim-core, harness, server, web). Worker: state hashes seeds 1–20 identical before/after.
Limits: budget rule is a weak one-day aggregate bound; checkInvariants' NPC reprojection still uses the default resolver (fixed in T55).
Worker: gpt-6.1-sol · Reviewer: Claude Opus
