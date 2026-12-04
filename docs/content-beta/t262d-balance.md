# T262d — Seat-profit balance candidate (2026-12-04)

| Decomposition of historical annual profit | Evidence from `coverage-f08d08e.md` (M VND) | Candidate lever; interpretation |
|---|---|---|
| Broad category weakness | C10 min/median/max −648/−390/121; C05 156/372/516; C07 10/224/632; C02 297/442/872 | Restore procurement spread before increasing buying frequency; C10's 94% cost over-corrected. |
| Broad category strength | C04 758/1,595/3,045; C08 1,579/1,769/1,823; C15 1,287/1,565/1,620; C16 1,480/1,851/2,365 | Narrow C04 spread; leave C08/C15/C16 category values unchanged because their predictions fit after regional changes. Not every high category needs a nerf. |
| Category × region / mix interactions | C03 −264/−98/1,363; C18 −363/583/1,447; C19 60/778/2,127; C14 837/1,717/3,206 (three observations) | Sachet-specific C03/C18 cost relief; C19 spread plus frequency contrast; C14 spread. These are not uniform category offsets. |
| Regional fixed-cost pattern | Paired median profit difference versus industrial: central_market −260; new_urban +85; residential +122; suburban −282 | Annual rent adjustments +260/−83.2/0/+36.4 respectively; do not claim rent explains the whole suburban gap. |
| Regional descriptive levels | Region count; median: central_market 20;656.5, industrial 19;1,064, new_urban 20;1,253.5, residential 20;1,266, suburban 18;515 | Paired differences control category identity better than these raw medians, but neither is a causal estimate. Three missing seats make the samples unequal. |

## Status, evidence and scope

**Prediction only; no measured acceptance.** Coordinator ruling **2026-12-04**: in `beta-coverage`, every offered seat must have positive annual profit and lie within **0.4×–2.5× the all-seat median**. This seat-spread target is not a replacement for separate seasonal, service, NPC-fairness, accounting or held-out gates.

Historical evidence is commit **f08d08e**: one seed-1, 52-week match per seat; player **service2 p100-c14** pinned to the seat, **utility-v2** NPCs, logit-v3, events/seasons/risks off. The source table reports 97 completed seats, median **795M**, range **−648M–3,206M**, ten losing seats. It is after T262a's C10 94% cost change, before T311/T312/T262c. R18/R19 diagnose different snapshots and utility-v3 cases; their explanations inform the choice of lever, not additional observations in this fit.

A temporary pure-arithmetic script was run against the historical table (no engine imports or resolved weeks), then removed. The formulas and coefficients below reproduce its calculations. Its output verifies:

- **97 modeled historical seats**, all predictions positive and inside the predicted band.
- Predicted median **958.8M**; **0.4× = 383.52M**, **2.5× = 2,397M**.
- Predicted minimum **388.93306623931653M**, suburban-C12; maximum **2,386.576428571429M**, new_urban-C17.
- Only **5.413066M** lower-band headroom and **10.423571M** upper-band headroom. Rounded input and model uncertainty can overturn the apparent fit.

Implementation is confined to `packages/content/src/{an-phu-beta,beta-industries-01-10,beta-industries-11-20,beta-regions}.ts`, content tests and task documentation. Consumers include assembler demand/group maps, envelopes, wallets, public profiles, local supply, opening baskets, expansion terms and sector quotes. No schema, dependency or export is added.

## 1. Explicit arithmetic model

All annual financial quantities below are **million VND**; source unit costs and tickets are VND/pack. For each observed seat use historical revenue `R`, profit `P`, consumer packs `Q`, stockout-day count `S`, and old weekly region rent `r0`.

```text
F = 468 + 52*r0                         assumed annual fixed-cost basis
A = R - P - F                          residual variable-sink proxy, NOT measured COGS
D = A*(1 - b/a)                        category cost sensitivity, except sachets below
f_eff = 1 + (g - 1)*(364 - S)/364       assumed attenuation of frequency multiplier g
J = 52*(r0 - r1)                       annual rent saving (negative for rent rise)
P_hat = (P + F + D)*f_eff - F + J
```

`468 = 52 × 9M` uses the actual initialized 2-sales/2-warehouse/1-admin global-role payroll traced in R18/R19, **not** regional new-hire wages. It holds payroll constant, ignoring later hiring, attrition, unpaid wages and policy changes. Old/new rents and the full coefficient lists are below. Absent cost changes mean `a=b=1`, hence `D=0`; absent frequency changes mean `g=1`. For unchanged category coefficients the formula reduces to `P_hat=P+J`.

### Strong assumptions — do not promote these to facts

1. **`A` is a residual variable-sink proxy, not COGS.** Coverage supplies no recognized-COGS ledger. The residual also absorbs freight, spoilage, hiring and any fixed-cost estimation error. Scaling all of it by a procurement ratio overstates or misallocates savings/costs. For C12/C14/C19 it additionally approximates an additive source-offer change by one cheapest-offer ratio; supplier mix is unobserved.
2. **Consumer packs and wholesale revenue are different flow boundaries.** Coverage's packs are consumer sell-through; distributor revenue is delivery into GT outlets. Outlet stock/expiry, discounts, pack mix and timing prevent their identification as the same sales basket. The sachet surrogate below is therefore **unidentified**, not an inferred measured SKU mix.
3. **Stockout attenuation is an unmeasured assumption, not engine elasticity.** The historical count `S` is treated as a fraction of 364 days with zero marginal frequency response. It need not be equivalent to fully lost capacity or unconstrained days. No demand regression or supply-response calibration establishes this coefficient. Changing frequency can change stockouts, purchasing, cash limits, shelf competition and local supply.
4. The expression scales pre-fixed-cost contribution by `f_eff`; it assumes unchanged unit economics and no new fixed expense. It ignores nonlinear budgets, whole packs, warehouse limits, shelf ownership, credit, competitive reallocation and the bankruptcy/recovery path. Central-market C10 bankrupting in historical week 45 makes its annual extrapolation particularly fragile.
5. **Three historical unsupported seats are not modeled:** suburban-C06, industrial-C14, suburban-C14 crashed at setup. They contribute neither zeros nor imputed values to the median. T313 owns availability; any newly offered seat requires new coverage. A fit to 97 rows does not establish the target for an enlarged offered set.
6. All costs, buying frequencies and rents in this candidate are **game assumptions, to measure**. The fitted band is neither a confidence interval nor a measurement of future outcomes. Current engine/NPC/finance changes since f08d08e can invalidate it even before parameter uncertainty.

