# R20 — Price dominance: supply censorship, substitution and the wrong control player

Date: 2026-12-04. Review only; no engine, content or harness changes and no new simulations.

## Executive answer

**Do not recalibrate all consumer β values from these rows.** The supplied experiment does not use `service2`: every price arm uses the historical **baseline `playerCommands`**, and the NPC model is **utility-v2**. The experiment therefore combines price response with an obsolete replenishment policy. It also differs from the utility-v3/service2 NPC-strength experiment whose result motivated R20.

There are at least three separate mechanisms:

1. **Supply and policy censoring:** C01/C03/C06/C07 have low served-demand scores and highly non-monotone or nearly flat annual sales. Baseline orders from last week's deliveries, takes the first supplier and allocates stock/PO space sequentially; it never replaces departing staff. C15 adds a severe short-life/over-ordering/working-capital problem. These are not identifiable demand curves.
2. **Substitution and pack-mix effects:** high reported fill is not proof of unconstrained own supply. C08 has a particularly strong warehouse-batch signature despite reasonably high fill. C18 is **not** a flat/inelastic 95→110 case in the supplied log: its pack elasticity is **−4.9189**, but 100→105→110 is non-monotone. Neither C18 nor C20 supports fitting a single smooth β from heterogeneous pack totals.
3. **Profit response is not the same gate as quantity response:** the NPC-strength result in residential-C11 can be consistent with an own-price elasticity around **−1.29**, already inside G1, while p110 increases profit. An elasticity band alone cannot establish G2's interior profit optimum.

**Exact binding limits cannot be assigned causally to all 20 seats from this CSV.** It has no SKU-resolved POs/receipts, warehouse capacity-unit occupancy, effective daily picking, GT requests/admissions, expiry or choice shares. The table below names the leading constraint/mechanism per seat and explicitly distinguishes evidence from hypotheses. Claiming that every low-fill seat is warehouse-bound, or every high-fill seat has insufficient β, would exceed the evidence.

## 1. Evidence and measurement audit

### What actually ran

- Source archive: **4441e28**, according to `logs/r20/run-4441e28-price-response-csv.log:2`; the archive manifest itself says `gitCommit: "unknown"`, not a verified Git checkout identifier.
- `logs/r20/manifest.json`: one paired seed (**1**), **20 seats × four arms = 80 matches**, each 52 weeks, logit-v3, integer prices, neutral capacity, state rules v2, **utility-v2** NPCs. Effective events are **off**; the experiment removes seasons/events and risks (`packages/test-harness/src/experiments/beta-common.ts:81–85`). The preset's `events: on` is not the effective run setting.
- All four `playerPolicies` are **baseline** (`manifest.json:170–175`). `beta-price-response.ts:21–22` never supplies `arm.player`; `beta-common.ts:111` selects `playerCommands` when it is absent. There is currently **no supported `beta-price-response --player service2` CLI**: `experiment-cli.ts:42–47` rejects that flag/model override for this experiment. A harness change is required before recommending such a command.
- All seven NPCs in each sampled p100 opening are **central_market-C19 at p110**, not competing firms in the player's sampled seat; see the W1 rows, e.g. `rows.csv:419–425`, `17059–17065`, `30371–30377`. None of the 20 sampled seats is central_market-C19. They can affect shared household wallets in their own catchments, but are not seven substitute suppliers in industrial-C11 or residential-C02. Local supply remains the relevant direct competitor.
- The strength result instead uses **service2 + utility-v3 + rotated profiles + public-best residential-C11**, on commit **4500c6e** and four seeds (`docs/content-beta/npc-strength-4500c6e.md:3–13`). The supplied price-response CSV has **industrial-C11**, not residential-C11. These are not paired causal controls.

### Definitions and limits

- Annual **Q** is W1–52 `gtPacksSold`: supplier-attributed consumer GT sell-out, not warehouse shipments. Annual Q and 95→110 midpoint elasticities below are the existing experiment's output (`run-4441e28-price-response-csv.log:87–108`).
- `E = [(Q110−Q95)/((Q110+Q95)/2)] / [(110−95)/102.5]`. Strict falling Q at **every** step is a separate condition; being inside the endpoint band does not suffice (`beta-price-response.ts:5–18`; `docs/PLAN-MARKET.md:43–44`).
- `fillBps` is a **player-sell-out-weighted market score**. Each underlying cluster/SKU score is **all sellers' sold/(sold + reported LOST)**, not own GT-order fill, own lost demand or staff utilization (`packages/sim-core/src/round.ts:1500–1503`; `beta-common.ts:134–154`). No-buy and heterogeneous units further prevent treating `1−fill` as own missing packs. High fill can reflect local supply or a changed SKU mix.
- For reproducibility without pretending to have recomputed an aggregate, the table uses **exact p100 W25 and W52 fill snapshots**, expressed as percentages. W25 is a representative midyear observation; W52 also exposes tail staffing effects. They are **not** W4–52 weighted averages or a replacement G2 statistic. The read-only Python aggregation requested during this review required approval and **did not execute**; annual weighted fill/cash minima were not recomputed. Approximate weighted fills in the task brief are not relabeled as verified calculations.
- Cash below is an end-week observation, not spendable cash after payroll, pending POs and other reservations. Positive cash cannot by itself rule out a binding procurement budget.
- Quantity counts **sale packs**, not equivalent use units. C18 sachets and 600ml bottles differ **100×** in standard units; C20's 6-roll pack, 180-sheet box and 100-sheet roll also cannot be treated as interchangeable packs for structural elasticity. Preserve G1's existing pack diagnostic, but add per-use quantities and fixed-reference value before calibrating.

