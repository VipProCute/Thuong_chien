# R18 — Why new_urban-C10 is the outlier

## Scope, evidence and impact map

Read-only diagnosis at worktree HEAD **7576a98caef41ed5d5ab66049d398ac80121682e**, with the pre-existing H04/service2 working changes left untouched. The brief's **8281857 / 14 rotated matches** are coordinator-supplied evidence, not a snapshot reproduced here (`docs/tasks/R18.md:6–7`). Distinguish those results, the earlier R16 numerical trace, static arithmetic, and any explicitly identified local check below. No source/content/contract change, export, version, dependency, commit or Modal launch is part of this task.

**Read/impact map:** contracts `content.ts` and the `api.ts` public projection; Beta assembler, both industry fragments, regions and their inherited M1 roles/logistics; V01/V02 rationale and research anchors; `publicSeatContribution`/`setupPicks` and their existing tests; v3 group-demand/price/checkout code; T295 analyzer/CLI and its gate contract; T293 scoring and live round wiring; harness match/service/experiment construction and existing R16 evidence. Only this document is delivered; temporary `tmp-r18-*.test.ts` fixtures are removed. No caller, fixture or export needs changing for a diagnosis.

**Bottom line:** no extra zero or pack/unit conversion error was found in the C10 inputs. This is an **uncalibrated combination of deliberate game assumptions**, not evidence of deliberately designing an automatic winning seat. C10 has roughly **2.83× C11's reference wholesale purchase-value pool** in new_urban, comparable percentage procurement spreads, inexpensive per-pack handling, long life, and the largest catchment with relatively little local supply. Dividing that larger contribution between two firms and subtracting similar fixed costs amplifies the profit ratio. The public setup heuristic uses neither the numerical buying frequency nor actual use-group structure and reverses the financial opportunity ordering. It also **overcharges new_urban opening payroll by 3.1M/week relative to the initialized workforce**, a separate public-facts/runtime mismatch that affects urban C11 too. Score caps then erase most differentiation *between* the two oil firms.

## 1. Content attribution: demand, prices, costs and operating leverage

### A. The units are consistent; the frequencies are assumptions, not measurements

C10's standard unit is **100 ml**, and its 400 ml / 1 L / 2 L packs have **4 / 10 / 20 standard units**, footprints **1 / 2 / 4**, and expiry **365 days** (`packages/content/src/beta-industries-01-10.ts:14,46–54`). The weekly source frequencies are **0.25 / 0.25 / 0.10 packs per household**, so:

`0.25×4 + 0.25×10 + 0.10×20 = 5.5 standard units = 0.55 L/household/week`.

That is **0.60 source pack occasions/week**, not 5.5 bottles or 5.5 liters. It is about **28.6 L/year per modeled household**, before regional/seasonal adjustment and choice/stock/budget rejection. The three format contributions are intentionally summed into one `cooking_oil` use group; frequencies are not three copies of the total. V01 explicitly defines per-pack occasions and group aggregation (`docs/content-beta/values-C01-C10.md:12–16,204–208`), and the executable assembler multiplies each frequency by its pack units and cohort count once (`packages/content/src/an-phu-beta.ts:34–46,75–84,108–118`). The market divides cohort milli-units by **7×1000**, after the demand multiplier, without multiplying household count again (`packages/sim-core/src/market/models/choice.ts:27–44`). No missing pack divisor, duplicated household multiplier or extra zero is present in this path.

For comparison, C11 has three **different** uses: fish / meat / beans. Residential rates **0.30 / 0.10 / 0.10 packs**, multiplied by **3 / 4 / 8 units**, yield **0.90 / 0.40 / 0.80 units per household**, not a single interchangeable 2.1-unit food pool (`packages/content/src/an-phu-beta.ts:25,46,58–68`; `packages/content/src/beta-industries-11-20.ts:18–23`). New_urban's pantry multiplier is **0.9**, giving **0.81 / 0.36 / 0.72**, or **1.89** units across unlike uses, and **0.45 source packs/week**. C10's multiplier there is **1.0**, not a special hidden new_urban boost. Comparing 5.5 oil units with 1.89 canned-food units directly as physical consumption would be invalid; compare pack occasions and VND instead.

In new_urban's **24,800 households**, authoritative weekly demand is **136,400 oil units (13,640 L)** versus C11 fish **20,088**, meat **8,928**, beans **17,856** units. All three urban cohorts receive the same per-household rates; the **14,880 + 7,440 + 2,480** counts are disjoint and sum to 24,800, not overlapping family/resident populations (`packages/content/src/beta-regions.ts:113–115`). C10's corresponding category compatibility integer is **6**, but v3 consumes the **5.5-expectation group map**, not six units/household. The integer still feeds the local-supply heuristic; that rounds *up* local oil supply rather than multiplying consumer demand (`packages/content/src/an-phu-beta.ts:75–84,170–181`).