### Sachet surrogate (C03 and C18 only)

```text
N = clamp((H*Q - R*1,000,000)/(H-L), 0, Q)
D_C03 = N*672/1,000,000     L=2,800; H=60,000
D_C18 = N*600/1,000,000     L=1,600; H=112,000
```

`L/H` are reference wholesale low/high tickets, not observed consumer prices. C03's three-SKU catalogue also includes an 8,000-VND filter pack, and C18 includes 84,000-VND body wash; the two-ticket model collapses them into the high-ticket proxy. It cannot identify the true sachet count from the aggregate flows. C03's **672** saving uses economy cost `(2,100−1,400)×0.96`; actual balanced/fast savings are 700/728. C18 subtracts **600** from each supplier's sachet offer. The script selects these coefficients as a transparent sensitivity surrogate, not observed procurement savings.

## 2. Category cost changes and motivating rows

Every row is **to measure**. `a→b` is the arithmetic script's sensitivity ratio, not always the balanced supplier's literal fraction. SKU triples below are in `-01/-02/-03` order. Retail/reference wholesale tickets, pack units, footprints, expiry, lead times and MOQs are unchanged.

| Category / cost coefficient | Pending source change (VND/pack) | `D` in model | Historical evidence motivating it |
|---|---|---|---|
| C02 `0.75→0.725` | Balanced 6,000/6,000/3,750 → 5,800/5,800/3,625; economy/fast remain ×0.96/×1.04 | `A/30` | central_market 297M, industrial 441M, new_urban 442M; modest broad lift without frequency growth. |
| C03 sachet only | C03-01 balanced 2,100→1,400; economy 2,016→1,344, fast 2,184→1,456; other SKUs unchanged | `672*N/1e6` | central_market −264M on 897,615 packs and 364 stockout days; new_urban −98M/895,116/364, residential −102M/854,732/364, versus industrial +1,363M. Do not treat this mixed-ticket problem as uniformly low demand. |
| C04 `0.75→0.825` | Balanced 24,000/22,500/90,000 → 26,400/24,750/99,000; common offer factors retained | `−A/10` | new_urban 3,045M, residential 2,237M; suburban 758M constrains the size of the nerf. |
| C05 `0.75→0.70` | Balanced 3,750/19,500/36,000 → 3,500/18,200/33,600; common offer factors retained | `A/15` | central_market 156M, new_urban 316M, residential 372M; first four regions each report 364 stockout days, so adding demand is not the first lever. |
| C07 `1→5/6` (relative cost scale) | Balanced 2,700/7,200/4,500 → 2,250/6,000/3,750; common offer factors retained | `A/6` | industrial 10M/364 stockout days, new_urban 112M/362, residential 224M/326; cost relief rather than more buying occasions. |
| C09 `0.75→0.82` | Balanced 30,000/7,500/45,000 → 32,800/8,200/49,200; common offer factors retained | `−7*A/75` | new_urban 2,731M and residential 2,207M, versus suburban 833M. |
| C10 `0.94→0.785` | Balanced 18,800/47,000/89,300 → 15,700/39,250/74,575; economy/fast remain ×0.96/×1.04 | `31*A/188` | central_market −648M/bankrupt W45; industrial −378M, new_urban −461M, residential −390M; suburban only +121M. Supersedes 94% candidate, not a confirmed new optimum. |
| C12 cheapest `0.72→0.735` | All offers add `0.015 × wholesale`: 225/300/3,360. Cheap/balanced/fast ratios 0.72/0.76/0.80 → 0.735/0.775/0.815 | `−A/48` | new_urban 2,300M versus suburban 277M; combine mild spread compression with frequency below. |
| C14 cheapest `0.72→0.78` | All offers add `0.06 × wholesale`: 3,600/3,840/2,400. Ratios → 0.78/0.82/0.86 | `−A/12` | new_urban 3,206M versus central_market 837M and residential 1,717M; only three usable observations. |
| C18 sachet only | C18-01 cheap/balanced/fast 1,152/1,216/1,280 → 552/616/680; other SKUs unchanged | `600*N/1e6` | central_market −363M on 876,194 packs, industrial −90M/870,421; new_urban +1,447M/818,529 shows material mix/region interaction. |
| C19 cheapest `0.72→0.55` | All offers subtract `0.17 × wholesale`: 24,480/55,080/4,590. Ratios → 0.55/0.59/0.63 | `17*A/72` | new_urban 60M/363 stockout days versus residential 2,127M/22; paired frequency reduction below restrains low-stockout seats while lifting constrained ones in this surrogate. |

C01/C06/C08/C11/C13/C15/C16/C17/C20 have no procurement-cost edit in the read diff. R18 favors procurement calibration over invented pack conversions or household deletions. R19 identifies perishable-policy interaction; this candidate does **not** adopt its unconfirmed leaf-life extension or claim it repairs utility-v3 fresh ordering. Historical C15 under the competent coverage player is already profitable in all five regions.

### Research range and explicit game exceptions

