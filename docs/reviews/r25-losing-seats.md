# R25 — Losing seats are crowded pools, not dead industries

## Scope, evidence and recommendation

Read-only review of `docs/content-beta/seat-par-4f0c5b6.csv` against the executable Beta content and the required industry/map/value drafts and R18/R19 reviews. Only this document is delivered. No content, code, contract, fixture, export, dependency or version changes; no simulations, experiments, tests, cloud dispatches, commits or pushes.

**Recommendation:** make the existing public occupancy-par display warn explicitly about crowding, without capping legal choices. Do not try to repair all 29 cells with a blanket suburban population/outlet increase, payroll subsidy or category margin increase. Those treatments also reward the already-profitable solo seats, and a regional subsidy rewards C08. Test narrowly scoped local-supply and procurement contrasts before approving an economic change. There is no existing occupancy-dependent content term that can subsidize only the second/third firm while leaving solo economics unchanged.

**Read/impact map:** contracts `content.ts`/`api.ts`; Beta assembler, regions, both industry fragments, inherited M1 roles/freight, tech and operations; setup, v3 procurement/composition, reorder, operating expense/revenue posting and scoring; seat-par experiment/preset/CLI, cloud launcher, frozen CSV/provenance; relevant GDD opening/competition rules; existing SETUP par display. A documentation-only finding requires no caller/test/fixture/export edits. Future changes need the owner handoffs in §6, not silent schema or engine changes here.

### What the evidence does and does not establish

- **29/291 cells are negative, none zero:** 10 occupancy-2 and 19 occupancy-3 cells across **19 seats**. Suburban accounts for **17** cells; industrial 6, central_market 4, residential 2, new_urban 0.
- **All 97 occupancy-1 means are positive.** These are crowding-sensitive seats, not categories demonstrated unable to earn money alone. Suburban C12 is nevertheless a weak solo seat: only **132.376M/year**.
- “Every NPC loses” is stronger than this CSV supports. It contains means, not individual signs, minima, dispersion or bankruptcy. Four seeds do not cover all seven profiles in every pinned slot. The experiment uses seed-dependent profile shifts; occupancy 1/2/3 supplies 4/8/12 target-company appearances across four seeds, not 4/8/12 independent demand seeds (`packages/test-harness/src/experiments/seat-par.ts:33–77,131–141,175–182`).
- The quartet is **not uniformly negative in all regions**. At occupancy 3, C04 loses in industrial/suburban; C09 in every region except new_urban; C12 in industrial/suburban; C17 in industrial/central_market/suburban. New_urban C09 is positive but thin: **16.046M/year**.
- Provenance is seeds **1–4 at 4f0c5b6, after T379**, Actions `par12-s1..s4`; four seed means were merged and rounded to integer VND (`packages/content/src/beta-seat-par.ts:1–2`; `docs/prs/T389-seat-par-t379.md:1–2`; `scripts/cloud/seat_par_table.py:3–18`). No raw cloud artifacts were downloaded here.

The benchmark is stationary, not a seasonal/hazard stress test: it removes risk/riskSetup and empties seasons/events/scenario starts, **but retains tech, channels, operations, finance and sector content** (`packages/test-harness/src/experiments/beta-common.ts:85–88`). It runs 52 weeks, eight NPCs, logit-v3/utility-v3, neutral capacity, integer prices and v2 state rules; only the target's initial competitors are pinned (`packages/test-harness/src/experiments/seat-par.ts:33–77`; `packages/test-harness/src/match.ts:41–55`). Thus the CSV includes optional operating decisions and is not an isolated payroll-versus-demand experiment.

## 1. Findings table

Money is **M VND** unless explicitly per pack. Expected changes below are **static sensitivities, not measured forecasts**; §4 gives their assumptions and exposes the solo/strong-seat tradeoff.

