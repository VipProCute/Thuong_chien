# contracts@0.6 — M1 interface

Changes require coordinator approval before consumers adopt them; no silent schema edits.
`@tc/contracts` exports all runtime schemas and inferred types through `src/index.ts`.
Objects are strict: unknown keys fail rather than silently accepting client economics.

## Schema map
- `ids.ts`: stable 1–80 character ASCII alphanumeric/underscore/hyphen IDs; first character alphanumeric.
  IDs are ordinary strings, shared unchanged by content, map UI, engine and reports.
  M1 roles are `sales`, `warehouse`, `admin`.
- `money.ts`: `MoneyVndSchema`, `QtySchema` are nonnegative safe integers; signed money is for profit/balances.
  Floor to whole đồng; retain allocation/lot-cost remainders wherever conservation requires them.
  `mulDivFloor(a,b,c)` uses bigint intermediates, requires nonnegative safe integers and c > 0,
  returns a number and rejects result overflow; for bps use c=10000 (do not pre-multiply unsafely).
- `content.ts`: versioned map, public regions, fixed clusters/outlets, categories/SKUs,
  supplier offers, household cohorts, roles/capacity, opening cash, workforce and inventory.
  Map coordinates/capacity units are integers; SKU pack units convert to category standard units.
  Cohort envelopes and weekly demand units are per household; count multiplies both.
  Price sensitivity is positive fixed-point beta (10000 = 1); roles' daily capacity units are
  outlets for sales, packs handled for warehouse, transactions for admin.
  Regional household/outlet totals, unique IDs and content references are validated.
- `state.ts`: authoritative engine/persistence snapshot, not an API response.
  `MatchConfig` freezes matchId, uint32 seed, contentVersion, 12 weeks, 30s and STANDARD_PVE.
  SETUP has round 0; played rounds are 1–12. Only PREPARE has a non-null server epoch-ms deadline.
  Simulation days are absolute (day 1 = first day of week 1); ledger day is 1–7 within week.
  Company policies persist; replenishment array membership enables a rule (maxSpendVnd=0 pauses buying).
  Workforce groups become active at effectiveDay; wage is per employee per week.
  `purchaseOrders`/`gtOrders` contain open commitments only; GT remainingQty is undelivered packs.
  Warehouse lots are company-owned; GT shelf lots are outlet-owned with supplierCompanyId
  preserved for sell-out attribution. GT shelf value is not distributor inventory or cash.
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
  clusterSku delivered/shelfSold/warehouseStock/shelfStock/stockoutDays, wholesale revenue,
  shelfValueSold, cashCollected, receivablesOpen, wages, and ≤3 competitors' public signals.
  Warehouse stock repeats the company SKU total across clusters: do not sum it across rows.
  Shelf counts/sell-out include only lots attributed to this distributor, not rivals' stock.
  marketShareBps is floored sell-out value share including local supply; null means zero denominator.
  Revenue is wholesale sell-in, never sell-out again; shelfValueSold is the share numerator.
- `engine.ts`: types only: ResolveWeek, ValidateCommands, RoundResult and Rng/SeedFor.
  ValidatedCommand wraps {companyId, command}; rejected wraps {command, reason}.
  RoundResult.report is for the PLAYER company; state and ledger cover all companies.
  LedgerEntry.companyId keeps NPC and player accounts separate during whole-round persistence.
  nextU32 is uint32; nextInt(maxExclusive) is uniform in [0,maxExclusive), positive integer bound.
  sim-core implements stable seedFor(matchSeed, stream, week); streams isolate market/NPC/tie-break.
- `api.ts`: M1ApiSchemas maps six public `/api/matches` endpoints to schemas.
  Create takes contentVersion and optional defaulted mode; returns public content + owner state.
  Start takes regionId/categoryId; state/start return {state}; draft returns draft/version/accepted/rejected.
  Route n is a decimal string 1–12, parsed to integer; server matches it to draft.round.
  Ready takes expectedVersion/idempotencyKey, returns {state, report}; report null while resolving.
  Report GET returns {report}; every error uses {error:{code,message}}.
  OwnerMatchState excludes secret seed/config and rivals' private cash, lots, policies and balances.
  Only own warehouse and own attributed GT shelf lots may appear in an owner response.
- `fixtures.ts`: mini An Phú scenario and 100→deliver60→sell40 reference state/expected numbers.
  Mini has 1 region, C07, 1 SKU/supplier/cluster, 3 fixed outlets and all 3 roles.
  Test economics are illustrative, not approved balance; full scenario belongs to packages/content.
  At wholesale 10000 and shelf 12000: revenue/AR 600000, sell-out value 480000,
  warehouse 40, shelf 20, cash collected 0; no spoilage/returns/new receipts assumed.

## Ownership and changes
Contracts owns shapes, bounds, arithmetic helpers and fixtures; content owns the two-region,
four-category An Phú seed (C01/C07/C06/C16), costs, wages and balance rationale.
sim-core owns validation of ownership/phase/features/budget/capacity, deterministic economics,
RNG, hashes and all-company journals; server owns deadline, visibility projection, concurrency,
idempotency, whole-round persistence and immutable reports; web renders authoritative DTOs.
To request a change: send the coordinator the field, reason, affected callers/tests/fixtures and
version/replay impact. Approve together, update contracts/tests/docs first, then all consumers.

## Changes
- 0.6.0: optional `MatchConfig.npcModel` (missing = `rules-v1` forever); only explicit models append engine-only `companyHistory[companyId]` (≤12 strictly increasing rows, no future/foreign rows): `{ round: 1–12, priceIndexBps: 9500–11000, packsSold, revenueVnd, stockoutDays: 0–7 }`, all safe integers; own sell-out packs, ledger wholesale revenue, distinct known-shelf exhaustion days; never in owner responses. Old saves/hashes unchanged.
- 0.5.0: optional content `market.categories[].outletMarkupBps` (integer 0–10000, missing = legacy category/default markup) and cohort `priceSensitivityByCategoryBps` (known category IDs → integer 1–200000, missing entry = `priceSensitivityBps`); both models honour these overrides, old content/hashes unchanged.
- 0.2.0: SET_PRICE_INDEX { indexBps 9500–11000 } and Company.policies.priceIndexBps (default 10000). M1 = free features only (dms.basic, erp.manual, hrms.manual); wholesale floors to 100đ, per-SKU prices inactive.
- 0.3.0: MatchState.recentSales (default []) = { day, outletId, skuId, supplierCompanyId, qty } for the last 7 days, so reorder history survives weeks. GT orders undelivered 2 days after deliveryDay expire (no ledger effect); offers only for SKUs with stock or a PO due within 3 days.
- 0.4.0 (market seam, all optional so 0.3 saves replay): MatchConfig.marketModel (missing = `logit-v1`); shelf lots' shelfPriceVnd (missing = SKU reference); MatchState.marketCarry (model memory, engine-only); content `market` { categories[{noBuyWeightBps, supplierBetaBps}], localSupply[{clusterId, categoryId, priceBps, dailyPacksPerSku}] }, hidden like cohorts; clusterSku.demandServedBps; content.logisticsPerPackVnd (public, missing = 300); WeeklyReport.commandsDropped (server re-ran the week without the player's commands).
- API: create returns public content (no cohorts); `POST /api/matches/:id/next?round=N` is idempotent (already past N → current state, 200); drafts after the deadline get 409.
