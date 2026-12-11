# T400 — B-4 null controls: identity arm + market-RNG jitter arms (R31 §5)

Read `AGENTS.md`, `docs/reviews/r31-b4-equipped.md` (§5 especially), `packages/test-harness/src/experiments/beta-ablation.ts` and its test, `packages/contracts/src/state.ts` (`MatchConfigSchema`), `packages/sim-core/src/round.ts` (every `seedFor(config.seed, …)`). Ponytail full. Model: gpt-6.1-sol. Branch `task/T400-b4-null-arms` (this worktree).
Owned: `packages/contracts/src/state.ts` (one optional field, approved by the coordinator here) + contracts version bump 0.12.16 → 0.12.17 wherever the repo pins it, `packages/sim-core/src/round.ts` (seed keys only), `packages/test-harness/src/experiments/beta-ablation.ts`, tests for each.

## Why
B-4 asks "does each system move the score > 2 %?". R31: with an equipped player, unrelated changes already move 52-week scores by several %, so we need a measured noise floor. Two controls:
1. **`null` arm** — content cloned unchanged, same replayed tech commands; must give **exactly** the base arm's stateHashes / scores. Any difference = pairing/replay bug (the run fails loudly, `ERROR b4-null-differs seed=<n> week=<w>`).
2. **`jitter-1`, `jitter-2`, `jitter-3` arms** — unchanged content, but the market RNG stream is salted. Add optional `MatchConfig.rngSalt?: string` (1–32 chars, `[a-z0-9-]`). When absent, every seed key is byte-identical to today (all goldens unchanged — prove it by running the existing golden/perf tests untouched). When present, append it to the `'market'` and `capacity:*` seed keys only (`round.ts`), not setup, shop, events or NPC streams. Jitter arm `jitter-k` uses `rngSalt: 'j<k>'`.

## Harness
- `beta-ablation` gains the arms `null, jitter-1, jitter-2, jitter-3`, **opt-in** via `--controls` (default arm list and output unchanged).
- With `--controls`, the summary adds per seat and ALL: noise `n` = q95 over jitter arms of |jitter − base| / base score (nearest rank), and for each mechanism arm the line `above noise: <median abs %> > max(2 %, n)` PASS/FAIL. Keep the old columns as they are.
- Saved rows/checkpoints carry the arm id; `--summarize`/merge keeps working.

## Acceptance
- `npm test -w packages/contracts`, `npm test -w packages/sim-core`, `npx vitest run test/beta-ablation.test.ts` (in `packages/test-harness`), `npm run typecheck` all green; paste the `Test Files` and `Tests` lines.
- New tests: schema accepts/rejects `rngSalt`; absent salt = identical stateHash to today on a short 2-week match; salt changes the market outcome but not setup picks; null arm equals base; noise/above-noise arithmetic on a fixture.
- Do not run experiments (cloud only). Do not touch goldens: if one changes, your salt-absent path is not byte-identical — fix the code.

## Report
AGENTS.md final report shape.