These are written game assumptions, not researched oil consumption: `docs/seed-rationale.md:1406–1420,1502–1510,1764–1776`; the research inventory has **no non-C07 numeric frequency anchor** (`docs/content-beta/research-anchors.md:135–142`). GDD §4.6 expressly leaves purchase rates/profits for calibration (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:253,266`). Do not call 0.55 L/week a proven typo or replace it with a made-up national consumption statistic.

### B. High value per pack/handling unit, not an exceptional percentage margin

All money below is **VND per sale pack**, and contribution subtracts the actual content logistics rate **100 VND/pack**, not the scorer helper's unused 300 fallback (`packages/content/src/an-phu-m1.ts:654`; `packages/content/src/an-phu-beta.ts:244`).

| SKU | Wholesale | Reference shelf | Supplier economy / balanced / fast | Economy contribution after 100 freight | Footprint; expiry |
|---|---:|---:|---:|---:|---|
| C10-01, 400 ml | 20,000 | 22,400 | 14,400 / 15,000 / 15,600 | 5,500 | 1; 365 days |
| C10-02, 1 L | 50,000 | 56,000 | 36,000 / 37,500 / 39,000 | 13,900 | 2; 365 days |
| C10-03, 2 L | 95,000 | 106,400 | 68,400 / 71,250 / 74,100 | 26,500 | 4; 365 days |
| C11-01, fish | 18,000 | 21,600 | 12,960 / 13,680 / 14,400 | 4,940 | 1; 730 days |
| C11-02, meat | 32,000 | 38,400 | 23,040 / 24,320 / 25,600 | 8,860 | 1; 730 days |
| C11-03, beans | 20,000 | 24,000 | 14,400 / 15,200 / 16,000 | 5,500 | 2; 730 days |

Sources: `packages/content/src/beta-industries-01-10.ts:46–65,81`; `packages/content/src/beta-industries-11-20.ts:18–23,81–94`. Economy / balanced / fast oil lead times are **5 / 3 / 2 days**, MOQs **60/30/15**, **40/20/10**, **20/10/5** by SKU. C11 also has 5/3/2-day offers. This is ordinary procurement, not free oil or a unique instant supplier.

At reference wholesale, C10 supplier gross spreads are **28% / 25% / 22%**; C11's are **28% / 24% / 20%**. C10 is not five times better in percentage gross margin. Its **12% outlet markup** is also lower than C11's **20%** (outlet markup is not the company's supplier margin). Its large packs offer much more contribution per handled pack; 100 freight is only **0.50% / 0.20% / 0.105%** of oil wholesale, versus **0.556% / 0.313% / 0.50%** for C11. Footprints temper this: oil economy contribution per capacity unit is **5,500 / 6,950 / 6,625**, versus C11 **4,940 / 8,860 / 2,750**. Oil does not win every capacity comparison.

The reference oil shelves are plausible retail anchors: **56,000/L** lies within **46,000–69,500/L**, **106,400/2 L** within **99,000–139,000/2 L**. The 400 ml price is a proportional assumption with no direct quote (`docs/content-beta/research-anchors.md:74–76`; `docs/content-beta/values-C01-C10.md:115–117`). The **75%-of-wholesale balanced cost** is a transplanted M1 noodle margin assumption, not a sourced oil acquisition quote. Thus a tenfold shelf-price cut would destroy the research anchor; supplier cost is a more defensible first tuning lever.

### C. The comparison that explains the profit ratio

Source-frequency arithmetic at reference prices in new_urban gives:

| Weekly regional opportunity, before choice/stock limits | C10 | C11 |
|---|---:|---:|
| Reference shelf purchase value | 749,952,000 | 283,910,400 |
| Reference wholesale purchase value | 669,600,000 | 236,592,000 |
| Economy contribution, after 100/pack freight, before wages/rent | 186,000,000 | 65,129,760 |
| Category envelope/household | 50,000 | 15,000 |
| Total category envelope | 1,240,000,000 | 372,000,000 |
| Regional published wages + rent/company (proxy basis) | 14,900,000 | 14,900,000 |
| Actual initialized wages + rent/company | 11,800,000 | 11,800,000 |
| Illustrative equal-two-firm contribution less actual opening fixed costs | 81,200,000 | 20,764,880 |

The last row is **not a forecast or an observed profit**: it ignores local supply, no-buy, price selection, stock/service, cash cycling, later headcount changes and mix substitution. It demonstrates operating leverage: **2.86× gross contribution becomes 3.91× residual profit** after the same opening fixed cost. Using the proxy's regional-wage assumption instead would give **78.100M / 17.665M = 4.42×**; that is not the actual opening payroll basis. The wage discrepancy is traced in §2. The observed ~5× gap does not require fivefold units or margins. The value rows are source-basket comparisons, not guaranteed v3 SKU sales: all oil formats compete within the same use group, and v3 compares price per standard unit (`packages/sim-core/src/market/models/choice.ts:193–244`). Reference oil costs **5,600 / 5,600 / 5,320 VND per 100 ml** on the shelf, so the 2 L pack has a **5% per-liter discount**. C11 uses cannot all migrate to its highest-ticket SKU.

The category envelope is shared, not repeated for each SKU. Nonetheless, `maxTransactionVnd` is **absent**, and the engine pools household money across a cohort. A 106,400-VND oil pack is not automatically prohibited by a 50,000-VND average household envelope; the explicit per-transaction ceiling is only enforced when supplied (`packages/contracts/src/content.ts:67–80`; `packages/sim-core/src/market/models/choice.ts:143–159,247–250`). This is a documented missing affordability calibration, not newly discovered free money or a justified reason to add a universal 50k cap. GDD's upfront-cash friction is only partially represented. Do not silently introduce a per-household cap while claiming to change supplier margin alone.

### D. Why new_urban, rather than every C10 region?

The following are static content totals, **not realized sales**. Local supply is its maximum regenerated weekly capacity converted to oil units, not measured share captured; all local oil is priced at **80% of reference shelf**. Source: `packages/content/src/an-phu-beta.ts:20–30,43–46,87–92,170–183`; `packages/content/src/beta-regions.ts:7–59,77–105`.

| C10 region | Households | Oil units/hh/week | Regional oil units/week | Source-basket shelf value M/week | Local oil units/week (% demand) | Shared physical shelf packs | Published regional wages + rent M/week |
|---|---:|---:|---:|---:|---:|---:|---:|
| industrial | 18,400 | 4.4 | 80,960 | 445.133 | 20,706 (25.58%) | 99,200 | 11.10 |
| residential | 20,000 | 5.5 | 110,000 | 604.800 | 29,036 (26.40%) | 118,400 | 10.75 |
| central_market | 15,200 | 5.5 | 83,600 | 459.648 | 57,358 (68.61%) | 144,000 | 18.40 |
| **new_urban** | **24,800** | **5.5** | **136,400** | **749.952** | **29,988 (21.99%)** | **144,000** | **14.90** |
| suburban | 12,300 | 6.6 | 81,180 | 446.342 | 62,356 (76.81%) | 96,000 | 10.45 |

The final column is the public setup proxy's **regional wage** basis, not the actual initialized wage bill. Opening staff use **9M/week in every region**: actual opening wages + rents are **11.10 / 10.75 / 14.80 / 11.80 / 10.05M**, respectively (§2). New_urban has the biggest absolute audience, highest aggregate oil purchase value, lowest relative oil local-supply capacity and large shelves; central/suburban have far more local capacity despite suburban's HIGH oil fit. Its public local-supply rank **25** becomes `share = 25/150`, versus industrial **35**, residential **30**, central **78**, suburban **90**. Local supply is finite, not an unlimited 20%-cheaper retailer. Shelf sizes are **pack capacity**, not demand; all firms/categories share the physical shelves, not one private 144k allocation per company. Credit is **320M per urban outlet**, seven-day terms, versus lower inherited industrial/residential caps; this supports high-value throughput but is not income (`packages/content/src/beta-regions.ts:95–103`; `packages/sim-core/src/setup.ts:137–175`).

**Same-region C11 control:** it has the same 12 eligible ambient outlets, 144k shelves, rents/wages and terms, and even longer expiry (730 days). Its local supply is **1,554 packs / 7,770 group-units/week**, about **16.58%** of its 46,872 total scheduled units; oil's local-capacity fraction is actually **higher**, not lower, than C11's in that same region. Therefore a C10-only local-supply omission or unusually short-lived C11 stock does **not** explain the within-region gap. Local supply helps explain *which oil region* is best; purchase value and fixed-cost leverage explain the large oil-versus-C11 gap.

**Competition:** the supplied normal match has **two companies in each of four seats**: industrial-C11, new_urban-C11, new_urban-C10 and residential-C11. V3 joins a lonely seat before opening the next pair (`packages/sim-core/src/npc/utility-v3-setup.ts:33–49`). Thus oil is not winning because it is the only uncontested company while C11 has seven rivals. All companies begin with **500M cash, 24k warehouse capacity, two sales + two warehouse + one admin, and approximately 17.4M equal-cost inventory** (`packages/content/src/an-phu-beta.ts:207–225,240–244`; `packages/content/src/an-phu-m1.ts:637–662`). Procurement cost, footprint and per-pack picking make that same warehouse yield different VND throughput. Fixed staffing/capacity is not neutral economic opportunity across industries.

C11's effective households are industrial **18,400×1.2 = 22,080**, urban **24,800×0.9 = 22,320**, residential **20,000**: nearly the same value demand in industrial and urban. Oil's urban audience is **24,800×1.0**, versus industrial **14,720**, which compounds the category difference. This diagnosis concerns the **selected seats**; it does not prove C10 has the largest demand or best profit of all 100 region/category possibilities. For example, C08's reference household spend is **97,680/week**, greater than oil's **30,240** (`docs/content-beta/values-C01-C10.md:163–165`); different throughput/mix constraints matter.

## 2. Why the public setup estimate reverses the ranking

`publicSeatContribution` is explicitly a **proxy**, not a hidden-demand forecast (`packages/sim-core/src/npc/utility-v3-setup.ts:3–30`):

1. `audience = households × eligibleOutlets/allRegionalOutlets × ordinalFit`, with LOW/MID/HIGH interpreted as **1/3, 2/3, 1**.
2. For **each SKU**, assume `audience / pack.standardUnits` packs, bounded by an equal third of warehouse space, shelf capacity and opening cash.
3. Multiply by cheapest supplier spread less logistics; subtract one week's opening payroll and rent.

For these three relevant seats, **audience, not the other three limits, binds for every SKU**:

| Seat | Fit; proxy audience | Proxy packs by SKU | Contribution before fixed costs M | Fixed M | Returned proxy M |
|---|---|---|---:|---:|---:|
| industrial-C11 | HIGH; 18,400 | 6,133.333 / 4,600 / 2,300 | 83.704667 | 11.10 | **72.604667** |
| new_urban-C11 | MID; 16,533.333 | 5,511.111 / 4,133.333 / 2,066.667 | 75.212889 | 14.90 | **60.312889** |
| new_urban-C10 | MID; 16,533.333 | 4,133.333 / 1,653.333 / 826.667 | 67.621333 | 14.90 | **52.721333** |

The proxy silently treats **one standard unit per SKU** as the category's baseline buying rate, then multiplies by ordinal fit. That is three standard units/category before fit regardless of whether there is one use or three. In urban C10 it represents **2 oil units/hh/week**, only **36.36% of actual 5.5**. In urban C11 it represents **2 aggregate units**, **105.82% of actual 1.89**, with the wrong per-use proportions. Industrial C11 represents **3 versus actual 2.52** units, **119.05%**, again with wrong proportions. These are incommensurable physical units across categories; the heuristic nevertheless makes money estimates from them. It has no learned/contracted numerical frequency, envelope, actual local capacity, use-group mapping, SKU mix, lead-time service or annual cash-cycle model. It uses the correct published prices, supplier costs and rent. **Published regional wages do not, however, match actual opening payroll.**

**Confirmed public-facts/runtime mismatch:** the setup helper uses regional **2.5M sales / 2.4M warehouse / 2.3M admin** in urban payroll: `2×2.5 + 2×2.4 + 2.3 = 12.1M/week`. `createInitialState` instead initializes every employee from global role rates **2.0M / 1.6M / 1.8M**, totaling **9M/week**; `startMatch` passes those unchanged into HRMS, whose migration deliberately preserves wages (`packages/sim-core/src/setup.ts:63–68,184`; `packages/sim-core/src/tech/hrms.ts:443–451`). Regional rates are used for a **new hire** (`packages/sim-core/src/tech/hrms.ts:504`), not retroactively for the starter workforce. A zero-week fixture confirmed **company payroll = HRMS payroll = 9M**, published regional payroll **12.1M**. The proxy therefore underrates either urban seat by **3.1M/week**, or **161.2M over 52 weeks at unchanged headcount**. Industrial has no such gap. This cannot explain C10 versus C11 *within urban* and does not approach the ~1.5B profit gap, but it is a real mismatch, not hidden-demand secrecy. Merely replacing its payroll assumption with actual global starter wages raises urban-C10 **52.721M → 55.821M**, still below industrial-C11 **72.605M**. Request E/N/coordinator to decide whether initialization or the proxy should change under versioned behavior; do not silently lower published regional wages as an economy fix.

**Public-facts defect or intentional concealment?** Numerical cohort demand and market parameters are intentionally **hidden** by the public projection (`packages/contracts/src/api.ts:109–111`; `packages/contracts/src/content.ts:92–117`). `buyingPattern` supplies text and `regionFit` supplies only *within-category* relative ordinal fit; neither promises comparable VND opportunity across categories (`packages/contracts/src/content.ts:45–48`). Urban C10 and C11 both correctly say MID: their true multipliers are **1.0 and 0.9**, each inside the MID band. The assembler computes the labels from rounded category totals (`packages/content/src/an-phu-beta.ts:122–142`), which is lossy, but no reversed urban C10/C11 label was found. The profile's sensitivity trait **35** is not a β coefficient; both actual C10 and C11 use **100,000** sensitivity in urban cohorts (`packages/content/src/beta-industries-01-10.ts:84–91`; `packages/content/src/an-phu-beta.ts:105–116`).

**Answer:** the major cross-category ranking reversal is a **model/information-resolution gap**, not a wrong published price or secretly multiplied demand contradicting a public numeric promise. There is also the smaller, independently confirmed **regional-public-wage versus starter-wage mismatch** above. The missing fact is **public cross-category eligible buying intensity / opportunity value with units**, not another rent weight. Reading hidden cohorts in the NPC setup to make the ranking agree would violate the public-information policy. If the design wants a more accurate setup signal, coordinator/contracts must approve a coarse, equally visible opportunity band; N then uses it. Alternatively improve the heuristic using already public facts, while explicitly retaining uncertainty. A supplier-cost tuning change is already public and should flow through the estimate without new fields, but cannot repair its missing frequency semantics.

## 3. Score saturation and the actual tie-break rules

The live scorer weights **equity / profit / last-four-week whole-map share / resilience = 45/30/15/10**, normalizes each to its target and caps at **200%** (`packages/sim-core/src/scoring.ts:7,33–35,65–107`; called by `packages/sim-core/src/round.ts:1502–1506`). Content targets are **1B equity / 500M cumulative profit / 1,250-bps share**, explicitly uncalibrated placeholders (`packages/content/src/an-phu-beta.ts:242–243`; `docs/content-beta/decisions.md:48`). Therefore:

- **Equity ≥2B → weighted 9,000 bps.**
- **Profit ≥1B → weighted 6,000 bps.**
- **Whole-map trailing-four-week average share ≥25% → weighted 3,000 bps.** This is not regional share, annual revenue share or GT stock-in.
- With no debt service due, debt-service ratio is neutral **100%**. Cash coverage ≥2× trailing-four-week mandatory opex gives **150% average resilience → 1,500 weighted bps**, not the theoretical 2,000 maximum (`packages/sim-core/src/scoring.ts:78–102`).

In the brief's **14-match aggregates**, every reported non-oil seat has profit **0.29–0.45B**, below 1B, and mean total score **6,900–8,600**, below equity's 9,000 contribution alone. Thus these aggregates do **not** show the other seats normally hitting either financial cap. Mean scores cannot by themselves exclude a capped individual appearance; request raw per-match components before claiming none of the 14 ever capped.

There is an existing full normal-match trace where no non-oil firm caps either financial part (`docs/reviews/r16-npc-v3-strength.md:85–100,123,136`). The oil pair had equity **2,667.462M / 2,194.121M**, profits **2,150.135M / 1,676.794M**, and identical weighted financial/resilience contributions **9,000 + 6,000 + 1,500**. Their whole-map shares **150 / 57 bps** produced weighted **180 / 68**, so their final **16,680 / 16,568** scores differ only by **112 share-score bps**, despite a **473.341M profit gap**. That is a measured ranking-compression problem, not an arithmetic cap bug.

**“Only share breaks ties” is not literally true.** Once financial parts saturate and resilience is equal, share is the only remaining *score-sensitive part*. Actual score ties resolve by **raw equity → exact uncapped cash coverage → company ID**, with insolvency ranked last before scores (`packages/sim-core/src/scoring.ts:110–125`). Above-cap equity still decides literal equal-score ties. No tie-break was used in the 112-bps example. GDD's 0–200 clamp is deliberate (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:736–740`); changing the comparator would not fix the underlying oil profit pool.

