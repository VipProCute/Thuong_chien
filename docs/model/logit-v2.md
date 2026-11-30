# `logit-v2` — anchored price choice with a no-buy option

## Purpose and selection

T56 addresses the missing absolute-price response identified in `docs/PLAN-MARKET.md` §1 and §3.1. An offer at its SKU reference price has weight 1,000,000, independent of competing prices. A fixed outside-choice weight lets category purchases fall when all offers become more expensive. Outlet supplier sensitivity is category content rather than a fixed β = 1.

Registered as `marketModels['logit-v2']`, with `claims.priceMonotone = true`. Select it through `MatchConfig.marketModel`; **the default remains `logit-v1`** pending the coordinator's paired-seed G1 experiment after T55 and T56 integrate. This task does not establish G1 or calibrate market balance.

There is one implementation, not a copied model: `makeSellOutDay({ anchored: true, noBuy: true })` and `makeOutletReorderDay({ supplierBetaFromContent: true })`. The existing hooks are factories with all options off and remain the v1 baseline. Each mechanism can be disabled independently for ablation.

## State

Only the input/output `carry` map stores model memory, using the same keys and units as v1:

| Key | Value | Lifetime |
|---|---|---|
| `daily:<cohort>:<category>` | Standard-unit division numerator remainder, 0–6 | Passed to the next day |
| `units:<cohort>:<sku>` | Standard units insufficient for a complete pack | Passed to the next day |
| `wallet:<zero-based-week>:<cohort>:<category>` | Remaining integer VND envelope | Only the current week is emitted; reset on days 1, 8, … |
| `deferred:<due-day>:<cohort>:<sku>` | Whole packs deferred by a stock-out | Due tomorrow, retried once; expired entries dropped |

The runner persists carry across days/weeks (T55). No-buy allocations have no carry key and never enter deferred demand. Keys are bounded by content cohorts/categories/SKUs, not elapsed match length. RNG state belongs to the caller; the model uses only the supplied seeded stream.

## Sell-out: order within a day

1. Validate the day, carry amounts and supplied shelf values/references. Clone and aggregate identical shelf fragments, then sort by outlet/SKU/seller/price. The input is not mutated.
2. For each cohort and category in ID order, compute daily standard units from per-household weekly demand and the previous division remainder. Load its current-week wallet or initialise the per-household weekly envelope.
3. Find the cohort cluster's category offers, including supplied zero-stock offers. Compute anchored price weights. Sum these by SKU to form the category's SKU choices, also retaining SKUs with packing/deferred carry.
4. If offers exist and the category's no-buy weight is nonzero, append one outside choice with integer weight `floor(noBuyWeightBps × offerCount × 1,000,000 / 10,000)`, using `mulDivFloor`. Allocate today's category units by largest remainder with seeded tie-breaking. Ignore the outside allocation: it is not demanded, sold, unmet, deferred or carried. With no offers, keep v1's first-SKU unmet-demand path.
5. Add each SKU's packing remainder, convert whole standard-unit groups to packs, and allocate these packs across its shelves by anchored weights. Add yesterday's deferred packs as one-time retries, without exposing those already-demanded packs to no-buy again.
6. Buy subject to shelf quantity and the shared cohort/category wallet. Unaffordable demand becomes LOST. Split stock shortages once among same-outlet substitution, other outlets, deferred and lost demand. Substitution stays in the cluster/category and uses whole standard-unit-equivalent pack groups; every price-based reallocation uses anchored weights.
7. Emit sorted sales, stock-out/affordability unmet demand and the bounded next carry. The runner handles FEFO, inventory, local-supply replenishment, ledger, credit and reports.

At reference prices all offers weigh 1,000,000, so no-buy takes `w0 / (1 + w0)` and buying takes `1 / (1 + w0)`, up to integer rounding and pack conversion. Here `w0 = noBuyWeightBps / 10,000`. Away from reference, the no-buy **weight** stays fixed; its realised share changes with prices. Wallet and stock limits can further reduce buying.