| Pattern | Binding economics / cause, with source | Smallest lever worth considering | Expected occupancy-2/3 effect and strong-cell risk | Confirm with (§5) |
|---|---|---|---|---|
| Suburban: seven negative pairs, ten negative triples | Only **12,300 households**, four disconnected clusters, 12 ambient/fresh outlets; **9M payroll + 0.35M rent/week** per opening company. Same 12 relationships/company, not new demand. Public local-supply rank **90**, converted to finite supply at **80% reference shelf** (`beta-regions.ts:45–58,88–119`; `an-phu-beta.ts:174–185,243–257`; paths under `packages/content/src/`). Reference economy contribution pools for the seven weak pairs are only **38–56M/week before choice/local supply/fixed costs**, divided across firms (§3). | First: conditional SETUP crowding warning using existing public pars. Economic contrast: suburban localSupply **90 → 60**, alone; do not change households or margins simultaneously. | Warning: **0 economic par change** at every occupancy. Local-supply arm reduces generated local packs by about one third, but the demand recaptured is unknown. A scenario reclaiming 10% of reference contribution adds roughly **99–125M at occ2 / 66–84M at occ3** for C04/C09/C12/C17; does **not** cure the deepest triples. Solo and C08 can also gain. | `SUB` (all 18 suburban seats, including strong controls). Retain local sell-out/capacity and per-company ledgers. |
| C04: industrial and suburban fail already at two | Balanced acquisition is **82.5% of wholesale**; economy/fast **79.2%/85.8%**. At p100, economy contribution after freight is **6,556 / 6,140 / 24,860 VND/pack**. Frequencies **0.25/0.25/0.01**, with industrial fit **0.75**; suburban reference pool **42.098M/week**. Everyday formats substitute and loose tea is much cheaper per cup, so the source-basket value overstates a bag-heavy sales mix (`beta-industries-01-10.ts:28–30,57–65`; `an-phu-beta.ts:24,42,61–86`). | Narrow procurement contrast: balanced ratio **82.5% → 77.5%**, retaining 0.96/1/1.04 profile factors and all demand/tickets/life. | Economy reference contribution rises **23.4%** at unchanged sales. Suburban two-term sensitivity gives **~+81M/+48M** at occ2/3, still about **−60M/−231M**. Solo gets a larger absolute gain (~167M by the same sensitivity), and healthy urban/central/residential tea gains too. Not a complete fix. | `TEA`: indices **3,22,42,62,82**, one seat/job; all occupancies. |
| C09: three-way losses in four regions, pairs fail industrial/suburban | Slow replenishment **0.10/0.10/0.15 packs/hh/week**; balanced cost **82% of wholesale**, economy **78.72%**; p100 economy contribution **8,412 / 2,028 / 12,668**. Three separate uses cannot all migrate to the largest-margin pack. Regional reference pools **43.339–73.016M/week**, before cheaper local supply and dilution (`beta-industries-01-10.ts:43–45,57–65`; `an-phu-beta.ts:25,32,47,76–86`). | Balanced ratio **82% → 77%**, same profile factors. | Economy reference contribution **+22.8%**. Suburban sensitivity **~+88M/+58M**, leaving **~−14M/−173M**. Solo gain ~184M; new_urban's narrow positive triple and stronger pairs also rise. | `SAUCE`: indices **8,27,47,67,86**, all occupancies. |
| C12: suburban weakest; industrial triple only −7.151M | Current rates are already **7/12, 0.175, 7/600** (not the older V02 0.50/0.15/0.01). Suburban snack/gift fit **0.8**; source packs **5,740 / 1,722 / 114.8/week**, economy contribution pool only **38.000M/week**. Costs **73.5/77.5/81.5% of wholesale**. Gift life **180 days**, footprint **6**, rare demand and local gift supply far above scheduled gifts (§3); this is not R19's three-day leaf problem (`an-phu-beta.ts:26,50`; `beta-industries-11-20.ts:24–30,96–109`). | Prefer warning/local-supply contrast before another global demand increase. Optional margin contrast: all three supplier ratios **−5 percentage points**, without altering retail tickets. | Fixed-mix contribution **+19.2%**. Suburban sensitivity only **~+50M/+28M**, still **~−175M/−315M**. Strong solo industrial C12 (**1,229.890M**) and healthy regional seats gain too; repairing the −7M industrial triple is not proof suburban is repaired. | `SWEET`: indices **11,30,50,70,89**, all occupancies. |
| C17: industrial/central/suburban triples; suburban pair | Rates already raised to **0.1625/0.13/0.065**, all independent cleaning uses. Economy contribution **13,060/8,300/11,100**; regional reference pools **48.250–107.013M/week**. Suburban local capacity for kitchen cleaner exceeds its scheduled source packs; long **730-day** life means ordinary freshness is not binding (`an-phu-beta.ts:27,34,55,63–66`; `beta-industries-11-20.ts:55–60,171–184`). | Optional category procurement **72/76/80% → 67/71/75%**; no global household/role change. | Reference contribution **+18.0%**. Suburban sensitivity **~+65M/+42M**, still **~−62M/−213M**. Solo gain ~154M; healthy urban/residential firms gain too. | `CLEAN`: indices **15,35,55,75,93**, all occupancies. |
| Remaining negative cells: C14 central pair/triple + residential triple; suburban C01/C15/C20 triples | C14 has household freezer eligibility **40% central / 50% residential**, only **6 frozen outlets central**, 180-day life, footprint3, economy cost **78%** of wholesale. Central scheduled source pool **4,256 packs/week**, economy contribution **51.473M/week**, before local competition, versus **9.8M opening fixed/company/week**. Suburban C01 has no-buy weight **12,000**, C15 still has true short-life execution risk, C20 has bulky paper footprint **10/3/3**; these are not one common tea-margin defect (`an-phu-beta.ts:27–29,52–58,155–169`; `beta-regions.ts:97–100`; `beta-industries-11-20.ts:37–48,73–78,126–139`). | Apply same conditional warning; keep C14/freezer, C15/expiry and C20/space diagnosis separate. Do not indiscriminately lengthen life or add frozen capability to unsupported seats. | Warning **0/0** par change. A universal two-company cap would avoid triples but still admit the negative central C14 pair and nine other negative pairs. No evidenced common numeric economic repair for these residuals. | `NEG` exact 19 seats; narrow C14 follow-up **32,52**, C15 **91**, C20 **96**. |

