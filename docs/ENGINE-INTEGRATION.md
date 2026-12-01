# Integrating a market model or another engine

For anyone who wants to change how the market behaves (buyer reaction, outlet ordering), plug in a different engine, or use the game as a research tool. Tasks named here are defined in `docs/PLAN-MARKET.md`. **The task that builds a part must update this file in the same PR.**

## Status
| Part | State |
|---|---|
| Whole-engine swap on the server (`buildServer({ engine })`, `server/src/main.ts`) | exists |
| Engine contract `ResolveWeek`, `ValidateCommands` (`packages/contracts/src/engine.ts`) | exists |
| Market seam types `SellOutDay`, `OutletReorderDay` (`packages/sim-core/src/market/types.ts`) | exists (T54) |
| Player strategy as a function (`runMatch({ player: { policy } })`, `packages/test-harness/src/match.ts`) | exists |
| Invariant checker and replay (`checkInvariants`), 1000-seed sweep, plan simulator (`npm run plan`) | exists |
| `MarketModel` registry, model id per match, conformance suite | exists (T54) |
| Market memory across weeks, shelf price kept on lots, local supply as shelves of seller `local` | exists (T55) |
| Demand modifiers (seasons, events) passed to the model (`SellOutInput.modifiers`), supply modifiers applied by the runner | exists (T58–T60; G3 passes, T61) |
| One round orchestration for server and harness (`setupPicks`, `roundCommands`, `sim-core/src/run-round.ts`) | exists (T81) |
| NPC model registry (`npcModels`: `rules-v1`, `utility-v1`; `MatchConfig.npcModel`) | exists (T79, tuned in T80b) |
| Experiment runner with CSV + manifest (`npm run experiment -w packages/test-harness -- <name>`) | exists (T52) |
| Opt-in nested outlet/product choice, shared household wallets and use-group substitution | `logit-v3` (T269, with T270 pantry); typed memory in the runner and new server matches / harness `BETA_PRESET` since T271 |
| Final ranking at match end (`scoreFinalMatch`, `MatchState.scoring`, `WeeklyReport.finalResult`) | exists (T293 scorer, wired in T271; on when content has `scoringTargets`) |
| Tech shop, bench, equipment, upkeep in the round (`techState`, `tech_asset`/`tech_fees`) | exists (T220; on when content has `tech`; effects applied in T240) |
| Per-day market trace, model description | planned — T65 |

## Pick the smallest level that does the job
| Level | You change | Use it for |
|---|---|---|
| 0. Data | `packages/content` only | Demand, budgets, price sensitivity, prices, credit, costs; from T60 also seasons and events |
| 1. Market model | One file in `packages/sim-core/src/market/models/` | A different buyer or outlet-ordering algorithm. **The normal path.** |
| 2. Whole engine | Your own `ResolveWeek` | A different economy altogether. You re-implement stock, ledger, credit, reports |

## Level 1 — market model

### Shape (T54)
```ts
export type MarketModel = {
  id: string                      // 'logit-v1'; stored in MatchConfig.marketModel, so a match replays with the model it was played with
  sellOutDay: SellOutDay          // one day of buying: shelves in, sales + unmet demand + memory out
  outletReorderDay: OutletReorderDay // what each outlet orders from whom for tomorrow
  claims: { priceMonotone: boolean } // extra properties the conformance suite should hold the model to
}
// sim-core
export const marketModels: Record<string, MarketModel>
export const makeResolveWeek: (models: Record<string, MarketModel>) => ResolveWeek
export const resolveWeek = makeResolveWeek(marketModels)
```
`resolveWeek` picks the model named in `config.marketModel`. Server, web and saves need no change. A study that must not touch the repo's registry calls `makeResolveWeek({ ...marketModels, [mine.id]: mine })`.

### Who owns what
| The runner (`round.ts`) owns | The model owns |
|---|---|
| Lots, FEFO, expiry, deliveries, staff and delivery limits | Which cohort buys which SKU from which shelf, in whole packs |
| Ledger, receivables, payables, outlet credit already used | Stock-out behaviour: substitute, go elsewhere, defer, give up, not buy |
| Local supply: added as shelves of seller `local` (T55) | Outlet order size and split between suppliers |
| Seasons and events: computes the modifiers (T59) | Applying the demand, budget and sensitivity modifiers it is given |
| Market share, report, alerts, state hash | Its own memory, through `carry` |

