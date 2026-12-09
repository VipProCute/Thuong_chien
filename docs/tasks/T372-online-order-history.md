# T372 — online order history grows without bound: 52-week matches die with "Too many online orders"

Read `AGENTS.md`, `packages/contracts/src/channels.ts` (`OwnerOnlineOrderSchema`, `OwnerChannelStateSchema`, `CompanyChannelStateSchema`), `packages/sim-core/src/channels/online.ts` (lines 160–220: `createOnlineDispatchDay`, `dispatch`), `packages/sim-core/src/round.ts` around 870–910 and 1270–1285, `packages/sim-core/src/npc/utility-v3-compose.ts` ~180, `apps/web/src/screens/channels/index.tsx` + `selectors.ts` (read only). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/contracts/src/channels.ts` (+ contracts version bump and its tests), `packages/sim-core/src/**`, `packages/sim-core/test/**`. Coordinator approves the contract change described below.

## Evidence (Kaggle, main c748073, `seat-par --seeds 1`, utility-v3, 52 weeks)
`ERROR seat-par seed=1 week=41 seat=new_urban-C17 occupancy=3 shift=0: Too many online orders` and `week=38 seat=central_market-C16 occupancy=2`. `online.ts:212` throws at 10,000 orders per company because `onlineOrders` keeps every order of the match (the schemas cap it at 10,000). A human or NPC that sells online well hits it in a real 52-week match: the round fails. State also carries ~10k orders every week (hash, persistence, owner view).

## What history is used for today
- `ids`: duplicate order id guard; `consumed`: demand origin ids already served; `customers`: `kind:cohortId` seen before → `newCustomer` flag on the next order.
- round.ts walks every order every day for transit delivery, returns (`plannedReturnDay`) and settlement.
- Web shows the owner's orders (`OwnerChannelStateSchema.onlineOrders`) and sums IN_TRANSIT packs.

## Do
1. Keep only orders that can still change in `onlineOrders`. An order is **final** when nothing in the engine can touch it again: REFUSED/RETURNED/CANCELLED, or DELIVERED after its return window has passed and its settlement is posted. At week end (one place, after settlement and returns), drop final orders older than the current week.
2. Keep what the history was used for, without the orders:
   - new optional per-company field (e.g. `onlineCustomerKeys: string[]`, sorted, bounded by kinds × cohorts in content) so `newCustomer` stays identical;
   - prove from code that order ids and demand origin ids of a dropped (earlier-week) order can never be produced again (they carry the day); if not provable, keep the minimum needed instead.
   - any per-order figure a report or summary still reads from old orders (check `report`, harness experiments `beta-channels`, invariants) must come from ledger/report rows instead; list what you found.
3. Old saves without the new field replay: derive the customer keys from the saved orders when the field is missing.
4. Keep the 10,000 cap as a guard on *live* orders only; add a test that a 52-week-like sequence with > 10,000 total orders stays far under it (build state directly, do not run a full match).
5. Contracts: optional field only, bump the contracts version (patch/minor as the repo does), schema test for old payloads.
6. Same seeds before the first pruning must give identical decisions; hashes will change once orders are pruned — say which tests' golden hashes you expect the coordinator to regenerate (do not edit golden arrays yourself).

## Tests (one worker each, exact commands)
`npm test -w @tc/contracts`, `npx vitest run packages/sim-core/test/channels-online.test.ts`, `npx vitest run packages/sim-core/test/channels-perf.test.ts`, `npx vitest run packages/sim-core/test/beta-perf.test.ts`, your new test file, `npm run typecheck -w @tc/sim-core`.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc`, profiling or the slow harness conformance suite here. The coordinator runs 52-week goldens and seat par on the cloud.
