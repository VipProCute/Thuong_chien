T03a Seeded RNG: mulberry32 + FNV-1a stream seeds
Scope: packages/sim-core/src/rng/index.ts, packages/sim-core/test/rng.test.ts
What: createRng(seed) with unbiased nextInt (rejection sampling) and seedFor(matchSeed, stream, week) so market, NPC and tie-breaks draw from isolated streams.
Tests: npx vitest run packages/sim-core/test/rng.test.ts -> 3 passed (coordinator run)
Limits: none
Worker: gpt-6-luna - Reviewer: coordinator