### Rules every model must keep
1. **Pure and deterministic.** No clock, network, files, `Math.random`. Randomness only from the `rng` argument. Same input and seed give a deep-equal result; input order of shelves must not matter; inputs are never mutated.
2. **Integers out.** Packs and VND are integers. Split with `allocate` (largest remainder) from `market/allocation.ts`. Optional `MatchConfig.priceMath` reaches both hooks as `input.priceMath`: missing/`float` retains legacy libm utilities forever; new server/harness matches write `integer`. Built-in models then use `integerPriceWeights` with exact integer beta basis points, BigInt ln/exp at 24 decimal places, and integer rounding to 1/1,000,000 (anchored cap 1000×, floor 1). Inputs must be safe nonnegative integers, references positive; fractional beta basis points are rejected. Injected models must honour the option if they claim integer price math.
3. **Never sell what is not there.** Per shelf: sold ≤ quantity; `shelfValueVnd = qty × shelfPriceVnd`. Only shelves in the input exist.
4. **Never spend money that is not there.** Weekly spend of a cohort in a category ≤ its envelope (after modifiers).
5. **Memory only through `carry`** (string key → safe integer, JSON) or typed `memory` (`SellOutInput.memory` → `SellOutResult.memory`, contract `MarketMemory`, persisted as `MatchState.marketMemory`; a model that returns none leaves the field absent). Drop keys/rows that expired; size must stay bounded over 52 weeks.
6. **Modifiers are optional** (from T58). Missing means 10,000 bps.
7. **Speed.** A 12-week match stays near today's 0.5 s, so 50 seeds remain interactive.

### Steps
1. Read `market/types.ts`, `market/README.md` and the current model.
2. Add `market/models/<id>.ts`. Reuse the default `outletReorderDay` if only buyer behaviour changes. A variant of an existing model is an option on that implementation, not a copy of the file.
3. Register it in `market/models/index.ts`.
4. `npm test -w packages/test-harness` — the conformance suite runs on every registered model: the rules above on generated inputs, plus full 12-week matches with `checkInvariants` (ledger balanced, cash reconciled, stock conserved, replay hash equal).
5. Compare with the baseline on paired seeds: `npm run experiment -w packages/test-harness -- price-response` (T52).
6. Describe it in `docs/model/<id>.md`: purpose, state (carry keys), order of steps in a day, every parameter with its source or the word "assumption", known limits.
7. One task, one PR (`docs/WORKFLOW.md`). Changing the **default** model is the lead's decision, recorded under Decisions in `docs/PROGRESS.md` with the gate results.

### Legacy model stock-out content (T249)

`logit-v1` and `logit-v2` read optional `market.categories[].legacyStockoutSplitBps`, a tuple in **same outlet / other outlet / defer / lost** order. `ContentSchema` validates exactly four integer values in [0, 10,000] whose sum is 10,000; no parse default is inserted. Example category row:

```ts
{ categoryId: 'C99', noBuyWeightBps: 0, supplierBetaBps: 10_000,
  legacyStockoutSplitBps: [4500, 3100, 1500, 900] }
```

Absent market/category rows or absent fields keep the historical GDD §4.13 splits, exclusively for replay compatibility:

| Category | Same outlet | Other outlet | Defer | Lost |
|---|---:|---:|---:|---:|
| C01 | 5500 | 3000 | 500 | 1000 |
| C07 | 4500 | 3100 | 1500 | 900 |
| C06 | 4000 | 3000 | 1000 | 2000 |
| C16 | 4000 | 3500 | 2000 | 500 |
| Unknown id (legacy default) | 4500 | 3100 | 1500 | 900 |

These are preserved game assumptions, not calibrated measurements. Explicit values override even known-category defaults; new category ids require no engine change. The legacy table must not gain new category-specific behaviour: content owners supply the tuple for new versions instead. The existing `outletMarkupBps` and cohort/category sensitivity fields likewise override their legacy defaults. T249 does not rewrite content files or historical golden arrays.

