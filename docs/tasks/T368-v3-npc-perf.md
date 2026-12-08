# T368 — utility-v3 NPCs make a 52-week Beta match ~4× slower: find and fix the hot paths

Read `AGENTS.md`, `packages/sim-core/src/npc/utility-v3.ts`, `utility-v3-setup.ts`, `utility-v3-compose.ts`, `tech-policy.ts`, `channel-risk-policy.ts`, `sector-policy.ts`, `news.ts`, and how the round calls NPC policies (`grep -n "npcCommands\|chooseNpc\|utility-v3" packages/sim-core/src/*.ts | head`). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/sim-core/src/npc/**`, `packages/sim-core/test/**` (new regression test only).

## Problem
Measured on Modal today: harness `tech-golden` (one 52-week 8-company Beta match with the tech player) takes **560–660 s per seed with utility-v3 NPCs**; the same with utility-v2 took ~2–3 min. Seat par (utility-v3) needs ~10 h per seed on 4 cores. Every balance run (par, NPC strength, tuner) is bound by this.

## Do
1. Find what in the v3 decision path grows with weeks, SKUs, history or candidates (e.g. re-scanning full `companyHistory`/ledger/report history every week, re-running `estimateDemand` or a news belief per SKU per candidate, re-validating commands, deep clones of state per candidate, sorting large arrays per candidate). Show the complexity of each hot path from the code; if reading is not enough, one profile allowed: a single match, **TC_THREADS=1, at most 6 weeks, at most 3 minutes**, `node --cpu-prof`.
2. Fix the real hot paths with the smallest change (memoise per week, index once, avoid clones). **Decisions, RNG draws, state bytes and hashes must not change** — prove with `npx vitest run packages/sim-core/test/beta-perf.test.ts` and the v3 NPC tests in sim-core, plus `npx vitest run --root packages/test-harness test/beta-npc-strength.test.ts`. If a fix would change hashes, stop and report it instead.
3. One regression test that bounds the work per week (operation count, not wall clock).

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc` or the slow harness conformance suite here: the user's PC must stay free. The coordinator measures the speed-up and the 52-week goldens on the cloud.
