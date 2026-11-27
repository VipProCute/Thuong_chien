# T03c — inventory lots, FEFO (owner: `packages/sim-core/src/inventory/index.ts`, `packages/sim-core/test/inventory.test.ts`)

Read `AGENTS.md` and `packages/contracts/src/state.ts` (`InventoryLotSchema`: owner, location, supplierCompanyId, unitCostVnd, costRemainderVnd). GDD §4.4 (230–238) on ownership: goods delivered to a GT outlet belong to the outlet but keep supplier attribution. Ponytail level **full**. Touch only your two files.

Write `src/inventory/index.ts` (pure; every function returns new arrays, never mutates input):
- `pickFefo(lots, filter, qty)` → `{ picks: {lotId, qty, costVnd}[], shortBy }` ordered by expiryDay, then receivedDay, then id. Cost of a partial pick = floor(qty × unitCost) and the lot's `costRemainderVnd` is consumed with its last pack so total cost is conserved exactly.
- `moveToShelf(lots, companyId, outletId, skuId, qty, day, newLotId)` → lots taken from the company warehouse FEFO and created as OUTLET-owned SHELF lots with `supplierCompanyId = companyId`, same expiry and unit cost.
- `consume(lots, filter, qty)` → lots after a sale (shelf sell-out) plus picks.
- `expire(lots, day)` → `{ lots, expired }` for lots whose `expiryDay < day`.
- `receive(lots, lot)` → appends a parsed `InventoryLot`.

Test `test/inventory.test.ts`: GDD §12.3 case — warehouse 100, move 60 to one shelf, consume 40 ⇒ warehouse 40, shelf 20, supplier attribution kept; FEFO picks earliest expiry first across 3 lots; cost conserved (Σ picked cost + Σ remaining value = start value) for awkward unit costs like 3.333; picking more than available returns `shortBy`; input arrays unchanged (deep-frozen inputs).
Run `npx vitest run packages/sim-core/test/inventory.test.ts`.