## 2. Per-seat diagnosis

Fill columns are **p100 W25 / W52**, not annual averages. Q is annual p100 packs. **D** = demand/substitution is the leading explanation; **S** = supply/policy censorship is the leading explanation; **M** = mixed or unidentified. These labels are diagnoses to test, not measured counterfactual decompositions.

| Sample seat | Annual Q100 | Fill %, W25 / W52 | E95→110 | G1 sample | Leading constraint/mechanism and confidence |
|---|---:|---:|---:|---|---|
| industrial-C01 | 630,417 | 28.30 / 17.69 | +0.0777 | FAIL | **S:** replenishment/warehouse-position and SKU allocation; late picking/headcount. W25/W49 sell 16,500, W51/W52 exactly 8,750. Historical R15 independently isolated space, then picking, on older content; current relative contributions remain unmeasured. |
| residential-C02 | 707,324 | 76.12 / 43.31 | −0.0120 | FAIL | **M/S:** weekly inventory/staff feedback, not demonstrated weak consumer β. Every SKU footprint is one unit; W49→W52 packs 13,070→5,340 and fill falls. The p105 trough and p110 recovery require SKU/receipt/staff traces before assigning demand elasticity. |
| central_market-C03 | 606,409 | 39.50 / 29.92 | −0.2188 | FAIL | **S:** replenishment and constrained SKU mix, with late picking. W49 packs 18,076 can include pre-existing shelf stock; it does not prove picking above 17,500. W52 remains low-fill with 1,048M cash: cash exhaustion is not the evident tail problem. Space vs daily supply timing not separable here. |
| new_urban-C04 | 384,687 | 88.03 / 88.03 | −1.4964 | PASS | **D:** stable mid/late-year fill and falling Q at every price step. No annual binding supply constraint established; early working-capital/startup effects remain possible. |
| suburban-C05 | 568,207 | 77.30 / 69.83 | −0.2268 | FAIL | **M:** SKU/pack substitution plus baseline restocking; footprints 1/2/4 units. Fill alone does not isolate demand. 95→110 packs fall only 3.3%; distinguish inventory-position cap from finite-local retry recapture before raising β. |
| residential-C06 | 779,645 | 68.68 / 55.66 | −0.0851 | FAIL | **S:** high pack throughput plus stock/PO-position space; later picking. W49 packs 15,633 versus initial 17,500 weekly picks; W52 11,511 may include shelves. Chilled shelf eligibility and 1/3/1 footprints compound mix limits; no evidence that supplier MOQ is the annual bottleneck. |
| residential-C07 | 591,232 | 58.09 / 32.28 | +0.6281 | FAIL | **S:** replenishment/staff saturation and price-dependent policy path. W25/W49 exactly 17,500 retail packs; W51/W52 exactly 8,750. Annual p100 = p105 Q despite different prices, while p110 sells more. Not a usable uncensored demand estimate. |
| central_market-C08 | 121,108 | 71.55 / 75.29 | +0.0288 | FAIL | **S/M:** bulky warehouse batches, first-SKU policy and mix. A 5kg pack uses **10 units**, so 24k holds only **2,400**. Repeated weekly wholesale revenue **201.6M = 2,400 × 84,000** is a strong batch-cap signature; SKU-resolved deliveries/stock are needed to prove it. High fill does not rule it out. |
| new_urban-C09 | 288,217 | 85.42 / 85.49 | −1.4000 | PASS | **D:** stable mid/late supply score and monotone annual price response. No binding warehouse/staff/cash limit demonstrated. |
| suburban-C10 | 182,062 | 90.28 / 90.25 | −3.7761 | FAIL | **D:** excessive measured endpoint pack response, just beyond the lower band; Q falls at every step. Check per-use mix, local share and wallets before reducing sensitivity. Increasing β globally moves this seat in the wrong direction. |
| industrial-C11 | 425,073 | 78.97 / 78.97 | −0.8185 | FAIL | **M/D:** high/stable p100 fill, but startup/mix or policy response makes p95 Q **395,088**, below p100 **425,073**. Endpoint band passes; strict monotonicity fails. This seat is not the residential-C11 strength case. |
| residential-C12 | 432,978 | 80.57 / 80.57 | −2.4922 | PASS | **D:** monotone annual response. Everyday/gift use groups and the gift-specific β must remain separate. No binding supply ceiling established. |
| central_market-C13 | 419,080 | 82.84 / 80.86 | −0.8673 | PASS | **D/M:** monotone, but p95→p100 changes just **153 packs** (0.0365%). Near-flat first step can hide supply effects; do not label robustly uncensored from endpoint band alone. |
| central_market-C14 | 101,929 | 82.52 / 82.78 | −2.2170 | PASS | **D:** monotone response with stable supply score. All packs footprint 3; compatible frozen outlets exist in this offered seat. No evidence of a binding MOQ/lead/staff cap. |
| suburban-C15 | 293,458 | 58.28 / 52.81 | +0.4712 | FAIL | **S/M:** expiry and weekly over-ordering, then working-capital scarcity; footprints 2/2/4 and shelf lives **3/7/10 days**. W25 cash **99.7M**, profit **−39.94M**; W52 cash **61.9M**, profit **−21.08M**. This baseline failure does not overturn service2-based positive-seat coverage. Exact spoilage vs budget contribution is unavailable. |
| industrial-C16 | 394,597 | 83.30 / 98.64 | −0.6358 | FAIL | **M:** pantry threshold, bulky 2/4/2-unit mix and weekly restocking versus demand recapture. Endpoint only slightly too flat; p100 and p110 W52 have nearly equal packs (**6,029 / 6,073**) despite very different fill weights. Need per-SKU flow, not automatic β inflation. |
| residential-C17 | 120,430 | 89.09 / 89.09 | +0.4426 | FAIL | **M:** pack/mix and policy path dominate endpoint sign; 4/2/1 footprints. p100 repeatedly sells **2,268/week**, while annual p105/p110 rise. Neither staff nor cash exhaustion is established; first-SKU inventory-position targeting is a candidate. |
| central_market-C18 | 307,872 | 100.00 / 100.00 | −4.9189 | FAIL | **M:** major sachet/bottle/use mix and price-regime discontinuity, not “inelastic at all prices.” Annual p95/p100/p105/p110 Q = **666,953 / 307,872 / 354,776 / 313,920**. At W25 p95 sells **13,526** for **20.7M wholesale revenue**, versus p100 **5,860** for **168.3M**: unit totals conceal radically different baskets/inventory timing. |
| new_urban-C19 | 52,186 | 81.03 / 81.01 | −2.1179 | PASS | **D:** monotone annual response with stable fill; 12/18/2-unit footprints mean bulk stock remains worth tracing, not a proved constraint. NPCs selling central C19 do not share this region's physical choice points. |
| suburban-C20 | 61,413 | 100.00 / 100.00 | −1.0227 | FAIL | **M:** pack/use mix and inventory feedback; Q **74,771 / 61,413 / 48,849 / 64,360** fails the last step despite an in-band endpoint. W25 p100 **1,136** vs p105 **896**, both fill 100%; not enough to identify a single demand β or a physical bottleneck. |

