# R30 — B-10 Hợp seats: non-opening D2C, C19 dominance, C18 accounting gap

## Decision

**B-10 is not demonstrated by this run. Do not tune away C18's apparent loss with a blanket fee/freight subsidy, and do not force D2C open on all seats. Fix the acceptance policy and retain a company-P&L reconciliation before another balance decision.**

1. Six D2C seats **never open**; this is policy non-exposure, not evidence that an open D2C channel has no demand. The conservative opening forecast explains five categories directly at catalogue prices; C18 needs its missing per-week guard inputs to identify the binding condition.
2. C19 has high-value diaper packs, wide procurement margins and an additional geographically broad sales route against a weak, tech-equipped GT control. Both online arms beat that control in all eight seeds. The artifacts do **not** show whether GT lost sales/stockouts caused that result.
3. C18 marketplace has **positive reported online contribution in every seed**, while incremental company profit is negative in seven. Its 15,996 orders are **not all small**: 2,782 are one-pack, and those 2,782 lose. Most of the company-profit difference lies outside the reported online contribution; calling all of it fees, spoilage or cannibalized GT would be unsupported.
4. No read-only analysis here establishes a policy patch plus one content scalar that satisfies every B-10 condition. The recommendation below is an implementation/measurement sequence, with one explicitly unverified content probe—not a claimed passing configuration.

## Evidence and definitions

Reviewed `AGENTS.md`, the current status, GDD D18/§4.12/§12.5 B-10, R29, `T398-b10-arms.md`, contracts, channel policy, experiment accounting, online engine and the relevant content/choice paths. This review changes only this document.

Saved evidence root: `I:/AnhTu/Side_Project/_tc_gha_out/b10h-1d60150/`.

- Merged `summary.json`, `rows.csv`, `weekly.csv`, empty `sites.csv`; per-seed manifests, logs and a retained run checkpoint.
- Eight manifests identify revision `1d60150`, contracts `0.12.16`, content SHA-256 `a726f2b5d9576b9ae5094cd8a7d7c45cce28742e1a9de2e775962d233aab7621`, fingerprint `f4545d27635d7fe291601fdc75c53023c2f9ebe18526d09a8e6b0b10c9f25fce` and 21 completed runs each: **168 runs = 8 seeds × 7 industrial seats × 3 arms × 52 weeks**.
- Configuration: logit-v3, integer prices, neutral outlet capacity, utility-v3 NPCs, events/risks off. Each shard log reports `beta-channels: 1 seeds, 7 seats, 21 runs`. No ANSI escapes were found in the supplied logs, so stripping them is a no-op.
- `Δ` below is the **paired total-company profit difference**, online arm minus GT, by seed. It is not online revenue or channel margin. Medians summarize those paired differences, not differences of independently calculated arm medians.
- `O` means `onlineContributionVnd`: selected online revenue/COGS/fees/fixed-cost postings, including D2C setup expense. It excludes shared operating costs, notably online order admin booked to `logistics` (`packages/test-harness/src/experiments/beta-channels.ts:73–80,213–218`).
- Orders in this table are **finalized lifecycle orders**, not all orders admitted during 52 weeks. “Small” means exactly **one sale pack**, not a low-VND basket (`packages/test-harness/src/experiments/beta-channels.ts:86–112`). A single diaper pack can be valuable.
- Weekly contribution/fee/profit fields are cumulative; do not sum them again across weeks. There are no owned stores in these arms; empty `sites.csv` is expected.

### Saved marketplace results

| Seat | Channels actually activated / 8 | Strict company-profit wins / 8 | Median Δ, VND | Finalized orders | Losing one-pack / one-pack orders |
|---|---:|---:|---:|---:|---:|
| C03 | 8 | 0 | −8,682,508 | 348 | 162 / 191 |
| C05 | 7 | 0 | −7,843,832 | 41 | 21 / 36 |
| C16 | 7 | 4 | +6,245,115 | 600 | 88 / 88 |
| C17 | 1 | 0 | 0 | 35 | 13 / 13 |
| C18 | 8 | 1 | −490,589,735 | 15,996 | 2,782 / 2,782 |
| C19 | 8 | 8 | +367,710,408 | 47,505 | 11,549 / 14,779 |
| C20 | 8 | 3 | −14,770,507 | 1,982 | 932 / 932 |