Define reference procurement gross spread as `1 − supplier cost/reference wholesale`, not markup, realized company gross margin or annual net margin. The brief's **5–25% working range is not a researched per-category law**: `research-anchors.md` §2 contains no category-specific supplier quotes, only low-confidence generic 5–15% typical and 15–30% lower-volume estimates, plus retail case-discount proxies. **Large spreads below are game exceptions, not research margins.** All require measurement and coordinator review.

| Changed offer family | New reference procurement spreads, economy/cheap · balanced · fast | Range status / reason |
|---|---|---|
| C02 | 30.4% · 27.5% · 24.6% | First two exceed 25%; provisional broad weak-category relief. |
| C03-01 | 52% · 50% · 48% | Explicit large sachet exception; aggregate mix is unidentified. |
| C04 | 20.8% · 17.5% · 14.2% | Inside 5–25%; no empirical tea margin claim. |
| C05 | 32.8% · 30% · 27.2% | All exceed 25%; provisional stockout-heavy weak-category relief. |
| C07-01/-03 | 40% · 37.5% · 35% | Large exception for weak throughput economics. |
| C07-02 | 42.4% · 40% · 37.6% | Large exception; retained SKU-relative cost pattern. |
| C09 | 21.28% · 18% · 14.72% | Inside 5–25%; to measure. |
| C10 | 24.64% · 21.5% · 18.36% | Inside 5–25%; no proof of annual GDD margin compliance. |
| C12 | 26.5% · 22.5% · 18.5% | Cheap remains slightly above 25%; explicit exception, not rounded into compliance. |
| C14 | 22% · 18% · 14% | Inside 5–25%; only three historical seats modeled. |
| C18-01 | 65.5% · 61.5% · 57.5% | Largest sachet exception; not a sourced shampoo margin. |
| C19 | 45% · 41% · 37% | Large exception coupled to frequency cut; unmeasured stockout asymmetry. |

Unchanged high spreads elsewhere remain inherited assumptions, not newly certified research compliance. A supplier-spread arithmetic check cannot establish GDD §4.13's player-company 15–25% net-margin aspiration or the separate ≤25% measured margin gates.

## 3. Buying-frequency changes and motivating rows

All source rates are **packs per eligible household per week**, before fit, group aggregation and market rejection; all changed rates are **to measure**. These are not pack-size changes. Frequency is used where the source rows show weak low-stockout opportunity or a wide constrained/unconstrained contrast that a uniform spread alone does not address in this model.

| Category | Source SKU frequency triple: old → new | `g`, hence `f_eff` | Historical evidence / reason |
|---|---|---|---|
| C01 | (3, 1, 1/3) → (6, 2, 2/3) | `2`; `1+(364−S)/364` | suburban −50M, 9 stockout days versus new_urban +663M, 318 days: model allocates most lift to the unconstrained weak seat. |
| C11 | (0.3, 0.1, 0.1) → (0.39, 0.13, 0.13) | `1.3`; `1+0.3*(364−S)/364` | suburban 216M/8 days versus new_urban 1,536M/18; modest increase after regional adjustment, not an established consumption rate. |
| C12 | (0.5, 0.15, 0.01) → (7/12, 0.175, 7/600) | `7/6`; `1+(364−S)/(6*364)` | suburban 277M/14 days needs lift while new_urban 2,300M/131 is attenuated; combines with cost increase. |
| C17 | (0.125, 0.1, 0.05) → (0.1625, 0.13, 0.065) | `1.3`; same formula as C11 | suburban 180M/5 days, central_market 346M/7 versus new_urban 1,781M/15; new_urban becomes the predicted upper-bound seat, leaving little headroom. |
| C19 | (0.5, 0.35, 0.5) → (0.25, 0.175, 0.25) | `0.5`; `1−0.5*(364−S)/364` | residential 2,127M/22 days versus new_urban 60M/363: shrink unconstrained demand while wider spread supports the constrained seat. This mechanism is assumed, not measured. |
| C20 | (0.25, 0.2, 0.1) → (0.275, 0.22, 0.11) | `1.1`; `1+0.1*(364−S)/364` | suburban 322M/7 days versus residential 657M/291; small paper-category lift. |

Every other category has `g=1`. Research anchors §4 supply no measured numerical purchase frequency for these six industries. The C07 servings anchor is not evidence for any of their rates.

## 4. Regional factors

All weekly rents and adjustments are **to measure**, not quotations for real leases. Households, wages and outlet counts are unchanged. The paired industrial comparison is descriptive; central/suburban are not weaker for every category and new_urban is not stronger for every category.

| Region | Historical n; median profit | Median same-category delta vs industrial | Weekly rent `r0→r1` M | `F=468+52*r0` M | Annual `J` M | Evidence / reason |
|---|---:|---:|---:|---:|---:|---|
| central_market | 20; 656.5 | −260 | 5.8→0.8 | 769.6 | +260 | C08 revenue 10,761M vs industrial 10,735M but profit 1,579M vs 1,769M; broad penalty warrants rent relief, not fewer households. |
| industrial | 19; 1,064 | 0 | 2.1→2.1 | 577.2 | 0 | Comparator; no regional change. |
| new_urban | 20; 1,253.5 | +85 | 2.8→4.4 | 613.6 | −83.2 | Paired median premium +85M and C04/C09/C14 outliers; +1.6M/week approximately offsets median premium. |
| residential | 20; 1,266 | +122 | 1.75→1.75 | 559 | 0 | Leave rent unchanged; category interventions suffice in predictions. |
| suburban | 18; 515 | −282 | 1.05→0.35 | 522.6 | +36.4 | C01 −50M, C11 216M, C12 277M, C17 180M; rent cannot remove a 282M gap (old annual rent only 54.6M), so retain catchment and combine category levers. |

