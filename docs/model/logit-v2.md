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

| Parameter | Value / source | Basis |
|---|---|---|
| Consumer β | `cohort.priceSensitivityBps / 10,000` | Cohort content; seeded from GDD §4.13, documented in `docs/seed-rationale.md`; no extra category β multiplier |
| Consumer price reference | `sku.shelfPriceVnd` | Validated SKU content, reference prices in seed rationale |
| Supplier price reference | `sku.wholesalePriceVnd` | Validated SKU content, reference prices in seed rationale |
| Offer utility | `-β × ln(max(price, 1) / reference)` | PLAN-MARKET §3.1; 1 VND comparison floor is a numerical assumption, not a checkout price floor |
| Weight scale / bounds | 1,000,000; min 1, max 1,000,000,000 | Quantisation and overflow-guard assumptions (T56); exponent capped at `ln(1000)` before exponentiation |
| Flat reach / SKU aggregation | One weight per distinct outlet/SKU/seller/price offer; λ = 1 | M1 approximation (assumption), same as v1 |
| No-buy weight | `content.market.categories[].noBuyWeightBps`; missing row/block = 0 | T56 assumption: 2,500 for C01/C07/C06/C16, giving 20% no-buy at reference; see seed rationale |
| Supplier β | `content.market.categories[].supplierBetaBps / 10,000`; missing row/block = 1 | T56 assumptions: C01 = 3, C07 = 2, C06/C16 = 2.5; see seed rationale |
| Local price/capacity | `content.market.localSupply` | Runner-owned, finite daily packs per SKU at price bps of SKU reference; all provisional numbers and cohort-demand derivation in seed rationale (assumptions) |
| Demand, wallets, packing | `cohort.count × weeklyDemandUnits[category]`, `cohort.count × weeklyEnvelopeVnd[category]`, `sku.pack.standardUnits` | Content, per-household interpretation from GDD §4.2/§4.3 and market seam |
| Days/week | 7 | GDD §4.3 |
| Stock-out splits: same outlet / other outlet / defer / lost | C01: 55/30/5/10; C07: 45/31/15/9; C06: 40/30/10/20; C16: 40/35/20/5; other categories use C07 | GDD §4.13; unknown-category fallback is an assumption inherited from v1 |
| Target cover / sales window | 14 days capped by `sku.expiryDays`; `min(absoluteDay, 7)` history days | GDD §4.10/§4.3; no dated sales in seam |
| Trial target | 1 pack per outlet/SKU | Assumption inherited from v1 |
| Shelf capacity / credit / storage | Outlet content, less pending stock/wholesale reservations; runner deducts invoices | Validated content, GDD §4.1/§4.6/§4.10 |
| Outlet cost markup | C01 15%, C07 9%, C06 15%, C16 18%; fallback 15% | GDD §4.13; C07 midpoint and fallback assumptions inherited from v1 |
| Shelf-price rounding | Nearest 100 VND, half up | Assumption inherited from v1; bigint intermediates and overflow rejection |
| Integer allocations | Largest remainder; supplied RNG rotates equal remainders | GDD §4.2; safe integer quantities and money required by contracts |

## Known limits and validation

- No pantry, cross-category budgets, distance, brand, quality, household agents or two-tier outlet-then-product choice. The flat offer model gives more visible offers more weight.
- No-buy is a constant reference-share assumption, **not a constant realised share at all prices**. It is not calibrated to real shopping data or inventory at home. Zero-stock known offers still influence choice before stock-out handling.
- Equal per-SKU local capacity is an aggregate heuristic; heterogeneous pack sizes, reach, affordability and company supply alter realised local share. A one-third capacity target is not evidence of a one-third sales share. T57 must calibrate it.
- Integer packs, quantised weights, sequential wallet use and bounded substitution can create small discrete effects; the monotonicity claim is exercised by the registered-model conformance cases, not a proof for arbitrary constrained inputs. Aggregate G1 elasticity is a separate runner experiment.
- Supplier β changes the split, not aggregate outlet target demand. Its anchored weights have the same continuous relative shares as normalised weights except at quantisation/clamp limits.
- Categories with no parameter rows deliberately fall back to no outside weight and supplier β = 1. v1 ignores these options even when market content exists; runner-injected local shelves affect either model.

Regression tests in `packages/sim-core/test/market/logit-v2.test.ts` cover anchoring/clamps, all-price increases with ample stock/wallet, reference no-buy share and discarded units, cluster reach/fragment aggregation, absent offers/parameters, one seller against a local shelf, supplier β and options-off equivalence. Existing market tests remain unchanged as the v1 regression proof. Harness conformance discovers v2 via the registry; runner golden hashes belong to T55.
