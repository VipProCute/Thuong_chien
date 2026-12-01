# contracts@0.9 — M1 interface
Changes require coordinator approval before consumers adopt them; no silent schema edits.
`@tc/contracts` exports all runtime schemas and inferred types through `src/index.ts`.
Objects are strict; public content alone strips unknown/hidden keys. `MyMatchesResponseSchema` (0.9.5) lists up to 20 caller-owned PvE matches and PvP seats; `AuthConfirmRequestSchema` (0.9.6) accepts a 43-character base64url login token; content (0.9.7) bounds event scheduling to 12 weeks and requires every category to have a SKU.
## Schema map
- `ids.ts`: stable 1–80 character ASCII alphanumeric/underscore/hyphen IDs; first character alphanumeric.
  IDs are ordinary strings, shared unchanged by content, map UI, engine and reports; M1 roles: sales, warehouse, admin.
- `money.ts`: `MoneyVndSchema`, `QtySchema` are nonnegative safe integers; signed money is for profit/balances.
  Floor to whole đồng; retain allocation/lot-cost remainders wherever conservation requires them.
  `mulDivFloor(a,b,c)` uses bigint intermediates, requires nonnegative safe integers and c > 0,
  returns a number and rejects result overflow; for bps use c=10000 (do not pre-multiply unsafely).
- `content.ts`: versioned map, public regions, fixed clusters/outlets, categories/SKUs,
  supplier offers, household cohorts, roles/capacity, opening cash, workforce and inventory.
  Map coordinates/capacity units are integers; SKU pack units convert to category standard units.
  Cohort envelopes and weekly demand units are per household; count multiplies both.
  Price sensitivity is positive fixed-point beta (10000 = 1); roles' daily capacity units: sales outlets, warehouse packs, admin transactions.
  Regional household/outlet totals, unique IDs and content references are validated.
- `state.ts`: authoritative engine/persistence snapshot, not an API response.
  `MatchConfig` freezes matchId, uint32 seed, contentVersion, 12 weeks, 30s and mode STANDARD_PVE or PVP.
  SETUP has round 0; played rounds are 1–12. Only PREPARE has a non-null server epoch-ms deadline.
  Simulation days are absolute (day 1 = first day of week 1); ledger day is 1–7 within week.
  Company policies persist; replenishment array membership enables a rule (maxSpendVnd=0 pauses buying).
  Workforce groups become active at effectiveDay; wage is per employee per week.
  `purchaseOrders`/`gtOrders` contain open commitments only; GT remainingQty is undelivered packs.
  Warehouse lots are company-owned; GT shelf lots are outlet-owned with supplierCompanyId preserved for sell-out attribution. GT shelf value is not distributor inventory or cash.
  Lot value = qty × unitCostVnd + costRemainderVnd; engine preserves this through FIFO/FEFO.
  Receivable/payable amount is original invoice value, outstanding is the uncollected/unpaid portion.
  Ledger balances are debit-positive, credit-negative, all M1 accounts present per company.
  `publicSignals` are prior completed week's observations only; never NPC drafts or forecasts.
- `commands.ts`: eight original commands plus SET_PRICE_INDEX; no arbitrary policy/URL payloads.
  Money ≤ 1e12, packs ≤ 1e6, headcount operation ≤ 10000; all integers.
  PO/hire/layoff must be positive; zero price/limits/budgets/wages are permitted structurally.
  Replenishment min ≤ target. Drafts contain round, expectedVersion, idempotencyKey, ≤50 commands.
- `ledger.ts`: M1 accounts, exactly one positive side per line, balanced entries and exact `isBalanced`.
  Entries include companyId to route all four companies' journals, plus globally unique txId.
- `report.ts`: owner-specific WeeklyReport with three KPI, ≤3 actionable cluster/SKU alerts,
  clusterSku delivered/shelfSold/warehouseStock/shelfStock/stockoutDays, wholesale revenue, shelfValueSold, cashCollected, receivablesOpen, wages, ≤7 competitors.
  Warehouse stock repeats the company SKU total across clusters: do not sum it across rows.
  Shelf counts/sell-out include only lots attributed to this distributor, not rivals' stock.
  marketShareBps is floored sell-out value share including local supply; null means zero denominator.
  Revenue is wholesale sell-in, never sell-out again; shelfValueSold is the share numerator.
