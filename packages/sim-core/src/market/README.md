# M1 market choices

The public seam is `types.ts`; content is already validated by the contracts/content boundary. Market calls validate numeric shelf/order/offer values and references, clone shelves, and never mutate input snapshots. Pass one market RNG stream for all companies together, not one call per company.

## Sell-out

- Cohort demand and envelopes are **per household**. Demand uses category standard units; a SKU consumes its integer `pack.standardUnits`. Daily division and incomplete packs retain their remainders in carry.
- `priceSensitivityBps / 10000` is authoritative. The category β seeds in GDD §4.13 belong in content; market does not multiply them into the cohort sensitivity again.
- Price utility is `-β * ln(shelfPrice / skuReferenceShelfPrice)`. M1 uses equal reach, a flat share rule (λ = 1), and weights quantized to 1,000,000 relative to the largest weight, with a minimum weight of 1. This is not the future versioned utility lookup table. Zero prices use a 1 VND comparison floor but remain free at checkout.
- The initial allocation includes explicitly supplied zero-quantity shelf entries. The round runner should retain them to model a known stocked-out offer. If a category has no shelf entries, its first SKU in ID order represents unmet demand.
- Four stock-out branches use the C01/C07/C06/C16 splits from §4.13. An unseeded category uses C07's 45/31/15/9 split. Failed substitute/other-outlet attempts become LOST, never cascade through another branch. Substitution stays in the category and cluster and exchanges only whole, standard-unit-equivalent groups of packs.
- Deferred packs return on the next absolute simulation day, once only; an unfilled retry cannot be deferred again. An expired carry entry is discarded. Weekly envelopes reset at absolute days 1, 8, etc.; no flexible cross-category wallet is modeled.
- There is no autonomous outside option or local supplier: the seam has no such offers. Adequate, affordable stock can satisfy all demand (including the contracts' 40-pack inventory fixture). Local supply can be included by the runner as ordinary attributed shelves once a company identity is agreed.
- Carry keys are internal: `daily:<cohort>:<category>` (division numerator), `units:<cohort>:<sku>` (packing remainder), `wallet:<zero-based-week>:<cohort>:<category>` (remaining VND), `deferred:<due-day>:<cohort>:<sku>` (packs). The runner must pass the result to the next day. The frozen seam resets carry each week.

## Outlet reorder

- Target cover is 14 days (§4.10), capped by SKU expiry days. Sales are averaged over `min(absoluteDay, 7)` days, including zero-sale days. The caller supplies only the last up-to-seven days of sales; the seam has neither sale dates nor an explicit observed-day count.
- With no sales, the trial target is one pack **per outlet/SKU**, not per supplier. No estimated stock-out uplift is possible because reorder input has no unmet-demand history.
- Capacity is shared across every SKU/supplier, subtracting current shelves and undelivered open orders. Credit reserves the wholesale value of undelivered open orders and new requests, across all suppliers. Existing receivables and outlet cash are unavailable in this seam; the runner must reduce `creditLimitVnd` by outstanding invoices in its input projection if those also consume credit.
- Supplier attractiveness is inverse wholesale price (β = 1), split by largest remainder; unused credit is tried once more in ascending price order. SKU competition for constrained space/credit uses stable SKU ID order, not a future expected-margin optimizer.
- Markups are 15% C01, **9% C07** (midpoint of the 8–10% seed), 15% C06, 18% C16 (§4.13). Unknown categories use 15%. As requested by T02, these are cost markups, not a gross-margin division. Shelf prices round to the nearest 100 VND, half up, with bigint intermediates and safe-integer overflow rejection.