The central-market 0.8M and suburban 0.35M rents are gameplay subsidies/assumptions, not evidence overturning research anchors §5's low-confidence asking-rent hierarchy. Regional rent also feeds derived operation terms; the arithmetic includes home recurring rent only, not changes in optional expansion behavior.

## 5. Worked substitutions

These examples expose the same coefficients used for every prediction; all are arithmetic, not additional measurements.

- **central_market-C10:** `A=5,410−(−648)−769.6=5,288.4`; `D=5,288.4×31/188`; `f_eff=1`; `P_hat=−648+D+260=484.0234M` (484.0 below). Returning cost from 94% to 78.5% is a candidate response to measured losses, not proof of recovery after bankruptcy.
- **industrial-C07:** `A=3,151−10−577.2=2,563.8`; `D=A/6=427.3`; `P_hat=10+427.3=437.3M`. With 364 stockout days, a frequency-only lift would vanish under the assumed attenuation.
- **central_market-C03:** `N=clamp((60,000×897,615−2,711×1e6)/57,200,0,897,615)`; `P_hat=−264+672*N/1e6+260≈596.9M`. The resulting `N` is a two-ticket surrogate, not an observed sachet count.
- **suburban-C01:** `F=522.6`, `D=0`, `f_eff=1+355/364`; `P_hat=(−50+522.6)×f_eff−522.6+36.4≈447.3M`.
- **suburban-C12 (minimum):** `A=2,976−277−522.6=2,176.4`; `D=−A/48=−45.3416667`; `f_eff=1+350/2,184`; `P_hat=(277+522.6−45.3416667)×f_eff−522.6+36.4=388.933066M`.
- **new_urban-C17 (maximum):** `D=0`, `f_eff=1+0.3×349/364`; `P_hat=(1,781+613.6)×f_eff−613.6−83.2=2,386.576429M`.
- **new_urban-C13 (median; unchanged category):** `P_hat=1,042−83.2=958.8M`, giving band `0.4×958.8=383.52M` and `2.5×958.8=2,397M`.

## 6. All 97 per-seat predictions

Annual profit in **M VND**, rounded to one decimal exactly as the script prints. Columns identify the region; each category × region cell is one seat. Band membership was compared against unrounded predictions. `Not modeled` is an absent historical observation, not a zero or prediction. Counts: **20 central_market + 19 industrial + 20 new_urban + 20 residential + 18 suburban = 97**.

| Category | central_market | industrial | new_urban | residential | suburban |
|---|---:|---:|---:|---:|---:|
| C01 | 657.5 | 642.6 | 741.1 | 523.1 | 447.3 |
| C02 | 695.1 | 573.6 | 496.8 | 1,051.6 | 574.7 |
| C03 | 596.9 | 1,797.4 | 417.5 | 469.8 | 1,071.5 |
| C04 | 1,208.9 | 735.4 | 1,951.2 | 1,472.6 | 444.7 |
| C05 | 664.1 | 768.7 | 482.0 | 621.1 | 822.1 |
| C06 | 1,055.0 | 1,202.0 | 976.8 | 1,095.0 | Not modeled |
| C07 | 1,664.2 | 437.3 | 500.4 | 720.7 | 1,212.5 |
| C08 | 1,839.0 | 1,769.0 | 1,646.8 | 1,787.0 | 1,859.4 |
| C09 | 906.0 | 808.3 | 1,787.7 | 1,510.7 | 529.7 |
| C10 | 484.0 | 969.5 | 660.7 | 950.7 | 1,333.7 |
| C11 | 1,367.8 | 1,929.8 | 2,065.8 | 2,079.8 | 469.1 |
| C12 | 1,698.3 | 1,784.6 | 2,335.2 | 2,177.5 | 388.9 |
| C13 | 1,008.0 | 957.0 | 958.8 | 1,039.0 | 423.4 |
| C14 | 734.4 | Not modeled | 2,004.0 | 1,206.3 | Not modeled |
| C15 | 1,641.0 | 1,565.0 | 1,499.8 | 1,620.0 | 1,323.4 |
| C16 | 1,740.0 | 1,851.0 | 2,281.8 | 2,224.0 | 1,673.4 |
| C17 | 934.2 | 952.2 | 2,386.6 | 2,009.5 | 424.3 |
| C18 | 416.9 | 424.3 | 1,810.6 | 1,350.8 | 689.0 |
| C19 | 645.3 | 817.9 | 418.3 | 1,990.9 | 604.1 |
| C20 | 767.0 | 628.1 | 531.1 | 681.4 | 441.2 |

## 7. Derived content consistency and handoff limits

The read assembler retains **equal cost-value opening assets**, not equal pack counts: weights use `f × sum(households × eligibility)`, costs use cheapest current offers, and each SKU quantity is floored from the common target. Target is the minimum across weighted 6,000-capacity baskets. C07 becomes the target-setting basket after its procurement-cost change: `6000 × (5×2160 + 2×5760 + 3600) / (5 + 2 + 2) = 17,280,000 VND`. C01's uniform frequency doubling cancels from its own basket ratio, but that basket is no longer the minimum. New cost/frequency values recompute quantities and lot cost basis; the tolerance is a per-category shortfall strictly less than the sum of its three pack costs. C01 packs become 2,822/940/313; C10 packs become 212/212/84 at 15,072/37,680/71,592 VND, totaling 17,197,152 VND.

The opening-weight common denominator changes **600→1,200** so C17's 0.1625 becomes exact weight 195 rather than rounding 97.5. This is representation arithmetic, not a demand or asset-value multiplier.