- `engine.ts`: types only: ResolveWeek, ValidateCommands, RoundResult and Rng/SeedFor.
  ValidatedCommand wraps {companyId, command}; rejected wraps {command, reason}.
  RoundResult.report is for PLAYER; state/ledger cover all companies; LedgerEntry.companyId routes journals.
  nextU32 is uint32; nextInt(maxExclusive) is uniform in [0,maxExclusive), positive integer bound.
  sim-core implements stable seedFor(matchSeed, stream, week); streams isolate market/NPC/tie-break.
- `api.ts`: M1ApiSchemas maps seven public `/api/matches` endpoints to schemas.
  Create takes contentVersion and defaulted mode; returns public content + owner state; Start takes regionId/categoryId.
  State/start return {state}; draft returns draft/version/accepted/rejected; route n is decimal 1–12 and must match draft.round.
  Ready takes expectedVersion/idempotencyKey, returns {state, report}; report null while resolving.
  Report GET returns {report}; every error uses {error:{code,message}}.
  OwnerMatchState excludes secret seed/config and rivals' private cash, lots, policies and balances.
  Only own warehouse and own attributed GT shelf lots may appear in an owner response.
- `fixtures.ts`: mini An Phú (1 region, C07, 1 SKU/supplier/cluster, 3 outlets, 3 roles), seasons/events and news fixtures.
  Test economics are illustrative, not approved balance; full scenario belongs to packages/content.
  At wholesale 10000/shelf 12000: deliver60/sell40 → revenue/AR600000, sell-out480000, warehouse40/shelf20, collected0; no spoilage/returns/receipts.
