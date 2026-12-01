# contracts@0.10 — M1 and optional Beta interfaces
Changes require coordinator approval before consumers adopt them; no silent schema edits.
Changes 0.10.0 (T206 Beta freeze): CommandSchema appends tech/channel/risk/sector/finance commands after the legacy nine (indexes 0–8 unchanged). Optional Content sections `tech/channels(PublicChannelContent)/risk/sector/research/finance` plus hidden top-level `onlineReach` (T203's private reach, omitted from PublicContent like cohorts); engine-only MatchState slices `techState/channelsState/riskState/sectorState/researchState/financeState` (absent = off; slice companies/matchId must belong to the match; `*State` names never collide with owner fields); OwnerMatchState adds only own DTOs `tech/channels/risk/sector/research/finance` (TechOwnerProjection, OwnerChannelState, RiskOwnerProjection, SectorOwnerView, ResearchOwnerView, CompanyFinanceState), each checked against the owner company and match. New `finance.ts` (T228): LoanOffer/FinanceContent, Loan, SupplierCredit, CreditLimits, Company/MatchFinanceState, BORROW_LOAN/REPAY_LOAN/SET_CREDIT_LIMITS/PLACE_CREDIT_PO (rates/terms from content, never the client). Account `interest` added; ledger balances keep the 13 legacy keys required, `interest` optional (missing = 0, a zero balance is dropped so legacy hashes do not move). RiskOwnerProjection.matchWeeks accepts 12/26/52. Fixtures `fixtureBetaContent`, `fixtureBetaMatchState`.
`@tc/contracts` exports runtime schemas and inferred types through `src/index.ts`; T206 owns wiring/versioning.
Objects and public DTOs are strict: leaked hidden fields are rejected, never silently stripped.
## Schema map
- `ids.ts`: stable 1–80 character ASCII alphanumeric/underscore/hyphen IDs, first character alphanumeric; shared unchanged by all packages. Roles: sales, warehouse, admin.
- `money.ts`: MoneyVnd/Qty are nonnegative safe integers; SignedMoneyVnd permits negative profit/balances.
  Floor to whole đồng; retain allocation/lot-cost remainders. `mulDivFloor(a,b,c)` uses bigint intermediates, requires nonnegative safe integers and c > 0, rejects overflow; bps denominator = 10000.
- `content.ts`: versioned map, public regions, fixed clusters/outlets, categories/SKUs, supplier offers, hidden cohorts, roles/capacity, opening cash/workforce/inventory.
  Coordinates/capacity units are integers; SKU pack units convert to category standard units; cohort envelopes/demand are per household, multiplied by count.
  Price sensitivity is positive fixed-point beta (10000 = 1); daily role capacity: sales outlets, warehouse packs, admin transactions.
  Unique IDs, references, regional household/outlet totals, enough starting outlets and at least one SKU/category are validated.
- `state.ts`: authoritative engine/persistence snapshot, never an API response. Config freezes matchId, uint32 seed, contentVersion, duration, 30s and STANDARD_PVE/PVP mode.
  SETUP has round 0; played rounds are 1–52. Only PREPARE has a non-null server epoch-ms deadline. Simulation days are absolute; ledger day is 1–7 within week.
  Policies persist; replenishment membership enables a rule (maxSpendVnd=0 pauses buying); workforce activates at effectiveDay, wages per employee/week.
  purchaseOrders/gtOrders are open commitments; GT remainingQty is undelivered packs. AR/AP amount is original invoice, outstanding is unpaid/uncollected.
  Warehouse lots are company-owned; GT shelf lots are outlet-owned with supplierCompanyId preserved. GT shelf stock is not distributor inventory/cash.
  Lot value = qty × unitCostVnd + costRemainderVnd; preserve through FIFO/FEFO; reject overflow. Public signals describe prior completed weeks only.
- `commands.ts`: eight original commands plus SET_PRICE_INDEX (9500–11000); money ≤1e12, packs ≤1e6, headcount operation ≤10000, all integers.
  PO/hire/layoff positive; zero price/limits/budgets/wages structurally valid. Replenishment min ≤ target. Draft: round/version/idempotencyKey/≤50 commands.
- `ledger.ts`: M1 accounts, exactly one positive side per line, balanced entries via exact bigint `isBalanced`; companyId routes journals, txId globally unique.
- `report.ts`: owner-specific WeeklyReport with cash/profit/share KPIs, optional stockDays, ≤3 cluster/SKU alerts, delivered/shelfSold/warehouseStock/shelfStock/stockoutDays, wholesale revenue/shelfValueSold/cashCollected/receivablesOpen/wages, ≤7 competitors.
  Warehouse totals repeat across clusters: do not sum rows. Shelf counts include only attributed lots. Share = floored sell-out value including local supply; null for zero denominator.
  Wholesale sell-in is revenue; never recognize GT sell-out again. stockDays = floor((warehouse + attributed shelf packs) × 7 / weekly shelfSold), cap 999, null if nothing sold.
- `engine.ts`: types only: ResolveWeek, ValidateCommands, RoundResult, Rng/SeedFor. ValidatedCommand = {companyId,command}; rejection = {command,reason}.
  RoundResult.report is for PLAYER; state/ledger cover all companies. nextU32 is uint32; nextInt(maxExclusive) uniform [0,maxExclusive); stable seedFor separates RNG streams.
- `api.ts`: seven M1ApiSchemas endpoints under `/api/matches`; create takes contentVersion/defaulted mode; start takes regionId/categoryId.
  State/start/next return {state}; draft returns draft/version/accepted/rejected; route n is canonical decimal 1–52, matching draft.round.
  Ready takes expectedVersion/idempotencyKey, returns {state,report} (null while resolving); report GET returns {report}; errors use {error:{code,message}}.
  Owner state excludes seed/config, rivals' private cash/lots/policies/balances and all engine memory. Only own warehouse/attributed GT lots are visible.
  Next `?round=N` retries are no-ops after advancement; drafts after deadline get 409. Runtime duration/phase/command legality remains the engine/server's responsibility.
- `fixtures.ts`: unchanged mini An Phú, seasons/events/news and inventory case; test economics, not approved balance. At wholesale10000/shelf12000, deliver60/sell40 → revenue/AR600000, sell-out480000, warehouse40/shelf20, collected0, COGS420000.
- `plan.ts`: tester plan request accepts partial simulations of 1–52 weeks (default 12); PlanWeek supports weeks 1–52; request seeds cap 1000, server caps lower.
## T201 — Beta core (optional/versioned, pending coordinator integration)
- MatchWeeks = 12 | 26 | 52; config default remains 12. Shared round/history/ledger/report/plan/API bounds extend to 52; event firstWeek accepts 1–52, calendar weeks remain 1–52.
  Optional `weeks` on PvE/PvP create requests, RoomView and OwnerMatchState does not materialize in legacy DTOs; owner rounds cannot exceed an explicit duration.
- Map arrays remain uncapped: five regions × eight companies × twelve opening outlets (480) fit without imposing a new legacy-breaking cap. startingOutletCount stays content data, never a new default.
  Region weeklyRentVnd already exists; optional baseWeeklyWageVndByRole supplies sales/warehouse/admin wages, absent = global role wages. Optional cluster position uses map coordinates.
- Storage = ambient/chilled/frozen/fresh. Optional outlet storageCapabilities has four boolean flags and must support primary storage; absent preserves legacy storage semantics. Industry eligibility is engine-owned.
- CompanyProfile preserves PLAYER/COST_LEADER/COVERAGE_BUILDER/DIGITAL_OPTIMIZER and adds SERVICE_CHAMPION/BRAND_BUILDER/LEAN_OPERATOR/BALANCED (GDD §4.5).
- Choice (GDD §§4.2/4.13): optional SKU choice = {comparisonGroupId,brandId,mixWeight>0,qualityBps}; equivalent uses share a group, normalize mix within brands to avoid clone advantage.
  Hidden market.regions = [{regionId,storeChoiceLambdaBps:1–10000,distancePenaltyBps≥0}], categories optionally add brandWeightBps/serviceWeightBps and substitution/pantry rules.
  Substitution = {sameOutletBps,otherOutletBps,deferBps,abandonBps,maxDeferralDays>0}, branches sum 10000; directed market.substitutions = [{fromGroupId,toGroupId,weightBps>0}] reference distinct known groups.
  Pantry = {maxWeeks:0–52,capacityUnitsPerHousehold,weeklyDecayBps}; 0 weeks disables borrowing. Hidden cohort weeklyWalletVnd must cover envelopes (bigint sum); maxTransactionVnd caps individual purchases. Missing fields retain legacy behavior.
- Engine-only marketMemory = {pantry,futureDemandDebits,deferredNeeds,loyalty}, no defaults: pantry lots {id,cohortId,skuId,qty>0,receivedDay,expiryDay}; debits {cohortId,categoryId,day,units>0}.
  Deferrals {id,cohortId,categoryId,comparisonGroupId,units>0,budgetVnd,createdDay,expiryDay}; dates ordered. Loyalty rows {kind:OUTLET/BRAND,cohortId,outletId/brandId,affinityBps}. Row keys unique.
  T269/T270 validate content references, remove returned deferrals, consume future debits exactly once and bound retained memory/expiry; owners never receive pantry/wallet/loyalty/deferred state or calibration.
- Optional public content scoringTargets = {equityVnd>0,cumulativeProfitVnd>0,marketShareBps>0}, frozen scenario targets, never invented here.
  Optional engine scoring = {companies,weeks}; ScoringCompany = {companyId,technologyInvestmentVnd,otherAssetsVnd,otherLiabilitiesVnd,insolvent}; insolvent is an engine verdict, not inferred from negative equity.
  ScoringWeek = {round,totalMarketSellOutVnd,companies:[{companyId,shelfValueSold,netProfitVnd,mandatoryOpexVnd,operatingCashFlowVnd,debtServiceDueVnd}]}; signed profit/cash flow, other values nonnegative safe integers.
  Exactly one row/company and every completed week in order, including zero activity; whole-map denominator includes every channel/local supply once and covers company sell-out (bigint sum). Full inputs stay engine-only.
- Optional report scoring contains own four financial metrics + totalMarketSellOutVnd, consistent with KPI profit/sell-out. Optional report/owner finalResult = {round,rankings}; owner finalResult only on matching FINISHED round.
  RankedCompany matches T293: rank/companyId/insolvent, equityVnd/technologyLiquidationVnd/cumulativeProfitVnd, lastFourWeekShareBps, mandatoryOpex4WeeksVnd/operatingCashFlow4WeeksVnd/debtServiceDue4WeeksVnd, cashCoverageBps/debtServiceBps, componentsBps/weightedPartsBps/scoreBps, nullable tieBreakReason.
  Parts = equity/profit/marketShare/resilience, integer 0–20000 (10000 = 100 points); score equals weighted sum. Unique companies/consecutive ranks, last tie-break null; reasons INSOLVENCY/EQUITY/CASH_COVERAGE/COMPANY_ID.
  T271 wires T293's 45/30/15/10 weights, 40% technology liquidation, trailing-four-week cash/debt resilience and canonical ranking; final publication is a deliberate end-of-match disclosure, not a weekly rival-financial oracle.
## Seasons and events
- Config startWeekOfYear 1–52, events off/on optional; missing events = off, absent flags preserve legacy replay.
- Content scenarioStarts unique 1–52 default []; public seasons default []: {id,name≤120,fromWeek,toWeek,scope,effects}; from > to wraps New Year.
- Scope {regionIds?,categoryIds?}, omitted lists = all, references known; 1–8 {target,bps} effects, integer 1–100000 (10000 identity).
- Targets: demand/budget/sensitivity/supplierCost/leadTime/deliveryCapacity/logistics; clamp default 5000–20000, positive min ≤10000 ≤max.
- Hidden events default []: {id,name≤120,newsText≤240,scope,weight≥1,phases}; one scoped region scheduled, 1–3 phases {weeks:1–3,effects}.
- Optional eventRules: defaults firstWeek4, gapWeeks{min3,max5} (positive min≤max, RNG range fits uint32), warningAccuracyBps7000 (0–10000).
- News: {kind:SEASON/EVENT/WARNING,id,name≤120,text≤240,regionIds,categoryIds,weeksLeft≥0,demandDirection?:UP/DOWN/MIXED}; report defaults [], owner optional ≤8; MARKET_EVENT alerts.
- PlanRequest events defaults off; optional startWeekOfYear/forceEventId (tester override; runner validates existence). PublicContent rejects cohorts/market/events/eventRules.
## PvP, auth and ownership
Room create/join/view/report-ack validate names/invites/seats, host-only invite and exactly one own seat; owner optionally carries room; room data never enters engine hashes. Optional yourPick restores only caller's confirmed SETUP pick.
MyMatchesResponse lists ≤20 caller-owned matches/seats; AuthConfirmRequest accepts 43-character base64url login token; email/account DTOs normalize/validate email.
Contracts owns shapes/bounds/arithmetic/fixtures; content owns versioned scenarios/calibration; sim-core owns legal commands, economics, memory, hashes and all-company journals; server owns projection/deadlines/concurrency/persistence; web renders authoritative DTOs.
Request changes through coordinator with field/reason/callers/tests/fixtures/version/replay impact. T201 never imports parallel tech/channels/risk/sector modules; T206 wires them.
## Replay-sensitive earlier changes
- 0.9.10 stateRules:v2 optional: absent = legacy forever. v2 rejects oversized POs, cancels arrivals still blocked at ETA+7 without refund/ledger entry, emits CAPACITY; prunes settled AR/AP daily, never positive obligations. Harness null omits the flag.
- 0.9.9 priceMath:float/integer optional: absent = float forever. 0.9.8 capacityRule:company-order/neutral optional: absent = company-order forever; new matches explicitly opt in.
- 0.9.6 auth confirmation/browser binding; 0.9.5 my-matches; 0.9.4 room pick; 0.9.3 auth; 0.9.2 stockDays; 0.9.1 eventRules hidden; 0.9.0 PVP (8 companies/7 competitors).
- 0.8 optional public region/category profiles; 0.7 optional calendar/events/news; defaults preserve in-memory constructors. 0.6 npcModel optional (absent rules-v1), engine-only companyHistory[companyId]: ordered, nonfuture {round,priceIndexBps,packsSold,revenueVnd,stockoutDays:0–7}, now ≤52 rows.
- 0.5 optional outletMarkupBps/cohort category price sensitivity; 0.4 optional marketModel (absent logit-v1), engine-only marketCarry, shelfPriceVnd (shelf only, absent SKU reference), hidden market, demandServedBps, logistics rate (absent300), commandsDropped flag.
- 0.3 recentSales defaults [] (last-seven-day attributed sell-out); undelivered GT orders expire after deliveryDay+2, offers require stock/near PO; 0.2 SET_PRICE_INDEX/default10000, M1 free features only.