Short content filenames in this table refer to `packages/content/src/`. These content-only candidates leave C08's own procurement/demand fields untouched, but other companies' allocation and optional investment can still spill over: “C08 unchanged” is a control to measure, not a guaranteed whole-match outcome.

## 2. Occupancy 1 is healthy; dilution crosses the cost floor

Frozen CSV means, rounded to three decimals for presentation. **Bold cells are negative.** Sources: `docs/content-beta/seat-par-4f0c5b6.csv:26–52,71–109,203–220,239–292`.

| Region | Industry | Occ1 | Occ2 | Occ3 |
|---|---|---:|---:|---:|
| central_market | C09 | 604.870 | 32.777 | **−169.192** |
| central_market | C14 | 520.953 | **−3.775** | **−194.981** |
| central_market | C17 | 763.414 | 80.245 | **−113.934** |
| industrial | C04 | 436.855 | **−36.504** | **−279.829** |
| industrial | C09 | 508.922 | **−57.165** | **−256.902** |
| industrial | C12 | 1,229.890 | 320.253 | **−7.151** |
| industrial | C17 | 772.846 | 51.615 | **−178.660** |
| residential | C09 | 822.670 | 244.262 | **−44.872** |
| residential | C14 | 960.205 | 192.139 | **−58.405** |
| suburban | C01 | 562.050 | 164.089 | **−29.848** |
| suburban | C02 | 519.959 | **−32.215** | **−197.758** |
| suburban | C04 | 226.458 | **−140.653** | **−279.201** |
| suburban | C09 | 319.603 | **−101.358** | **−231.506** |
| suburban | C11 | 356.619 | **−111.450** | **−233.317** |
| suburban | C12 | 132.376 | **−225.369** | **−342.603** |
| suburban | C13 | 182.816 | **−140.803** | **−253.762** |
| suburban | C15 | 412.975 | 95.562 | **−26.175** |
| suburban | C17 | 369.095 | **−126.728** | **−255.088** |
| suburban | C20 | 433.814 | 116.578 | **−46.039** |

A simple fixed-pool comparison fits the direction surprisingly well, without proving exact causality. If solo annual profit is `P1` and annual opening fixed cost is `F`, equal sharing predicts `Pn ≈ (P1 + F)/n − F`. Suburban has **F=486.2M**: C12 predicts **−176.912M at two / −280.008M at three**, versus measured **−225.369/−342.603M**. C04 predicts **−129.871/−248.647M**, versus **−140.653/−279.201M**. Industrial C09, with **F=577.2M**, predicts **−34.139/−215.159M**, versus **−57.165/−256.902M**. Pool splitting plus duplicated overhead explains the scale; lower prices, different supplier mix, optional costs, stock/service and profile shifts explain why this is not an accounting identity. The CSV alone cannot allocate those residuals among mechanisms.

## 3. Content economics: the pool, costs and actual constraints

### A. Twelve outlet relationships do not mean twelve private outlets

Every ambient company initially signs the same **12 eligible regional outlet IDs**. The same shelf space, outlet credit and household demand are reused; a second or third company does not create another audience (`packages/sim-core/src/setup.ts:98–157`; GDD `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:195–207`). Each still serves up to 12 partners; **6/4 outlets per firm** is only an equal-share *economic equivalent* at occupancy2/3, not the initialized partner count.

Suburban has **4,305 + 4,305 + 2,460 + 1,230 = 12,300** households in four clusters; other regions have 18,400 / 20,000 / 15,200 / 24,800 households (industrial/residential/central/new). Suburban shelves total **96,000 packs** and credit **160M/outlet**, seven-day terms; central/new shelves are **144,000**, credit **320M/outlet**. These are shared throughput/working-capital limits, not revenue (`packages/content/src/beta-regions.ts:7–58,88–119`).

V3 reaches only the cohort's cluster. Co-located outlets pool into one point, and sellers of identical goods do not create extra upstream demand (`docs/ENGINE-INTEGRATION.md:109–115`). Suburban's smaller, fragmented catchments and fewer outlets per cluster are therefore relevant; there is **no distance-freight surcharge inferred from its delivery-note prose**. Executable regional distance penalty is zero and freight is the same 100/pack (`packages/content/src/an-phu-beta.ts:172–185,257`).

### B. Mandatory opening fixed cost and optional/variable sinks

