# R19 — C15's perishability trap, the public seat score and BRAND's edge

## Scope and evidence

Read-only diagnosis at **99416fd5bff53b4d9348204d74e44b871f014b53**, after T262a/T262b. The task's **b9c83c7, two seeds × seven profile rotations** results are coordinator-supplied evidence, not 14 matches reproduced here (`docs/tasks/R19.md:6–8`). Local measurements below are explicitly separated from those aggregates and from static arithmetic. No source, content, contract, export, dependency, version, commit or Modal job is changed by this diagnosis.

**Read/impact map:** contracts `content.ts`, public `api.ts`, command/report/state/ledger shapes; C15/C11 industry fragment, Beta region/assembler and inherited roles/logistics; V02 and seed rationale; setup → `publicSeatContribution`/`pickV3Setup` → shared H05 player-seat selection; v1/v2 parameter anchors and v3 supply/price/composition; setup/expiry/GT delivery/reorder; harness match, H04/service2, strength CLI and T295/H06 analyzer; R16/R18 and T262a/H05 handoffs. No caller, fixture or export requires a permanent change for a document-only task. Temporary diagnostics are removed before delivery.

## 1. Why C15 can lose despite the largest fresh-food audience

### Content inputs and what is actually charged

C15 is **fresh**, not chilled (`packages/content/src/beta-industries-11-20.ts:10`). Its three uses are **leafy vegetables / tomatoes / oranges**, not mutually substitutable varieties of one physical demand pool (`packages/content/src/an-phu-beta.ts:58–68`). All figures below are VND per **sale pack**:

| SKU | Pack; standard units; warehouse footprint | Wholesale / shelf | Economy / balanced / fast acquisition | Lead days; MOQ economy / balanced / fast | Expiry |
|---|---|---:|---:|---|---:|
| C15-01 leaves | 300 g; 3 × 100 g; 2 capacity units | 12,000 / 15,000 | 8,640 / 9,120 / 9,600 | 2 / 1 / 0 days; 12 / 6 / 3 packs | **3 days** |
| C15-02 tomatoes | 500 g; 5 × 100 g; 2 capacity units | 20,000 / 25,000 | 14,400 / 15,200 / 16,000 | 2 / 1 / 0 days; 16 / 8 / 4 packs | **7 days** |
| C15-03 oranges | 1 kg; 10 × 100 g; 4 capacity units | 36,000 / 45,000 | 25,920 / 27,360 / 28,800 | 2 / 1 / 0 days; 12 / 6 / 3 packs | **10 days** |

Sources: `packages/content/src/beta-industries-11-20.ts:43–48,141–155`. At p100 the economy contribution after **100 VND/pack freight** is **3,260 / 5,500 / 9,980**, or **27.17 / 27.50 / 27.72% of wholesale**. Fast contribution is **2,300 / 3,900 / 7,100**. Thus the catalogue does **not** sell every fresh pack below acquisition cost. The **25% outlet markup** is the retailer's spread, not the distributor's extra income (`packages/content/src/an-phu-beta.ts:154,162`; `packages/sim-core/src/round.ts:1086–1101`).

**Demand is high, not accidentally zero or missing:** residential source frequencies are **2 / 1 / 0.5 packs per household/week**. New_urban multiplies all three by **1.2**, producing **2.4 / 1.2 / 0.6 packs**, or **7.2 / 6 / 6 standard units** per household/week. At **24,800 households**, authoritative weekly groups are **178,560 / 148,800 / 148,800 units**, equivalent to **59,520 / 29,760 / 14,880 packs** before price/no-buy/local-supply/availability limits. Source-basket shelf purchase value is **2,306.4M/week**, wholesale value **1,845.12M/week**, and no-waste economy contribution after freight **506.2176M/week**. These are **regional opportunity arithmetic, not attainable company sales or profit**. The **113,000-VND household envelope**, or **2,802.4M/week regionally**, is not smaller than the **93,000-VND source-basket shelf spend**. Sources: `packages/content/src/an-phu-beta.ts:26,34,50,75–83,93–118`; disjoint urban counts `packages/content/src/beta-regions.ts:113–115`. V3 consumes cohort-total group milli-units, not the rounded category compatibility integer, and does not multiply household count twice (`docs/ENGINE-INTEGRATION.md:102–104`).

