# T01 — contracts@0.1 (owner: packages/contracts, docs/contracts.md)

Read `AGENTS.md` and `docs/PLAN-M1.md` first. Ponytail level **full**.
You freeze the data contract every other agent codes against. It must be small, exact and complete for M1 only.

Read in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md` (use offsets): §2 (lines 90–127), §3.1–3.4 (128–180), §4.1–4.4 (180–238), §4.9 (322–328), §10.2–10.4 (820–918), §11.1 (926–934), §12.3 (1111–1119), and §15 YAML seed (1228–1971; take what M1 needs: An Phú map, 2 open regions, 4 categories, their SKUs, suppliers, outlets/clusters, cohorts, wages, opening cash 500M, opening inventory).

## Write (TypeScript + zod, in `packages/contracts/src/`, re-exported from `src/index.ts`)
1. `ids.ts` — string ids (MatchId, CompanyId, RegionId, CategoryId, SkuId, OutletId, ClusterId, SupplierId, LotId, Role). Plain `string` aliases plus zod schemas with a simple pattern; no branded-type gymnastics.
2. `money.ts` — integer VND and packs: `MoneyVnd`/`Qty` zod schemas (int, safe-integer, non-negative where it makes sense), `mulDivFloor(a,b,c)` for price×qty×bps without float drift, and the rounding rule (document it in one line: floor to whole đồng, remainder tracked where the GDD requires).
3. `content.ts` — `ContentSchema` for a scenario: map + regions (id, name, open, public stats: households, outlet count, rent), clusters + outlets (fixed ids shared by UI/engine/report — GDD §12.2 example), categories, SKUs (wholesale/shelf reference price, pack, expiry days), suppliers (lead time days, unit cost, MOQ), household cohorts per region (count, weekly envelope per category, price sensitivity), roles + base wage + capacity, starting cash and inventory. Plus `contentVersion`.
4. `state.ts` — `MatchConfig` (matchId, seed, contentVersion, weeks=12, prepareSeconds=30, mode 'STANDARD_PVE'), `Phase` = SETUP|PREPARE|LOCKED|RESOLVING|REPORT|FINISHED, `MatchState` (round, phase, phaseDeadline as epoch ms set only by server, companies with cash/region/category/policies(prices, delivery limits, replenishment)/workforce, inventory lots by location: company warehouse vs outlet shelf with owner, open POs, GT pending orders, receivables/payables, ledger balances, version number for optimistic concurrency).
5. `commands.ts` — zod discriminated union `CommandSchema` for exactly: SET_PRICE, SET_GT_DELIVERY_LIMIT, PLACE_PO, SET_REPLENISHMENT, EXPAND_OUTLETS, HIRE, LAYOFF, SET_WAGE (payloads per GDD §10.4). Every number bounded (int, ≥0, ≤ sane max). `DraftSchema` = { round, expectedVersion, idempotencyKey, commands[] (max 50) }.
6. `ledger.ts` — account enum (cash, inventory, receivable, payable, revenue, cogs, wages, logistics, rent, …only what M1 uses) and `LedgerEntry` { txId, week, day, lines[{account, debit, credit}], cause }. Invariant helper `isBalanced(entry)`.
7. `report.ts` — `WeeklyReport`: kpi {cash, profitLastWeek, marketShareBps}, alerts (max 3, each with clusterId/skuId/kind/message), per cluster×SKU {delivered, shelfSold, warehouseStock, shelfStock, stockoutDays}, revenue (wholesale), shelfValueSold (market-share numerator), cashCollected, receivablesOpen, wages, competitors' public signals. Match GDD §12.3 field by field.
8. `engine.ts` — types only: `resolveWeek(state, commands: ValidatedCommand[], config, content): RoundResult` where `RoundResult = { state, report, ledger: LedgerEntry[], stateHash }`, `validateCommands(state, companyId, commands, content): {accepted, rejected[{command, reason}]}`; and `Rng` interface ({ nextU32(), nextInt(maxExclusive) }) with `seedFor(matchSeed, stream: string, week)` described (implementation belongs to sim-core).
9. `api.ts` — request/response zod schemas for M1 endpoints of GDD §10.3: POST /api/matches, POST /api/matches/:id/start {regionId, categoryId}, GET /api/matches/:id/state, PUT /api/matches/:id/rounds/:n/draft, POST /api/matches/:id/rounds/:n/ready, GET /api/matches/:id/rounds/:n/report. Error shape `{error:{code, message}}`.
10. `fixtures.ts` — `fixtureContentMini` (1 region, 1 category = mì ly, 1 SKU, 1 supplier, 1 cluster with 3 outlets, roles) and `fixtureInventoryCase` = GDD §12.3 "100 packs in warehouse, shelf 0; deliver 60, shelf sells 40 ⇒ warehouse 40, shelf 20; revenue on 60 at wholesale price; market share numerator 40 at shelf price; whole invoice in receivables" expressed as state + expected numbers. Other agents test against these.

## Also
- `docs/contracts.md` (≤ 80 lines): what each schema is for, money/rounding rule, which package owns what, how to request a change.
- Tests in `packages/contracts/test/`: valid fixture parses; each command rejects negative / non-integer / > max / unknown type; money overflow rejected; `isBalanced`; the inventory-case expected numbers are internally consistent.
- Run `npm test -w packages/contracts` and `npm run typecheck -w packages/contracts`; both must pass.

Do not implement engine logic. Do not touch other packages.