## Outlet reorder: order within a day

1. Validate/clone the shelf snapshot, validate sales and open orders, and deduplicate supplier offers (reject conflicting prices for an outlet/SKU/seller).
2. In outlet ID order, reserve shared shelf capacity and wholesale credit for stock and undelivered orders. The runner projects credit net of outstanding invoices.
3. In SKU ID order, skip chilled products without chilled storage. Set target packs from recent sales and expiry-capped cover, or a one-pack trial if sales are zero. Deduct on-hand and on-order packs and cap by remaining room.
4. Read category supplier β and split required packs using anchored wholesale weights against the SKU reference wholesale price. Reserve capacity/credit in ascending supplier price, then use any leftover credit once more in that order.
5. Return integer order requests with the existing category markup and 100 VND shelf-price rounding. The runner owns fulfillment and all accounting.

## Parameters and sources

Values below describe the current content, not the superseded T56 provisional calibration. Every numeric choice without empirical calibration is an **assumption**. Line references are to `docs/seed-rationale.md`. The first table covers every content field read directly by `sellOutDay` / `outletReorderDay`; the second distinguishes runner-supplied inputs and constants from model-owned content parameters.

| Content parameter read by the model | Current value / interpretation | Source |
|---|---|---|
| `cohorts[].id`, `.clusterId`; `outlets[].id`, `.clusterId`; `categories[].id`; `skus[].id`, `.categoryId` | Stable IDs, cluster reach, category grouping and deterministic ID iteration; map coordinates and public profiles do not affect choice | GDD §4.1/§4.2; assumption: flat within-cluster reach |
| `cohorts[].count` | Industrial gate/dorm 2500/2100; residential cohorts 2500 each | seed rationale lines 127–128; assumption, quarter-size active catchments |
| `cohorts[].weeklyDemandUnits[category]` | Per-household standard units/week: industrial C01 8, C07 6–7, C06 3–4, C16 12–14; residential 8 / 4 / 5–6 / 18 | GDD §4.2/§4.13; seed rationale lines 67–68 |
| `cohorts[].weeklyEnvelopeVnd[category]` | Per-household VND/week, multiplied by count; one shared category wallet | GDD §4.2; seed rationale lines 69–70; assumption |
| `cohorts[].priceSensitivityBps` | Fallback consumer β = 10 (`100000 / 10000`) in all four cohorts | seed rationale lines 129–130; assumption, utility coefficient rather than measured elasticity |
| `cohorts[].priceSensitivityByCategoryBps[category]` | Overrides fallback, does not multiply it: industrial C06 β9; residential C01 β8; others β10 | seed rationale lines 338–341; assumption |
| `skus[].shelfPriceVnd` | Consumer anchored-price reference, positive integer VND | GDD §4.6/§4.13; seed rationale lines 34–57 |
| `skus[].wholesalePriceVnd` | Supplier anchored-price reference, positive integer VND | GDD §4.6/§12.3; seed rationale lines 34–57 |
| `skus[].pack.standardUnits` | Units/pack: C01 (1,3,6), C07 (1,1,30), C06 (1,4,1), C16 (16,40,25); controls packing and substitution conversion | GDD §4.6; seed rationale line 458; assumption for concrete pack mix |
| `skus[].expiryDays` | Cap outlet target cover at product shelf life | GDD §4.6/§4.10; assumption: content-specific shelf lives |
| `categories[].storage`, `outlets[].storage` | Chilled SKU reorders require chilled outlets; ambient reorders accept either storage | GDD §4.6; seed rationale line 33; assumption: storage mix |
| `outlets[].shelfCapacityPacks` | Shared stock + open-order capacity in packs, 6400–12000 after T57 | GDD §4.1; seed rationale lines 131–134; assumption: ×8 headroom |
| `outlets[].creditLimitVnd` | Shared wholesale credit; runner passes available credit net of receivables | GDD §4.10; seed rationale lines 135–139; assumption: 128M–320M headroom |
| `market.categories[].categoryId`, `.noBuyWeightBps` | C01 12000; C07 2500; C06 10000; C16 2500. Missing row/block = 0 | seed rationale lines 151–152, 464–471; assumption. At reference, outside share is `w0/(1+w0)`, not a fixed realised share |
| `market.categories[].supplierBetaBps` | C01 30000; C07 10000; C06/C16 25000; missing row/block = 10000 | seed rationale lines 153, 465–471; assumption |
| `market.categories[].outletMarkupBps` | Optional wholesale-cost markup; absent uses C01 1500, C07 900, C06 1500, C16 1800; unknown category 1500 | GDD §4.13; assumption: C07 midpoint and legacy fallback; T78 retains legacy markup (seed rationale lines 338–345) |