**Reach/storage is not the exclusion:** every Beta outlet explicitly supports **fresh**; new_urban has **12 fresh-compatible outlets**, including its two non-chilled outlets. Ten happen to support chilled, but C15 does not require that flag. New_urban's shelves total **144,000 packs**, shared with other categories/companies, not privately allocated to each fresh firm; credit is **320M per outlet**, seven-day terms (`packages/content/src/beta-regions.ts:77–105`). Current Beta setup/reorder use explicit capabilities (`packages/sim-core/src/setup.ts:124–149`; `packages/sim-core/src/market/reorder.ts:113–120`). There is **no separate fresh/chilled storage or cold-chain handling charge** in this stationary GT path: footprints limit warehouse space, picking counts packs, and freight is the same **100/pack**, inherited from `packages/content/src/an-phu-m1.ts:637–654` through `packages/content/src/an-phu-beta.ts:239–246`; actual freight posting is `packages/sim-core/src/round.ts:1096–1105`. Do not invent refrigeration fees as the missing sink.

**Operating leverage/capacity:** each firm opens with **24,000 warehouse units**, **two warehouse workers × 1,250 = 2,500 picks/day**, and **two sales workers × eight = 16 outlet visits/day**. Twelve partners fit the opening visit ceiling, but **17,500 packs/week** of picking is far below half of urban C15's **104,160 scheduled packs/week**. Footprints further bound a leaf-only warehouse to **12,000 packs**. Everyone starts with roughly the same **17.4M inventory asset**, not a fresh-specific subsidy; actual C15 opening quantities are **779 / 389 / 194**, cost **17,360,640**, with expiry days **3 / 7 / 10** (`packages/content/src/an-phu-beta.ts:207–225,239–243`; roles above).

Actual opening payroll is **9M/week**, plus **2.8M urban rent = 11.8M/week**, or **613.6M/year** at unchanged staff. The public score instead charges regional starter wages **12.1M + 2.8M = 14.9M/week**. This is the existing R18 mismatch, not a C15-only charge: initialization uses global role wages, not regional new-hire rates (`packages/sim-core/src/setup.ts:63–68,209`; `docs/reviews/r18-c10-outlier.md:101–107`). NPC attrition can reduce realized payroll; use the measured ledger rather than assuming 613.6M in the actual match.

### The central mismatch: short life versus the replenishment surrogate

V3 buys toward **supplier lead + seven-day review + extra buffer**. The shortest profile buffer is seven days, BRAND/BALANCED use 10/14, SERVICE 14/21. Even the shortest economy target is **2 + 7 + 7 = 16 days**, versus **three-day leaves**; BRAND targets **19/23**, SERVICE **23/30**. The receipt/stock forecast decrements quantities but **does not expire them**; only the initial snapshot filters already-expired lots. Surplus is penalized by `carryingWeight × min(1, cover/expiry)`, which is **zero for COST/COVERAGE/SERVICE/BALANCED**, and just a **5% utility penalty** at saturation for DIGITAL/LEAN/BRAND—not a forecast of the acquisition cost actually lost (`packages/sim-core/src/npc/utility-v3.ts:46–52,81–129,133–135`; profile bounds `packages/sim-core/src/npc/utility-v2.ts:30–37`). Purchases consume room in catalogue order, so a large leaf allocation can also crowd tomatoes/oranges out (`utility-v3.ts:81,114–117`).

The resolver really does expire stock daily. **Only company-owned warehouse expiry is a distributor spoilage expense** in this GT path; after delivery the outlet owns the shelf lot, and its expiry is not a second distributor loss. Delivery already recognizes distributor revenue and COGS. Sources: `packages/sim-core/src/round.ts:880–905,1076–1091`; `packages/sim-core/src/inventory/index.ts:35–56`. A perishable buy cannot be counted as earned contribution merely because it appears available in the NPC's seven-day forecast.

**Expiry origin matters:** current receipts get `expiryDay = receiptDay + sku.expiryDays`; they are valid on that expiry day and removed when `expiryDay < day`. A two-day lead therefore does **not** leave only one selling day on a three-day leaf lot: in the ordinary on-time case a week-1 economy receipt on day 3 survives days **3–6**, then expires before day 7. The V02 draft's warning that lead time should age leaves is not the implemented convention (`docs/content-beta/values-C11-C20.md:155` versus `packages/sim-core/src/round.ts:902`; expiry predicate `inventory/index.ts:54–56`). Code is more generous than that draft, yet still mismatched to weekly oversized buys. Do not silently subtract lead time again in the diagnosis or claim an expiry-origin fix was tested.

### Local full-year ledger evidence