Allocation still uses the same exact-integer largest-remainder algorithm and RNG draws (scaling historical percentage weights by 100 does not change ratios or tie order). Deferral still returns on the next processed day once; failed retries are lost. The field does **not** enable v3's bounded deferral or cross-use substitution: v3 exclusively reads its existing `substitution` rules, whose absence means abandon. No new package-root exports are needed. Focused coverage: `test/market/content-params.test.ts` validates malformed content, explicit/default replay parity, known/new category overrides, zero branches, determinism and input immutability for both legacy models.

### `logit-v3` — opt-in choice model (T269)

Select `config.marketModel = 'logit-v3'`; no default changes, new content versions, schema edits or historical golden updates are implicit. `logit-v1`/`logit-v2` keep their existing functions and carry formats. V3 reuses v2's outlet reorder hook; changing consumer choice does not change GT revenue recognition. Implementations: `market/models/choice.ts` and `market/models/logit-v3.ts`; focused evidence: `test/market/logit-v3.test.ts`.

**Daily order (GDD §§4.2, 4.13; contracts 0.10):**
1. Generate each cohort's standard-unit demand after modifiers, retaining division remainders. Optional `cohort.weeklyDemandByGroupMilliUnits` declares **cohort-total** weekly milli-units by comparison/use group (not per household, and not multiplied by `count` again). Content aggregates purchase opportunities, eligibility and regional fit before this fixed-point encoding; unlike use units never share a category quantity pool. `choiceNeeds` computes each group's daily whole units with BigInt numerator `weeklyMilliUnits × demandBps + carry`, divisor `7 × 1000 × 10000`, persisting the remainder in `v3:["daily-milli",cohortId,categoryId,groupId]`. Need rows include `comparisonGroupId`; pantry consumes/borrows only that same use group's needs. With the field absent, the historical category-demand/count path and equal distinct-use-group split remain unchanged for replay; that equal split is an **assumption**, not the heterogeneous Beta encoding. Whole-pack packing carry remains separate from daily milli-unit carry.
2. Open one finite cohort wallet per absolute week (household wallet × count; absent wallet = sum of unmodified envelopes). Apply category budget modifiers, allocate flexible money by declared weekly-demand priority, and proportionally cap reservations at the shared wallet. Unused money expires at week end. This priority uses demand units as an **assumption**, not a claim that different categories have commensurable real-world quantities. A substitute charges the **source** envelope/reservation and shared wallet, never newly created destination money. Each pack must fit the per-household `maxTransactionVnd`, regardless of the pooled cohort wallet.
3. Restrict physical reach to the cohort's cluster. Co-located outlets in that cluster form **one physical choice point**, with unioned assortments and pooled stock (overlap assumption until reach/route data exists). Nested choice first allocates between these points and no-buy, then between their product offers. Known zero-stock offers retain their initial attraction; only the retry requires positive stock.
4. Equivalent catalogue variants (same use, brand, category, standard pack size, reference price, quality and mix) and identical shelf fragments have one utility. Normalize mix within each brand/use at each point; normalize multiple price quotes for one variant, never count its sellers as additional attraction. Compare **price per standard unit** against the lowest catalogue reference price per standard unit in that use group (reference-anchor **assumption**; content should calibrate common use-group references). Product utility is price utility + `qualityBps/10000` + `brandWeightBps × brandAffinityBps/10000²`. Quality's direct log-utility scale is an **assumption**, pending calibration. Price β and all coefficients come from content; absent quality/affinities/brand/service/distance weights mean zero, absent λ means 1.
5. Point attraction = `(sum product weights)^λ × exp(service − distancePenalty)`. `storeChoiceLambdaBps` supplies λ; service is the category service weight times existing outlet affinity (maximum affinity across a co-located point, never summed). Distance is Manhattan map distance from optional cluster position, normalized by map width + height, times the regional distance penalty. This map normalization is an **assumption**; no household location means no distance penalty. A cohort cannot access another cluster without a future reach contract. No-buy has weight `noBuyWeightBps/10000` relative to one reference-weight point, independent of outlet/SKU/seller counts (outside-option **assumption**). It terminates the allocated needs and never becomes sales or retries.
6. Checkout caps whole packs by stock, source money, shared wallet and transaction limit. Packing remainders stay in bounded cohort/use carry. Shortages use content's same-point / other-point / defer / abandon basis points, exactly one retry. Missing substitution rules mean abandon, never a category-name fallback. A same-use offer is eligible; changing use group requires a **directed** `market.substitutions` edge, weighted by its bps. No recursive edge traversal. Failed retries terminate. Supplier attribution happens **after all choices**: identical suppliers split whole packs equally (an odd remainder differs by at most one), so adding sellers cannot perturb upstream RNG ties or inflate reach/demand.
7. Deferred needs have unique IDs, original source category/use, standard units, a capped budget, creation and expiry day. They return on the next processed day while within `maxDeferralDays`, then complete or terminate; they cannot defer again. They can cross a week boundary but do not create money in the new wallet. Expired and returned rows are removed. Existing loyalty is read, not learned: no calibrated loyalty-transition rule is supplied yet.