**Only six of twenty samples meet both recorded G1 conditions:** C04, C09, C12, C13, C14, C19. C11/C20 have in-band endpoints but fail monotonicity. C10 is too elastic by the pack diagnostic; C18 is too elastic over the endpoint **and** non-monotone inside it. The brief's preliminary “well-supplied but inelastic” list is not a causal classification supported by these artifacts.

CSV anchors: p100 W25 rows start at `rows.csv:610` and advance by seat; p100 W52 rows include `826`, `10810`, `12474`, `24122`, `29114`, `32442`. The original log retains all four annual quantities for every seat.

## 3. What a sensible player can do — and what is actually available

### Baseline is not service2

`packages/test-harness/src/match.ts:59–91`:

- Targets **14 days of last delivered packs**, not lead time + review + safety cover, and cannot distinguish low sales from absent supply.
- Reserves space for **all on-hand warehouse stock plus all inbound POs**, irrespective of receipt timing; then buys sequentially in catalogue SKU order.
- Uses the **first** matching supplier, which is the economy/cheap supplier in these catalogues. C01 economy lead is 4/4/5 days, C03 5/5/5, C06 4/4/5, C07 5/5/6. The 14-day target does not separately account for those leads.
- Has **no HIRE command**. Attrition is 100 bps/week with carried fractional heads (`beta-operations.ts:80`; `tech/hrms.ts:785–799`); two warehouse workers can fall to one late in the year.

`packages/test-harness/src/service2-player.ts:14–18,23–59,61–98,101–140` improves all of those except the fundamental stock-plus-pipeline reservation convention:

- Estimates from **own sell-out + outstanding own GT remainingQty**, falling back to opening stock after zero observations.
- Replaces forecast departures to maintain **starting headcount**, not demand-sized headcount. It does not expand throughput beyond the starter workforce.
- Checks whether each supplier arrives before the projected stock gap; picks cheapest timely supply, otherwise fastest.
- Uses `target = ceil(weeklyEstimate × (lead + 7 + coverDays)/7) − stock − pending`, then shares constrained cash/space across SKUs in MOQ batches.
- Still has only one week's observations; outstanding requests may reflect accumulated backlog rather than steady demand, late inbound stock is netted from the target without separate bridge sizing, and **cover14 is not capped by shelf life**. None of those remaining limitations was isolated by this CSV.

