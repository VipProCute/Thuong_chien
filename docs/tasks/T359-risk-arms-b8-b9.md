# T359 — beta-risk arms for B-8 (defense value) and B-9 (insurance vs DR)

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/beta-gates.md` rows B-8, B-9, A05, N04, GDD (`grep -n "B-8\|B-9" docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`), `packages/test-harness/src/experiments/beta-risk.ts` and its test, `docs/content-beta/risk.md`, `docs/content-beta/decisions.md` (T340 record). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/test-harness/src/experiments/beta-risk.ts`, `packages/test-harness/test/beta-risk*.test.ts`, `docs/content-beta/risk-arms.md` (new). No engine, contracts or content change (perturb experiment content copies only, as `riskContent` does).

## Gates
- **B-8:** an appropriate 1★ defense breaks even for a top-two company; cards shift profile wins by ≤ 10 pp without targeting bias. Arms: cards on/off (exists), defense visible/hidden, security price ×0.5 / ×1.5, NPC aggression low/base/high (the T340 `npcCardTuning` knobs).
- **B-9:** an insured no-tech company stays within 5 % score of a DR (disaster-recovery) build; one hazard alone never bankrupts a build. Arms: storms (hazards) on/off, DR 0–3★, insurance on/off.

## Do
1. Add an `--arms` option to `beta-risk` (default = today's behaviour, so existing commands and outputs are unchanged). Each arm is a named content/policy perturbation applied to the same seeds, paired against `base`.
2. Player policy per arm: reuse the existing player/techPlayer code; the DR/defense arms buy exactly the named star at week 1 if affordable (record when it was not).
3. Summary per gate: B-8 = top-two defense break-even (defense cost vs avoided loss, paired), profile-win shift in pp with Wilson CI; B-9 = insured-no-tech vs DR score gap %, max single-hazard loss as % of cash, bankruptcies caused by one hazard. PASS/FAIL/UNMEASURED like the existing A05/N04 lines.
4. **Write each finished match's rows to disk as soon as it ends** (append to `rows.partial.csv` or similar) so a run killed by Kaggle's 12 h limit keeps its data, plus a `--summarize <dir>...` mode that merges partial files from several shards and prints the summary. (A 500-seed run was lost on 2026-12-05 because rows were written only at the end.)
5. Tests: arm application on fixtures (each arm changes only what it claims), partial-write + merge round-trip, summary rules on a fixture, default command unchanged.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`: the user's PC must stay free. Only `npm test -w @tc/test-harness -- test/beta-risk*.test.ts` and `npm run typecheck`. Put the cloud commands (Kaggle, 4 shards, sized to finish in < 8 h: one 52-week 8-seat seed ≈ 6 core-minutes) in `risk-arms.md`.