**SKU economics (F11/F12):** optional `sku.priceSensitivityBps` overrides cohort/category consumer beta before applying the sensitivity modifier once. Optional `sku.outletMarkupBps` overrides category markup for v3 reorder prices and opening GT quotes. Missing SKU overrides retain historical category fallbacks; v1/v2 model behaviour is unchanged. C12-03's gift override is 2,500-bps markup and 80,000 sensitivity, rather than the everyday category's 2,000/100,000. Distinct SKU sensitivity participates in equivalent-variant identity. Use-group/SKU seasonal calendars remain a separate unresolved integration, not implied by these economic overrides.

**Determinism and memory:** every allocation uses integer largest remainders with seeded ties. `priceMath: 'integer'` uses existing fixed-point ln/exp price weights plus the same fixed-point exp for additive utility and λ powers; quantization is 1/1,000,000 with the existing 1000× cap/floor 1. Float mode is explicit legacy-compatible math, not a claim of cross-runtime bit equality. Integer packs cannot promise strict per-seller price monotonicity after wallet/packing/retry rounding, so v3 does not make that registry claim. All arithmetic rejects unsafe integers/overflow. Choice state uses `v3:[...]` numeric carry keys for division/packing remainders and the current week's wallet/reservations. Typed `MarketMemory` rows are runtime-validated and travel as `input.memory`/`result.memory`; the runner stores them in `MatchState.marketMemory` (T271 replaced T269's `v3-memory:` carry encoding; no save ever held it). Old weekly keys and expired/consumed deferrals are not retained. Shelf/carry/memory snapshots are not mutated.

**Pantry (T270) inside v3:** `choiceNeeds(SellOutInput)` returns `{needs,carry}`; needs are cohort-total daily standard units after modifiers. `chooseDay({...input, memory?, needs?})` accepts pantry-adjusted needs and returns `{sales,unmet,carry,memory,stock}` (`stock` = shelves left after choices); it computes division remainders from the unadjusted schedule so the pantry debit is not reapplied to the remainder. Omitting a row from an explicit needs override means zero demand. The registered v3 wrapper runs, once per day, `choiceNeeds → advancePantryDay → chooseDay → extra pantry buys` and returns the typed memory. Extra buys happen only for categories whose content pantry rule has `maxWeeks > 0`, and only while a shelf price is **below the SKU's catalogue list price** (temporary price cut, GDD Hendel & Nevo row; this trigger is an **assumption** with no threshold number). They come from remaining stock (cheapest price per standard unit first; co-located outlets pooled; identical sellers split exactly via `splitSellers`), are capped by the category's remaining weekly envelope, the shared wallet and `maxTransactionVnd`, and are recorded once as ordinary sales. `stockpilePantry` then bounds them by `maxWeeks`, household capacity and SKU expiry (fresh goods reserve fewer days). Future needs are projected as today's pre-pantry **use-group** need repeated (**assumption**, no RNG look-ahead). `SellOutInput.endDay` is the inclusive match horizon: the runner always passes `config.weeks * 7`; both projected rows and reservations are clamped to it. Day 364 in a 52-week match therefore has no extra pantry purchases. `ShelfStock.lots` carries source `{id,qty,receivedDay,expiryDay}` rows for GT and owned shelves (owned quantities are limited to their FEFO service-capacity slice); local supply is explicitly fresh on the current day. V3 subtracts the **finally attributed** ordinary purchases from each source shelf in FEFO order, then purchases residual FEFO heads, splitting identical sellers only within available expiry tranches. Pantry expiry/debits are bounded by the actual purchased source quantities and expiry, never a renewed catalogue lifetime; an unpurchased short-lived head cannot be bypassed to buy a younger lot from the same shelf. Source snapshots are validated and never mutated. Optional seam fields let standalone legacy/injected callers retain their historical unbounded horizon/catalogue-lifetime assumption, but the authoritative runner never omits them. Ordinary consumed purchases never enter the pantry. Content without pantry rules or price cuts gives exactly choice + codec output.

