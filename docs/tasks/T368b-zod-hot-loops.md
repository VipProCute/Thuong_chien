# T368b — zod re-parsing inside the round and NPC policies is ~half of a Beta match's CPU

Read `AGENTS.md` ("Runtime validation with zod at every trust boundary"), `packages/sim-core/src/channels/sites.ts`, `channels/online.ts`, `channels/retail.ts`, `packages/sim-core/src/validate.ts` (`validateCommands`, `applyChannelCommand`), `packages/sim-core/src/npc/channel-risk-policy.ts` (`offer`), `packages/sim-core/src/npc/utility-v3-compose.ts` (`validate`), `packages/sim-core/src/round.ts` around lines 860–910. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/sim-core/src/**`, `packages/sim-core/test/**`.

## Evidence (Colab, main ab6ee64, one 52-week Beta match, utility-v3, `node --cpu-prof`, 1,648 s of samples)
Self time: zod `inst._zod.run` 25.5 %, `runChecks` 10.6 %, `_zod.parse` 3.3+1.8+1.6 %, `handleCatchall` 2.8 %, `checks` 2.3+0.9+0.9 %, `mergeDefs` 1.7 %, id RegExp 1.3 %, GC 7.3 %.
Inclusive: `decideChannelRiskCommands` → `offer` (channel-risk-policy.ts:59) **31 %**, through `validateCommands` → `applyChannelCommand` (validate.ts:181) 23 % → `resolveSiteOpenings` (sites.ts:54) 19 %, `activateSites` 10 %; round.ts:869 block 27 %: `activateOnlineChannels` 10 %, `plannedReturnDay` (online.ts:287) 9.8 %, `collectOnlineSettlement` 9.5 %, `createOnlineDispatchDay` 5.5 %, `content` (online.ts:31) 3 %.
Profile file (data only): `I:/AnhTu/Side_Project/_tc_colab_out/tc-postv3/results/prof/CPU.20261208.073520.2005.0.001.cpuprofile`.

## Do
1. Validate once at the trust boundary (API input, content load, `validateCommands` entry for a submitted command), not again inside internal helpers called per day/per candidate. Typical fixes: parse content once per round and pass the parsed value; drop `Schema.parse` of state objects the engine itself just built; parse a channel-state slice once per round, not per site/order/day; hoist regexes. Keep every check that guards real input.
2. In NPC `offer`: avoid full `validateCommands` per candidate when a cheaper pre-check decides the same thing, or memoise per decision as T368 did; the result must be identical.
3. **Decisions, RNG draws, state bytes and hashes must not change.** Prove: `npx vitest run packages/sim-core/test/beta-perf.test.ts`, the T368 digest test `packages/sim-core/test/npc-v3-perf.test.ts`, the channel/online/site tests, and any test asserting validation errors still passes (invalid input must still be rejected with the same message).
4. One regression test counting schema parses per simulated week (or per `offer` call), not wall clock.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`, profiling runs or the slow harness conformance suite here. Only focused `npx vitest run <file>` (one worker) and `npm run typecheck -w @tc/sim-core`. The coordinator re-profiles and runs the 52-week goldens on Colab.