### Space, turns and staffing arithmetic

A **24,000-capacity-unit warehouse is not a 24,000-pack warehouse**. A 5kg rice pack consumes 10 units, large diapers 18, versus one for a small water bottle. Count warehouse and pipeline space in units; count picking in packs. Opening GT shelves and ending shelf changes mean annual retail Q is not exactly annual warehouse throughput.

The following is an intentionally conservative **pack-mix bound**, not a reconstruction of actual occupancy. It multiplies annual p100 retail Q by the smallest/largest footprint in that category. The annual flow-equivalent turns are `Q × footprint / 24,000`; actual turns require SKU delivery quantities plus opening/closing stock and spoilage.

| Supply-suspect seat | Annual Q100 | Footprint range | Annual capacity-unit flow equivalent | Equivalent 24k turns/year |
|---|---:|---:|---:|---:|
| industrial-C01 | 630,417 | 1–4 | 630,417–2,521,668 | 26.3–105.1 |
| central_market-C03 | 606,409 | 1–2 | 606,409–1,212,818 | 25.3–50.5 |
| residential-C06 | 779,645 | 1–3 | 779,645–2,338,935 | 32.5–97.5 |
| residential-C07 | 591,232 | 1–2 | 591,232–1,182,464 | 24.6–49.3 |
| central_market-C08 | 121,108 | 2–10 | 242,216–1,211,080 | 10.1–50.5 |
| suburban-C15 | 293,458 | 2–4 | 586,916–1,173,832 | 24.5–48.9, **before spoiled stock** |

At **one full 24k-unit turnover/week**, capacity × turns is **1,248,000 units/year**: 1,248,000 one-unit packs, 416,000 three-unit packs, or 124,800 ten-unit rice packs. This is a benchmark, **not an engine-imposed annual maximum**; faster turns can exceed it, and retained stock/pipeline can reduce it. C08's 121,108 annual packs are close to the **all-5kg-rice benchmark**, making SKU flow essential. Conversely C01's observed packs are not enough to prove a physical 24k warehouse inadequate for an efficient low-footprint, fast-turn policy.

Service2's desired coverage explains why more space can still help that specific policy. With a representative **five-day lead + seven-day review + 14-day safety cover = 26 days**, post-order desired stock-plus-pipeline is about **annual capacity-unit demand / 14**. Even C01's one-unit lower bound needs about **45,030 units** to hold that entire target at the observed throughput; C06's lower bound about **55,689**. That is **policy-target capacity**, not a measured physical minimum and not permission to double content again. Shorter cover, less conservative ETA-aware reservations or faster supply can substitute for storage. Applying 26-day cover to three-day vegetables is plainly inappropriate.

Initial picking is **2 × 1,250 × 7 = 17,500 packs/week**, **910,000/year** if both staff stay productive all 364 days. One head gives **8,750/week**, matching the C01/C07 tail. Sales capacity starts at **2 × 8 = 16 outlet visits/day** for 12 opening partners; it is not a packs/day cap. After losing a salesperson, eight daily visits may delay replenishing 12 outlets, but does not prove an annual sales-staff bottleneck. Use effective daily visits/picking, not annual averages, to size staff. A player should maintain staff and add warehouse staff only when **stock is available and daily picking is saturated**; service2 only does the maintenance part.

R15 is evidence for the earlier content/policy, not a current counterfactual: 12k→24k raised fill **38.34→51.76%** and profit **42.35→320.82M**; doubling picking productivity at 12k gave only **38.52% / 50.00M** (`docs/reviews/r15-beta-bottleneck.md:20–39`). Its later warehouse-x2 picking plateau proves the bottleneck can move. The coordinator's ruling explicitly says **policy before another capacity increase** (`docs/content-beta/decisions.md:82–84`).

### Available decisions and blockers

1. **Today:** competent manual/owner-visible replenishment, faster suppliers where worth the cost, lower fresh-goods cover, and legal HIRE to maintain or expand productive staff. Compare real hiring fees and regional recurring wages; no free doubled productivity assumption.
2. **More warehouse:** the pure ERP primitive exists (`tech/erp.ts:362–390`), but **`BUY_ERP_ASSET` unconditionally rejects because no content warehouse offer exists** (`validate.ts:370–374`; finance ruling in `decisions.md:49`). A player cannot currently buy their way out. Supplying validated, priced offers and wiring authoritative assets is an owner request, not a workaround available to service2.
3. **ERP auto-PO:** requires active **ERP 3★**, explicit replenishment policy and real acquisition/upkeep costs. It runs **once at weekly lock**, before the day loop (`round.ts:647–705`), not continuously each day. It therefore does **not** remove the seven-day review interval or create picking/warehouse capacity. The planner includes inbound POs (`tech/erp.ts:519–527`). Measure it as a paid automation treatment, not a supply rescue assumed to be free or daily.
4. **Cash/credit:** only use borrowing/supplier credit when a traced spendable-cash cap binds. Most sampled p100 end-year cash balances are hundreds of millions to billions; the conspicuous exception is C15. Giving every seat more cash/credit would not diagnose or fix a physical bottleneck.