New exports for the coordinator to wire at the package root: `logitV3`, `chooseDay`, `choiceNeeds`, `splitSellers`, and types `ChoiceInput`, `ChoiceResult`, `ChoiceNeed`. The registry already dispatches v3 through the existing seam; no server/harness default switch is requested. Full conformance, legacy replay hashes and 52-week performance/balance gates remain coordinator/Modal runs, not implied by focused unit evidence.

### Final scoring (T271)
Content with `scoringTargets` turns it on; legacy content leaves state and reports byte-identical. Each week `round.ts` appends one `MatchState.scoring.weeks` row per company from that week's ledger and totals (never the client): `shelfValueSold`; `totalMarketSellOutVnd` = every seller's shelf sell-out on the whole map **including local supply** (M11 denominator); `netProfitVnd` = the report's P&L accounts; `mandatoryOpexVnd` = debits to `wages` and `rent`, plus upkeep debits sourced **only from `lockTechCompany` billing postings** (paid or accrued), plus weekly fixed channel fees (not variable order fees or closing write-offs). Rerolls, IT-capacity upgrades and disposal losses remain P&L expenses, never mandatory upkeep; arrears settlement does not accrue them a second time. `operatingCashFlowVnd` = net cash excluding every entry touching `loan`, `interest`, `tech_asset` or `fixed_asset`, so financing, asset acquisitions and disposal proceeds are not operating flows; `debtServiceDueVnd` = outstanding principal plus accrued interest at a loan's due day (overdue debt is counted once at the start of the week). T240 accrues signed loans daily and automatically services due interest then principal from available cash, even after ERP downgrade. `scoring.companies` carries `tech_asset`/`fixed_asset` balances, the `loan` liability and the sticky insolvency verdict (a payable or loan due by the end of the previous round still open: two rounds unpaid, GDD §4.4; catalogue loan offers alone do not count as cash or clear insolvency). In the last week (`config.weeks`) `scoreFinalMatch` ranks the finished state and every player report carries the same `finalResult`; the server shows it from the saved report. Harness: `runMatch({ seed, content: betaContent(content), ...BETA_PRESET })`.

### Tech lifecycle in the round (T220)
Content with a `tech` section (Beta content versions only; `an-phu-beta`) opts in: `createInitialState` gives every seat a `techState` slice (capacity 1, empty bench, shop for week 1 from `config.seed`); legacy content has no slice and the validator rejects tech commands. Shared code: `sim-core/src/tech/lifecycle.ts` (`applyTechCommand`, `lockTechCompany`, `techEffects`), used by both `validate.ts` and `round.ts`, so a draft is accepted exactly when the round can apply it.

**Pinned weekly order** (round `w`, shop week = `w`):
1. **Validate** (PREPARE): tech commands replay in draft order on a copy of the slice and spend the same reserved cash counter as POs (`availableCash`), so several buys/rerolls cannot double-spend; a refund from a sale is spendable later in the same draft. `PAY_TECH_ARREARS` first releases the reservation of the payables it settles in **signed BigInt arithmetic before clamping**, preserving reservations for other obligations (500,000 cash − 400,000 arrears − 300,000 other reservations + 400,000 release leaves only 200,000 available, so payment is rejected).
2. **Lock** (`round.ts`, before day 1, ledger day 1): accepted tech commands in draft order — buy offer / direct ACTIVE, reroll, lock, focus, equip / unequip / sell, IT capacity, pay arrears.
3. Per company, in `techState` order: lift suspensions whose arrears are all paid → **bill upkeep** for every equipped, unsuspended product (catalogue star fee reduced by eligible highest-tier vendor `it_fee` vectors, composed exactly and capped/rounded once; this pays the week the portfolio takes effect, `w+1`). Unpaid → one arrear + one ordinary payable (`supplierId: 'tech_upkeep'`, `purchaseOrderId` = arrear id, due next week like other expenses) + suspension from `w+1`. The last match week bills nothing (no next week).
4. **Effects**: `techEffects(ctx, slice)` resolves equipment and vendor stacks for the slice's shop week. The state after step 5 therefore holds the effect set for `w+1` (effects start the week after lock); T240 must call it at the start of round `w+1`, **before** that round's commands. Not stored separately: it is a pure function of `techState` (request: a contract field if a persisted copy is wanted).
5. **Next week's shop** (`advanceTechShop`, a shop locked last week keeps its unsold offers).
6. Days: the AP loop pays a `tech_upkeep` payable like any other and settles the matching arrear (`settleTechArrear`); a sold SKU's payable stays and is paid without a slice change.