## Seasons and events
| Field | Shape / default |
|---|---|
| MatchConfig | Optional `startWeekOfYear` integer 1–52; optional `events: off/on`, missing = off. Both absent = no season/event; old config/state unchanged. |
| Content calendar | `scenarioStarts`: unique weeks 1–52, default `[]` (seed picks a start); `seasons`: default `[]`, public `{id,name≤120,fromWeek,toWeek,scope,effects}`; from > to wraps New Year. |
| Scope / effects | `{regionIds?,categoryIds?}`, omitted lists = all, references must exist; 1–8 `{target,bps}` effects, integer bps 1–100000 (10000 = identity). |
| Targets / clamp | demand, budget, sensitivity, supplierCost, leadTime, deliveryCapacity, logistics; `modifierClampBps` defaults 5000–20000, positive integer min ≤ 10000 ≤ max. |
| Content events | Hidden `events`, default `[]`: `{id,name≤120,newsText≤240,scope,weight≥1,phases}`; Vietnamese news text; one scoped region picked at scheduling. 1–3 ordered phases `{weeks:1–3,effects}`. |
| Content eventRules | Optional (missing disables events even with config on); present defaults: `firstWeek:4`, `gapWeeks:{min:3,max:5}` (positive min ≤ max), `warningAccuracyBps:7000` (0–10000). |
| News / alerts | Shared `MarketNews`: `{kind:SEASON/EVENT/WARNING,id,name≤120,text≤240,regionIds,categoryIds,weeksLeft≥0}`; report `marketNews` defaults `[]`, owner PREPARE projection optional, ≤8; `MARKET_EVENT` alert kind. |
| PlanRequest | `events:off/on` defaults off; optional `startWeekOfYear:1–52`, `forceEventId` (dev/tester; validate event existence in the plan runner against content). |
## 0.9.0 PvP
`MatchConfig.mode` accepts PVP; state supports 8 companies, owner/report projections 7 competitors. PvE create remains unchanged. Strict room create/join/view/response and report-ack DTOs validate names, invite codes, seats and host-only invites; owner state has optional room. Room/owner data never enters MatchState or hashes.
## Ownership and changes
Contracts owns shapes, bounds, arithmetic helpers and fixtures; content owns the two-region, four-category An Phú seed (C01/C07/C06/C16), costs, wages and balance rationale. sim-core owns ownership/phase/features/budget/capacity validation, deterministic economics, RNG, hashes and all-company journals;
server owns deadline, visibility projection, concurrency, idempotency, whole-round persistence and immutable reports; web renders authoritative DTOs.
Request changes through the coordinator with field, reason, affected callers/tests/fixtures and version/replay impact; approve together, update contracts/tests/docs first, then all consumers.
## Changes
- 0.9.10 (T115): optional `MatchConfig.stateRules: v2`; missing preserves legacy PO/AR/AP behavior forever. New server/harness matches select v2: reject POs whose packs × capacityUnits exceed total warehouseCapacityUnits; cancel arrivals still capacity-blocked at ETA + 7 days (one weekly cycle to free room), remove the PO and emit a CAPACITY report alert. POs are unpaid until receipt, so cancellation posts no ledger entry/refund. Remove zero-outstanding AR/AP daily after settlement; positive balances remain. Legacy snapshots with settled rows remain valid. Harness `stateRules: null` explicitly omits the persisted field for legacy replay.
- 0.9.9 (T114): optional `MatchConfig.priceMath: float | integer`; missing stays float forever for legacy replay. New server/harness matches explicitly select integer fixed-point price weights; content beta remains exact integer basis points.
- 0.9.8 (T112): optional `MatchConfig.capacityRule: company-order | neutral`; missing stays company-order for byte-identical legacy replay; new matches explicitly select neutral shared outlet shelf/credit apportionment.
- 0.9.4: optional room `yourPick: { regionId, categoryId }` restores only the caller's confirmed SETUP selection, never other seats' picks; legacy room/owner outputs remain valid. 0.9.3: auth DTOs validate normalized email requests/account views, the `{ account }` me response, and login redirect results. 0.9.2: optional report KPI `stockDays` = floor((own warehouse + attributed shelf packs) × 7 / weekly shelfSold), capped at 999; null when nothing sold; old reports remain valid, state/ledger/hashes unchanged. 0.9.1: public content no longer carries eventRules (F09). 0.8.0: optional public region profiles (purchasing power, warehouse/delivery labels, 1–5 customer groups totaling 10000 bps, four 0–100 traits) and category profiles (buying pattern and known-region fit levels); old content remains valid.
- 0.7.0: optional/default-empty season/event content and config, validated scopes/effects/calendar/rules, shared report/owner `marketNews` (with public `demandDirection` UP/DOWN/MIXED), owner `startWeekOfYear`, `MARKET_EVENT`, tester plan flags; `PublicContentSchema` stays strict: a response carrying events/cohorts/market fails to parse. Old content/state/report inputs remain valid; legacy TypeScript constructors remain valid via optional output fields with parse-time defaults.
- 0.6.0: optional `MatchConfig.npcModel` (missing = `rules-v1` forever); only explicit models append engine-only `companyHistory[companyId]` (≤12 strictly increasing rows, no future/foreign rows): `{ round: 1–12, priceIndexBps: 9500–11000, packsSold, revenueVnd, stockoutDays: 0–7 }`, all safe integers; own sell-out packs, ledger wholesale revenue, distinct known-shelf exhaustion days; never in owner responses. Old saves/hashes unchanged.
- 0.5.0: optional content `market.categories[].outletMarkupBps` (integer 0–10000, missing = legacy category/default markup) and cohort `priceSensitivityByCategoryBps` (known category IDs → integer 1–200000, missing entry = `priceSensitivityBps`); both models honour these overrides, old content/hashes unchanged.
- 0.2.0: SET_PRICE_INDEX { indexBps 9500–11000 } and Company.policies.priceIndexBps (default 10000). M1 = free features only (dms.basic, erp.manual, hrms.manual); wholesale floors to 100đ, per-SKU prices inactive.
- 0.3.0: MatchState.recentSales (default []) = { day, outletId, skuId, supplierCompanyId, qty } for the last 7 days, so reorder history survives weeks. GT orders undelivered 2 days after deliveryDay expire (no ledger effect); offers only for SKUs with stock or a PO due within 3 days.
- 0.4.0 (market seam, all optional so 0.3 saves replay): MatchConfig.marketModel (missing = `logit-v1`); shelf lots' shelfPriceVnd (missing = SKU reference); MatchState.marketCarry (model memory, engine-only); content `market` { categories[{noBuyWeightBps, supplierBetaBps}], localSupply[{clusterId, categoryId, priceBps, dailyPacksPerSku}] }, hidden like cohorts; clusterSku.demandServedBps; content.logisticsPerPackVnd (public, missing = 300); WeeklyReport.commandsDropped (server re-ran the week without the player's commands).
- API: create returns public content (no cohorts); `POST /api/matches/:id/next?round=N` is idempotent (already past N → current state, 200); drafts after the deadline get 409.