Keep scoring targets fixed for the first economy contrast. If oil remains a legitimate high-profit strategy after balancing, T262 must calibrate targets from a broader competent-policy distribution: equity target must exceed **half the equity value to be distinguished**, and profit target half the profit value. Merely raising targets does not remove an automatic winning seat, and no new universal target is supported by 14 matches.

## 4. Smallest content-only candidate and confirmation

### Tested first candidate: acquisition cost, not a pack conversion, fake expiry or arbitrary urban population cut

**The bounded first contrast changes one shared C10 supplier-cost ratio: balanced cost `75% → 90% of reference wholesale`, keeping economy/balanced/fast factors `0.96 / 1 / 1.04`, lead times and MOQs unchanged.** Its result below motivates the final **94% proposal**, not approval to ship 90%. In `packages/content/src/beta-industries-01-10.ts:46–48`, the 90% contrast corresponds to:

| SKU | Balanced old → candidate | Economy old → candidate | Fast old → candidate |
|---|---:|---:|---:|
| C10-01 | 15,000 → **18,000** | 14,400 → **17,280** | 15,600 → **18,720** |
| C10-02 | 37,500 → **45,000** | 36,000 → **43,200** | 39,000 → **46,800** |
| C10-03 | 71,250 → **85,500** | 68,400 → **82,080** | 74,100 → **88,920** |