Source: merged `summary.json` B-10 section and `rows.csv`. C16 seed 4 activates marketplace in W45, finalizes no orders and still pays 1.6M fixed fees. C17 activates only in seed 2, W22. Zero medians and non-wins can therefore mean ties/non-exposure, not a balanced profitable channel.

D2C activates **0/8** on each of C03/C05/C16/C17/C18/C20; every such row has zero online contribution, setup and orders, and exactly ties its paired GT profit. C19 activates **8/8**, wins **8/8**, has median Δ **+361,755,210**, 30,082 finalized orders and **6,377 / 9,507** losing one-pack orders. Both per-arm and any-online non-dominance fail for C19 in the sampled seeds; this is not a theorem about every possible seed (`packages/test-harness/src/experiments/beta-channels.ts:310–342`).

## 1. D2C: never opened, not opened without demand

### Measured state

The six categories have blank `d2cUnlockWeek`, zero capex/fees/orders and no recorded channel-command blockers. Their final portfolios are `crm:1 dms:2 erp:2 tms:2`, not missing DMS/CRM. For example, C18 seed 1 D2C is already `crm:1 dms:2 erp:2` in W2 (`weekly.csv:627`), ends unopened and has exactly the GT company's 250,084,366 profit (`rows.csv:14–16`). A final portfolio does not prove uninterrupted active tech every week, but “the harness never bought CRM/DMS” is not the explanation supported here.

The paired policy intentionally buys CRM for all arms, including GT (`packages/test-harness/src/channel-player.ts:145–154`). The store-prerequisite tech loop also runs for these builds; only store opening is excluded (`:112–139`). Thus this is a **common-tech GT control**, not an optimized lean-GT strategy. Do not silently change only the control's tech in a remeasurement and call it the same comparison.

### Opening logic

`packages/test-harness/src/channel-player.ts:174–216` requires all of:

- Active DMS and CRM ≥1★, resolved costs, no existing non-closed D2C channel.
- Durable stock beyond signed GT commitments and two weeks of estimated GT cover; nonzero allocation after integer rounding.
- Cash after procurement/reserves sufficient for setup plus fixed fee.
- Forecast contribution over remaining weeks ≥ **2M × remaining weeks + 20M setup**.

The forecast is particularly restrictive: it uses observed **physical GT sell-through** bounded by a surplus-allocation estimate, then multiplies each SKU's count by `onePackContribution`. This assumes **one pack per order, a new D2C customer on every order, worst current warehouse lot cost, 2% returns and no inventory recovery on a return** (`:11–22,185–204`). It sums negative SKU forecasts as well as positive ones. An opening is not attempted when these policy conditions fail, so an empty blockers field is not a failed engine gate.

There is an additional forecast haircut worth checking: `bps` is already `floor(surplus × 10,000 / (7 × upper))`, but `weeklyPacks` then uses **surplus × bps × 7 / 10,000**, not the stock base used by the engine's daily allocation (`:195–198`). Ignoring rounding, that is approximately `surplus² / upper`; it can be much less than the surplus budget. This is conservative forecasting, not a dispatch/allocation safety failure. The saved traces cannot show how much it suppressed openings; an owner should reconcile the forecast against actual offer quantities rather than blindly replacing it with the warehouse-capacity upper bound.

At catalogue price and cheapest supplier cost, representative exact D2C opening proxies are:

| Seat | Eligible SKU example(s) | Forecast VND per one-pack/new-customer order, before fixed/setup |
|---|---|---:|
| C03 | 20-pack C03-02 | −1,270; other eligible SKUs also negative |
| C05 | Large C05-03 | −9,342 |
| C16 | 2kg C16-02 | −3,268; other SKUs also negative |
| C17 | C17-01 | −10,677; other SKUs also negative |
| C18 | Sachet / shampoo bottle / body wash | −28,332 / +23,716 / +10,262 |
| C19 | Small diaper / large diaper / wipes | +56,657 / +165,103 / −13,834 |
| C20 | C20-01 | −11,503; other SKUs also negative |

These are conditional arithmetic, not reconstructed weekly decisions. Formula: floor(`(p − ceil(0.02p)) × 0.98 − cost − 30,000 − 100`), with correct negative flooring. The 30,000 is packing 2,000 + freight 16,000 + acquisition 12,000; the 100 is expected return handling. Source catalogue/costs: `packages/content/src/beta-industries-01-10.ts:25–33,57–66`, `packages/content/src/beta-industries-11-20.ts:49–78,156–230`; terms: `packages/content/src/beta-channels.ts:18–20,61–64`. Actual lot costs/remainders can differ.

