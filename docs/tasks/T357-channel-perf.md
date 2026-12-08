# T357 — owned-store / online hot paths (beta-channels ≥10× slower after T347)

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/content-beta/channels-smoke.md` (T341 timing vs the T347 section), `packages/sim-core/src/round.ts` (owned shelf ~lines 1140–1200, online `admit` ~1230–1260), `packages/sim-core/src/channels/**`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/sim-core/src/round.ts` (owned/online blocks only), `packages/sim-core/src/channels/**`, `packages/sim-core/test/**` (new perf/regression test only).

## Problem
`beta-channels --seeds 1` (12 runs × 52 weeks) took 39 min on 4 workers before T347. After T347 (owned shelf 1,500→6,000 packs, service 300→1,500/day, online channels actually open) a Colab 8-core run finished 3 of 12 jobs in 3 h. A Beta week should cost ~2.4 s. Find what grows with match length or stock and make it linear.

Suspects to confirm or reject by reading the code (do not guess, show the complexity):
- `consumedDemandOriginIds: state.channelsState!.companies.flatMap(row => row.onlineOrders.map(...))` is rebuilt on **every** online admit and then probably searched linearly: O(orders²) over a match.
- `newCustomer: !channels.onlineOrders.some(...)` per admit; `onlineOrders` never pruned.
- `channels.ownedShelfLots` / `state.inventoryLots` filtered per SKU per site per day; owned moves create a new lot every day and lots may never merge or be dropped at qty 0.
- `dispatchOnlineOrder` / `transferOwnedStock` copying whole arrays per call.

## Do
1. Fix the real hot paths with the smallest change (a Set built once per day, an index Map, dropping qty-0 lots if the state rules allow it). **State bytes and hashes must not change**: no new persisted fields, no reordering of persisted arrays. If a fix would change hashes, stop and report it instead.
2. One regression test that would catch the quadratic path coming back (e.g. a counter or an operation-count bound on N admits), not a wall-clock test.
3. Prove identical results: `npm test -w @tc/sim-core` and `npm test -w @tc/test-harness -- test/conformance.test.ts test/beta-channels.test.ts` (golden hashes unchanged).

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc` here: the user's PC must stay free. One profiling run is allowed if reading the code is not enough: a single match, **TC_THREADS=1**, at most 8 weeks, at most 3 minutes, via `node --cpu-prof`. Say in the report what it showed. The coordinator measures the real speed-up on Kaggle.

Report: per hot path, before/after complexity and the test that guards it.