Public supplier costs and rents are the same source objects consumed by public projection; public qualitative fits regenerate from compatibility demand relative to residential. Existing buying text publishes no numerical frequencies. C01–C10 category envelopes stay fixed; changed C11/C12/C17/C19/C20 frequencies also regenerate their derived envelopes and total wallets, while group maps, compatibility units and local-supply heuristics regenerate. These coupled effects are **not independently represented** in the simple `f_eff` model and need measurement. No hidden demand is newly exposed to NPCs or clients.

**Verification:** `npm test -w packages/content` passed: `Test Files 12 passed (12)`; `Tests 198 passed (198)`. `npm run typecheck -w packages/content` passed (`tsc -p . --noEmit`, exit 0). Regressions cover all 180 supplier offers against the band or exact documented exceptions, derived frequencies/public facts, exact C17 opening mix, and opening-stock quote/value/capacity tolerance for all 97 supported seats. Initial provenance failures while updating rationale were resolved before this final run. No local 52-week checks executed: the optional single-seat command required approval and was skipped; its temporary file was removed. No experiments, sweeps, Modal jobs or commits were performed.

`docs/seed-rationale.md` and content regressions record changed cost/frequency/rent assumptions, exact spread exceptions, derived public facts and opening-value tolerances. **Requests to coordinator/other owners:** update public-seat score expectations in `packages/sim-core/test/public-seat-score.test.ts` for new costs/frequency/rent, and coordinate content version/legacy replay policy. Re-run `beta-coverage` on Modal against a pinned current snapshot and actual offered set, preserving policy/NPC configuration and recognized sink/SKU/stock telemetry. Report the measured median/band, every losing/out-of-band seat and any missing seat separately. Neither this 97-row fit nor the decision record grants measured acceptance.

## T262e — Regional seat repair (2026-12-04)

**Candidate only, to measure.** T262d's measured successor is [coverage-4536254.md](coverage-4536254.md): 97 offered seats, zero losing, median approximately 1,036M, 89 inside the band. The eight failures are the task inputs, not results of this candidate. No 52-week match, sweep or experiment was run locally. All numbers below are arithmetic on the rounded coverage rows, in **M VND**, not measured future profits.

### A. Calibrate before choosing the next levers

Compare §6's *unchanged historical* T262d predictions with commit 4536254's measured rows. Signed residual is **measured minus predicted**. The following calibration includes **all five regions of each touched category**, not just the eight failures. These are in-sample descriptive errors; the historical f08d08e fit was not a controlled experiment holding T262c/T313/policy paths constant.

| Category | n | Mean residual M | Original MAE M | MAE after adding that category's mean residual M |
|---|---:|---:|---:|---:|
| C01 | 5 | +70.88 | 166.24 | 152.064 |
| C10 | 5 | +1,469.48 | 1,469.48 | 738.864 |
| C18 | 5 | −462.32 | 531.56 | 604.304 |
| C19 | 5 | +299.10 | 771.18 | 950.640 |

Across these 20 rows the old model's **MAE is 734.615M**, mean residual **+344.285M**, largest absolute error **2,689.3M** (new_urban-C10). A category-wide additive calibration actually *worsens* C18/C19's MAE. The new baseline therefore uses each seat's **measured T262d contribution**, equivalent to applying its own historical residual to §6. Baseline in-sample calibration error is then **0M by construction**; it is not an estimated out-of-sample error, and it does not identify the elasticity of any new lever. No precision or acceptance is claimed from that zero.

Important model corrections:

- `coverage` stock-out days are `ownStockoutDays`: a day counts if **any represented company shelf** is empty after selling (`round.ts` owner metric), not a day of total lost category demand or proved warehouse saturation. Drop the old `(364−S)/364` frequency attenuation. New_urban-C19 had 363 → 14 such days while its profit rose 60 → 3,094M, so freezing the old constraint state was particularly misleading. Central_market's 347 days also do not prove zero response to a larger eligible audience.
- C19's actual source vectors had new_urban eligibility twice central_market's, and 24,800 versus 15,200 households: **3.263×** nominal group opportunity. Central's precise weekly pack-equivalent needs were S/L/wipes **152 / 159.6 / 380**, urban **496 / 520.8 / 1240**. Derived C19 envelopes were **8000 / 16000 VND per household/week**. Nevertheless the rounded-compatibility local-supply heuristic gave approximately **16 / 14 daily packs per SKU across their clusters**, at **80%** of reference shelf price. This disproportionately strong cheap local competition, pooled budgets, whole packs and sales-driven ordering can produce nonlinear regional differences. It is a plausible mechanism, not a measured causal attribution.
- C10's 94% → 78.5% procurement change did not merely save the old basket's residual costs: it changed executable trading/solvency and sell-in. The old new_urban/residential predictions **660.7 / 950.7M** missed actual **3350 / 2809M**. Keep the viable shared procurement offers and reduce only the two excessive regional oil opportunities instead of reintroducing losses elsewhere.
- C18 industrial/new_urban measured **874355 / 891919** consumer packs on only **2514 / 2073M** wholesale revenue. Those flows are consistent with many sachets, but consumer sell-through and distributor sell-in are not the same basket. Shampoo sachets and bottles share one use group; changing their source frequencies is not a direct control of SKU mix. Use the smallest direct contribution lever (one SKU, three supplier profiles), not more demand for already weak low-ticket throughput.

### B. Small content candidate and complete value list

All **18 changed economic scalars** below are explicitly **game assumptions, to measure**. Region order for vectors is industrial / residential / central_market / new_urban / suburban. No rent changes; no total household/mix/count edits, capabilities/storage grants, engine/schema/version/export/dependency edits. C01–C10 source frequencies, supplier costs, all reference prices and pack definitions stay fixed.