## 4. Reference-price demand response and the right knob

### Structural derivative is not observed fulfilled-pack elasticity

V3 uses power price weights, `w ∝ (price-per-use / reference-per-use)^(-β)`. The sensitivity value **100,000 bps means β = 10**, not 0.1 or a 10% elasticity. The reference is a common use-group catalogue anchor, not the current minimum seller price; it does not multiply β in the logarithmic derivative.

For a smooth first-choice calculation with wallets/stock/retries/rounding held non-binding, let **t** be an offer's within-point probability, **s** the physical point's unconditional probability, and **λ** the region's store nesting coefficient. A single repriced offer has:

`ε_offer = −β × [1 − t + λ × t × (1 − s)]`.

For a firm changing all its offers with common β, let `T_Fg` be its within-point share at point g and `P_F = Σ_g s_g T_Fg`. Holding quote identities fixed:

`ε_firm = −β × [1 − (1−λ) × (Σ_g s_g T_Fg²)/P_F − λ × P_F]`.

When each affected GT point's assortment belongs entirely to that firm, this reduces to:

`ε_firm = −β × λ × (1 − P_firm)`.

The latter applies to isolated-firm GT points facing separate local points, under the stated smooth/non-binding assumptions. This firm-wide derivative is not the single-outlet derivative: switching between the firm's outlets is not lost company demand. Different β, shared points and wallet/transaction caps require aggregation or a controlled finite difference. **CSV `fillBps` is not `P_firm`.** The supplied artifacts omit the necessary choice probabilities, so an exact current per-seat reference derivative is not identifiable from them.

For a common-β price increase by **all inside sellers including local**, the corresponding unconstrained use-group derivative is `ε_category = −β × λ × P_no-buy`. Thus low category elasticity and substantial firm substitution can coexist. No-buy **weight** is not the no-buy **probability**. Sources: `packages/sim-core/src/market/allocation.ts:55–59,123–133`; `models/choice.ts:223–241,303–332` (relative to `src/market/`).

### Actual content coefficients and competitor set

Coefficients below are source values, not fitted estimates or simulated elasticities. Markup is on wholesale; β and supplier β are bps divided by 10,000. C12's gift SKU explicitly overrides its category defaults.

| Sample seat | Consumer β | Markup | λ | βλ | Supplier β | No-buy weight |
|---|---:|---:|---:|---:|---:|---:|
| industrial-C01 | 10 | 15% | .8 | 8 | 3 | 1.2 |
| residential-C02 | 10 | 20% | .6 | 6 | 2.5 | .25 |
| central_market-C03 | 8 | 25% | .7 | 5.6 | 2.5 | .25 |
| new_urban-C04 | 8 | 25% | .7 | 5.6 | 2.5 | .25 |
| suburban-C05 | 10 | 15% | .7 | 7 | 2.5 | .25 |
| residential-C06 | 10 | 15% | .6 | 6 | 2.5 | 1 |
| residential-C07 | 10 | 9% | .6 | 6 | 1 | .25 |
| central_market-C08 | 10 | 10% | .7 | 7 | 2.5 | .25 |
| new_urban-C09 | 8 | 20% | .7 | 5.6 | 2.5 | .25 |
| suburban-C10 | 10 | 12% | .7 | 7 | 2.5 | .25 |
| industrial-C11 | 10 | 20% | .8 | 8 | 2.5 | .25 |
| residential-C12 | 10; gift 8 | 20%; gift 25% | .6 | 6; gift 4.8 | 2.5 | .25 |
| central_market-C13 | 10 | 20% | .7 | 7 | 2.5 | .25 |
| central_market-C14 | 9 | 20% | .7 | 6.3 | 2.5 | .25 |
| suburban-C15 | 9 | 25% | .7 | 6.3 | 2.5 | .25 |
| industrial-C16 | 10 | 18% | .8 | 8 | 2.5 | .25 |
| residential-C17 | 10 | 18% | .6 | 6 | 2.5 | .25 |
| central_market-C18 | 8 | 25% | .7 | 5.6 | 2.5 | .25 |
| new_urban-C19 | 8 | 20% | .7 | 5.6 | 2.5 | .25 |
| suburban-C20 | 10 | 18% | .7 | 7 | 2.5 | .25 |

Source anchors: `packages/content/src/beta-industries-01-10.ts:51–55,71–91`, `beta-industries-11-20.ts:28–30`, `an-phu-beta.ts:107–120,154–185`.

For example, isolated-firm βλ **6** gives first-choice ε **−0.6** at company share **90%**, **−1.2** at 80%, and **−3** at 50%. To fall in the G1 band, βλ **8 / 7 / 6.3 / 6 / 5.6 / 4.8** respectively requires company shares **56.25–91.25% / 50–90% / 44.44–88.89% / 41.67–88.33% / 37.5–87.5% / 27.08–85.42%**. These are conditional numerical answers, **not shares measured from fill**.