**Ledger** (decisions.md): purchase and upgrade = Dr `tech_asset` / Cr `cash`; sale = Dr `cash` (floor 40 %) + Dr `tech_fees` (rest) / Cr `tech_asset` (cost); upkeep, rerolls and IT capacity = Dr `tech_fees` / Cr `cash` (or `payable` when unpaid). Zero Beta balances are dropped after each round so persisted and live states hash alike.
### T240 — supported round integration (partial delivery)

At the beginning of operating week `w`, activate previously signed channels, then freeze `techEffects` from the previous lock **before any draft command**. Buying/equipping, selling/unequipping, and paying arrears in this draft cannot alter that week's operational entitlement or passive vector. Upkeep still prices the next locked portfolio. Round and validator pass `TechContext.business = { company, content, channels? }`; NPC tech policy preserves the same context. It requires only public content facts (`regions`, `categories`, `skus`, `clusters`, `outlets`, `suppliers`, optional channel catalogue) and channel exposure (`companyId`, `retailSites`, `onlineChannels`), not hidden cohorts/events/reach or private online-order origins. These facts are Zod-validated at the lifecycle boundary. `techApplicabilityKeys(content, business?, week?)` maps open region/category, compatible GT/signed retail, warehouse, category suppliers, admin endpoints, and activated D2C exposure. Marketplace alone never creates seller web/datacenter exposure. Missing business facts expose no scopes (ACTIVE purchases remain possible); no catalogue-wide applicability fallback exists. Admin staffing is a proxy for endpoint/network exposure until explicit IT assets are contracted. Initial pre-pick shops contain ACTIVE offers only; later rerolls/weekly refreshes use business exposure.

**Implemented:**
- WMS pick-capacity and eligible transport-cost vectors (including vendor vectors) apply once to each day's authoritative capacity/freight bases, after ordinary event modifiers. Freight savings do not affect rent or wages. There is no manufactured process loss/admin expense/delay-risk base.
- `DWH` collects own active weeks into `researchState` after settlement; ineligible weeks advance the cursor without fabricating observations, and downgrade retains existing history. `TechContext.research = {state,content}` supplies authoritative observations to shared shop/equipment eligibility. History means completed rows (`round < shop.week`) visible through the active owner's DWH star window, never `shop.week - 1`; absent/inactive DWH grants no history. Round effects use the same completed owner-view count. DWH locked in week 12 therefore cannot unlock Forecast in week 13. The report's category contribution is net revenue less COGS; gross revenue credits remain nonnegative in the research schema. External tech-owner/preview and NPC callers must preserve this optional context as well; missing context fails closed.
- DMS `SET_PRICE` uses `applyDmsCommands`; active locked DMS rights enable the stored per-SKU price in new quotes/public prices. Existing GT orders keep their signed price; downgrade falls back to the generic index without deleting saved overrides.
- `BORROW_LOAN`, `REPAY_LOAN`, `SET_CREDIT_LIMITS`, `PLACE_CREDIT_PO` share the pure internal `validate.ts` transition with the round. Authoritative offers, supply-modified supplier terms, credit limits/exposure, and the shared draft cash counter are enforced. `financeState` retains signed loans and PO credit terms; PO receipt uses its signed payment term even after downgrade. Repayment remains legal without ERP rights. `availableCash(state, company, finance?)` only uses explicitly supplied owner finance; legacy NPC callers retain conservative arrival-day reservation without reading hidden finance slices.
- Content opts setup into empty `channelsState`, `financeState`, and `researchState` independently. No optional fields are added for legacy content.
- Previously signed sites activate, incur their signed rent/fixed costs, and can close only when empty. Unpaid channel obligations become ordinary AP, never negative cash. Warehouse-to-owned-shelf transfers preserve FEFO cost/remainders and consume the same remaining picking capacity as GT. Signed GT deliveries take priority; owned allocation then uses `ownedStoreBps` of remaining stock, bounded by shelf/picking capacity. Owned shelves enter the **single existing market call** alongside GT/local shelves; site daily service is capped before market choice, with no extra retry pass. Direct sales recognize cash/revenue/COGS only at consumer sale. Gross receipts and owned closing shelf stock appear in weekly reports.
- Existing persisted online orders continue delivery, COD refusal/return, settlement, and return schedules even after channel closure/downgrade; returns precede same-day settlement. Persisted transit snapshots are authoritative, AR mirrors reconcile and settlement is collected once. Successful deliveries feed weekly sales totals; returns reverse accounting, while gross consumer sell-out/receipt metrics remain gross. No new dispatch path is enabled.

