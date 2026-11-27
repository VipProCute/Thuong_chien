T75 Content may set the logistics rate per pack
Scope: packages/contracts/src/content.ts, test/schemas.test.ts, docs/contracts.md, packages/sim-core/src/round.ts, test/round.test.ts, docs/tasks/T57-rebalance-g2.md (brief)
What: optional public content.logisticsPerPackVnd (0..1,000,000); round.ts uses it, missing = 300 as before, so no hash change. Lever for the T57 rebalance.
Tests: contracts 145; sim-core 420 (content rate 500 -> 60 packs x 500 posted); typecheck clean in contracts, sim-core, server, web (coordinator run).
Limits: none.
Worker: Claude Opus (coordinator) · Reviewer: coordinator
