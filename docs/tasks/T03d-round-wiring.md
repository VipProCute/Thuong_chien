# T03d — wire the round runner onto rng/ledger/inventory/market (owner: `packages/sim-core/src/{round,setup,validate,index}.ts`, `packages/sim-core/test/{round,setup,validate}.test.ts`)

Read `AGENTS.md`, `docs/contracts.md`, `packages/sim-core/src/market/types.ts` + `src/market/README.md` (section "integration"), then the merged modules you must reuse instead of the inline copies now in `round.ts`: `src/rng/index.ts`, `src/ledger/index.ts`, `src/inventory/index.ts`. Ponytail level **full**: delete the inline duplicates, do not re-implement.
GDD: §4.3 order of a week (219–229), §12.3 (1111–1119).

## Do exactly this
1. `round.ts`: use `createRng(seedFor(seed, 'market', week))` per stream, ledger helpers (`saleOnCredit`, `costOfSale`, `collect`, `receiveGoods`, `paySupplier`, `payWages`) through `entry()`/`applyEntries()`, and inventory `pickFefo`/`moveToShelf`/`consume`/`expire`/`receive`. Day order stays: receive POs → deliver GT orders → `sellOutDay` → `outletReorderDay` → collect/pay due.
2. Apply the four market integration notes: keep zero-qty known offers in `shelves()`; pass real shelf prices from the GT order/lot, not SKU reference prices; pass each outlet's credit limit net of open receivables; pass rolling sales of the last `min(day, 7)` days.
3. `index.ts`: also export `decideNpcCommands`, `pickNpcSetup` from `./npc/index.ts`.
4. Tests in `test/round.test.ts` (add, keep existing ones passing):
   - GDD §12.3 inventory case through `resolveWeek` on `fixtureContentMini`: warehouse 40, shelf 20, revenue = 60 × wholesale, `shelfValueSold` = 40 × shelf price, whole invoice in `receivablesOpen`.
   - Same start state with delivery limit 30 vs 60 packs/day ⇒ delivered differs exactly by the valid amount.
   - Determinism: same inputs twice ⇒ same `stateHash`.
   - Every ledger entry in the result is balanced; Σ inventory in = out + stock + expired.

Run: `npx vitest run packages/sim-core` and `npm run typecheck -w packages/sim-core`. All sim-core tests (market, npc, rng, ledger, inventory, purity) must stay green. Do not edit files outside your owned list; if a merged module needs a change, put it under Requests.