| Runner input / model constant | Value / interpretation | Source |
|---|---|---|
| Offer utility | `-β × ln(max(price, 1) / reference)`; reference offer weight 1000000 | GDD §4.2 price utility; assumption: absolute anchoring and 1 VND numerical comparison floor |
| Weight scale / bounds | Scale 1000000, min 1, max 1000000000; exponent capped at `ln(1000)` | assumption: quantisation / overflow guard |
| Flat reach / SKU aggregation | One weight per distinct outlet/SKU/seller/price offer, λ = 1 | assumption: flat offer model, not two-tier outlet choice |
| Outside-choice weight | `floor(noBuyWeightBps × offerCount × 1000000 / 10000)`; includes zero-stock offers; not deferred | assumption: reference-share outside choice |
| Days/week / outlet cover / sales window | 7 days; target 14 days capped by expiry; history divisor `min(day, 7)` | GDD §4.3/§4.10; assumption: undated recent-sales window |
| Trial target | 1 pack per outlet/SKU with no recent sales | assumption |
| Stock-out split: same outlet / other / defer / lost | C01 55/30/5/10; C07 45/31/15/9; C06 40/30/10/20; C16 40/35/20/5; unknown category uses C07 | GDD §4.13; assumption: unknown-category fallback |
| Retry / substitution limits | Retry tomorrow once; same category/cluster; whole standard-unit-equivalent groups; unaffordable demand is lost | GDD §4.2; assumption: bounded retry and integer substitution |
| Shelf-price rounding | Nearest 100 VND, half up, bigint intermediate; safe-integer VND/packs, overflow rejected | assumption; GDD §4.2 integer money/units |
| Integer allocation / RNG | Largest remainder; supplied seeded RNG rotates equal remainders; sorted IDs fix traversal | GDD §4.2; assumption: deterministic tie-break |
| Shelf snapshot, supplier offers, recent sales, open orders, carry | Day, outlet/SKU/seller IDs, shelf packs/prices, wholesale offer prices, sales packs and open-order packs/prices; wallet, daily/packing remainders, deferred packs | GDD §4.2/§4.10; assumption: numeric carry seam. Dynamic state, not additional fitted parameters |
| `market.localSupply[].clusterId`, `.categoryId`, `.priceBps`, `.dailyPacksPerSku` (runner-owned) | Finite local shelves per SKU/day; default price 8000, residential C01 8500 and in-flight residential C06 9300; capacities by cluster/category | seed rationale lines 154–158, 342–345, 450–452; assumption. T82's 9300 is explicitly unaccepted, not calibrated evidence |
| `scenarioStarts`, `MatchConfig.startWeekOfYear`, `seasons[].fromWeek/toWeek/scope/effects` (runner-owned) | Starts [44,1,14,30]; 52-week inclusive/wrapping calendar; effect targets demand/budget/sensitivity supplied as bps | GDD §4.2 seasonal demand; seed rationale lines 513, 521–532; assumption: fixed holiday/pay calendar |
| `events[].scope/weight/phases[].weeks/effects`, `eventRules.firstWeek/gapWeeks/warningAccuracyBps` (runner-owned) | Nine weighted definitions; first round 4; gaps 3–5; warning accuracy parameter 7000; public news is not a direct buyer-model input | GDD §8.1/§8.4; seed rationale lines 514–516, 536–550; assumption: concrete effects and frequency |
| Demand/budget/sensitivity modifiers, `modifierClampBps` (runner-owned) | Neutral 10000; multiply overlapping effects then clamp 5000–20000; demand scales units, budget initial wallet, sensitivity effective β | GDD §8.1; seed rationale lines 517, 532; assumption: bounds and multiplicative composition |
| Supply effects (runner-owned) | supplierCost/leadTime/deliveryCapacity/logistics alter incoming stock, costs and deliveries, not the logit formula | GDD §8.1/§8.4; seed rationale lines 545, 549–550; assumption: effect magnitudes |
| Other upstream scenario constraints (not read by the model) | Supplier cost/MOQ/lead time; pack capacity units; starting stock/cash/warehouse/outlets/workforce; wages/rent/logistics; receivable days constrain runner stock/credit | GDD §4.1/§4.6/§4.10; seed rationale lines 32, 58–62, 73–83, 123–150; assumption for concrete calibration |

