# T89 — per-seat setup picks and commands, NPC takeover for a disconnected human

Owner paths (touch nothing else): `packages/sim-core/src/run-round.ts`, `packages/sim-core/src/npc/index.ts`, `packages/sim-core/src/npc/rules-v1.ts` and `npc/utility-v1.ts` (only the `profile === 'PLAYER'` guards in `decide`), new test `packages/sim-core/test/per-seat-round.test.ts`.
Do NOT touch `setup.ts`, `round.ts`, `reorder.ts`, content, server, web, golden hashes (another worker is changing setup/content and regenerating goldens). No dependencies. Ponytail **full**. Plan: `docs/PLAN-PVP.md` (T89 row, "Server" bullet on setupPicks/roundCommands); policy for who controls a seat: `server/src/pvp-barrier.ts` (`lockedInputs`).

## Do exactly this
1. `setupPicks(state, config, content, playerPick)`: `playerPick` may now also be a `ReadonlyMap<string, Omit<SetupPick,'companyId'>>` keyed by company id. A PLAYER company with no entry in the map (disconnected / never confirmed) gets an NPC pick (`pickNpcSetup` with its own `npc-setup:${id}` stream and the `taken` counts, profile fallback below). Single-object input keeps today's behaviour exactly (every PLAYER gets it).
2. `roundCommands(state, config, content, playerCommands, npcControlled?)`: `playerCommands` may now also be a `ReadonlyMap<string, Command[]>` keyed by company id; `npcControlled?: ReadonlySet<string>` lists PLAYER companies whose commands come from the NPC model this round. Order stays: PLAYER companies first (in `state.companies` order), then NPCs. Array input keeps today's behaviour exactly. A PLAYER company neither in the map nor in `npcControlled` sends `[]`.
3. NPC takeover profile: a PLAYER seat played by the NPC model uses a deterministic fallback profile `COVERAGE_BUILDER` (one constant with a one-line why) passed to the model — do not mutate `company.profile` in state. Give `decideNpcCommands` an optional `profileOverride` argument threaded to both models; in `rules-v1`/`utility-v1` `decide`, the `profile === 'PLAYER'` early return applies only when there is no override. RNG stream for takeover: `npc:${company.id}` at `state.round`, same as NPCs.
4. The NPC model must still see only public data + that company's own data (existing fairness test style in sim-core: read it and add the takeover case).

## Tests (new file)
- Two PLAYER companies + 2 NPCs on An Phú (build like `packages/sim-core/test/per-company-reports.test.ts` does): map picks give each player its own seat; a missing map entry yields a deterministic NPC pick.
- `roundCommands` with a map keeps each human's commands on its own company (`ValidatedCommand.companyId`), never the other's; a company in `npcControlled` gets the same commands as calling `decideNpcCommands` with the fallback profile and its stream; neither list contains a company twice.
- Legacy: object pick / array commands give results deep-equal to today's for the PvE setup (compare with a call that uses today's code path — e.g. run `runMatch` from `packages/test-harness/src/match.ts` 2 weeks before and after: assert `stateHashes` equal to the values printed by the current code; to get them, run the test once against the unchanged code first and paste them, saying so in a comment).
- Print failures as `ERROR per-seat-round seed=<n> week=<w>`.

## Acceptance (run, paste summary lines)
- `npx vitest run test/per-seat-round.test.ts test/npc` inside `packages/sim-core`
- `npm run typecheck -w packages/sim-core`
- `npm test -w server` (callers use the legacy forms; must stay green)
Do not commit. Final report in the AGENTS.md shape.