| Lever / exact scope | Old → new | Why this scope rather than a wider change |
|---|---|---|
| `V.F01`, suburban only | 7500 → **9000** bps | +20% water opportunity for the one 361M water failure; preserve four other regional inputs. |
| `envelopes1.C01`, suburban only | 45000 → **54000** VND/household/week | Fund that same +20% opportunity; demand without matching money could remain budget-limited. |
| Independent `V.F10`, residential / new_urban | 10000 / 10000 → **8000 / 7000** bps | Oil-only ×0.8 / ×0.7; keep F08 rice/F09 condiment vectors unchanged (F10 previously aliased them). |
| `envelopes1.C10`, residential / new_urban | 50000 / 50000 → **40000 / 35000** VND/household/week | Match reduced oil demand and money, instead of relying on one binding limit. |
| `V.babyS`, central / urban / suburban | 400 / 800 / 600 → **800 / 600 / 750** bps | C19 audience ×2 / ×0.75 / ×1.25 in the three failing regions. |
| `V.babyL`, central / urban / suburban | 600 / 1200 / 900 → **1200 / 900 / 1125** bps | Same multiplier; retain S:L:any-child mix, not a category-wide frequency edit. |
| `V.babyAny`, central / urban / suburban | 1000 / 2000 / 1500 → **2000 / 1500 / 1875** bps | Same multiplier for wipes; industrial/residential C19 eligibility unchanged. |
| C18-01 cheap / balanced / fast costs | 552 / 616 / 680 → **152 / 216 / 280 VND/pack** | Subtract **400 VND/sachet**; preserve bottle/body-wash procurement and every supplier MOQ/lead time. |

The sachet change is category-wide because both weak C18 seats have high low-ticket throughput and **all three remaining C18 seats are well below the upper limit**; there is no existing region-specific supplier price contract. A uniform category-wide C19 cost/frequency change cannot fix its opposing failures; the C19 edits are strictly regional. This is the smallest direct supplier-cost scope (one SKU), not a claim of a globally minimal mathematical solution.

**New exact C18-01 game exception:** cheap/balanced/fast reference procurement spreads **90.5% / 86.5% / 82.5%**, cost ratios **0.095 / 0.135 / 0.175**. This deliberately large subsidy is **not a researched shampoo margin**, not realized company net margin and not a passed margin gate. It supersedes only T262d's C18-01 exception; every other procurement-spread exception remains unchanged. Research anchors provide no SKU-specific supplier quote; rejecting this subsidy requires a measured alternative, not calling these figures realistic.

### C. Calibrated incremental arithmetic and every affected category seat

Use current measured `P`, revenue `R`, consumer packs `Q`, and **unchanged current** weekly rent `r` in M. Retain the prior 9M/week initial-payroll proxy only for the fixed/variable decomposition, not as a measured annual payroll ledger:

```text
F = 468 + 52*r
C = P + F                          seat-calibrated pre-fixed-cost contribution
P_new = C*g - F                    regional opportunity sensitivity (unit elasticity assumption)
```

`g`: C01 suburban **1.2**; C10 residential **0.8**, new_urban **0.7**; C19 central_market **2**, new_urban **0.75**, suburban **1.25**; every other seat **1**. Matching fit/eligibility and envelope changes are **one opportunity multiplier, not two multiplied effects**. All non-C18 procurement costs stay fixed. Do not reuse the old residual-as-COGS savings model for C10/C19. For C18 only:

```text
N = clamp((112000*Q - R*1000000)/110400, 0, Q)
P_new = P + 400*N/1000000
```

This is the historical two-ticket **sensitivity surrogate**, not identified sachet sell-in: assumes high ticket 112000, low ticket 1600, collapses 84000 body wash to the high proxy, and holds volume/policy constant. The actual incremental COGS gain can differ. No stockout attenuation, cost multiplier on all residual sinks, or global mean-error multiplier is applied.

| Seat | T262d old predicted M (§6) | T262d measured M (4536254) | T262e predicted M | Lever |
|---|---:|---:|---:|---|
| industrial-C01 | 642.6 | 721 | **721.0** | unchanged |
| residential-C01 | 523.1 | 894 | **894.0** | unchanged |
| central_market-C01 | 657.5 | 801 | **801.0** | unchanged |
| new_urban-C01 | 741.1 | 589 | **589.0** | unchanged |
| suburban-C01 | 447.3 | 361 | **530.4** | fit + envelope ×1.2 |
| industrial-C10 | 969.5 | 2033 | **2033.0** | unchanged |
| residential-C10 | 950.7 | 2809 | **2135.4** | fit + envelope ×0.8 |
| central_market-C10 | 484.0 | 2192 | **2192.0** | unchanged |
| new_urban-C10 | 660.7 | 3350 | **2136.0** | fit + envelope ×0.7 |
| suburban-C10 | 1333.7 | 1362 | **1362.0** | unchanged |
| industrial-C18 | 424.3 | 377 | **722.7** | sachet cost −400 |
| residential-C18 | 1350.8 | 557 | **892.1** | sachet cost −400 |
| central_market-C18 | 416.9 | 590 | **916.0** | sachet cost −400 |
| new_urban-C18 | 1810.6 | 169 | **523.4** | sachet cost −400 |
| suburban-C18 | 689.0 | 687 | **732.6** | sachet cost −400 |
| industrial-C19 | 817.9 | 612 | **612.0** | unchanged |
| residential-C19 | 1990.9 | 1910 | **1910.0** | unchanged |
| central_market-C19 | 645.3 | 27 | **563.6** | all three child eligibility vectors ×2 |
| new_urban-C19 | 418.3 | 3094 | **2146.3** | all three child eligibility vectors ×0.75 |
| suburban-C19 | 604.1 | 329 | **532.8** | all three child eligibility vectors ×1.25 |

