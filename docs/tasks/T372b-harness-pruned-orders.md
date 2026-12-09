# T372b — harness must not read online order history (T372 prunes final orders)

Read `AGENTS.md`, `docs/tasks/T372-online-order-history.md`, the T372 diff in this tree (`git diff -- packages/contracts packages/sim-core`: `pruneOnlineOrdersValidated` in `packages/sim-core/src/channels/online.ts`, the week-end call in `round.ts`), then the four callers below. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/test-harness/src/**`, `packages/test-harness/test/**` (not the golden arrays in `test/conformance.test.ts`). Do not touch contracts, sim-core or the T372 files.

## Why
After T372, an order that is final (REFUSED and back home, RETURNED, CANCELLED, or DELIVERED + settled + past its return window) is removed from `channelsState.companies[].onlineOrders` at the end of a later week than the one it was placed in. Code that diffs opening vs closing orders or sums all orders now under-counts.

## Fix each (from the T372 worker's report)
1. `src/experiments/beta-common.ts:145` — weekly net online revenue: take it from the week's ledger entries instead of order differences.
2. `src/experiments/beta-channels.ts:75` — order outcomes, fees and small-order profit: count each order once, in the week it becomes final, from the opening/closing lists by id or from ledger rows. Results must stay identical on weeks where nothing was pruned.
3. `src/invariants.ts:121` and `src/economy-flow.ts:247` — pack conservation: an order missing from the closing state is fine only if its opening copy was already final by `pruneOnlineOrdersValidated`'s rule (import it, do not invent another rule); then it moves no packs this week. Anything else stays an error.
4. One small test per fix with a hand-built opening/closing pair where an order was pruned.

## Tests (exact commands, one at a time)
`npx vitest run packages/test-harness/test/<each test file you touched or that covers these four modules>`, `npm run typecheck -w @tc/test-harness`.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`, profiling or the slow conformance suite. The coordinator runs those on the cloud.