**Not complete / owner dependencies:**
- Shared `MatchState` has no DMS/ERP/HRMS advanced family-state slices; advanced local command schemas are not in `CommandSchema`. HRMS staffing/advanced content and the shared `marketing` ledger account are missing. Consequently advanced family automation and `settleHrmsWeek` are not wired; legacy payroll runs exactly once.
- New site opening is rejected until authoritative `staffRequired` is supplied by contracts/content. Do not infer it from available staff. `OPEN/CLOSE_ONLINE_CHANNEL`, `SET_ONLINE_PRICE`, `CLOSE_RETAIL_SITE`, and GT/owned-only `SET_CHANNEL_MIX` are supported; unresolved online costs throw, never become zero.
- **New online demand/dispatch is not integrated.** Nonzero marketplace/D2C channel mix is rejected. The market seam lacks cohort/demand-origin attribution plus occasion/reach and dispatch admission feedback; online must share the GT/owned wallet and its sole retry rather than running a second market call. A future dispatch must pass `matchWeeks = config.weeks` and shared remaining picking. No optional market seam or package-root export was added here.
- SCM/RPA operational bases and CRM/Camera/Cloud/iPaaS consumers remain unwired where the host has no authoritative losses/admin/retention/infrastructure/sync base. ROI reporting likewise needs a contracted destination. No fake zero-cost savings or arbitrary loyalty transitions were introduced.
- The harness's general inventory invariant currently sums warehouse lots only; its owner must include owned-shelf and unrecognized in-transit/refused stock before using it for channel-enabled policies (the focused T240 tests already check the extended sum).
- NPC callers must supply their own public business/channel exposure when asking for passive tech decisions. Missing facts conservatively disable passive benefits; ACTIVE purchases remain legal. Pure channel/risk policy tests bind subsystem validators; a separate integration regression binds the actual cumulative round validator and proves unsupported sites, online allocation and risk commands are not emitted. Risk round dispatch remains T241's responsibility.

**Delivery status:** T240 items 1–3 are partial; item 4 is verified only for the supported paths; item 5 is partial (no new GT/owned/online shared-demand test is possible without online dispatch). The resume fixes the prior 24 NPC failures: serial sim-core passes **67 files / 1,794 tests**, and the focused final public-context/T240 regression run passes **7 files / 96 tests**. Harness conformance passes **1 file / 272 tests / 40 skipped**, including unchanged legacy/an-phu-m1 goldens, the re-pinned an-phu-beta arrays, and JSON-persisted server-style parity; root workspace typecheck passes. The first conformance attempt hit its 10-minute process deadline; the completed retry took 658.75 seconds. Advanced family state/HRMS settlement remains T240c; no contract or market-seam changes are included.

Focused integration evidence: `test/tech-lifecycle.test.ts`, `test/finance-round-command.test.ts`, `test/t240-round.test.ts`, `test/t240-channels-round.test.ts`. The focused tests cover frozen rights, exact supply/loan postings, signed downgrade survival, GT/owned shared wallets, online order runoff, AP/cash/inventory conservation, and JSON/schema replay parity. This is not a claim that all five T240 numbered items are complete.

### T240b — research context fix and match-end evidence (partial)

`decideNpcTechCommands` now preserves `TechContext.research` when rebuilding its validated context. The regression proves a Forecast offer can be bought with four completed owner-visible observations and an active DWH, while absent/insufficient history or inactive DWH still fails closed; policy inputs are unchanged.