Opening staff use **global**, doubled M1 wages: two sales at 2M, two warehouse at 1.6M, one admin at 1.8M = **9M/week** (`packages/content/src/an-phu-m1.ts:637–661`; `packages/content/src/an-phu-beta.ts:243–245`; `packages/sim-core/src/setup.ts:71–75`). Regional wages are not retroactively substituted into starter payroll. R18/R19's old rental numbers must not be copied into this snapshot.

| Region | Rent/week | Opening payroll + rent/week | Unchanged-staff annual fixed cost |
|---|---:|---:|---:|
| industrial | 2.100 | 11.100 | 577.200 |
| residential | 1.750 | 10.750 | 559.000 |
| central_market | 0.800 | 9.800 | 509.600 |
| new_urban | 4.400 | 13.400 | 696.800 |
| suburban | 0.350 | 9.350 | 486.200 |

Rent sources: `packages/content/src/beta-regions.ts:8–18,30–48`; inherited industrial/residential rents `packages/content/src/an-phu-m1.ts:12–37`. Actual annual payroll can change with staffing/churn; this is an opening-cost basis, not a ledger measurement.

- **Freight is variable: 100 VND/delivered pack**, not a second fixed weekly charge. GT delivery recognizes distributor revenue and COGS; the outlet's 18–25% markup is not extra distributor income (`packages/sim-core/src/round.ts:1148–1167`).
- Operating bases add **5,000 VND/order event** before tech savings (10 admin minutes × 500 VND/minute), on receipt and first GT fulfillment/online dispatch; they also impose **0.5% receiving pack loss**, **0.2% weekly warehouse theft** and **90% repeat-order retention** before applicable effects. These hurt small fragmented orders and retained stock; do not report them as fixed percentages of annual revenue (`packages/content/src/an-phu-beta.ts:258–260`; `packages/sim-core/src/round.ts:747–755,961–965,1163,1407–1414,1454–1462`).
- **Mandatory opening tech upkeep is zero**: initialization has an empty bench (`packages/sim-core/src/setup.ts:79`). Tech is retained in seat-par, so subsequent equipped portfolios can cost money. Current ACTIVE 1★ weekly fees are **DMS40k / ERP60k / HRMS40k** after the Beta one-tenth transform; WMS/TMS remain **500k each**, DWH **350k** after the high-tier transform (`packages/content/src/beta-tech.ts:66–105,258–273`). Actual `tech_fees` also include non-upkeep expenses. A full portfolio fee cannot be assumed for every cell, nor can optional fees be called zero without the raw ledger. T388 security/search prices differ from 4f0c5b6 (§5).
- Owned/online channels are also optional, not a mandatory GT rent surcharge. No category-specific cold-storage weekly fee is evidenced for the ambient quartet.

The starting **500M cash** finances a loss for a while; it is not revenue or profit. The **24,000-unit warehouse** and **17,500 opening picks/week** (two ×1,250×7) are the same per firm; two sales staff can visit **16 outlets/day**, enough for the 12 starting partners. For the slow-selling ambient quartet, the static data support demand/capture/margin versus duplicated overhead as the primary pattern, not an established universal warehouse bottleneck. Per-week capacity telemetry is still required.

### C. Weekly source opportunity, not guaranteed sales

Calculation: `packs_i = households × eligibility × regional fit × f_i`; reference contribution `G = Σ packs_i × (wholesale_i − cheapestCost_i − 100)`. Fractions are expected regional occasions, not fractional physical inventory. Actual v3 demand is group-standard-units; equivalent formats can substitute, then price, no-buy, local supply, budgets, stock, service and optional channels determine fulfilled sales. Source: `packages/content/src/an-phu-beta.ts:20–58,76–121`; price/cost rows cited in the findings table. The old value drafts explain units/intent, but current executable rates/costs supersede them.

| Suburban industry | Source packs/week, SKU01/02/03 | Reference shelf purchase value/week | G/week before overhead and competition |
|---|---|---:|---:|
| C02 | 9,225 / 9,225 / 9,225 | 232.470 | 56.125 |
| C04 | 3,075 / 3,075 / 123 | 256.763 | 42.098 |
| C09 | 1,476 / 1,476 / 2,214 | 247.968 | 43.456 |
| C11 | 4,317.3 / 1,439.1 / 1,439.1 | 183.054 | 41.993 |
| C12 | 5,740 / 1,722 / 114.8 | 176.792 | 38.000 |
| C13 | 7,380 / 2,952 / 1,476 | 173.578 | 39.321 |
| C17 | 1,998.75 / 1,599 / 799.5 | 205.192 | 48.250 |
| C08 control | 11,808 / 7,380 / 1,476 | 1,441.757 | **364.926** |

For example, suburban C12's **G/3=12.667M/week** leaves only **3.317M** over 9.35M starter fixed costs even before local supply/choice/execution and optional costs. Its source contribution pool is only about **one ninth of C08's**. The measured suburban C08 annual pars are **2,467.937 / 2,273.710 / 1,625.724M** at occupancies 1/2/3 (`docs/content-beta/seat-par-4f0c5b6.csv:257–259`): even its triple earns far more than the weak categories' solo means. Boosting every suburban household therefore improves the strongest staple as well as the weak snacks; this is not a neutral cure.