Local alternatives are a separate point per cluster, with shelf prices **80% of each SKU's catalogue reference** except residential-C06 at **87%**. They are not seven NPC distributors. Their daily stock is finite and differs sharply: static source arithmetic gives central-C08 **653/218 packs per SKU** in its two clusters; residential-C02 **271/271**; industrial-C16 **79/67**; central-C18 **1,308/436**. Those are configured pack capacities, not observed delivered use units. Local supply uses rounded legacy category demand, whereas v3 consumer needs use group-specific milli-units; the two encodings need not imply matching coverage. See `an-phu-beta.ts:172–185` and `round.ts:730–749,771–780`.

### Non-smooth cases that must not be fitted as a single β

**C18 rounding and pack mix, not pantry.** Wholesale is floored to 100 VND (`round.ts:46`), then shelf price rounded to 100 (`market/reorder.ts:19–22`). The shampoo sachet (one standard unit/pack) has p95/p100/p105/p110 shelf prices **1,900 / 2,000 / 2,000 / 2,100**; the shampoo bottle (100 units/pack) has **133,000 / 140,000 / 147,000 / 154,000**. The common shampoo reference is **1,400 VND/use unit**. From p100 to p110, sachets rise only **5%** versus bottles **10%**. With β8 and other constraints held fixed, conditional sachet **use-unit share** rises approximately **5.45→7.72%**, making packs per shampoo use unit increase about **35%** even if total use units fall. This is static source arithmetic, not a decomposition of annual Q. **C18 has no pantry rule.** C20's 6/180/100-unit packs belong to separate use groups, so direct within-use SKU switching is not its demonstrated mechanism; group mix, wallets and replenishment remain candidates.

**Pantry applies only to C01/C07/C16** (`an-phu-beta.ts:157–167`). In C16, p100 actual GT shelf prices **29,500/76,700/44,800** are below catalogue references **31,000/80,000/48,000**; p105 crosses the liquid-detergent pantry threshold but not the other two. Its near-flat pack endpoint can therefore include a threshold effect, not just smooth choice sensitivity.

**Tied-seller quote normalization is a separate model concern.** `models/choice.ts:204–207` pools equal variant/place/price quotes across sellers, `228–241` normalizes by the count of **distinct prices**, and `345–374` divides pooled sales among sellers. With M≥3 ample-stock identical sellers tied at one point, each starts near **1/M** of variant sales. A tiny unilateral price change creates two quote classes; the deviator's class tends to **1/2** of variant weight as the price gap tends to zero, not 1/M. Thus the smooth reference derivative is undefined across this tie-breaking boundary (three sellers: limiting 50% share uplift; eight: 4×). Actual prices are discrete, so the practical jump requires a price-grid test. This is source-derived and **not reproduced by a new test here**. It does not explain R20's isolated sampled seats; check whether such ties occur in utility-v3 strength before attributing their profit effects. Existing clone tests (`packages/sim-core/test/market/logit-v3.test.ts:55–117`) do not establish continuity under tied→distinct price perturbation.

Large content β can coexist with a flat fulfilled response: a local competitor attracts first choices but runs out, and the sole adequately stocked GT firm recaptures some attempts on the one permitted retry. Conversely a warehouse-bound firm cannot realize a fall in latent demand until that demand drops below its supply cap. Wallet caps, integer packs, pantry and order feedback add further non-smooth effects.

### Calibration recommendation

- **Do not globally increase consumer `priceSensitivityByCategoryBps` or no-buy.** Most β already equal 8–10; increasing the common consumer slope also makes all-firm/category price increases more elastic and worsens the measured C10 endpoint. Staples' category demand is not the same object as substitution between companies.
- The existing knob for **GT competition between companies** is **`market.categories[].supplierBetaBps`** in the shared v2 reorder hook. Where supplier shares are competitive and availability/credit do not bind, the own supplier-share derivative is `−β_supplier × (1 − supplierShare)`. This changes how a fixed outlet order is shared among companies without directly increasing category household demand sensitivity. With **only one eligible company**, its share is one and this derivative is **zero** regardless of β. At β_supplier **2.5**, two equal suppliers give allocation elasticity **−1.25**, eight equal suppliers **−2.1875**; C07's β_supplier **1** gives only **−0.5** with two equal suppliers. These are order-share derivatives before room/credit limits, not additive adjustments to consumer elasticity (`packages/sim-core/src/market/reorder.ts:86–99,116–143`). Therefore this knob cannot fix the supplied lone-company samples by itself.
- First measure **utility-v3's actual competitor placement**, and add controlled same-seat competitor counts plus a lone-seller/local-only arm. Within a shared GT assortment, retail consumer choice intentionally does not count identical suppliers as extra attractions; do not break seller/clone invariance to manufacture demand.
- For the local-only/sole-firm response, use actual local attraction **and available capacity**, retry recapture and no-buy shares. If the outside option is inadequate, a narrowly calibrated content/local-supply treatment may help. No single existing data knob guarantees stronger company switching with unchanged aggregate category elasticity in every monopoly case. If that remains necessary after supply controls, approve a separately versioned model/substitution treatment instead of silently changing v3.
- Do not tune markup as an elasticity multiplier: it sets shelf/reference price levels and may change affordability/choice shares, but a proportional wholesale-index change still has unit price pass-through for new quotes when the markup stays fixed. Existing signed GT quotes/lots retain their prior price, adding a lag to the annual diagnostic.