T65 sensitivity measurements use the unchanged `logit-v2`, events on, paired seeds, the industrial/C07 G2 plan at price 100% and cover 14. The news arm changes cover by a fixed ±7 days using only targeted public WARNING/EVENT direction; MIXED and seasons are ignored, opposite signs cancel, and steps do not stack. A local observation adapter reproduces the server's owner projection (`newsFor` at the current round, capped at eight items); only that public news enters the strategy, never the schedule. Report-only fallback is tested but not used for the gate, since reports omit warnings and can retain an ending event. β ±20% scales every effective category coefficient through category overrides, since the fallback schema caps at β10. Demand ±20% rebases five households as one (`count / 5`, per-household demand ×4 or ×6, envelope ×5, matching regional household totals). Only aggregate demand changes, by exactly ±20%; aggregate wallets and β are unchanged. This relies on An Phú cohort counts being divisible by five (schema validation rejects unsupported counts), and on the current engine using counts only in demand/wallet products. G4.2 reports the median across paired seeds of `max(variantShare/baseShare, baseShare/variantShare)` at W12; 0/0 is 1 and a single zero is infinite. This task does not test B-5's additional λ/price perturbations. Until the shared runner accepts an events flag, its standard CSV/manifest are labelled events-off controls; the CLI summary writes the actual six events-on arms to `events-on.csv` and `events-on-manifest.json` in the same result directory.

## Known limits and validation

- No pantry, cross-category budgets, distance, brand, quality, household agents or two-tier outlet-then-product choice. The flat offer model gives more visible offers more weight.
- No-buy is a constant reference-share assumption, **not a constant realised share at all prices**. It is not calibrated to real shopping data or inventory at home. Zero-stock known offers still influence choice before stock-out handling.
- Equal per-SKU local capacity is an aggregate heuristic; heterogeneous pack sizes, reach, affordability and company supply alter realised local share. A one-third capacity target is not evidence of a one-third sales share. T57 must calibrate it.
- Integer packs, quantised weights, sequential wallet use and bounded substitution can create small discrete effects; the monotonicity claim is exercised by the registered-model conformance cases, not a proof for arbitrary constrained inputs. Aggregate G1 elasticity is a separate runner experiment.
- Supplier β changes the split, not aggregate outlet target demand. Its anchored weights have the same continuous relative shares as normalised weights except at quantisation/clamp limits.
- Categories with no parameter rows deliberately fall back to no outside weight and supplier β = 1. v1 ignores these options even when market content exists; runner-injected local shelves affect either model.

Regression tests in `packages/sim-core/test/market/logit-v2.test.ts` cover anchoring/clamps, all-price increases with ample stock/wallet, reference no-buy share and discarded units, cluster reach/fragment aggregation, absent offers/parameters, one seller against a local shelf, supplier β and options-off equivalence. Existing market tests remain unchanged as the v1 regression proof. Harness conformance discovers v2 via the registry; runner golden hashes belong to T55.