| Regional reference G/week | Industrial | Residential | Central | New urban | Suburban |
|---|---:|---:|---:|---:|---:|
| C04 | 47.232 | 68.452 | 65.029 | 93.369 | 42.098 |
| C09 | 43.339 | 58.884 | 44.752 | 73.016 | 43.456 |
| C12 | 73.074 | 77.236 | 70.439 | 110.493 | 38.000 |
| C17 | 54.134 | 78.455 | 53.663 | 107.013 | 48.250 |

Industrial weak tea/cleaning fit, small central/suburban catchments with abundant local supply, and better urban audience/capture explain **patterns**, not a proof that reference G is realized. C04 loose tea is **800 VND/cup** at reference shelf versus tea bags **1,500/cup**. Its two everyday formats share a use group, so a cheaper loose-heavy mix can reduce VND turnover compared with the tabulated source mix. C09 and C17's unlike uses cannot be pooled into one high-ticket product (`packages/content/src/beta-industries-01-10.ts:28–30,43–45`; `packages/content/src/an-phu-beta.ts:63–66`).

### D. Local supply is a material competing pool, and its mix is particularly hostile to rare gifts

The rank **90 is not 90% observed local market share**. The assembler uses `share=rank/150`, then rounds a heuristic based on **rounded category units** and inverse SKU pack sizes, assigning the **same packs per SKU** within a cluster. Consumer demand instead uses the precise group map. Thus local product mix is not calibrated to each use's actual frequency (`packages/content/src/an-phu-beta.ts:76–86,174–185`).

Manual application of that formula to suburban's four cohort counts gives these weekly regenerated capacities:

| Industry | Local packs/week **per SKU** | Source packs of SKU03/week | Important contrast |
|---|---:|---:|---|
| C04 | 917 | 123 | Local gift capacity **7.46×** scheduled gifts; local ordinary tea ~30% of each source format's packs. |
| C09 | 917 | 2,214 | Capacity ~62% of each sauce source pool and 41% of granules; all priced at 80% reference shelf. |
| C12 | 966 | 114.8 | Local gift capacity **8.41×** scheduled gifts; local candy capacity ~56% of source candy packs. |
| C17 | 1,043 | 799.5 | Local kitchen cleaner capacity **1.30×** scheduled packs; ~52% of dishwashing and 65% of floor-cleaner packs. |

These are **capacities, not local sales or quantities to subtract mechanically from company demand**. They identify a plausible capture constraint and a content-heuristic mix problem worth confirming. The local price advantage persists against a company at p95: its retail quote is roughly 95% of reference, still above local's 80%. Competition among firms additionally splits GT orders with supplier beta **60,000**, while the usual no-buy **2,500 is an outside-option weight**, not an assumed flat 25% sales loss (`packages/content/src/an-phu-beta.ts:155–185`; `packages/sim-core/src/market/reorder.ts:117–143`; `docs/ENGINE-INTEGRATION.md:111–115`).

### E. Perishability/storage is not the ambient quartet's common explanation

C04/C09 live **365 days**, C17 **730**, C12 biscuits/gifts **180**, candy **365**. All are ambient and have 12 compatible outlets. Their footprints are C04 **1/1/4**, C09 **2/1/3**, C12 **1/1/6**, C17 **4/2/1**. Long shelf life makes multiweek cover feasible; rare gifts can still tie up space/cash or expire, but no raw trace here shows spoilage is the dominant sink. MOQ and lead-time choices matter: C04/C09 economy/balanced/fast leads are **5/3/2 days**; C12/C17 also **5/3/2** (`packages/content/src/beta-industries-01-10.ts:28–30,43–45,57–65`; `packages/content/src/beta-industries-11-20.ts:24–30,55–60,96–109,171–184`).

Do not transplant R19's historical fresh-policy defect into the current quartet. Current v3 explicitly forecasts perishable lot expiry and caps fresh procurement (`packages/sim-core/src/npc/utility-v3.ts:33–50,94–104,141–181`); C15 still warrants its own measured waste/service analysis. C14's freezer eligibility/outlet subset and C20's bulk constraint are separate from ambient long-life turnover.

## 4. Lever sizes, solo preservation and the cap decision

### Quantified contrasts, not shipping recommendations

For the procurement effects in §1, a transparent sensitivity is `ΔPn ≈ r × (Pn + F)`, where `r` is the proportional increase in source-basket economy contribution and `F` the annual opening payroll/rent. This is a **two-term illustration**, not observed gross contribution: actual Pn includes unknown optional costs, staffing, supplier mix and different prices. C04/C09 reduce the balanced source ratio by five points, so economy acquisition falls **4.8% of wholesale**; C12/C17's literal supplier offers fall five points each. This gives r **23.4% / 22.8% / 19.2% / 18.0%**, respectively. Recompute opening inventory quantities/costs through the existing equal-value assembler; do not grant a windfall by retaining an old procurement basis (`packages/content/src/an-phu-beta.ts:211–229`).