At those prices and supplier costs, C03/C05/C16/C17/C20 have **no positive eligible one-pack proxy**, so opening cannot pass this forecast. C18 has profitable bottle forecasts but a deeply negative sachet forecast; without the weighted counts, stock and cash guard values, the exact binding guard is unknown.

**Verdict:** no evidence of an engine/harness wiring bug that opens D2C and loses its orders. The non-opening is consistent with the deliberate conservative T398 policy. It is an **acceptance-policy coverage limitation** if used to infer D2C demand or profitable multi-pack/repeat economics. Actual acquisition is cohort-keyed, not charged on every repeat (`packages/sim-core/src/channels/online.ts:187–220,294–309`). Conversely, ignoring admin makes another part of the forecast optimistic. Neither observation licenses forcing all six channels open.

## 2. C19: valuable packs, broad reach, weak GT comparison

### Pack economics, not a special C19 online-demand multiplier

At catalogue price and the cheapest supplier, delivered/non-returned marketplace trading contribution is `price − 18% fee − COGS − 12,000 packing/freight`:

| C19 SKU | Standard units / warehouse space | Shelf price | Cheapest COGS | Marketplace one-pack contribution | D2C new / repeat contribution |
|---|---:|---:|---:|---:|---:|
| C19-01 diaper pack | 60 / 12 | 172,800 | 79,200 | +50,496 | +60,144 / +72,144 |
| C19-02 diaper pack | 88 / 18 | 388,800 | 178,200 | +128,616 | +172,824 / +184,824 |
| C19-03 wipes | 80 / 2 | 32,400 | 14,850 | −282 | −13,098 / −1,098 |

These illustrative trading margins exclude returns, admin, fixed/setup and GT opportunity cost; they are **not** the conservative opening proxies above. Catalogue/costs: `packages/content/src/beta-industries-11-20.ts:67–72,201–214`. Cheap/balanced/fast C19 costs are 55%/59%/63% of wholesale; C18 bottle costs are 72%/76%/80%. C19's large procurement spread is an existing balance assumption (`docs/content-beta/t262d-balance.md:76,97`), not evidence of a harness arithmetic defect.

High-value diapers amortize freight/acquisition much better than wipes or sachets. C19 also has large warehouse-space packs, so a GT warehouse/picking constraint is plausible, but the saved rows do not establish that it binds. Online shares warehouse stock/picking; it does not create free capacity.

Nor is online automatically the higher-margin route for the same sale: C19-02's reference GT wholesale minus cheap COGS is **145,800**, versus **128,616** marketplace trading contribution, before route-specific operating costs. Extra reach/volume and operational feedback matter.

### Reach is not a 6% sales cap

Industrial planned reach is **600 bps**, but residential/central/new-urban/suburban are **1,200/900/1,600/400**; immediate-use is zero (`packages/content/src/beta-channels.ts:3–9,79–85`). Choice restricts physical offers to a cohort's cluster, whereas online offers are not filtered to the seller's home region (`packages/sim-core/src/market/models/choice.ts:204–229`). Reach weights online attraction; it is not a quota saying 6% of the industrial company's sales can be online. An industrial seller can reach other regions' planned buyers. Physical and online purchases consume the same buyer wallets/envelopes (`:267–291`).

Therefore 47,505 marketplace orders do not establish an online demand percentage: orders are not packs/consumption units, customer regions are absent from the CSV, and the needed GT denominator is absent. Do not assume the GDD's separate waiting-time/higher-online-price-sensitivity descriptions are quantified in these results; the inspected choice path uses ordinary SKU/cohort price sensitivity.

### What the paired results prove—and do not

C19 marketplace activates in weeks **3,3,2,3,3,3,3,3**; D2C activates **22,13,12,12,13,9,12,9**. The GT controls lose money in **all eight seeds** (median **−210,289,571**). Their shared tech is costly: seed 1 spends **85.5M tech capex and 56.6M tech fees** in each arm (`rows.csv:17–19`). This makes the comparison narrower than “online universally dominates a sensible independent GT business.” All C19 terminal ranks are eighth despite beating the paired GT counterfactual.

Seed 1 gives an exact bridge:

| Arm | Company profit | Δ versus GT | O | Other-company-P&L change, Δ − O |
|---|---:|---:|---:|---:|
| GT | −180,310,244 | — | 0 | — |
| GT + marketplace | +149,877,736 | +330,187,980 | +429,538,284 | −99,350,304 |
| GT + D2C | +8,156,594 | +188,466,838 | +238,920,638 | −50,453,800 |

