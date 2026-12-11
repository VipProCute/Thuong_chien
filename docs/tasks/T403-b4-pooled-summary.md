# T403 — B-4 pooled summary across shards with seed-block intervals (R32 §5.3–5.4)

Read `AGENTS.md`, `docs/reviews/r32-market-noise.md` (§5.3, §5.4, §5.7), `packages/test-harness/src/experiments/beta-ablation.ts` (`summarizeAblation`, controls, noise `n`, CLI) and its test, `beta-common.ts` (`BetaRow`, how rows are written to `rows.csv`). For a CSV reader/merge precedent see `beta-channels.ts` `--summarize`. Ponytail full. Model: gpt-6.1-sol. Branch `task/T403-b4-pooled` (this worktree).
Owned: `packages/test-harness/src/experiments/beta-ablation.ts`, `packages/test-harness/test/beta-ablation.test.ts`. Nothing else.

## Why
B-4 runs are sharded on GitHub Actions (each shard = a few seeds, its own `rows.csv`). Today every shard prints its own verdict; a shard's "q95" over 9–18 jitter pairs is really its maximum (R32). We need one verdict from all raw rows pooled, with uncertainty by **seed block** (seed is the independent unit; seats, salts and arms inside a seed are correlated). A 64-seed pilot (`b4p-1ea6121`, 16 shards × 4 seeds) is already running and will be summarized with this.

## What
`beta-ablation --summarize <shard-dir>... --output-dir <dir>` reads each shard's `rows.csv` (+ `manifest.json`: refuse mixed commits/content hashes/arm sets, and duplicate seed×seat×arm rows), and writes `summary.md` + `summary.json`:
1. The existing per-shard outputs recomputed on the pooled rows (exposure, `>2 %` rule, dominance, controls/noise lines) — same wording, so old readers still work.
2. Per mechanism arm, player company, paired with base on `(seed, sampleSeat, profileShift)`: **signed** Δscore % and Δannual profit (VND, sum of weekly `profitVnd`), mean, median, share of pairs with arm > base / < base / equal, and a **seed-block bootstrap 95 % interval** for the mean and the median (resample seeds with replacement, all of a seed's pairs together; 2,000 resamples; RNG = `createRng` from `@tc/sim-core` with a fixed seed so the summary is deterministic). Absolute Δscore % median as today.
3. Jitter (when present): pooled |Δscore %| median / q90 / q95 with seed-block intervals; the share of jitter pairs where the player's `finalRank` changes, and the same for NPC companies (all of them, not only shard 0).
4. Above-noise line per mechanism stays, but computed from pooled values and labelled **diagnostic, not a gate**.
5. Header line: seeds, seed blocks, pairs per arm, eligible vs scheduled cohorts (R32 §5.3.4).

## Acceptance
- `npx vitest run test/beta-ablation.test.ts` and `npx tsc -p . --noEmit` (in `packages/test-harness`) green; paste `Test Files` and `Tests`.
- New tests on fixtures: two shard dirs merge = one dir with the same rows; mixed manifests refused; signed means/medians; bootstrap is deterministic and resamples whole seeds (a fixture where per-pair resampling would give a different interval); rank-change share.
- Do not run experiments. Python/PowerShell are not needed: write the code and its tests only.

## Report
AGENTS.md final report shape.