**Run A:** seed **1**, no profile rotation; eight companies, 52 weeks; stationary Beta (`experimentContent`: seasons/events/scenario/risk removed), `logit-v3`, `utility-v3`, neutral capacity, integer price math, state-rules v2. Stable profile-enum IDs; player **industrial-C11, service2 p100-c14**. Initial picks match the four pairs in §2. This is one deliberately bounded diagnostic, not a replay of the coordinator's two-seed archive. Amounts below are **M VND**, rounded only for display:

| Company / seat | Revenue | COGS | Warehouse spoilage | Wages | Rent | Freight | Profit | Final score; insolvent |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Player / industrial-C11 | 3,463.020 | 2,512.555 | 0 | 468.000 | 109.200 | 16.677 | **352.988** | 7,594; no |
| COST / industrial-C11 | 3,559.698 | 2,668.289 | 0 | 460.800 | 109.200 | 17.510 | **303.899** | 7,054; no |
| COVERAGE / urban-C11 | 3,782.957 | 2,737.868 | 0 | 460.800 | 145.600 | 18.086 | **420.602** | 8,281; no |
| DIGITAL / urban-C11 | 3,624.124 | 2,658.808 | 0 | 460.800 | 145.600 | 17.303 | **341.613** | 7,484; no |
| SERVICE / residential-C11 | 3,781.015 | 2,806.690 | 0 | 460.800 | 91.000 | 18.441 | **404.084** | 8,139; no |
| BRAND / residential-C11 | 3,539.416 | 2,536.967 | 0 | 460.800 | 91.000 | 16.697 | **433.953** | **8,417; no (winner)** |
| LEAN / urban-C15 | 1,795.644 | 1,259.156 | **563.539** | 460.800 | 145.600 | 6.489 | **−639.941** | **500; yes** |
| BALANCED / urban-C15 | 2,124.994 | 1,514.044 | **627.085** | 460.800 | 145.600 | 8.446 | **−630.981** | **500; yes** |

Only the player also pays **3.600M hiring**; severance, interest, channel fees, tech fees and insurance are zero for all eight. Profit is revenue minus the listed sinks and that hiring expense; PO commitments and eventual cash payments are **not** extra expenses on top of COGS/spoilage. LEAN ends with **zero cash / 122.579940M payables**, BALANCED **zero cash / 113.620000M payables**. Annual NPC payroll is **460.8M**, not the unchanged-staff upper case 468M.

The fresh firms earn positive contribution **before spoilage/fixed costs**, but expiry burns **31.38% / 29.50% of revenue**. Removing spoilage on the *same delivered volume*, with everything else fixed, still leaves **−76.401380M / −3.895840M**: they also need better throughput/mix, lower procurement cost or higher earned margins. This is an accounting counterfactual, not a second simulation or a claim that shelf-life changes leave sales unchanged. Measured freight implies only **64,888 / 84,458 delivered packs over the year** at 100/pack, far below the initial picking ceiling. Thus nominal consumer opportunity is not translating into enough executable company business; the trace does not establish which capacity or lost-order mechanism binds every week.

**Procurement compounds waste:** issued PO cost commitments, not receipts, are LEAN **383.293440M economy / 200.032000M balanced / 1,222.009600M fast**; BALANCED **438.566400M / 51.710400M / 1,633.491200M**. Fast is roughly **67.7% / 76.9%** of their committed spend. The public score uses the cheapest offers, whereas short-life weekly execution repeatedly chooses more expensive timely supply. Spoilage postings have no SKU field; this aggregate trace **cannot attribute all 563.5/627.1M to leaves alone**, or prove the hypothesized catalogue-order crowd-out. Those require the receipt/expiry-by-SKU telemetry in the confirmation plan.

**Not simply low prices:** LEAN spends **2/14/1/6/29 weeks at p100/p102.5/p105/p107.5/p110**; BALANCED **1/4/2/4/17/24 at p97.5/p100/p102.5/p105/p107.5/p110**. Raising every C15 ticket is therefore not an evidenced smallest fix. In the same residential-C11 seat BRAND earns **29.868720M** more than SERVICE despite **241.599M lower revenue**, while freight shows **166,969 vs 184,411 delivered packs**. BRAND has **45 p100 + seven p110** weeks; SERVICE **40 p95 + 12 p110**. Its advantage is consistent with fewer forced-discount weeks and better earned mix/cost, **not more p110 weeks**. Price-floor causality still needs ablation (§3–4).