Source: `rows.csv:17–19`. The large positive online margin more than covers a deterioration elsewhere. This is **not** evidence of a pure additive route with unchanged GT/operating costs.

GT shipments precede online admission, and GT is subject to signed orders, shelf/credit, staffing and warehouse constraints (`packages/sim-core/src/round.ts:1137–1167,1278–1294`). T398 includes recent online deliveries in procurement (`packages/test-harness/src/channel-player.ts:161–169`), so the treatment also changes subsequent inventory decisions. However, these artifacts do not retain own GT delivered/sold packs, lost sales, stockout days, picking rejection counts, cohort demand served or rival occupancy. **GT under-service is a plausible explanation, not a measured finding.** Additional customers and substitution away from physical outlets are both possible.

## 3. C18: positive channel contribution, large loss elsewhere

### Correct the premise

Only **2,782 / 15,996 = 17.4%** of finalized marketplace orders are one-pack; all those one-pack orders lose under the harness's small-order accounting. It does not follow that all 16k orders lose. Multi-pack orders amortize the same per-order freight. C18's 2,000-VND sachet is eligible alongside 140,000/105,000-VND bottles (`packages/content/src/beta-channels.ts:66–76`; `packages/content/src/beta-industries-11-20.ts:61–66`). There is no minimum-basket command in the channel contracts (`packages/contracts/src/channels.ts:239–248`).

The cheapest sachet costs only 152, yet its one-pack marketplace trading contribution is **−10,512**. Shampoo/body-wash bottles yield **+22,160/+13,620**, before returns/fixed/admin. Small-basket losses are real; they are not the explanation for the entire company delta.

### Per-seed accounting bridge, VND

`R = Δ − O` is an accounting residual, not a causal GT-loss estimate. Compute it per seed; medians of components need not add.

| Seed | Paired company Δ | Reported online O | R: other-company-P&L change |
|---|---:|---:|---:|
| 1 | −465,903,858 | +52,734,824 | −518,638,682 |
| 2 | −515,275,612 | +49,709,488 | −564,985,100 |
| 3 | −423,580,900 | +43,504,360 | −467,085,260 |
| 4 | +397,559,944 | +478,608 | +397,081,336 |
| 5 | −593,275,644 | +82,899,792 | −676,175,436 |
| 6 | −591,701,296 | +70,562,168 | −662,263,464 |
| 7 | −552,988,032 | +60,551,936 | −613,539,968 |
| 8 | −182,565,120 | +72,163,288 | −254,728,408 |

Source: C18 triplets in `rows.csv:14–16,35–37,56–58,77–79,98–100,119–121,140–142,161–163`. Median O is **+56,643,380**, positive in every seed. Seed 4 is an important counterexample: +397.6M company improvement with only +0.479M reported online contribution. A rule “C18 online always destroys value” would discard the one strong win.

Seed 1 opens marketplace W10, finalizes 1,930 orders and pays **52,564,400** channel fees. Of that, **8.6M = 43 × 200,000** is weekly fixed; the remainder **43,964,400** is variable channel fees. Reported revenue less COGS before those channel fees is **105,299,224 = 52,734,824 + 52,564,400**. All these fees are already inside O; subtracting them again from Δ would double-count. The paired states match through W9 (`weekly.csv:686,738`), then diverge after opening. That establishes intervention timing, not the mechanism behind later divergence.

### Candidate causes and what is actually supported

