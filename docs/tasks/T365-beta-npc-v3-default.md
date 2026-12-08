# T365 — Beta defaults to utility-v3 NPCs (server new matches + harness BETA_PRESET)

Read `AGENTS.md`, `docs/content-beta/decisions.md` line ~73 (R13: "Beta NPCs get a new versioned model utility-v3"), `server/src/app.ts` (`DEFAULT_NPC_MODEL`), wherever the server builds a new match config (`grep -rn "npcModel" server/src | head -30`), `packages/test-harness/src/match.ts` (`BETA_PRESET`), every harness caller of `BETA_PRESET.npc` (`grep -rn "BETA_PRESET.npc\|npcModel ??" packages/test-harness/src`). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `server/src/**` (default NPC model only), `server/test/**`, `packages/test-harness/src/match.ts`, harness tests that pin the default, `docs/content-beta/decisions.md` (append T365 line).

## Coordinator ruling (CTO, 2026-12-08)
The release Beta (52-week, `an-phu-beta` content) uses **utility-v3** NPCs. Seat par, beta-channels and every NPC-strength measurement already use v3; the server default and `BETA_PRESET.npc` are still `utility-v2`, so the shipped game and `beta-tech-value`/`beta-balance` measure a different opponent.

## Do
1. New **Beta** server matches store `npcModel: 'utility-v3'`. M1 (`an-phu-m1`, 12-week) matches keep `utility-v2` if the server still creates them. Saved matches keep whatever `npcModel` they stored (replay unchanged). Tests: new Beta match config has v3; an old saved v2 match replays as v2; M1 default unchanged.
2. `BETA_PRESET.npc = 'utility-v3'`. Experiments that accept `--npc-model` keep it as an override. List every harness test/golden whose expected value depends on the preset's NPC model; update fixtures only where the test asserts the default itself. **Beta golden hashes will change** (tech-golden in `test/conformance.test.ts`, `sim-core/test/beta-perf.test.ts` if it uses the preset): do not hand-edit them; list them in the report and the coordinator regenerates them on the cloud.
3. One line in decisions.md.

## Run
Only `npm test -w @tc/server -- --no-file-parallelism <changed test files>`, focused `npx vitest run <file>` in test-harness (not conformance/perf: they are slow and the goldens are expected to change), `npm run typecheck`. Do **not** run `npm run experiment|sweep|plan|tune-npc` (the user's PC must stay free).
