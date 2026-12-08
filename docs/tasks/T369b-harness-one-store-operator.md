# T369b — harness follow-up to T369 (store `staffRequired` 2 → 1)

Read `AGENTS.md`, `docs/tasks/T369-owned-store-economics.md`, the T369 sections appended to `docs/content-beta/decisions.md` and `channels-smoke.md`, `packages/test-harness/src/channel-player.ts`, `packages/test-harness/src/experiments/beta-channels.ts`, `packages/test-harness/test/beta-channels.test.ts`, `packages/test-harness/test/channel-player.test.ts`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: those four harness files only. Content stays as T369 left it in this worktree.

## Failing now (this worktree, `cd packages/test-harness && npx vitest run test/beta-channels.test.ts test/channel-player.test.ts --maxWorkers=1`: 3 failed / 26 passed)
1. `channel-player.test.ts` T361-cluster-chain: a command fails validation with `Too small: expected number to be >0` — the chain player emits a HIRE (or similar) with 0 headcount when a site needs only one operator. Fix the policy: never emit a zero-quantity command; hire exactly `staffRequired` per site beyond the route staff it keeps.
2. `beta-channels.test.ts` "arms seed=1 week=5" and "site-rows seed=1 week=5": expectations hardcode two operators / their wages. Derive them from content (`staffRequired`, role wage) instead of literals, so the next content change does not break them.

## Run
Only `npx vitest run test/beta-channels.test.ts test/channel-player.test.ts --maxWorkers=1` (from `packages/test-harness`) and `npm run typecheck -w @tc/test-harness`. Do **not** run `npm run experiment|sweep|plan|tune-npc`.
