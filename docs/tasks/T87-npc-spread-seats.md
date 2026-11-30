# T87 — utility-v1 NPCs spread over seats (no crowding)

Owner paths (touch nothing else): `packages/sim-core/src/run-round.ts` (`setupPicks` only), `packages/sim-core/src/npc/index.ts`, `packages/sim-core/src/npc/utility-v1.ts` (`pickSetup` only), new test file `packages/sim-core/test/npc/spread-seats.test.ts`.
Do NOT touch `setup.ts`, `rules-v1.ts`, contracts, content, server, web, golden hash arrays. Another worker is editing `setup.ts` and content right now. No dependencies. Ponytail **full** (`AGENTS.md`).

## Why (user decision 2026-11-30)
A "seat" = (regionId, categoryId). NPCs pick seats independently, so today the three `utility-v1` NPCs often crowd one seat (residential C07) and the player's seat may have no rival. The user chose: **NPCs prefer seats with fewer companies**, so a seat with a human gets a rival when possible.

## Do exactly this
1. `setupPicks` (`run-round.ts`): build the picks in a fixed order — all `PLAYER` companies first (their given pick), then NPCs in `state.companies` order. Keep a count of companies per seat key `${regionId}|${categoryId}` from picks made so far, and pass it to `pickNpcSetup` as a new optional last argument `taken?: ReadonlyMap<string, number>`. Return the picks in `state.companies` order, as today (callers rely on the order). RNG streams stay exactly as they are (`npc-setup:${company.id}`, round 0).
2. `npc/index.ts`: thread the optional `taken` argument through `pickNpcSetup` to `modelFor(model).pickSetup(...)`. `rules-v1` ignores it (it keeps its fixed picks, so harness defaults and every rules-v1 golden hash stay identical).
3. `utility-v1.ts` `pickSetup`: accept `taken?` and divide the outlet/share term by `(1 + observedShare + crowd)` where `crowd = taken?.get(key) ?? 0` — i.e. reuse the existing `/ (1 + observedShare)` denominator; nothing else changes. If one extra term is not enough to stop all three NPCs taking the same seat on An Phú, also subtract `crowd * params.shareWeight` — but take the smallest change that passes the tests below. No new `NPC_PARAMS` fields.

## Tests (new file `packages/sim-core/test/npc/spread-seats.test.ts`)
- On An Phú (`loadContent('an-phu-m1')`, `createInitialState` + `setupPicks` with `npcModel: 'utility-v1'` — copy how existing tests in `packages/sim-core/test/npc/` build state/config), for seeds 1–20 and each player seat in {industrial C07, residential C07, residential C01}: no seat holds more than 2 companies, and the player's seat has ≥ 1 NPC rival on at least 15 of 20 seeds. Print failures as `ERROR spread-seats seed=<n>`.
- Same seed ⇒ same picks (determinism).
- `npcModel: 'rules-v1'` picks are unchanged vs calling `pickNpcSetup` without `taken` (guards harness goldens).

## Acceptance (run, paste summary lines)
- `npm test -w packages/sim-core` (timing test `perf` may fail under CPU load: re-run `npx vitest run test/perf.test.ts` inside `packages/sim-core` alone before reporting it)
- `npm test -w packages/test-harness` — rules-v1 conformance hashes must not change. If a utility-v1 test with fixed expectations fails, list it, do not edit it.
- `npm test -w server` — list any failure, do not fix server files.
- `npm run experiment -w packages/test-harness -- npc-strength --seeds 20` — paste the summary (win rates) in the report; it is information, not a gate.
- `npm run typecheck -w packages/sim-core`

Do not commit. Final report in the AGENTS.md shape; note that NPCs now see the human's setup pick at SETUP (seat only), which we accept for spreading.