Example substitutions: suburban-C01 `F=486.2`, `(361+486.2)*1.2−486.2=530.44`; central-C19 `F=509.6`, `(27+509.6)*2−509.6=563.6`; urban-C19 `F=696.8`, `(3094+696.8)*0.75−696.8=2146.3`; industrial-C18 `N=864255.0725`, `377+0.0004*N=722.7020`. Predict every other offered seat unchanged from its 4536254 measured row. Across **97 arithmetic rows**: median **1036M**, band **414.4–2590M**, **97/97 predicted inside**, including the original 89; minimum **419M** (unchanged suburban-C13), maximum **2573M** (unchanged industrial-C05). Actual source band used its unrounded median (summary 414–2589M); use the coordinator's new full-precision measured median for acceptance, not these rounded bounds. Regressions recompute the 20-seat calibration statistics and 97-seat candidate membership directly from the two historical markdown tables.

### D. Derived consistency, uncertainty and handoff

- C19 eligibility retains S:L:any ratios **2:3:5 everywhere**, hence the common opening mix **20:21:50** is invariant despite the changed aggregate eligible count. C01/C10 opening weights depend on frequency and eligibility, not fit/envelope, so are unchanged. C18 costs regenerate its packs and lot cost basis, but its weighted half-warehouse rational basket floors to **27,088,695 VND**, above C07's unchanged **17,280,000 VND** common target. Every category, including untouched ones, retains the target and whole-pack tolerance; opening cash stays 500M.
- Current C19 envelope vector changes **8000/12000/8000/16000/12000 → 8000/12000/16000/12000/15000**. With the C01/C10 envelope changes, wallet deltas per household/week are **0/−10000/+8000/−19000/+12000 VND**. No flexible wallet headroom is introduced. Group-demand, rounded compatibility demand, local supply and public qualitative fits regenerate through existing code. Local supply also scales/rounds, so the contribution elasticity of eligibility cannot be asserted from the data. All capabilities/credit limits, household counts/mix, rents and wages are held fixed to avoid affecting every category directly.
- **No empirical guarantee for the 89 retained seats:** unused category budgets, shared wallets, NPC seat selection, competitive attribution, logistics, shelf credit/capacity, stock paths and recognized SKU COGS are not held constant by content edits. Even the all-seat median can change. Unchanged suburban-C13 has only **4.6M** lower-band arithmetic headroom; industrial-C05 only **17M** upper headroom. Old model errors greatly exceed those margins. The candidate's fit is a hypothesis to measure, never a gate pass or confidence interval. A single seed cannot prove held-out robustness or margin compliance.
- **Requests to coordinator:** pin this content snapshot and remeasure the same 97 offered seats on Modal under service2 p100-c14 / utility-v2 / logit-v3 with events/seasons/risks off; report full-precision median/band, every seat, original-89 regressions and unsupported seats separately. Capture per-SKU GT sell-in/COGS, consumer sell-through, local supply, shelf/order/credit/warehouse constraints and actual fixed sinks to replace the C18 surrogate and regional unit-elasticity guess. Recheck public-seat expectations and Beta version/hash/snapshot retention before merging; no export wiring is needed. Legacy M1 files/goldens are untouched; replay of an old Beta save requires its old frozen content, not replacing that content under the same identifier.

### E. Verification performed

`npm test -w packages/content`: **Test Files 13 passed (13); Tests 201 passed (201)**. `npm run typecheck -w packages/content`: **`tsc -p . --noEmit`, exit 0**. Two initial new-test failures (half-milli rounding expectation and a shadowed calibration-row lookup) were fixed before this passing run. The new arithmetic regression checks historical error statistics and all 97 candidate rows; it does not resolve weeks or claim a profit gate passed. Existing full-package tests include short 1–2-week checks only. No local 52-week match, heavy harness run, Modal job, dependency install, commit or version/export change was performed.

## T262f — Central-market C19 supply audit (2026-12-04)

**No economic content change; diagnosis blocked by missing weekly telemetry.** The brief permits one local baseline and at most one post-change match. Its requested region-major seat index is **58**: two regions × 20 categories + C19's zero-based category index 18. Command: `npm run experiment -w packages/test-harness -- beta-coverage --seeds 1 --seat-from 58 --seats 1`. The baseline process was **killed at its configured 600,000 ms (10-minute) background time limit**, before a job result, annual summary or results files were written. Its captured output contains only the npm command banner and `[killed]`. It was not restarted, and no post-change match was run. This attempt provides **no new measured profit or weekly-flow numbers**; do not replace the historical result with a zero or call its invariants passed.

### A. What the supplied coverage does and does not establish

[coverage-8dce662.md](coverage-8dce662.md) reports central-market C19 **1,414M revenue, 116M profit, 8,741 consumer packs and 352 own-stockout days**; new_urban C19 **2,134M profit / 53,281 packs / 11 days**, suburban **713M / 21,732 packs / 3 days** (the brief says 2, but the checked-in table says 3). The approximately **423M** floor comes from that full matrix's approximately 1,058M median, not from a one-seat sample. These are historical rounded measurements, not observations of which flow bound first.

`round.ts` counts a day when **any represented own shelf** is empty after sales (`ownStockouts`, lines 1261–1270). It does not measure warehouse saturation, wholly unmet category demand or how many packs a company failed to supply. Thus **352 days does not establish a supply-bound seat**; the title's causal premise still needs the requested flow trace.

### B. Content audit: exact current inputs, not resolved-week observations

The new `packages/content/test/t262f-supply-audit.test.ts` checks these values without resolving a match. Existing callers remain the assembler's derived cohorts/market/opening inventory, public content, the engine and service2; no schema, export, fixture, public projection or production caller changes.

