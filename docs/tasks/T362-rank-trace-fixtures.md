# T362 — T356 rank traces break H04/H05 (fixtures without scoring v2)

Read `AGENTS.md`, `packages/test-harness/src/experiments/beta-common.ts` (~line 230 and 348), `packages/test-harness/src/experiments/beta-npc-strength.ts` (B-6 summary), `packages/test-harness/test/beta-h04.test.ts`, `beta-h05.test.ts`, `beta-npc-strength.test.ts`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: those three source/test areas only (`beta-common.ts`, `beta-npc-strength.ts`, `test/beta-h04.test.ts`, `test/beta-h05.test.ts`, `test/beta-npc-strength.test.ts`).

## Bug
Since T356, `runBetaWork` sets `rankTrace: experiment.name === 'beta-npc-strength'`, and `runBetaJob` throws `Weekly v2 scoring inputs unavailable` when content has no `scoringV2`/`scoringTargets`. H04/H05 fixtures use content without scoring v2, so 12 tests fail on main (`npm test -w @tc/test-harness -- test/beta-h04.test.ts test/beta-h05.test.ts`: 12 failed / 8 passed, measured on Modal at e131fbe).

## Do
Smallest correct fix: rank traces only when the content has scoring v2 inputs (the B-6 summary already reports "unavailable weekly rank traces" when no row has one). Keep real Beta runs unchanged (they have scoring v2). If H04/H05 byte checks then still differ because T356 added a column, restore their historical bytes the way H04/H05 already handle optional columns, or update the expected fixture only if the column is truly new output; say which.
Add one test: beta-npc-strength on content without scoring v2 runs and prints the B-6 "unavailable" line.

## Run
Only `npm test -w @tc/test-harness -- test/beta-h04.test.ts test/beta-h05.test.ts test/beta-npc-strength.test.ts` and `npm run typecheck -w @tc/test-harness`. Do **not** run `npm run experiment|sweep|plan|tune-npc` (user's PC must stay free).