**Research status:** `docs/content-beta/research-anchors.md:108–142,181–189` has price/pack and some frequency proxies, but no measured firm-level or category-level own-price elasticities, nor local supply/retry calibration. Every proposed coefficient remains a **game assumption, to measure**. Do not label a chosen β or local capacity a researched Vietnamese demand estimate.

## 5. Does residential-C11 p110 win because of supply or demand?

**The current evidence cannot causally choose (1) versus (3), and the motivating revenue argument overstates what it proves.** The strength document reports p100/p105/p110 profit **715 / 812 / 981M**, and p100→p110 revenue **4.72→4.59B**. It supplies neither the residential-C11 supply trace nor price-arm SKU quantities.

Under a **fixed SKU mix** and proportional GT price pass-through only, `Q110/Q100 ≈ (4.59/4.72)/1.10 = 0.8841`: quantity falls about **11.6%**, not 3%. The corresponding 100→110 arc elasticity is about **−1.29**, inside G1's **−3.5…−0.7** band. Because GT revenue is sell-in whereas Q is consumer sell-out, and mix/stock can change, this is a **conditional illustration**, not a reconstructed measured elasticity. Revenue falling with a price rise is not evidence of demand elasticity near zero.

Yet profit still rises **266M**, about **37%**; net margin rises approximately **15.1→21.4%**. With variable cost v fixed, local contribution increases with price unless `|ε| > p/(p−v)`, not merely unless `|ε| > 0.7` or 1. C11 cheap costs are **72% of reference wholesale** and logistics adds cost, so a no-tech cheap-supply contribution fraction is around **27–28%**, requiring an elasticity magnitude around **3.6** at p100 for a local profit decline. Balanced/fast supply has a thinner contribution and a still higher threshold. G1 deliberately admits substantially smaller magnitudes; passing G1 cannot guarantee the G2 interior optimum.

The sampled **industrial-C11** endpoint is −0.8185 but p95→p100 Q rises, again preventing a clean demand reading. It cannot resolve **residential-C11** with utility-v3 competitors. The correct next comparison is the same frozen residential seat, NPC setup/profile rotation and service2 policy, varying price only, with SKU sell-in/sell-out, daily capacity and offer/retry shares. **Do not tune NPC aggression or all-category β to compensate for an unmeasured profit curve.** “p110 won 75% in this grid” is supported; “p110 is globally dominant” or “this proves inelastic demand” is not.

## 6. Ranked fix and measurement list

Sizes describe follow-up implementation/review scope, not elapsed-time promises. None is implemented by R20. Keep old policies/content/model behavior frozen for replay, and judge G1→G2 before NPC retuning.

