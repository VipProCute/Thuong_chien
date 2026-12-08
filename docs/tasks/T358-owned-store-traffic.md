# T358 — why an owned store sells so little (M10 chain viability), diagnosis + content candidate

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/ENGINE-INTEGRATION.md`, `docs/content-beta/channels-smoke.md` (all of it, especially the T347 section), `docs/content-beta/decisions.md` (T347 record), GDD M10/B-10 (`grep -n "M10\|B-10" docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md docs/beta-gates.md`), `packages/sim-core/src/round.ts` (owned shelves → `dayShelves` → `model.sellOutDay`), `packages/sim-core/src/market/**` (how households choose among outlets, incl. owned `owned_<site>` shelves), `packages/content/src/beta-channels.ts`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/content/src/beta-channels.ts`, `packages/content/test/**`, `docs/content-beta/channels-smoke.md` (append a T358 section), `docs/content-beta/decisions.md` (append a T358 record). Engine (`sim-core`) only if the diagnosis proves a bug; then stop and report it under Requests instead of fixing it.

## Facts already measured (seed 1, industrial seats, p100-c14 `channelPlayer`)
- Before T347, C11 chain: owned store sold **336 packs/week** (48/day) at 21,600 VND, gross 2.42M/week, site cost 6M/week → −3.6M/week before capex. Shelf was nearly full (1,434/1,500), so stock was not the limit. Cluster demand 7,800 packs/week across all sellers.
- After T347 (shelf 6,000, service 1,500/day, capex 20M, rent +200k): partial Colab run, seed 1: C15 chain **−274.8M** (GT-only +952.8M), C10 chain **−283.8M**. Chain still loses.
- The chain arm sets GT delivery to zero after the store opens, so the company swaps a whole GT network for one store.

## Do
1. **Diagnose from code, with numbers:** how does `sellOutDay` route a cohort's demand to an owned store versus the cluster's GT outlets (outlet count, attraction, distance, price, availability, `allocateSharedCapacity`)? What share of the cluster's 7,800 packs/week can one store reach at most, in the current model? Write the formula and the C11/C15 numbers.
2. Decide which is true and say it plainly: (a) one store can never replace a GT network by design, so the M10 "chain build" must mean several stores or GT + store, and the `channelPlayer` chain arm is the wrong test; or (b) content values make the store unattractive (e.g. attraction/visibility/capacity terms) and a content change can fix it; or (c) an engine bug.
3. If (b): one content-only candidate in `beta-channels.ts`, every changed value in a decisions.md table (old → new, why, "game assumption, to measure"). Target for the coordinator's Kaggle check: on suitable seats a chain/hybrid build reaches payback within the 52 weeks on most seeds and does **not** beat GT-only on every seed (B-10: never dominates).
   If (a): write the harness change needed (which arm, how many sites, GT kept or not) as a precise Request; do not change harness files.
4. Content tests: changed values validate, docs table matches the file.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`: the user's PC must stay free. Only `npm test -w @tc/content`, focused `npx vitest run <file>` in sim-core/test-harness, `npm run typecheck`. The coordinator measures on Kaggle.
