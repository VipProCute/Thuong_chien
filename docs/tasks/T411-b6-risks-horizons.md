# T411 — B-6 on the full game: `--risks on` and score components at each horizon (R35)

Read first:
- `AGENTS.md`: run only the test files named below; never full suites or experiments on this machine.
- `docs/reviews/r35-b6-diagnosis.md`: verdict, §4 lever 3, and "Recommended next task" points 1 and 3.
- `packages/test-harness/src/experiments/beta-npc-strength.ts`.
- `packages/test-harness/src/experiments/beta-common.ts`: `experimentContent` `:87–91`, the match loop, `rankTrace` `:279–290`, the rows/CSV and the manifest.
- `packages/test-harness/src/experiments/beta-risk.ts`: `riskContent`, and how its match loop sets up risk (`riskSetupFromContent`, candidates, NPC cards).
- `packages/sim-core/src/scoring.ts`: the v2 parts.

Setup:
- Ponytail full; model gpt-6.1-sol.
- Branch `task/T411-b6-risks`, in this worktree.
- Owned: `beta-common.ts`, `beta-npc-strength.ts`, their tests, and `beta-risk.ts` only if you must export a helper from it.
- No engine, content or contract changes.

## Why
- B-6 is judged on the real game (coordinator decision, 2026-12-11), but `experimentContent` drops `risk`/`riskSetup` even with `--events on`.
- GDD §7.5 disruption cards are the designed pressure on leaders, and they have never run in B-6.
- R35 also could not attribute the early reshuffle without score components at each horizon.

## What
1. **`--risks on|off`** (default `off`) on `beta-npc-strength`:
   - Allowed only with `--events on`.
   - Keep the content's own `risk`/`riskSetup` and enable disruption, cyber and hazards exactly as `riskContent` does, with the default scale (no fee or price changes).
   - Set up risk in the match loop the same way `beta-risk.ts` does, so NPCs submit cards under their existing tuning.
   - Do not invent a player security policy: the B-6 player buys no defenses. State that in the manifest limits.
   - With `--risks off`, rows and output must be byte-identical to today; one test proves it on a tiny fixture.
   - The manifest and the summary header say `risks on`/`off`.
2. **Horizon components:**
   - On final rows, add one compact column `componentTrace`: a JSON array holding the v2 raw parts at weeks 4, 13 and 26, in the form `[[profitVsPar, seatShare, capital, resilience], …]`.
   - Compute them with the same canonical scorer on the same FINISHED copy that `rankTrace` already uses. Do not run a second simulation.
   - Leave the summary unchanged, apart from one line printing the mean part values at week 4 vs final for the PLAYER and for NPCs.

## Acceptance
- In `packages/test-harness`, run:
  - `npx vitest run test/beta-npc-strength.test.ts test/beta-common.test.ts`
  - Add any other test file you touch to that command.
  - `npx tsc -p . --noEmit`
- Paste the `Test Files` and `Tests` lines.
- New tests:
  - `--risks on` without `--events on` is rejected.
  - Risk on produces at least one card submission over a short fixture, or explain why that cannot happen in a short fixture.
  - The `componentTrace` shape is correct and matches the scorer at week 26 on a fixture.
  - Risks off is byte-identical.

## Report
Use the AGENTS.md final report shape. Give the exact Actions command, split into **2 shards per seed** by seats (`--seats 4 --seat-from 0` and `--seat-from 4`), because full B-6 seeds hit the 6 h job limit.