Other candidate levers have predictable drawbacks:

1. **Suburban households +25%** (12,300 → 15,375, adjusting cohort counts consistently) also expands generated local supply. If captured contribution scaled proportionally, `ΔPn≈0.25(Pn+486.2M)`. Suburban C12 would gain only **65.2M / 35.9M** at occ2/3 and remain **−160.2M / −306.7M**; solo gains **154.6M**. In that same simplified model, C12 requires **1.86× / 3.39×** captured contribution just to break even at occ2/3. This is not a small population fix. C08's much larger source pool grows too; reject a blanket household lift as the first contrast.
2. **More suburban outlets in the same clusters:** adds **zero households and zero scheduled demand units**. It can improve shelf/credit/point availability, but does not mint another demand pool; it can also increase paperwork and leave a company signing only the first 12 outlets. No defensible proportional par increase follows from `12 → 18`. Establish shelf/credit/route saturation first. Reducing outlets is not a payroll reduction unless staffing policy actually changes.
3. **LocalSupply 90 → 60:** generated capacities above become approximately **609/609/637/700 per SKU/week** for C04/C09/C12/C17 after rounding. How much freed capacity becomes company sales is unknown. For scale only, reclaiming **10% of reference G** gives `ΔPn=52×0.10×G/n`: C04 **+109.5/+73.0M**, C09 **+113.0/+75.3M**, C12 **+98.8/+65.9M**, C17 **+125.4/+83.6M** at occ2/3. Solo gains twice the occ2 increment if unconstrained; C08 may benefit substantially. This arm tests the local-capture hypothesis, not a promised cure or a source-supported local trade statistic. A later per-use local-supply calibration is cleaner than perpetuating equal gift/ordinary pack supply, but needs content/model review rather than an ad hoc category-name engine branch.
4. **Suburban rent → zero** saves only **18.2M/year/company** at every occupancy. It leaves even C02's pair negative (**−14.0M**) and C12's triple around **−324.4M**. A **1M/week realized payroll reduction** saves **52M/year** at all occupancies, with potential capacity/service costs; a 50% opening-payroll cut saves **234M**, still leaving C12's triple about **−108.6M** at unchanged business. Closing its full deficit by overhead alone needs **6.59M/week**, approximately 73% of starter payroll. Lowering regional new-hire wages alone does not change existing global starter wages. Broad wage cuts also boost C08 and every solo firm.
5. **Tech upkeep discounts** save `equipped fee reduction × billed weeks`, not a guessed universal amount. For example, removing a continuously billed 500k/week WMS fee for 51 billing weeks saves at most **25.5M** of upkeep, before behavioral changes. This does not explain or close a −343M mean by itself. Quantify actual portfolios and `tech_fees` before bundling a subsidy. Avoid nerfing the useful tech/cost tradeoff to conceal a weak market.

**Solo-preserving preference:** a factual warning changes **no par**, adds no subsidy and helps informed players avoid overentry. Economic content terms above do not condition on occupancy, so none guarantees unchanged occupancy1. If design requires nonnegative means at both two and three firms **and** approximately unchanged solo pars, request a separate PO-approved competition/cost-sharing mechanism; do not label that a tiny content-only correction. Healthy solo means alone do not prove every profile is healthy, and a lower sampled profit is not a legal carrying-capacity theorem.

### SETUP warning: use existing facts, respect sealed choices

SETUP already displays occupancy1/2/3 pars (`apps/web/src/screens/setup-beta/index.tsx:160–164`), and `scoringV2.seatPar` is public under the content projection (`packages/contracts/src/api.ts:104–106`; `packages/contracts/src/content.ts:18–26`). A conditional warning can therefore use existing public data rather than add hidden-demand fields:

> “Crowded seat: the sampled annual benchmark is negative with 2 or more companies. Solo benchmark is positive; this is not a profit guarantee. Competitor choices remain sealed until reveal.”

For seats negative only at three, say “with 3 companies,” not “with 2 or more.” Show the three values and benchmark version. Do not claim a certified maximum occupancy, infer competitors' sealed picks, falsify LOW/MID/HIGH fit, or make NPCs consume hidden cohorts. Use the same warning/public facts for humans and NPC setup if N changes avoidance behavior. Avoidance changes selected-seat results, **not** the conditional economics of a fixed occupied seat.

### Do not simply cap at two: the GDD expressly disallows it

