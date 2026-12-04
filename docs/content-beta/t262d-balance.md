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