`test/t240-channels-round.test.ts` additionally exercises persisted order runoff through the final two weeks of **12-, 26- and 52-week** matches. Synthetic resolved channel costs/timings cover marketplace and prepaid settlement on the last day, a delivered marketplace return/refund after settlement on the last day, and refused D2C COD stock returning on the last day. Each case closes the channel, passes `matchWeeks = config.weeks` to the pure dispatcher, rejects a one-day-too-late dispatch without mutation, and checks balanced ledger, cash/AP/AR/inventory reconciliation plus JSON/schema replay hashes, ledger and reports each week. These are runoff tests, **not new round demand/dispatch** or full-duration channel-policy simulations.

**Outstanding interface/ownership requests (unchanged fail-closed behavior):**
- Site opening: `RetailSiteContentSchema` has no authoritative `staffRequired`, although `resolveSiteOpenings` requires it. Contracts/content must supply the requirement and its staffing-allocation semantics; do not substitute zero or available headcount. Round opening/contest and site-plus-tech reservation integration remain unimplemented.
- Online demand: `SellOutInput`/`ShelfSale` have no online reach/occasion, cohort/demand-origin attribution or dispatch-admission feedback. Market owners must implement an optional seam inside the existing shared-wallet choice and sole retry pass (or the coordinator must extend this task's ownership to the model files). A types-only addition or synthetic outlet cannot enforce those economics. No unused seam fields or second market pass are added.
- Reporting: strict `WeeklyReportSchema` has only combined revenue/sell-out metrics, not channel revenue rows. Contracts must approve an optional per-channel report shape before the runner can emit it; existing combined metrics remain available.

T240b item **3 is complete**; items **4–5 have additional evidence only for supported persisted-order paths**. Items **1–2 and the channel-row part of 4 remain blocked**. No contracts, pure channel modules or package-root exports changed.

Verification: focused channel/NPC run **2 files / 48 tests passed**; complete serial sim-core **68 files / 1,838 tests passed**; root workspace typecheck **exit 0**. Harness conformance **1 file / 272 tests passed / 40 skipped** (739.94 seconds); T240b item **6 is complete**. All existing legacy/an-phu-m1 and the three an-phu-beta `techGoldens` arrays pass as found in the working tree; this task did not need to re-pin them.

### What a model cannot do yet
- Keep individual household agents: v3 still batches cohort demand.
- Learn loyalty, model overlapping non-coincident catchments or channel habits/hours without content/contract inputs.
- Run outside TypeScript, or asynchronously. For Python or R: port the model (v1 is about 150 lines), or fit offline on exported data (below). A process bridge is not planned.

## Level 2 — whole engine
Implement `ResolveWeek` and `ValidateCommands` from `packages/contracts/src/engine.ts` and pass them to `buildServer({ engine })`. The state, command, report and ledger schemas in `packages/contracts` are the boundary; the server validates what you return. The harness (`runMatch`) is still bound to `@tc/sim-core`, so `checkInvariants` cannot yet run against a foreign engine — ask the coordinator before starting.

## Research use
What works today:
- `runMatch({ seed, weeks, content, player })` — a full match as data: weekly states, reports, ledger, accepted commands, hashes. `player.policy` is the strategy under test.
- `npm run plan -w packages/test-harness -- --region industrial --category C07 --price 95 --cover 14 --seeds 50` — one plan, many seeds, p10 / median / p90.
- `npm run sweep -w packages/test-harness` — 1000 seeds through the invariant checker.

Planned (T52): `npm run experiment -w packages/test-harness -- <name>`. An experiment is a TypeScript module in `packages/test-harness/src/experiments/` exporting `{ name, seeds, weeks, arms }`; an arm is `{ id, content?, model?, player? }`. Every arm runs on the same seeds. Output in `results/<name>/` (git-ignored): `rows.csv`, one row per arm × seed × week × company, and `manifest.json` (git commit, contracts and content version, model ids, seeds, arms, elapsed).

Rules for a result worth quoting:
- Paired seeds; change one factor per experiment; keep the manifest with the numbers.
- Re-run the baseline in the same session — numbers from different code versions are not comparable (GDD §4.11 has an example).
- Say whether events were on. Judge balance with events off.
- State the limit: parameters are game assumptions until calibrated on real sell-out data (GDD §4.10). The tool supports "under this model, policy A beats B"; it does not support claims about a real market.