This is **one parameter idea, three source cells, nine derived offers**, not a claim that 90% is a measured oil quote. It preserves researched retail tickets, per-liter comparisons, group demand, storage, finite local supply and existing late-arrival tradeoffs. Procurement gross spreads at 100% wholesale become **13.6% / 10% / 6.4%**, within the research inventory's **low-confidence FMCG-distributor 5–15% illustrative range** (`docs/content-beta/research-anchors.md:110–122`). That is a defensible game-assumption prior for a price-per-liter staple, preferable to treating the transplanted noodle **25%** spread as an empirical oil fact. The anchors explicitly contain **no oil-specific trade margin**, so this remains **to measure** under U07 (`docs/content-beta/decisions.md:11`).

**GDD reason and conflict to retain:** §4.6 requires wholesale/acquisition economics and price-per-liter/upfront-cash tradeoffs, and explicitly allows per-industry playtest calibration (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:253,266`). Its §4.13 **15–25% player-company margin** design aim (`:429`) is higher than this new *reference procurement spread*, before fixed costs, so this is **not automatically GDD balance approval**. Current Beta's executable acceptance ruling requires positive annual median profit and annual median margin **≤25%**, not a certified 15% minimum (`docs/content-beta/decisions.md:67`). T262/coordinator must explicitly accept the lower-spread staple assumption or reject this arm; do not silently claim both targets are satisfied. If 15% net is a hard minimum for every seat, a wider demand/throughput/fixed-cost rebalance is needed, not a single honest margin nerf.

The assembler already recomputes equal-value opening inventory from supplier costs (`packages/content/src/an-phu-beta.ts:207–225`): the same ~17.4M asset target gives fewer oil packs at higher cost. Changing only offers leaves the old lot acquisition basis; repricing those lots while retaining old quantities instead grants a 20% larger starting asset. Recompute both lot costs and quantities as the assembler would. Record new opening quantities and preserve legacy content/saves with the coordinator's content-version policy (`docs/tasks/BETA-COMMON.md:6`). No global workforce, freight, local-supply-rank, region-rent or scoring-target change is bundled into this contrast.

### Bounded result: 90% is useful evidence, but not a completed fix

The second and final permitted local 52-week check finished successfully: stationary **seed 1**, player **industrial-C11 / service p100-c14**, utility-v3, **eight companies**, baseline seat assignments fixed, only hypothetical C10 costs and derived opening quantities changed. It used the local HEAD identified above, **not** the coordinator's 8281857 snapshot. The fixture validated both content variants with `ContentSchema`, removed risk/riskSetup, seasons, events and scenario starts, then generated picks from baseline public content and resolved exactly 52 weeks using candidate content. C10 opening quantities were **186 / 186 / 74** packs at economy costs, total **17.3232M**, using the assembler's **17,401,263-VND target** and frequency weights **150:150:60**, with ordinary per-SKU flooring. Values below are **million VND**; annual profit sums the ledger's revenue less all recognized expense accounts and exactly matches the canonical final ranking's cumulative profit.

| Profile / seat | Revenue M | COGS M | Wages M | Freight M | Rent M | Profit M | Equity M | Score; rank |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| PLAYER / industrial-C11 | 3,467.436 | 2,568.304 | 468.000 | 16.706 | 109.200 | 301.625 | 819.026 | 7,033; 7 |
| COST / industrial-C11 | 3,601.647 | 2,677.501 | 460.800 | 17.779 | 109.200 | 336.368 | 853.769 | 7,422; 6 |
| COVERAGE / new_urban-C11 | 3,668.977 | 2,638.331 | 460.800 | 17.383 | 145.600 | 406.864 | 924.265 | 8,145; 4 |
| DIGITAL / new_urban-C11 | 3,651.202 | 2,633.559 | 460.800 | 17.348 | 145.600 | 393.895 | 911.296 | 8,020; 5 |
| SERVICE / new_urban-C10 | **9,286.557** | **7,823.290** | **460.800** | **40.324** | **145.600** | **816.543** | **1,333.866** | **12,523; 2** |
| BRAND / new_urban-C10 | **9,502.882** | **7,837.368** | **460.800** | **39.425** | **145.600** | **1,019.689** | **1,537.012** | **14,545; 1** |
| LEAN / residential-C11 | 3,391.304 | 2,539.503 | 460.800 | 16.368 | 91.000 | 283.632 | 801.033 | 6,854; 8 |
| BALANCED / residential-C11 | 3,772.563 | 2,791.772 | 460.800 | 18.240 | 91.000 | 410.751 | 928.152 | 8,190; 3 |

Only the player pays **3.6M hiring**, included in profit; spoilage, severance, interest, channel/tech fees and insurance are zero for every company. All final insolvency flags are false. Oil net margins are **8.79% / 10.73%**. SERVICE charges 95% for **17 weeks**, 110% for **35**; BRAND charges 100% for **18**, 107.5% for **1**, 110% for **33**. Neither oil equity part caps; BRAND's **1.020B** profit still caps at 6,000. Both remain above the best C11 firm's **410.751M**, about **1.99× / 2.48×**, and occupy first/second. Thus 90% is **not evidence that the automatic-seat advantage is gone**. The absence of saved same-seed baseline telemetry prevents claiming a paired reduction of a particular percentage. The supplied baseline and R16 are context, not control arms for this local observation.

T295, called separately for each oil company to avoid the all-company scaling crash, reports **`conservation: []`, `positiveCycles: []`** for both. Its cash-growth flags are SERVICE **W33–42**, BRAND **W17–29 and W42–50**; those are growing pools, not money-printing findings. Both have zero-use spoilage/hiring/severance/interest/channel/tech/insurance sinks; these are expected in a stationary no-tech/no-risk arm, **not seven broken charges**. COGS/revenue is **84.24% / 82.47%**, wages **4.96% / 4.84%**, freight **0.43% / 0.41%**, rent **1.56% / 1.53%**, using the analyzer's truncated bps. No sink bands were supplied, so every sink-band status is **“no band”**, not PASS. The positive-cycle test covers observed closed cash-funded excursions only, and does not prove every strategy safe (`packages/test-harness/src/economy-flow.ts:303`). No claim is made about all-company conservation, unpaid-obligation status or pack-flow completeness: those were not asserted/saved in this check.

### Final T262 proposal: test 94%, do not ship the insufficient 90% arm

**After that result, the smallest next proposal is the same three cost cells at `94% of wholesale`, not an additional demand, region or scoring change.** This value is an explicitly **unmeasured game-assumption candidate**, derived from the recognized-COGS sensitivity above, not a second locally tested content arm:

| SKU | Balanced proposed | Derived economy | Derived fast |
|---|---:|---:|---:|
| C10-01 | **18,800** | **18,048** | **19,552** |
| C10-02 | **47,000** | **45,120** | **48,880** |
| C10-03 | **89,300** | **85,728** | **92,872** |

Holding the observed 90%-arm sales, prices and supplier mix fixed, **94/90 − 1 = 4.444%** extra COGS gives `profit' = profit − COGS×4/90`: **468.841M / 671.362M**, an indicative **~0.45–0.70B** band, versus the observed **0.817–1.020B** and supplied baseline **1.77–2.19B**. This is a sensitivity calculation, **not a simulation or confidence interval**. Opening inventory remains equal-value through the assembler; cash constraints, supplier selection, mix and prices can invalidate the linear estimate. Both financial components would be below their caps at those fixed-behavior values. A modest remaining oil premium is not itself a failed design, but repeated automatic wins still require review.

Reference procurement spreads become **9.76% / 6% / 2.24%**. Economy/balanced remain inside the generic low-confidence **5–15%** distributor anchor; fast is an intentionally expensive service option **below** that range, not evidence the source supports all three. At 95% selling price, fast procurement can lose money before overhead; explicitly measure discount/rescue behavior and all-region viability. This is a stronger conflict with the GDD's 15–25% net-margin aspiration, not a way to claim that aspiration was met. T262/coordinator may reject this cost-only direction if it requires uneconomic weak-region operation; in that case a researched buying-intensity/upfront-cash calibration is a **separate** next task, not a hidden second change in this contrast.

### Public facts and automatic allocation must be measured separately

Supplier offers are already public. Their cost values **must change with the arm**; no separate numeric public-demand schema is required for this supplier-only proposal. Wholesale/shelf references, households, buying text and within-category fit do **not** need invented replacements. The existing setup helper automatically incorporates the new offers: urban-C10's proxy falls from **52.721M → 17.605M at 90%, or 8.240M at proposed 94%**, by substitution in the formula, without consuming hidden cohorts. Public projection and rationale must carry the same new costs; no hard-coded 52.7M “opportunity” should survive in a fixture.

That large proxy drop means normal automatic allocation can remove oil from the selected seats in favor of another eligible pair. The exact replacement needs the setup-only check below; residential-C11 is already present in the baseline and must not be counted as a new fourth pair. A disappearance of oil wins would then be **seat avoidance plus changed economics**, not evidence that oil is balanced when selected by a human. The permitted local candidate check therefore keeps the original eight picks fixed, including two oil firms, while changing only the hypothetical supplier-cost inputs and their derived opening quantities **inside a temporary fixture**. No executable content file is edited. A hypothetical check is not an applied fix or a new content release.

The **regional starter-wage discrepancy** is separate and needs E/N/coordinator ownership; a content-only supplier change does not fix it. A future frequency/demand arm would also need derived group maps, compatibility demand, local supply, wallets if deliberately changed, rationale and generated public fits reviewed together. Never fix the public estimate by leaking the hidden cohort matrix to NPCs.

### Cheap Modal confirmation — proposed only, not launched

**One fixed seed (`1`) × one player seat (`industrial-C11`) × two content arms (current / proposed 94%-cost) × seven cyclic profile-slot rotations = 14 eight-company 52-week matches**. Freeze player **service p100-c14**, utility-v3, engine, stationary seasons/events/cards/hazards off, company IDs and per-company RNG; paired rotations reproduce the brief's allocation confound without a parameter sweep. Retain baseline picks in both arms for the *causal seat-economics comparison*. Use the same equal-value opening inventory derivation in both. The coordinator's quoted throughput is **~4 minutes / eight cores ≈ $0.03**, excluding startup/build/storage; preserve commit/archive/content hashes and exact seed/pick/rotation manifests. Neither a 12-arm grid nor two separate unpaired 14-match batches is this 14-match job.

Record per company: assigned seat/competitor count, annual revenue, recognized COGS and every sink, annual net profit/margin, inventory/cash/AP/wage arrears, sale packs/mix, actual prices and supplier mix, insolvency, and all final score parts/raw equity. Require oil remains operational/profitable with no unpaid mandatory obligations, financial caps cease being routine, and the multi-billion/automatic-seat win pattern materially shrinks. Do not equate seven rotations of one seed with seven independent demand draws or call the 5% profile floor/2% bankruptcy gate proven.

After this direction check, run a **separate small setup-only check** on both public content variants to record natural allocation changes; zero resolved weeks are sufficient. Any approved content candidate then needs broader **seeds × human-selected C10 regions × stationary/seasonal arms**, including sparse central/suburban viability, before T262/T263 acceptance. The initial $0.03 job does not establish all-region viability or a new universal score target.

**T295 requirement:** run before/after with the same settings and keep JSON/sink data, not just an attractive diagram (`docs/beta-gates.md:148–165`). Its CLI is only a four-company helper and has no seat/NPC override (`packages/test-harness/src/economy-flow-cli.ts:20–38`), so invoking it with `--weeks 52` is not a reproduction of this eight-company case. The local all-company analysis hit the scaling failure recorded below. H should remove the spread-argument maximum in `checkConservation` before relying on an all-company full-year T295 artifact; coordinator must not mark a failed analyzer as conservation PASS.

## 5. Tests, limits and handoff

### Local verification

- Static diagnostic: `npm test -w packages/test-harness -- test/tmp-r18-evidence.test.ts -t r18-static` → **`Test Files  1 passed (1)`; `Tests  1 passed | 1 skipped (2)`**, **4.82s**. Zero weeks resolved. Verified oil group total **136,400** and exact **52.721333M / 72.604667M** setup proxies; recorded the regional matrix transcribed above.
- Wage boundary: `npm test -w packages/test-harness -- test/tmp-r18-evidence.test.ts -t r18-public-wages` → **`Test Files  1 passed (1)`; `Tests  1 passed | 2 skipped (3)`**, **4.79s**. Zero weeks resolved. Actual starter company and HRMS payroll **9M** versus public regional **12.1M**.
- **First 52-week allowance, failed test:** `npm test -w packages/test-harness -- test/tmp-r18-evidence.test.ts -t r18-ledger-baseline` → **`Test Files  1 failed (1)`; `Tests  1 failed | 1 skipped (2)`**, **426.93s** total / **422.122s** body. Stationary seed 1 / industrial-C11 / service p100-c14, eight companies, utility-v3, `TC_THREADS=2` via `vi.stubEnv`. All 52 rounds completed, but post-run T295 analysis threw **`RangeError: Maximum call stack size exceeded`** at `packages/test-harness/src/economy-flow.ts:78` (`Math.max` spreads all edge weeks as arguments). Financial output was scheduled after the analyzer and was not saved. **No new baseline financial measurements, full-year conservation PASS or no-money-printing claim is derived from this failed test.** It consumes one of the two permitted checks; it was not retried as a third run.
- **Second/final 52-week allowance, passed:** `npm test -w packages/test-harness -- test/tmp-r18-evidence.test.ts -t r18-cost-candidate` → **`Test Files  1 passed (1)`; `Tests  1 passed | 1 skipped (2)`**, **394.64s** total / **389.94s** body, **exit 0**. `TC_THREADS=2` set with `vi.stubEnv` before simulation. Saved recognized financials before analysis; asserted eight final ranks and empty conservation/positive-cycle findings for each of the two C10 companies. The process loaded the two-test fixture before the independent wage test was added, hence its reported two-test count.
- Harness typecheck: `npm run typecheck -w packages/test-harness` → **`tsc -p . --noEmit`**, **exit 0**, both with the initial fixture and again with the final candidate/wage fixture.

Exactly **two** full-year checks were attempted; each stayed below ten minutes. No experiments, sweep, full-harness suite, Modal job, install, source/content/schema edit or version bump was run. No acceptance gate is promoted by this diagnosis.

### Known limits

- The first analyzer failure lost baseline financial telemetry; the successful 90% check is **not a paired causal estimate**, nor an exact replay of commit 8281857. Historical R16 used another seed/player seat. No omitted baseline number is reconstructed as a measurement.
- The proposed **94%** cost values, **~0.45–0.70B** sensitivity band, public proxy arithmetic and subsequent Modal schedule are **proposals/calculations**, not a third local run. A single stationary seed does not prove profile fairness, all-region profitability, seasonal stability or a held-out gate.
- T295 conservation/cycle results cover **the two selected oil-company graphs only**; growing cash and unused optional sinks are reported, not suppressed. No configured sink bands, verified arrears/fill rates, full pack-flow proof or all-company baseline graph are available.
- Supplier costs have only a generic low-confidence research prior; both tested/proposed lower margins conflict with the GDD's aspirational net-margin band. Coordinator must resolve that tension explicitly before acceptance, and must retain legacy-save behavior through versioned content.
- Temporary diagnostic fixture and appended evidence comments are deleted after transcription; only this review is delivered. Existing H04/service2/R17 and task files are not modified. No new exports need wiring.

### Requests to other owners

1. **T262/content + coordinator:** evaluate the **94%** three-cell proposal in the paired 14-match schedule above, with frozen seats and recognized-COGS telemetry. Reject it if weak-region/discount-service economics break; do not declare the observed 90% arm balanced merely because its equity caps disappeared. Update public supplier offers, derived opening inventory, rationale/assumptions and content version together if approved. No automatic scoring-target adjustment in this first contrast.
2. **H / T295:** replace the argument-spread `Math.max` at `packages/test-harness/src/economy-flow.ts:78` with an argument-count-safe maximum; add a large-edge-count regression. Produce before/after all-company JSON/sink evidence on the coordinator snapshot. This diagnosis does not modify the analyzer.
3. **E/N + coordinator:** decide/version the starter-payroll versus regional-public-payroll discrepancy, with a setup/HRMS regression. Separately, if stronger public setup accuracy is desired, coordinator/contracts must approve any new common opportunity band; do not let N read hidden cohort demand as a shortcut. Obtain raw per-match score components before claiming no other seat ever hits a cap.
4. **T263/coordinator:** broader seeds, human-selected C10 regions, seasonal/held-out gates and competent-player comparisons follow only after the direction check. The ~$0.03 job is a cheap confirmation, not Beta acceptance.
