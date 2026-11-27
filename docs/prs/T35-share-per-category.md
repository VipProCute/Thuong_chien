T35 Market share per category x region
Scope: packages/sim-core/src/round.ts (share only), packages/sim-core/test/round.test.ts, packages/test-harness/src/invariants.ts, packages/test-harness/test/invariants.test.ts
What: kpi.marketShareBps and public signals = own shelf value sold / shelf value sold by all sellers of the same category in the same region (0 if nobody sold, null without region/category); before, water sellers in one region diluted noodle sellers in another. Coordinator moved the harness invariant from "<= 10000 per category" to "<= 10000 per category x region" and made its corruption case set one region. Per-SKU SET_PRICE stays gated (validate.ts), prices come only from the index.
Tests: npx vitest run packages/sim-core/test/round.test.ts green (sim-core 2 red tests belong to the in-flight T47 NPC work); npm test -w packages/test-harness -> 30 passed; server 17 passed (worker); harness typecheck clean
Limits: region/category come from the company, not from where each sale happened
Worker: claude-sonnet - Reviewer: coordinator