| Candidate | Verified current input / code path | Conclusion and remaining uncertainty |
|---|---|---|
| Outlet compatibility / outlet type | C19 is ambient; **all 12** central-market outlets explicitly support ambient. Each has **12,000-pack** shelves and **320M VND** credit. | No missing storage permission or outlet-type gate. Shared use, outstanding invoices and later credit headroom still require runtime evidence. |
| Eligible opportunity after T262e | Central C19 weekly nominal pack equivalents: S **304**, L **319.2**, wipes **760**; C19 envelope **16,000 VND/household/week**, wallets equal the sum of envelopes. | Demand was doubled and funded, but these are scheduled opportunities before no-buy, local competition, budget/whole-pack rejection and GT service, not forecast sales. |
| Cheap local supply | `ct_market_gate` **21**, `ct_old_street` **7 packs per SKU per day**, each at **8,000 bps** of reference shelf price. That is **196 packs per SKU/week** across the region. The category heuristic gives the same pack count to distinct diaper sizes and wipes, although their opportunities differ. | A concrete competing mechanism, not a measured causal finding. Central local supply scales with rounded compatibility demand when eligibility changes; doubling opportunity is not an isolated demand treatment. Do not silently tune all regions' local-supply rank. |
| MOQ / opening liquidity | All nine supplier offers' maximum isolated MOQ spend is **1,425,600 VND** (cheap large diapers: 8 × 178,200), versus **500M** opening cash. Lead times remain **5/3/2 days**, cheap/balanced/fast. | No intrinsically unaffordable opening MOQ. Later cash, reservations, workforce costs and supplier choice are not observed by annual coverage. |
| Warehouse footprint | Capacity **24,000 units**; C19 footprints **12/18/2 units per pack**. Opening lots **56/59/142 packs**, occupying **2,018 units**. The full nominal weekly opportunity would occupy **10,913.6 units**. | No impossible opening basket. Weekly opportunity is not a cover target; pipeline plus cover and SKU imbalance could still bind later. Do not increase global warehouse capacity or alter C19 pack definitions speculatively. |
| Harness replenishment | `service2-player.ts:61–98` estimates last-week own sell-out plus outstanding GT requests; zero estimates fall back to opening stock, with a minimum **60/88/80 packs/week** from `standardUnits`. It reserves cash and capacity for POs, chooses affordable timely offers or the fastest fallback, then targets `(lead + 7 + 14)` days less warehouse stock and pending POs. | The standard-unit value used as a pack floor and the sales-driven feedback deserve a trace, but neither is proved to cause this seat's loss of opportunity. Do not modify the harness within this content task. |
| Engine GT feedback | `market/reorder.ts:118–123` derives 14-day targets from trailing seven-day sales; after day 7, zero sales falls back to **one trial pack**, not the configured opening cover. `round.ts:1291–1307` only offers warehouse stock / POs due within three days. | A stockout → low sales → low orders loop is possible. Need weekly/daily PO, GT order, stock and sell-out evidence before attributing the seat failure or requesting a policy change. |

### C. Exact harness finding and request to its owner

Contrary to the brief, the permitted `beta-coverage` command **does not write per-week rows**. `runCoverageJob` retains states/reports/commands inside `simulate`, checks invariants, reduces `weeklyRows` to one annual `CoverageRow`, then discards the history (`packages/test-harness/src/experiments/beta-coverage.ts:74–105`). Its row has no week, SKU, ordered, received, delivered, warehouse/shelf stock or unmet quantity. `experiment-cli.ts:64–85` writes only these aggregate `rows.csv` and `manifest.json`. Reading those files cannot reconstruct the requested flow or distinguish the candidates above. This is a verified observability defect relative to T262f's diagnostic requirement, **not a verified economy-engine defect**.

**Request — harness owner/coordinator:** add a separate diagnostic flow file from the **same** coverage simulation before its history is discarded, without altering policies, RNG, annual-row schema or replay inputs. For the pinned player, retain week × SKU × cluster delivery/sell-out/closing shelf rows; record SKU-level PO commands, actual receipts and warehouse stock separately so warehouse totals are not duplicated across clusters. Include pending POs/ETAs, GT requests/expiry, cash/credit/space constraints, supplier selections and local/rival sales. Existing `WeeklyReport.clusterSku` exposes delivery, sell-out, warehouse and shelf stock; **exact market unmet packs are not in that report** (only `demandServedBps` and stockout days). Exact unmet and rejected/expired daily requests require a diagnostic capture at the model/runner boundary, not an inferred `stockoutDays × demand` value. Keep market unmet separate from supplier-attributed lost sales.

After that owner change, request authorization for a new one-seat diagnostic baseline (the allowed baseline has already been used), identify the first binding flow with weekly numbers, and only then choose a scoped central-market C19 content treatment or a measured engine/service2 request. Preserve other regions' C19 inputs and the old Beta content snapshot. Remeasure the full matrix on Modal for final median/band acceptance; this task adds no export or dependency and does not edit the harness/engine. Account for the timeout when sizing any authorized diagnostic job; do not spend another local match solely to obtain the same insufficient annual fields.

### D. Verification and before/after status

- **Before (historical, rounded): 116M VND annual profit** from coverage-8dce662, not a completed T262f local baseline. **Local baseline: unmeasured due to timeout. After: not run; no content treatment.** The approximately 423M target is **not met by the available historical result and not remeasured here**. The first binding flow remains unmeasured; T262f is blocked, not balance-complete.
- `npm test -w packages/content`: **Test Files 14 passed (14); Tests 204 passed (204)**, including the three new pure content-audit cases. Last run duration 9.09 s. No 52-week simulation is added to the content suite.
- `npm run typecheck -w packages/content`: **`tsc -p . --noEmit`, exit 0**.
- No engine/harness edits, economic value changes, dependency installation, commit, version bump, export wiring or full-matrix experiment. Documentation records the failed baseline attempt, not an invented causal diagnosis or a successful profit repair.