**T295/H06 on the exact result:** **234,304 money edges**, **zero conservation violations**, **zero observed positive-cycle findings**. There are **eight growing-pool intervals**: six C11 cash runs, plus **both C15 payable pools in weeks 41–52**. There are **53 dead-sink company/account pairs**, principally absent optional modules; all **88 sink-share rows say `no band`**, not PASS. The pack graph retains **208 unexplained weekly residual rows**; these are a known weekly-snapshot attribution limit, not a monetary conservation failure. H06 completed without R18's full-year stack overflow.

### Is it only new_urban? Is one content cell wrong?

There is **no unique urban leaf-cost/expiry penalty**, reversed fit, accidental pack divisor or extra zero. The rationale deliberately chooses **3/7/10 days**, generic produce tickets and supplier costs without produce-specific research anchors (`docs/seed-rationale.md:713–730,936–962`; uncertainty inventory `docs/content-beta/values-C11-C20.md:348,361`). This is an **uncalibrated content × weekly-policy design interaction**, not a demonstrated typo. The GDD asks for small lots/nearby delivery/early clearance and declining freshness, not automatic ruin (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:271`); v3 neither models ageing in its PO forecast nor shrinks the safety horizon to product life.

Zero-week content trace, all five regions:

| Region | Households; fresh multiplier | Scheduled C15 packs/week | Source shelf value M/week | No-waste economy contribution M/week | Local packs/week **per SKU** | Actual opening payroll + rent M/week |
|---|---|---:|---:|---:|---:|---:|
| industrial | 18,400; 0.8 | 51,520 | 1,140.800 | 250.3872 | 3,143 | 11.10 |
| residential | 20,000; 1.0 | 70,000 | 1,550.000 | 340.2000 | 3,598 | 10.75 |
| central_market | 15,200; 0.9 | 47,880 | 1,060.200 | 232.6968 | 6,223 | 14.80 |
| **new_urban** | **24,800; 1.2** | **104,160** | **2,306.400** | **506.2176** | **4,417** | **11.80** |
| suburban | 12,300; 0.7 | 30,135 | 667.275 | 146.4561 | 4,578 | 10.05 |

Sources: demand/fit and local-supply construction `packages/content/src/an-phu-beta.ts:19–30,50,170–182`; regional catchments/rents `packages/content/src/beta-regions.ts:7–59,108–119`. Local stock regenerates daily at **80% of reference shelf price**; each displayed per-SKU weekly capacity must be multiplied by three for all C15 packs, but remains a capacity, not observed sales. All 12 outlets in each region accept fresh. The expiry/review mismatch exists **in every region**; urban actually has the strongest audience and low relative local supply, not uniquely weak demand. **This does not prove C15 is unprofitable for every legal policy in every region.** Neither the supplied 14 automatic matches nor the bounded local evidence is a five-region competent-policy profitability gate; slower/cheaper small-lot execution may differ. Region/category changes alter physical mix and fixed costs too.

**Smallest content candidate, not a validated fix:** change only **C15-01 catalogue life 3 → 7 days**, and derive its opening-lot expiry consistently, in a **new content version**. Seven is a **game assumption to measure**, motivated by the seven-day player/NPC review cadence and the already-used tomato lifetime—not a researched claim that all leafy produce lasts seven days. It targets the sole sub-week SKU without changing demand, pack units, regional fit, prices, rent or global cost rules. Keep tomatoes **7** and oranges **10**. The optional second local run for this candidate was prepared but **not executed: its command required approval that was not received**. No before/after improvement is claimed.

**Do not ship this merely because it is small.** Current evidence neither isolates leaf waste nor shows that a seven-day leaf life makes C15 viable: even the zero-spoilage, same-volume ledger counterfactual above misses break-even, and target horizons still exceed seven days. The smallest *defensible confirmed* content fix is therefore **not yet identified**. Treat leaf-seven as a bounded confirmation candidate; if it does not produce competent-policy viability, retain the fragile-fresh design and fix expiry-aware PO sizing/arrival forecasting, then calibrate content with D/T262. Blind cost reductions, higher wholesale tickets or longer life for all three SKUs would mask multiple mechanisms without measured justification. If D regards three-day leaves as non-negotiable design, skip this content candidate and prioritize that policy repair.

## 2. Why the public seat score selects this trap

`publicSeatContribution` knows eligible outlet count, households, LOW/MID/HIGH fit, pack sizes/footprints, listed supplier costs, cash/space, freight, wages and rent. It **does not read expiry at all**, numerical buying frequency, use-group structure, no-buy, realized local supply, picking throughput or cash-cycle/waste dynamics (`packages/sim-core/src/npc/utility-v3-setup.ts:3–30`). It assumes **one standard unit per SKU per proxy audience member**, not the content's packs-per-household buying frequency:

`packs_i = min(audience / standardUnits_i, warehouse / SKU-count / footprint_i, shelfPacks / SKU-count, openingCash / SKU-count / cheapestCost_i)`.

For new_urban-C15, HIGH fit makes audience **24,800**. The audience bounds are **8,266.67 / 4,960 / 2,480 packs**; equal-third warehouse allocations instead bind at **4,000 / 4,000 / 2,000**. Shelf and cash do not bind. It books **13.040M + 22.000M + 19.960M = 55.000M** gross contribution and returns **55 − 14.9 = 40.100M** after proxy fixed costs. That is **not an attainable weekly-profit forecast**: in particular it treats 4,000 perishable leaf packs as sold rather than asking whether and when they survive and ship.

Exact unoccupied public order after T262a:

1. industrial-C11 **72.604667M** — H05 player's public-best seat;
2. new_urban-C11 **60.312889M**;
3. residential-C11 **49.905556M**;
4. **new_urban-C15 40.100000M**;
5. new_urban-C12 **35.071606M**;
6. residential-C15 **30.263333M**.

The lonely-first allocator joins a seat with one firm **before** opening another seat; otherwise it uses seats below two occupants. In a fresh match there is no observed share, so the four above opportunities form four pairs (`utility-v3-setup.ts:33–49`). With the public-best player, unrotated SERVICE/BRAND occupy residential-C11 and LEAN/BALANCED occupy urban-C15. **θ does not choose those seats.** Rotation changes profile labels over stable slots, not the score (`packages/test-harness/src/experiments/beta-common.ts:213–218`). T262a removing C10 exposes the next uncalibrated seat; it does not cause a new C15 cost penalty (`docs/prs/T262a.md:3`).

**Which public fact is misleading?** No numeric public C15 purchase frequency is wrong, because **none is published**. `buyingPattern` says “frequent; very short life”; HIGH means *relative to residential within C15*, correctly reflecting 1.2, not high absolute annual profit. Text is not a quantified rate (`packages/content/src/an-phu-beta.ts:122–142`; `packages/contracts/src/content.ts:45–58`). Before capacity caps, this score would assume **3 aggregate use-units/hh/week**, versus actual C15 **19.2**; C11's same convention is much closer to its actual units. This is R18 §2's **incommensurable units/frequency problem** again, **plus ignored perishability**, not evidence that public frequency overstates C15 demand. In C15 the arbitrary space cap then hides even that audience difference. Merely relabeling C15 LOW would falsify the documented within-category fit rule.

**Smallest public-only guard to test:** multiply each SKU's existing positive gross-contribution term by **`min(1, expiryDays / 7)`**, then subtract fixed costs once as today. This uses only already-public SKU life and the common seven-day decision cadence, not hidden cohorts. Here only leaves change: **13.040 × 3/7 = 5.588571M**, so C15's score becomes **32.648571M**, below unchanged urban-C12 **35.071606M**. H05 already calls the shared sim-core export, so the player's public-best and NPC setup must use the same versioned helper (`docs/prs/H05.md:2–3`). No schema or Vietnamese-text parsing is needed. If a spread is nonpositive, do not multiply it toward zero and accidentally reward it: apply the haircut only to positive contributions.

This is a **conservative risk haircut**, not a mathematically identified sell-through fraction: batches can arrive midweek, receipt expiry is inclusive, and a fresh micro-lot can sell immediately. It fixes neither frequency semantics nor the operational PO forecast and does not certify C12 as safe. A content life change to seven days would remove this haircut, so the two proposed treatments must be measured separately. Also resolve the **3.1M urban starter-payroll mismatch** separately; correcting starter wages uniformly adds 3.1M to *both* urban-C15 and urban-C12, preserving their haircut ordering. Do not change regional wages solely to manipulate setup rank.

For genuinely informative opportunity estimates, the larger alternative is a **coarse, unit-bearing public buying-intensity/opportunity fact**, equally projected to human SETUP and NPCs, approved by contracts/coordinator. Current API deliberately removes cohorts and market parameters (`packages/contracts/src/api.ts:108–110`). Reading that hidden matrix inside the setup helper, or adding a C15-specific secret exception, is not an acceptable shortcut. A new public fact is a design/schema task, not necessary for the minimal expiry guard.

## 3. BRAND's C11 edge: permitted strategy, surrogate advantage, not established optimum

Sources of active θ: `packages/sim-core/src/npc/utility-v1.ts:5–15`; recombinations and bounds `utility-v2.ts:5–38`; operational utility `utility-v3.ts:119–142`.

| Profile | Minimum price bps | Extra buffer days | Elasticity prior | Share utility VND/pack | Carry weight | Cash-shortfall weight; reserve weeks | Softmax τ VND |
|---|---:|---|---:|---:|---:|---|---:|
| COST | 9500 | 7/10/14/21 | −1.5 | 1300 | 0 | 3; 5 | 800,000 |
| COVERAGE | 9500 | 7/10/14/21 | −2 | 200 | 0 | 3; 4 | 1,100,000 |
| DIGITAL | 9500 | 7/10/14/21 | −1 | 0 | .05 | 5; 3 | 250,000 |
| SERVICE | 9500 | 14/21 | −2 | 200 | 0 | 3; 4 | 250,000 |
| **BRAND** | **10000** | **10/14** | **−1** | **1300** | **.05** | **5; 5** | **250,000** |
| LEAN | 9500 | 7 | −1.5 | 0 | .05 | 5; 3 | 250,000 |
| BALANCED | 9500 | 10/14 | −2 | 1300 | 0 | 3; 4 | 800,000 |

All use a 250-bps grid up to **11000**; BRAND alone excludes **9500/9750**. Everyone may legally choose p100–p110 (`packages/contracts/src/commands.ts:17–29`). `marginWeight` and old setup weights are **inert** in this v3 operational/setup calculation; there is no extra BRAND cash or revenue posting.

**Most concrete mechanism: protection from the clearing cap.** When own shelves survive and the previous week has fewer than three own-stockout days, v3 sets:

`clearing = previousPrice × (sold / (sold + ownShelfStock))^(1 / |elasticity|)`;

`cap = max(profileMinimumPrice, clearing)`; only grid prices **≤ cap** enter utility.

Otherwise clearing is 11000 (`utility-v3.ts:55–62`). Example arithmetic, not a measured R19 week: at previous p100, **900 sold / 100 unsold**, BRAND's −1 prior gives clearing **9000**, but its floor restores **10000**; other priors give raw caps **9000 / 9322 / 9487**, all restored only to **9500**. BRAND can be forced to p100, while rivals are forced to p95. Softmax cannot choose an excluded price. Its −1 prior also predicts less volume loss from price rises than −1.5/−2, but lowers the raw clearing cap faster for the same surviving-stock fraction. Do not confuse the prior with consumer β or fitted learning; with only free previous-week history, a three-distinct-price regression is impossible (`utility-v1.ts:29–40`; `utility-v3.ts:13–30`).

**Share weight does not manufacture profit.** Utility adds **1300 × forecast served packs**; COST/BALANCED share that weight. BRAND's low-price weight is **1M** (COST/COVERAGE 0.5M), which also rewards **lower**, not higher, prices (`utility-v3.ts:131–135`). It is a volume preference, not final map-share scoring or a subsidy. Thus share weight alone is not the explanation for premium margins.

**Buffer is not uniquely superior.** BRAND and BALANCED have identical 10/14 choices; at C11 economy lead five days their total horizons are **22/26 days**, the latter equal to c14 service2's target. C11 expires in **730 days**, so BRAND's carry utility is only acquisition value × .05 × **10/730 or 14/730**, not an actual extra expense. Its five-week reserve penalizes liquidity shortfalls; it is not a hard universal cash floor (`utility-v3.ts:84–135`; `packages/test-harness/src/service2-player.ts:79–98`; C11 life/cost `packages/content/src/beta-industries-11-20.ts:18–23,81–94`). A shorter buffer may reduce tied-up cash, but none of this identifies a causal profit increment without matched ablation.

**Measured versus inferred:** supplied current BRAND C11 profit **~430–460M** versus others **~320–390M** and **9/14 wins** is evidence of concentration, not proof of the profit-max price. Historical R16's *same urban-C11 seat* had BRAND **439.582M** vs SERVICE **405.438M**, with BRAND **32 weeks p100, one p107.5, 19 p110**, versus SERVICE **30 p95, one p102.5, 21 p110** (`docs/reviews/r16-npc-v3-strength.md:89–115`). BRAND did not simply spend more weeks at p110; that trace supports testing the discount floor. It is not a paired control for this task's snapshot. Current local telemetry is reported in §1.

**Player gap:** in Run A BRAND's **8,417 − 7,594 = 823 bps** score lead is **+364 equity +486 profit −27 market-share +0 resilience** weighted points. Its **80.964940M** profit lead is not a matched-seat price treatment: residential rent is **18.2M/year lower**, and the player pays **10.8M more wages plus hiring** than BRAND. BRAND itself stays at p100 for **45/52 weeks**. H04's service2 corrects the demand estimator, and H05 gives the same public-best seat, but the harness still sets price **once in week one** and keeps p100 (`packages/test-harness/src/experiments/beta-common.ts:97–119`; `docs/prs/H04.md:3`). Fixed p100 therefore cannot exploit profitable p105/p110 weeks, but does **not by itself prove** the supplied mean-profit gap or explain all win differences. Service2 also replaces staff and still nets all pending stock when sizing targets; v3 has different bridge sizing and does not hire in its operational command set (`service2-player.ts:23–58,91–98`; `utility-v3.ts:93–118,143–160`). The historical R16 own-stockout information defect must not be repeated as a current claim: owner reports now expose `ownStockoutDays` (`packages/contracts/src/report.ts:62–63`; `packages/sim-core/src/round.ts:1391–1402,1548`), even though service2 does not consume it.

**Yes: run p105/p110 at fixed c14 before any NPC θ change.** C11 economy contribution arithmetic:

| SKU | p95 | p100 | p105 | p110 |
|---|---:|---:|---:|---:|
| C11-01 | 4,040 | 4,940 | 5,840 | 6,740 |
| C11-02 | 7,260 | 8,860 | 10,460 | 12,060 |
| C11-03 | 4,500 | 5,500 | 6,500 | 7,500 |

All subtract 100 freight; these are fixed-volume pack contributions, **not annual forecasts**. For example, p105 retains roughly **84.6–84.7%** of p100 volume before gross contribution falls; p110 retains **73.3–73.5%**. Higher prices may lose consumer/outlet orders and change procurement/service, so the true optimum must be measured. Assessment: **legal strategy with a potentially advantageous anti-discount constraint in a misspecified surrogate**, not a demonstrated exploit, not evidence of special brand demand, and not a basis for a blanket BRAND nerf. First measure player price arms; only then, if concentration persists within matched C11 seats, test a **v3-versioned floor ablation**, not edits to shared historical v1/v2 anchors.

## 4. Cheap Modal confirmation plans — proposed, not launched

At the supplied rate **14 matches ≈ four minutes on eight cores**, billed at **$0.44/hour**, cost is about **$0.0293 per 14**, **$0.0587 per 28**, **$0.088 per 42**. These exclude build/startup/storage and are throughput extrapolations, not promises. Set a small hard job budget and preserve archive SHA, content hashes, seed/slot/pick manifests, policy and version. Run one contrast at a time, not a Cartesian product of all proposed changes.

1. **Content-life candidate:** one frozen seed × seven cyclic profile rotations × **current / leaf-seven-day content = 14 matches**, **~4 min / $0.03**. Keep baseline picks fixed in both arms so two firms still operate urban-C15; leave player service2 p100-c14, engine/NPC θ and all prices/costs/demand unchanged. Recompute opening expiry from the candidate catalogue, retaining the same quantities/cost value. Record warehouse expiry by SKU/week, receipts, GT delivered/consumer sold, PO quantities/ETA/cost/mix, each recognized sink, unpaid mandatory obligations, insolvency and score parts. A loss disappearing only because the helper avoids C15 is **not** C15 viability. Confirm by later five-region competent-policy/seasonal checks; this job cannot prove the ≤2% bankruptcy gate. If the local one-cell candidate fails, do not ship it or automatically extend all lives again—use the N/E expiry-aware forecast task instead.
2. **Public expiry haircut:** first a **zero-week** shared-helper/public-projection test across all eligible seats, including poisoned hidden fields, nonpositive contribution, absent legacy behavior and H05 parity. Expected current urban-C15 **40.1 → 32.648571M**, and C12 becomes the fourth chosen pair. Then one seed × seven rotations × **old / new versioned helper = 14 matches**, **~4 min / $0.03**, current content frozen, natural allocation in each arm. Record actual seats and replacement C12 finances; report any reduction as **avoidance/reallocation**, not repaired fresh economics. Do not combine with the content-life arm: life seven removes the proposed haircut.
3. **Player pricing first:** **two paired seeds × seven rotations × p100-c14 / p105-c14 / p110-c14 = 42 matches**, **~12 min / $0.09**. Use current content and NPC model. The existing H04 CLI supports this exact frozen-arm selection:

   ```sh
   npm run experiment -w packages/test-harness -- beta-npc-strength --seeds 2 --seats 1 --player service2 --npc-model utility-v3 --arms p100-c14,p105-c14,p110-c14 --rotate-profiles --player-seat public-best --threads 8
   ```

   This is a **coordinator Modal command only, not run locally**. `--seats 1` avoids duplicating the same effective public-best setup under multiple sampled labels (`beta-common.ts:213–218`). Compare same-seat profit/score gaps, prices, sales, cash/arrears and score components, not just overall winners. Freeze the chosen arm before a separate disjoint holdout. A cheaper first direction check is **one seed × seven rotations × three arms = 21 matches**, **~6 min / $0.044**; it is not two independent seeds.
4. **Only if still needed, BRAND floor attribution:** one seed × seven rotations × **unchanged / versioned BRAND minimum p95** = **14 matches**, **~4 min / $0.03**. Keep player arm, cover/prior/share/τ and content fixed. Retain the C11 setup assignments and report per-seat comparisons (some rotations assign BRAND to C15, which are not C11 evidence). If more power is required, two seeds double this to **28 / ~8 min / $0.06**. Do not tune all θ simultaneously or change old-save behavior. This is an attribution test, not a recommendation to make BRAND intentionally discount.

For each content contrast, use **T295 before/after on the exact eight-company result**, retaining money-graph JSON/sink data. The stock `npm run economy-flow -w packages/test-harness` CLI runs a **four-company** helper with no custom picks/policy/NPC override; it is not the above strength reproduction (`packages/test-harness/src/economy-flow-cli.ts:20–38`; `docs/beta-gates.md:148–165`). Call its `analyzeEconomy` API on the matching full result, as the local fixture does. H06's argument-safe maximum is present (`economy-flow.ts:75–92`; `docs/prs/H06.md:3`). No sink bands are approved, so **“no band” is not PASS**. Conservation is accounting evidence, positive-cycle checks cover observed excursions, and weekly pack residuals are unknown movements—not a proof of fully traced spoilage.

## 5. Verification and final handoff

Completed local commands (temporary fixture stubbed **`TC_THREADS=2`** before invoking simulation):

```text
npm test -w packages/test-harness -- test/tmp-r19-evidence.test.ts -t r19-static
Test Files  1 passed (1)
     Tests  1 passed | 1 skipped (2)
  Duration  5.00s

npm test -w packages/test-harness -- test/tmp-r19-evidence.test.ts -t r19-baseline
Test Files  1 passed (1)
     Tests  1 passed | 1 skipped (2)
  Duration  354.45s (tests 349.86s)

npm run typecheck -w packages/test-harness
> @tc/test-harness@0.0.0 typecheck
> tsc -p . --noEmit
(exit 0; run twice, including after preparation of the optional candidate)
```

The static test asserts urban use-group units. Run A asserts eight canonical final ranks and empty conservation/positive-cycle finding lists; financial diagnostics are recorded above, **not** economic acceptance assertions. Exactly **one 52-week local match completed**, below ten minutes. A proposed `TC_THREADS=2 npm test -w packages/test-harness -- test/tmp-r19-evidence.test.ts -t r19-leaf7` invocation returned **“This command requires approval”**, without a task ID or execution result; it was not retried and is **not counted as run or passed**. The second allowed match is unused. The temporary fixture and its self-appended diagnostic output are removed; only this review is delivered. No full suite, experiment/sweep/tuning CLI, install, Modal, commit or push ran.

### Final report

**Task:** R19 read-only diagnosis of the urban-C15 loss trap, public seat score and BRAND's C11/player-price edge.

**Files changed:** `docs/reviews/r19-c15-trap-and-seat-score.md` only; temporary diagnostic tests removed.

**Tests run and result:** static and 52-week baseline each: `Test Files 1 passed (1)`; `Tests 1 passed | 1 skipped (2)`; baseline `Duration 354.45s`. Harness typecheck exited 0 twice. Optional leaf-seven run not executed; see §5.

**Known limits:** coordinator aggregates plus bounded local seed evidence/static arithmetic, not a profile-parameter ablation, all-region viability proof, calibrated public-demand model or Beta acceptance. Candidate content and helper/θ changes are proposals only; no source/content fix was applied, no Modal job launched.

**Requests to other owners:** **D/T262 + coordinator** own the candidate's research/design/content-version decision and all-region confirmation; **N/E** own expiry-aware lot survival, target/bridge sizing and the versioned public-life guard; **H** owns exact frozen p100/p105/p110 and paired flow telemetry; **contracts/UI/coordinator** approve any larger common public opportunity fact; **T263** owns disjoint held-out/seasonal acceptance. Settle the receipt-expiry convention and starter-wage discrepancy separately. **New exports required: none.**
