# T81 — one round orchestration for server and harness (review #13, #20)

Owner paths (touch nothing else):
- `packages/sim-core/src/run-round.ts` (new), `packages/sim-core/src/index.ts` (exports), `packages/sim-core/test/run-round.test.ts` (new);
- `server/src/app.ts` (match start + `finish()` call sites and the `ServerEngine` type), `server/test/**`;
- `packages/test-harness/src/match.ts` (use the shared functions), `packages/test-harness/test/**` (only if a test must change; say why).

Do not touch `round.ts`, `market/**`, `npc/**`, `events/**`, contracts, content or web. Other workers are editing `npc/utility-v1.ts` (T80), `sim-core/src/events/**` (T59) and `packages/content` (T78) right now. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**);
- `docs/reviews/architecture-qa-m1.md` findings **#13** and **#20**;
- `server/src/app.ts`: start route ~line 160 gives every company the player's region/category; `finish()` validates, lets NPCs decide and resolves;
- `packages/test-harness/src/match.ts` (`runMatch`: setup with `pickNpcSetup`, weekly loop);
- `packages/sim-core/src/{npc/index.ts,setup.ts,validate.ts}`.

## Do exactly this
1. In `sim-core/src/run-round.ts`:
   - `setupPicks(state, config, content, playerPick)` returns the picks for `startMatch`: the player gets `playerPick`, and each NPC gets `pickNpcSetup(state, id, content, createRng(seedFor(config.seed, 'npc-setup:' + id, 0)), config.npcModel)`. Use exactly the harness's seed stream.
   - `roundCommands(state, config, content, playerCommands)` returns the accepted commands for all companies, in today's harness order: player first, then NPCs in company order. Each NPC uses `createRng(seedFor(config.seed, 'npc:' + id, state.round))` and `config.npcModel`. Validate on the PREPARE state.
2. **Harness.** `runMatch` uses both functions. Every golden state hash stays **bit-identical**; prove it with the existing conformance and golden tests.
3. **Server.**
   - The start route uses `setupPicks`, so NPCs now choose their own seat as in the harness and GDD §4.5. The player's pick is unchanged.
   - `finish()` uses `roundCommands` for the normal path; the E12 fallback keeps the player's commands empty.
   - Remove the optional `decideNpcCommands?` / `createRng?` / `seedFor?` hooks from `ServerEngine`, which silently disabled NPCs when absent. The real engine object gets the new functions. Update server test fakes to pass them, or pass a no-NPC fake explicitly where a test needs that.
4. Persisted `commands_json` (T73) stores what `roundCommands` returned.

## Tests
- sim-core:
  - `roundCommands` is deterministic;
  - with a fixed state, the NPC commands equal what `decideNpcCommands` returns with the same seed stream.
- **Server ↔ harness parity**, a new server test: for seed N, a server match started with region/category X and a harness `runMatch` with the same seed, same player pick and the same per-week player commands give the **same `state_hash` every week** for 3 weeks. Use the harness `matchConfig` to build an identical config. This is the test #13 asks for.
- Server: after start, the NPCs' `regionId`/`categoryId` equal `pickNpcSetup`'s choice; the owner response still never shows NPC internals.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/sim-core`
- `npm test -w server`
- `npm test -w packages/test-harness` — golden hashes may fail only because of T78's concurrent content change; compare against `git stash`-free evidence: run `npx vitest run packages/test-harness/test/conformance.test.ts` and report whether failures existed before your edit (run it once first).
- `npm run typecheck -w server`

Do not commit. Final report in the AGENTS.md shape.