- **Price/freight/platform fees:** the policy posts catalogue shelf price times the company's common price index; it does not optimize online price against order freight or foregone GT margin (`packages/test-harness/src/channel-player.ts:199,221–230`). Marketplace charges 18%, 2,000 packing and 10,000 freight, plus 200,000/week (`packages/content/src/beta-channels.ts:18–20,58–60`). These make sachet one-pack orders lose, but O remains positive after them. Across all eight seeds, the measured one-pack losses are bounded in magnitude by **2,782 × 17,000 = 47,294,000**; that cannot explain hundreds of millions lost per typical seed. This bound covers only the harness's measured small-order P&L scope.
- **Admin omitted from O:** every admitted online order incurs `tech.admin.variable` in logistics. The unmodified base is **10 minutes × 500 = 5,000/order**, reduced by applicable tech (`packages/content/src/an-phu-beta.ts:258–260`; `packages/sim-core/src/round.ts:747–755,1293–1294`). Small-order accounting also excludes it. For scale, 1,930 finalized orders × 5,000 is 9.65M, but finalized orders are not the admitted-order count: this is not a complete adjusted contribution or an upper bound on actual admin.
- **GT displacement / stock and cash feedback:** plausible. Online can change household purchases, procurement, stock, warehouse use and later GT supply. The current surplus reservation is an estimated cover, not proof that the treatment leaves future GT unchanged. The CSV has no GT account/volume bridge, so the −518.6M seed-1 residual must not be labeled measured cannibalization.
- **Spoilage:** C18/C19 catalogue expiry is **730 days**, beyond a normal 364-day match. Ordinary expiry is a poor default explanation for their contrast. Receiving damage/theft remain separate nonzero content bases; their actual differences are not retained here. Do not relabel all inventory losses as expiry.
- **COD/settlement:** D2C is not open on C18, and the actual D2C runner uses prepaid anyway. Settlement changes cash/working capital, not a second revenue recognition (`packages/sim-core/src/channels/online.ts:315–419`; `packages/sim-core/src/round.ts:1283–1287`).

**Should a sensible policy stop?** It should stop allocating stock to demonstrably uneconomic offers and close an uneconomic active channel instead of paying idle fixed fees indefinitely. But a stop-loss based solely on reported online contribution would **not** stop any of these C18 runs. A blanket C18 ban is not justified by this decomposition. First price/allocate against GT opportunity cost and reconcile admin/other-company effects; preserve the ability to keep profitable bottle/basket sales.

## 4. Smallest defensible next changes: policy first, then one content probe

### A. Policy-only first, unchanged content

The smallest coherent patch is local to the isolated-online branch, **not** a new engine rule or category exception. Its candidate parts, in priority order:

1. **Apply economic admission per SKU and to marketplace too.** At `packages/test-harness/src/channel-player.ts:195–212`, do not allocate merely because a durable surplus exists, and do not let marketplace bypass payback unconditionally. Exclude an uneconomic SKU from the projected offer/mix rather than letting its negative forecast poison profitable SKUs. Include the actual applicable admin cost and compare constrained stock/picking with attainable GT contribution; retain the existing signed-GT plus 14-day cover and cash/procurement reserves. C18's sachet is the obvious candidate to suppress, not every C18 bottle. Evaluate total-company Δ separately: a positive channel trading margin alone is insufficient.
2. **Use available own order economics rather than inventing profitable baskets.** `:11–22,185–204` may stay conservative before there is evidence, but once orders exist, use observed quantities and cohort-keyed new/repeat fees, actual lot COGS and return recovery. Observed multi-pack demand can justify an offer even when one-pack economics are negative. Do not replace “one pack” with an arbitrary assumed basket of two or waive the 12,000 acquisition charge on every first customer. For unopened D2C categories there is no own D2C history: retain a clearly reported no-open result unless a separately authorized, bounded pilot/forecast supplies evidence. A zero-exposure tie must not count as “profitable online.”
3. **Reassess active channels, not only opening.** At `:207–230`, current allocation continues whenever ready/resolved, even if payback later fails. Set that SKU's online mix to **0 bps** when its supported marginal economics fail; use the existing close command when prospective channel contribution cannot cover continuing fixed costs. Opening must recover **20M setup + 2M/week** for D2C or **200k/week** marketplace; continuation must not require recovering already-sunk setup a second time. Existing orders must finish normally. No hard-coded C18/C19 exceptions and no privileged paired-control state in the policy.

This is a candidate policy repair, not a claim that all weak categories become profitable. A common all-one-pack payback guard alone would merely turn many marketplace losses into unopened ties. Likewise, forcing D2C open, suppressing online only on one seed, or weakening GT to manufacture a non-win is not an acceptable gate fix.

The negative-small-order mechanism must remain: keep packing/freight/returns/fees and representative negative one-pack evidence. For example, current cheap-cost C18 sachet marketplace is −10,512 and C19 wipes is −282 before returns/admin. A sensible agent need not deliberately place losing orders; do not call zero observed small orders a successful small-order-loss test. No new minimum-order or bundle command is proposed; that would require an explicit contracts/coordinator decision.

### B. One existing content-number candidate, only after A

**Recommended production content change now: none.** If one numerical follow-up must be nominated, use the existing **industrial planned-reach seed `600 → 300` bps** in `packages/content/src/beta-channels.ts:4`, leaving every other value unchanged.