GDD §4.1 permits **everyone choosing the same region and industry**, with sealed simultaneous reveal; reuses existing outlet IDs/households; and makes market size independent of company count (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:195–207`). §4.5 explicitly states **“Không đặt giới hạn số công ty/ngành”** (`:241`). Acceptance includes shared seats/eight companies sharing an industry/cluster (`:973–974`). `seatAvailable` currently checks open region plus compatible storage, not an economic/occupancy cap (`packages/contracts/src/content.ts:440–454`). NPC pair preference is only a heuristic with a fallback, not a legal restriction (`packages/sim-core/src/npc/utility-v3-setup.ts:38–55`).

A cap needs an explicit **PO/GDD rule change**, simultaneous-choice conflict/reselection semantics and consistent server/engine/UI/harness enforcement. Even then, cap2 would exclude 19 negative triple cells but **retain all ten negative pair cells**; it is not this problem's complete fix. An optional crowding warning is the smallest compliant response.

### Negative par is defined mathematically, but may normalize losing play

Scoring uses a signed difference scaled by `max(abs(par), startingCash)`, not division by signed par (`packages/sim-core/src/scoring.ts:43–49,59–95`). Thus negative pars do not crash or become undefined. With suburban C12's triple par **−342.603M** and start500M, a still-solvent firm losing **292.603M** is 50M above par and reaches **11,000 profit-vs-par bps / S-tier threshold**. Insolvency overrides that tier. This is a design concern about rewarding relative performance in a destructive seat, not a mathematical argument for clamping pars to zero. Repair content or communicate crowding, then regenerate pars; do not hide the measured loss through a scoring-only edit.

## 5. Targeted cloud confirmation — commands proposed only, not run

### Freeze the actual treatment before comparing

A comparison to this CSV must not silently use current HEAD as the same baseline. Read-only source diff against 4f0c5b6 found the core household/category/rent/freight inputs above unchanged (the assembler's later difference is `seatShareWeeks:4`). However **T388 changes security/search economics**, and current NPCs can **pivot sectors** every fourth week with at least 12 weeks left (`packages/content/src/beta-tech.ts:236–250`; `packages/sim-core/src/npc/utility-v3-compose.ts:221–246`; target procurement `packages/sim-core/src/npc/utility-v3.ts:75–80`). Seat-par pins SETUP only and accumulates the company's annual profit under its starting-seat label. **There is no current CLI flag that freezes its category/occupancy through all 52 weeks.**

The historical sector subsystem existed, but the 4f0c5b6 v3 composer passed **no pivot candidates**, so the frozen policy did not propose switches; the unchanged selector returns no switch for an empty candidate set (`packages/sim-core/src/npc/sector-policy.ts:67–94`; historical/current composer diff). Historical tech also inherited the **5M reroll/search fee**, whereas HEAD overrides it to **175k** (`packages/content/src/beta-tech.ts:214,249–250`). Neither newer switching behavior nor cheaper search should be mistaken for a content-demand treatment.

For causal historical A/B, the coordinator should prepare **baseline 4f0c5b6 and a content-only candidate based on that same frozen operational policy**. For a current-policy calibration, H must first provide an explicitly fixed-seat-through-horizon diagnostic, or clearly label the run as a starting-seat-plus-pivot-strategy study and record weekly seat membership. Do not attribute escape into a different category to repaired C12 economics. These are requests, not changes made here.

Keep seeds **1–4**, all three occupancies, unchanged non-treatment content/policy and the eight-company setup in both arms. No `--rotate-profiles`/`--player`/`--npc-model` flags: those are not accepted seat-par options (`packages/test-harness/src/experiment-cli.ts:30–65`). The seed shifts already provide the historical rotation; seven consecutive seeds are a separate broader profile-coverage check, not an exact replay.

### Seat subsets and ordering

`eligibleSeats` enumerates **region-major content order**, not CSV alphabetical order (`packages/test-harness/src/experiments/beta-common.ts:64–80`). Zero-based ranges: industrial **0–18** (skip C14), residential **19–38**, central **39–58**, new_urban **59–78**, suburban **79–96** (skip C06/C14). Always preserve occupancy1 controls.

| Run label | Exact indices / selection | What it confirms |
|---|---|---|
| `NEG` | `3 8 11 15 27 32 47 52 55 79 80 82 86 88 89 90 91 93 96` | Reproduce all 19 affected seats / 29 negative cells; no whole-map sweep. |
| `SUB` | `--seat-from 79 --seats 18`, or 18 one-seat shards starting79 | Any suburban-only local-supply/population/rent arm; includes suburban C08 at **85** and positive controls. |
| `TEA` | `3 22 42 62 82` | C04 procurement arm, all five regions. |
| `SAUCE` | `8 27 47 67 86` | C09 procurement arm, including thin-positive urban triple. |
| `SWEET` | `11 30 50 70 89` | C12 procurement arm and strong solo controls. |
| `CLEAN` | `15 35 55 75 93` | C17 procurement arm. |
| Quartet combined coverage | `3 8 11 15 22 27 30 35 42 47 50 55 62 67 70 75 82 86 89 93` | Only if all four category levers are approved; do not confuse a bundled result with single-lever attribution. |

The existing GitHub Actions launcher can run a pushed revision with at most20 shards (`scripts/gha/sim.sh:2–13`; `.github/workflows/sim.yml:10–13,31–54`). Example **historical baseline dispatch**, for the coordinator to run, not an authorization or claim of execution:

```bash
bash scripts/gha/sim.sh push r25-neg-base-4f0c5b6 4f0c5b6 \
'seats=(3 8 11 15 27 32 47 52 55 79 80 82 86 88 89 90 91 93 96); node packages/test-harness/src/experiment-cli.ts seat-par --seed-from 1 --seeds 4 --seat-from "${seats[{i}]}" --seats 1 --occupancy 1,2,3 --threads 4 --output-dir packages/test-harness/results/r25-neg-base/s{i}' \
19 0 1 4
```

For `SUB`, use 18 one-seat shards rather than selecting unaffected regions:

```bash
bash scripts/gha/sim.sh push r25-sub-base-4f0c5b6 4f0c5b6 \
'node packages/test-harness/src/experiment-cli.ts seat-par --seed-from 1 --seeds 4 --seat-from {from} --seats 1 --occupancy 1,2,3 --threads 4 --output-dir packages/test-harness/results/r25-sub-base/s{i}' \
18 79 1 4
```

For each individual category arm, substitute its **five-index array**, shard count **5**, unique run/output labels and the coordinator's **already-pushed content-only candidate SHA** in the first pattern. Run the identical subset at the frozen baseline. Each seat is **4 seeds × 3 occupancies =12 matches**; `NEG`228, `SUB`216, one category60 matches **per revision**. These are targeted matches with other companies present, not isolated one-company simulations. No runtime/cost promise is inferred from older R18/R19 throughput.

Retain exact revision/content hashes, seed/profile/pick manifests, per-company annual profit and min/max/SD, insolvency/unpaid obligations, **weekly actual seat/occupancy**, revenue/COGS/payroll/rent, upkeep versus other tech fees, channel costs, freight versus variable-admin expense, process/theft/spoilage losses by SKU, wholesale/consumer sales and prices, supplier mix, warehouse/service/credit/shelf constraints, and local capacity **versus sell-out by use**. Recompute the pars only after the lever is accepted. Check paired deltas for occ2/3 **and solo**, and C08 spillovers for any regional treatment. Positive mean alone is not proof every NPC is safe or that seasonal/held-out acceptance passed.

For the warning alone, no economic cloud A/B is needed: par is unchanged. UI/N owners should test all three negative-pattern cases, no false warning on positive cells, sealed-choice behavior, accessibility and shared public-fact behavior. Natural setup reallocations, if measured later, must be reported as avoidance rather than changed conditional par.

## 6. Verification, known limits and handoff

**Verification performed:** file/source inspection, frozen-CSV transcription, read-only source diff and explicit manual arithmetic. A read-only Python arithmetic attempt was blocked before execution/required approval and was not run; no programmatic arithmetic result is claimed. No package test was run: this task owns only a review document and prohibits experiments/match-simulating tests. No test summary line exists to paste.

**Known limits:** no raw per-company cloud ledgers or sample extrema; negative means do not establish every profile loses, bankrupts, or is optimally played. Source-basket pools and treatment deltas are illustrative, not consumer-sales upper bounds, confidence intervals or simulated forecasts. Optional tech/channel/staffing decisions are not decomposed by the CSV. Current pivot/economics drift prevents a naive HEAD replay from being the frozen historical experiment. All proposed values are game-assumption contrasts, not researched trade schedules or approved balance fixes.

**Requests to other owners:**

1. **Coordinator/content:** decide whether the objective is informed risky overentry or guaranteed positive two/three-firm benchmarks. If tuning is authorized, test one named lever at a time with the frozen baseline, derived content/public facts/equal-value opening inventory consistent. Do not give a regional subsidy first or silently ship the modest procurement contrasts as a complete repair. Update rationale/version/pars together only after acceptance.
2. **UI/N/contracts coordinator:** add the conditional crowding warning using already-public occupancy pars and existing projection; do not reveal sealed choices or invent an occupancy capacity field. Any different schema, legal cap or occupancy-dependent economics needs explicit approval.
3. **H/N:** establish/record fixed annual seat membership before current-policy A/B; retain requested ledger/local-supply/constraint telemetry. Distinguish initial-seat performance including pivots from fixed-seat carrying economics, and sampled means from all-profile viability.
4. **PO:** do not cap at two without changing the explicit GDD rule and simultaneous-reveal semantics; even an approved cap leaves ten negative pairs. Do not solve negative benchmarks by hiding or zero-clamping them in the scorer.

**Task:** R25 read-only diagnosis and targeted confirmation plan. **Files changed:** `docs/reviews/r25-losing-seats.md` only. **Tests run and result:** not run; no simulations/experiments/cloud jobs. **Known limits:** static/source and mean-CSV evidence only, no measured treatment effects. **Requests to other owners:** coordinator/content, UI/N/contracts, H/N and PO as above. New exports required: none.