| Rank | Follow-up and owner paths | Size | Expected effect | Measurement / seats |
|---|---|---|---|---|
| **1** | **Harness owner:** make `beta-price-response` explicitly accept/persist a player policy and NPC model; retain baseline as the named control. Paths: `packages/test-harness/src/experiments/beta-price-response.ts`, `beta-common.ts`, `src/experiment-cli.ts`, corresponding focused tests. Add same-seat competition controls without assuming today's default setup spreads seats. | S–M | Removes obsolete-policy and wrong-NPC attribution; may materially change all flat/non-monotone rows. No promised elasticity improvement. | Coordinator on Modal: paired **baseline vs service2** at C01/C07/C15, plus **residential-C11** on the strength setup; four price steps. Then all 20 samples. Use supported new flags only after implementation; today's CLI rejects them. |
| **2** | **Harness + engine diagnostic owners:** opt-in read-only flow/choice telemetry: SKU POs/ETAs/receipts/cancellations, warehouse **units**, shelf stocks, delivery requests/admissions, effective daily picks/visits, expiry and binding cash/space caps; choice/no-buy/retry/local-stock shares. Paths: `packages/test-harness/src/experiments/beta-common.ts`, `beta-coverage.ts`, `packages/sim-core/src/round.ts`, market seam observers; any persisted report schema needs coordinator/contracts approval. | M | Makes “warehouse vs picking vs demand” falsifiable. Existing H07 weekly coverage has packs/delivery/shelf/cash, **not** all requested counters or capacity units. | `beta-coverage --weekly` for service2 p100 supply context; instrumented price-response for C01/C03/C06/C07/C08/C15 and C18/C20. Check equal hashes with observer off/on and reconcile stock by SKU; separate all-seller LOST from own request shortages. |
| **3** | **Harness player owner:** a separately named, measured service2 treatment with expiry-aware cover, ETA bridge sizing and demand-sized staff only after stock-available pick saturation. Paths: `packages/test-harness/src/service2-player.ts` or the smallest existing-policy extension, `test/service2-player.test.ts`; preserve the historical control. | M | Reduces short-life spoilage/cash burn; distinguishes a policy stock-plus-pipeline limit from genuinely inadequate physical capacity. Maintains staffing rather than letting price arms diverge on late churn. | Price-response/balance, first **C15**, then C01/C06/C07/C08. Separate cover, bridge, staffing and warehouse treatments; compare annual profit/spoilage/cash, observed limiter and per-use sell-out, not fill alone. |
| **4** | **Market/harness owner:** targeted discontinuity and pack-mix review before β fitting; consumer probabilities and GT supplier quotes around equal-price/dedup/pantry boundaries, using standard units **within each use group** plus fixed-reference value. Paths: `packages/sim-core/src/market/models/**`, `market/reorder.ts`, focused market tests; `packages/test-harness/src/experiments/beta-price-response.ts`. | S–M investigation; any fix separately scoped | Determines whether C18/C20 and the C11 first step are smooth substitution/mix, availability feedback or an implementation discontinuity. Independently verifies the source-derived tied-seller quote-class jump; not an explanation assumed for isolated seats. | Existing C18/C20 price arms and C16 pantry crossings; narrow fixed-stock/fixed-wallet tests with **3 and 8 tied sellers**, then one seller one price-grid step higher/lower. Check clone/permutation invariance, fixed-basket response and quote-class shares. No full match is needed to test the primitive. |
| **5** | **Coordinator + contracts/content/ERP owners:** approve priced warehouse-asset offers and authoritative round wiring; only if trace-confirmed, test narrow new-version warehouse capacity or throughput candidates. Paths: `packages/contracts/src/content.ts`, finance/operations schemas as approved; `packages/content/src/an-phu-beta.ts`, `packages/sim-core/src/validate.ts`, `round.ts`, `tech/erp.ts`. | M–L feature; S for a separate content arm | Allows an actual player response to space scarcity instead of granting global space. Capacity increases help only where space binds; staff helps only where stock is available. ERP3 auto-PO alone does not shorten review frequency. | C01/C06/C08: **24k vs candidate space**, staff-only and policy-only controls with real asset/staff/tech costs. Check capacity×turns, stock/PO receipt bounds, cash/AP, payback and G1/G2; no blanket 48k approval. |
| **6** | **Content/market owner:** after supply and competitor controls, tune **supplierBetaBps** for genuine multi-company GT switching; separately calibrate local capacity/price, nesting/outside option only for demonstrated lone-seller failures. Paths: `packages/content/src/an-phu-beta.ts`, `beta-industries-01-10.ts`, `beta-industries-11-20.ts`; model changes only through the market seam/version decision. | S–M calibration, coordinator runs | Raises own-company substitution without reflexively making staples' aggregate demand more elastic. Supplier β has **no effect** on a monopoly supplier split; global consumer β increase is explicitly not the recommendation. | Price-response: **residential-C02, suburban-C05, central-C08, industrial-C16**, lone seller/local-only and 2/8-company controls; C10 as the over-elastic guard. Measure own and all-category per-use quantities separately, reference derivative, retry recapture, then all offered seats. |
| **7** | **Coordinator/harness owner:** enforce the **interior profit optimum** separately from G1 and repeat strength only after balance fixes. Paths: `packages/test-harness/src/experiments/beta-balance.ts`, `beta-price-response.ts`, `beta-npc-strength.ts`, result docs. | S–M | Prevents declaring price dominance cured merely because ε is in-band; avoids NPC tuning that compensates for bad economics. | Same **residential-C11** service2/v3/rotated setup, price-only p95/p100/p105/p110; profit, COGS, per-use volumes and canonical rank. Freeze a plan on training seeds, then held-out strength and profile shares. Recheck six currently passing G1 samples and the seat-profit band, including C19's deliberate weak-seat exception. |

## 7. Verification and handoff

- **Tests: none, review only.** No package test, typecheck, experiment, sweep, app, install or Modal job was run. Existing log results above are supplied evidence, not tests rerun by this reviewer.
- Read-only Python CSV aggregation: **not executed; approval required**. Annual weighted fill and cash minima are intentionally not claimed. Source/log inspection and exact weekly CSV observations support the tables.
- Only deliverable: `docs/reviews/r20-price-dominance.md`. No contracts, source/content, package versions, exports, goldens, PROGRESS, commits or pushes changed. The pre-existing untracked task brief is not this review's change.
- **Known limits:** one price-response seed; 20/97 offered seats; baseline versus service2 mismatch; utility-v2 versus strength's utility-v3 mismatch; industrial versus residential C11 mismatch; no causal constraint relaxation or SKU/offer-flow trace; no calibrated empirical elasticities. Every predicted effect in the fix list requires measurement.
- **Requests:** harness owner first corrects/pins experiment policy and comparator setup; diagnostic owners supply the missing flow/choice trace; coordinator runs the small controlled Modal comparisons before authorizing content/market changes. Warehouse assets need explicit contracts/content/ERP-owner approval. **New exports required: none for this review.**