This is a **diagnostic probe**, not a demonstrated or mathematically minimal winning adjustment. It affects both marketplace and D2C attraction without subsidizing baskets, changing tech gates, changing supplier costs/GT opening inventory, or touching exposure probabilities. Per-order small-basket losses remain mechanically possible because fulfilment charges are unchanged. It is preferable to a blanket freight cut as a non-dominance investigation: freight subsidies would strengthen C19 too, and a marketplace-only fee change cannot address C19 D2C's 8/8.

Limits are material: this changes **industrial buyers' reach**, not exclusively industrial sellers; C19 can still serve buyers elsewhere. It can reduce weak categories' turnover and fixed-cost recovery, so it may worsen median profitability while failing to remove C19's 8/8. Do **not** halve forecast profits arithmetically or claim the result will be 4/8. The saved evidence cannot select an exact scalar that simultaneously fixes all seven categories.

The decision sequence is therefore **policy-only paired evidence → reconcile company P&L → consider this one-number probe if dominance remains**. If policy-fixed weak seats still cannot profit, revise the content candidate from that evidence rather than adopt this reach reduction by default. Neither this report nor an unopened-channel tie satisfies the requested acceptance conditions.

### C. Risks and evidence required before adoption

| Gate | Risk from policy/reach changes | Required follow-up by owners |
|---|---|---|
| B-1 | Channel opportunity changes can move NPC investment/allocation and profile advantage; lower reach affects all actors. C19's 8/8 treatment win is not the four-player profile-win metric. | Recheck profile win rates against the ≤40% gate. |
| B-2 | Less D2C turnover changes DMS/CRM usefulness, tech purchase timing and payback; a more realistic repeat-order policy can increase their value instead. | Recheck 55–70% tech win band and tier-1 median payback ≤6 weeks; keep common-tech and independently optimized-build comparisons distinct. |
| B-8 | D2C creates web exposure while marketplace does not. Changing opening/closure changes exposure and defense ROI even without touching security prices/probabilities. | Recheck correctly typed 1★ defense break-even and ≤10 percentage-point profile win-rate movement with risks enabled. This risk-off B-10 run cannot establish B-8. |

Canonical gates: `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:1146–1155`. NPC online decisions also use projected contribution (`packages/sim-core/src/npc/channel-risk-policy.ts:104–133,158–200`); a player-policy repair is not automatically an NPC repair.

## Owner handoff, verification and limits

Before any implementation, the affected surface is:

- Policy/helper: `packages/test-harness/src/channel-player.ts`; replenishment integration: `src/service-player.ts`.
- Callers/exports: `packages/test-harness/src/experiments/beta-channels.ts`, `src/experiments/beta-common.ts`, `src/index.ts`; preserve non-B10/default build behavior and the CLI's three B10 arms.
- Existing fixtures/tests to extend, not claimed run here: `packages/test-harness/test/channel-player.test.ts` (T398 surplus, D2C gates, replenishment and public-state fixtures), `test/beta-channels.test.ts` (paired strict wins, persistence, realized builds), `test/channel-match.test.ts`. A content probe reaches `packages/content/test/beta-channels.test.ts:241–245`.
- Keep contracts/engine untouched for a policy-only patch. Any new public forecast/order telemetry schema goes through the coordinator.

**Request to harness owner:** retain weekly opening-rejection reasons and inputs; own GT delivered/sold packs and revenue/COGS; online admitted/delivered/finalized quantities, revenue/COGS, return/cash timing and admin; stockouts/lost sales, picking/cash rejection counts and inventory losses split by cause. Reconcile these account totals to total-company P&L. Keep this attribution diagnostic separate from policy inputs; no hidden rival state or paired counterfactual leakage.

**Request to coordinator/content owner:** authorize future cloud-only paired policy-first runs, then a single isolated content probe if warranted; validate Hợp profitability, negative small-basket economics and per-arm/any-online non-dominance together, followed by B-1/B-2/B-8. Retain a lean-GT diagnostic separately if the common store-tech baseline is suspected. No local matches were run for this review.

**Verification:** static source/artifact inspection and conditional arithmetic only. No experiments, simulations, package tests or match-simulating tests were run, as required by R30. No code/content/dependencies/PROGRESS changes, commits or pushes. Causal GT/stockout/spoilage attribution, unseen guard values and all proposed counterfactual acceptance outcomes remain unverified.
