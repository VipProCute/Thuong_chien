# T402 — B-5 jitter controls: share-fold noise floor

Read `AGENTS.md`, `packages/test-harness/src/experiments/beta-sensitivity.ts` and `test/beta-sensitivity.test.ts`, and how T400 did the same for B-4: `beta-ablation.ts` (`controlArms`, `--controls`, noise `n`, `aboveNoiseRule`) and `beta-common.ts` (`rngSalt` plumbing). `MatchConfig.rngSalt` already exists (contracts 0.12.17). Ponytail full. Model: gpt-6.1-sol. Branch `task/T402-b5-jitter` (this worktree).
Owned: `packages/test-harness/src/experiments/beta-sensitivity.ts`, `packages/test-harness/test/beta-sensitivity.test.ts`. Nothing else.

## Why
B-5 asks "does ±20 % on β, λ, price or demand move a company's market share by more than 2×?". Run `b5-3cfb84f` (8 seeds × 20 seats): every arm fails 26–37 % of its arm×industry rows, in both directions; `price-down` fails 70 %. B-4 (`b4c-4154c08`) showed that salting only the market RNG already moves 52-week scores by q95 8–25 %. So part of every B-5 fold is the same path divergence, not the parameter. We need the fold that a no-change re-draw produces, per industry.

## What
- New arms `jitter-1`, `jitter-2`, `jitter-3`: base content unchanged, `MatchConfig.rngSalt` = `j1`/`j2`/`j3`. **Opt-in** via `--controls`; without it the arm list, rows, table and manifest stay exactly as today.
- `compareShares` must work with or without the control arms present (today it requires every entry of `arms`): require the arms the run declared, not the constant.
- With `--controls`, per industry: noise `n` = nearest-rank q95 of the jitter folds (same fold definition, same skip/moved rules as the treatment arms). Add one column `jitter p95 fold` to the table and, per treatment arm × industry, `within noise` = `p95 fold <= max(2, n)` PASS/FAIL next to the existing `gate <=2x` column (keep that column unchanged). Add one summary line per arm: rows failing the 2× gate, and rows failing `within noise`.
- Manifest records the controls and the salts.

## Acceptance
- `npx vitest run test/beta-sensitivity.test.ts` and `npx tsc -p . --noEmit` (in `packages/test-harness`) green; paste the `Test Files` and `Tests` lines.
- New tests: jitter arms carry the salt into the match config and base content; `compareShares` with and without controls; `n` and `within noise` arithmetic on a fixture (including an industry with no jitter pairs → `n/a`, which falls back to the plain 2× rule).
- Do not run experiments (cloud only).

## Report
AGENTS.md final report shape.
