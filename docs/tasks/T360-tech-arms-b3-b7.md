# T360 — beta-tech-value arms for B-3 (reroll/focus/star gate) and B-7 (scoring weights, tech accounting)

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/beta-gates.md` rows B-2, B-3, B-7, S19, GDD (`grep -n "B-3\|B-7" docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`), `packages/test-harness/src/experiments/beta-tech-value.ts`, `packages/test-harness/src/tech-player.ts`, `docs/content-beta/tech-value-smoke.md`, `docs/content-beta/tech-catalog.md`, the v2 scorer in sim-core (`grep -rn "scoringV2" packages/sim-core/src | head`). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/test-harness/src/experiments/beta-tech-value.ts`, `packages/test-harness/src/tech-player.ts`, `packages/test-harness/test/beta-tech-value*.test.ts`, `packages/test-harness/test/tech-player.test.ts`, `docs/content-beta/tech-arms.md` (new). No engine, contracts or content change (perturb experiment content copies only).

## Gates
- **B-3:** reroll/focus/star gates control early 3★, and a maximal-reroll policy wins < 60 % against one reroll per week. Arms: reroll none / one per week / max affordable; star gate on/off (release week 10); focus 25 % vs 15 %. Report median/p90 week of first 3★ and spend.
- **B-7:** compare scoring weights 45/30/15/10 vs 60/15/15/10 (and the current v2 50/20/15/15), and tech-as-asset vs tech-as-expense accounting, **without reversing B-2** (tech vs no-tech win share must keep its sign). Scoring arms re-score the same finished matches; they need no extra simulation.

## Do
1. Add `--arms` to `beta-tech-value` (default unchanged). Reroll/focus/gate arms are policy or content-copy perturbations on the same seeds, paired with `tech`.
2. Scoring/accounting arms: recompute scores from the stored match states/rows with alternative weights or accounting; prove the default arm reproduces today's v2 score exactly.
3. **Write each finished match's rows to disk as soon as it ends** plus `--summarize <dir>...` to merge shards (a 12 h Kaggle cut must not lose data).
4. Summary lines with PASS/FAIL/UNMEASURED for B-3 and B-7, Wilson CIs as the file already does.
5. Tests: each arm changes only what it claims; re-scoring reproduces v2 by default; partial-write + merge round-trip.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`: the user's PC must stay free. Only focused tests and `npm run typecheck`. Put the Kaggle commands (4 shards, < 8 h each; one 52-week Beta match ≈ 2–3 core-minutes) in `tech-arms.md`.
