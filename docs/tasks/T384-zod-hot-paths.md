# T384 — zod re-validation is 43 % of Beta match CPU: validate once per week, not per call

Read `AGENTS.md`, `docs/tasks/T368b-zod-hot-loops.md` (the earlier round of this), then the call sites below. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/sim-core/src/**`, `packages/sim-core/test/**`. No contracts/content/harness edits.

## Evidence (GitHub Actions CPU profile, main 99a0ed3, `beta-risk --weeks 26 --seats 8`, 2 matches, 79.8 s)
Zod self time is **43.3 %** of all samples. Attributed to the first engine frame above zod:

| Share | Call site |
|---|---|
| 8.0 % | `techApplicabilityKeys` tech/lifecycle.ts:42 (`BusinessSchema.parse`) |
| 6.7 % | `readEquipment` tech/equipment.ts:32 |
| 2.8 % | `readTechCompany` tech/capacity.ts:16 |
| 2.7 % | `decideChannelRiskCommands` npc/channel-risk-policy.ts:40 |
| 2.6 % | `composeV3` npc/utility-v3-compose.ts:21 |
| 2.5 % | `readInput` risk/defenses.ts:37 |
| 2.0 % | `readInput` tech/shop.ts:32 |
| 1.9 % | `purchaseContext` tech/inventory.ts:24 |
| 1.8 % | `applyDmsAutoExpansion` tech/dms.ts:460 |
| ≤ 1.4 % each | market/allocation.ts:126, pantry.ts:29/52, tech/hrms.ts:461, dms.ts:665, risk/cards.ts:61, choice.ts:61 |

Other self time: `offersFor` choice.ts:204 8 %, `key` choice.ts:23 2.7 %, GC 5.5 %.

## Do
1. These functions re-parse state/content that the engine already validated at its trust boundary (API commands, content load, `resolveWeek` input). Remove the redundant parse on the internal hot path with the smallest change that keeps validation where untrusted data enters: e.g. an internal variant that takes already-typed input, or a per-object `WeakMap` cache of the parse result keyed by the exact input object (state objects are replaced, not mutated, between steps — confirm before relying on it). Keep every exported function's validation for external callers.
2. **Decisions, RNG draws, state bytes and every hash must not change.** Prove with `npx vitest run packages/sim-core/test/beta-perf.test.ts` (pinned hashes) and the sim-core tests for every file you touch; also `npm run typecheck -w @tc/sim-core`.
3. Keep or add one test per changed function that untrusted input is still rejected where it was before.
4. If time remains, `offersFor`/`key` in market/models/choice.ts (string keys built per offer per day).

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`, harness conformance/tech-golden suites, or `node --cpu-prof`: the user's PC must stay free. The coordinator re-profiles on GitHub Actions.
