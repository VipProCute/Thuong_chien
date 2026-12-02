# R15 — Beta supply bottleneck measurement

Date: 2026-12-02. Revision: `25fc012519b50debb1350820f4dfdf77765f3dc3`.

## Configuration and measurement definitions

- One seed (**1**), player **industrial-C01**, arm **p100-c14**, **servicePlayer**, 52 weeks. Setup/config/command validation/weekly metrics follow `packages/test-harness/src/experiments/beta-common.ts:88–180`: one player plus **all seven NPC profiles**, `logit-v3`, `utility-v2`, neutral capacity, integer price math, state rules v2. `experimentContent` clears seasons/events/scenario starts and removes risk. No tech purchase or player channel opening.
- Temporary test: `packages/test-harness/test/tmp-r15-bottleneck.test.ts`. Each market hook forwards to the original exactly once and returns its original result. Read-only `choiceNeeds(input)` observes scheduled pre-pantry demand without drawing RNG or feeding its carry back. Pass-through spies on `moveToShelf` and `createDmsCreditBook` record successful deliveries and credit-admitted GT orders, retaining original calls/results. No engine/content source changes, extra simulated weeks, or replay run.
- **Target** = all industrial clusters × C01, not the player's private household demand. Households choose outlets/SKUs before supplier attribution: player-specific demand/lost packs do **not** exist in this seam. `targetLost` is the target market's final reported LOST; `playerSold` is attributed retail sell-out. Do not subtract player sales from target demand and call the result player lost packs.
- **Demand units** = scheduled pre-pantry standard units from `choiceNeeds`; milli-unit content is already cohort-total, never multiplied by household count twice. Industrial C01 is **147,200 standard units/week**. Its pack sizes are 1/3/6 standard units, so this is **147,200 smallest-pack equivalents**, or 49,066.67 three-unit equivalents, or 24,533.33 six-unit equivalents—not a uniquely determined checkout pack count. The content opportunity basket is 18,400 × (3 + 1 + 1/3) = **79,733.33 reference-basket packs/week**, before endogenous pack substitution.
- `marketUnits` is a numerical sum over **unlike category/use standard units**, supplied as an audit checksum only, not a physical common-unit measure. `marketPackEq` converts each use group's scheduled units to its **smallest catalogue pack equivalent**, then sums; it is explicitly not exact purchase attempts. `marketSold`/`marketLost` are actual whole packs from the physical market seam across all regions/categories, **including finite local supply**. LOST truncates sub-pack units per event; no-buy is omitted; pantry, carry and cross-week deferrals prevent demand conservation by these pack columns (`choice.ts:133–140,286–338`).
- `playerWh`/`marketWh`: end-week warehouse packs, counted from lots once, never duplicated cluster/SKU report stock. `playerWhUnits`: end-week warehouse capacity units. `playerShelf`: supplier-attributed GT stock. `partnerShelf`: all suppliers' physical GT shelf stock at the player's partner outlets. `marketShelf`: all simulated-company GT shelves; the daily-reset virtual local supply is excluded from this persistent-stock count.
- **GT requested quantities:** the baseline table gives exact **new player model-requested = credit-admitted packs**, due from tomorrow. For the whole market, exact new requests/admissions are retained by phase (138,177 / 181,505 / 808,568 packs); each phase's requested total equals admissions. The baseline per-week **due-attempt quantities are lower bounds, marked ≥**, not exact counters: the initial observer could subtract a delivery from more than one overlapping order. Do not use these bounds as precise fulfillment ratios. Opening day-1 player requests were exactly **36 packs** (12 outlets × three SKUs). The two controls use corrected chronological residual-order reconstruction, include opening orders, count retry attempts again, and assert that every observed shipment is allocated. This telemetry correction does not change simulation input or RNG. Exact per-week whole-market *new* GT requests were not retained for baseline; only their phase totals and weekly due-attempt lower bounds are available. This is an instrumentation limit, not zero demand or an excuse to run a fourth match.
- **Staff denominators:** `delivered` is GT picking **used** here; there were no other channel movements. Baseline `pick base` / `visit base` are **beginning-week nominal** workforce × role daily capacity × seven, reconstructed from the preceding end-week snapshot (the initial workforce for W1). Thus end-W50 attrition affects W51, not the already-worked W50. Market base is nominal, not a trace of every NPC effective-date/assignment/passive adjustment. Control tables explicitly retain their originally recorded **end-week pick run-rate**; that figure is next-week nominal capacity, not the current week's budget when attrition occurs. `visits used` is distinct company/day/outlet with positive shipment, matching the engine's consumption, not attempted visits or SKU lines. Initially player capacity is **2 × 1,250 = 2,500 packs/day**, **17,500/week**, and **2 × 8 = 16 visits/day**, **112/week**. Whole-market initial nominal capacity is eight times that. `max daily pick` exposes daily saturation hidden by weekly averages. Market staff/stock/PO/cash/profit aggregate the **eight simulated companies** only; local sellers have no company ledger/workforce. Their sales remain included in physical market sell-out.
- `*POs` = end-week count; `*POPacks` = quantity. Cash/profit are exact integer VND; profit is weekly ledger P&L via `weeklyRows`, including COGS, wages, rent, logistics, spoilage and any other posted P&L expenses, not cash delta. `minCredit` = minimum player-partner outlet remaining shared credit at the reorder seam that week, after invoices but before pending order subtraction; a minimum is not proof every outlet is credit-bound.
- **Fill** retains the experiment's metric: W4–52 own-shelf-sold-weighted `demandServedBps`, where each row is **all-seller sold/(sold+reported LOST)**. It is not own household fill, picking utilization or GT order fill. A service improvement must not be inferred solely from this weighted score. Annual profit sums W1–52.

## Diagnosis and controlled comparisons

**Conclusion: under weekly `servicePlayer`, the main steady-state constraint is own replenishable stock / the 12,000-unit warehouse budget, not sales visits, cash, or permanently tiny GT orders. Picking binds on individual busy days and becomes the next throughput ceiling once warehouse space is relaxed.** The baseline reproduces the supplied Modal service result: **0.3833611805 fill, 42,347,272 VND profit**. Exactly **three 52-week matches** were resolved; there was no sweep or fourth replay match.

### Binding constraint by phase

| Phase | Binding constraint and observed numbers | Ruled out / qualifications |
| --- | --- | --- |
| **W1–3** | **Day-1 GT trial/cold-start**, then **own stock and daily picking**. The player starts with 4,104 warehouse packs (2,842 / 947 / 315); opening GT requests deliver/sell **36 packs on day 1**, leaving GT shelves at zero against **21,028 scheduled target standard units**. New GT requests rise immediately to **504** on day 1 and **3,780** on day 2. Day-3 pre-buy shelves are **2,162** packs, so the one-pack trial does not remain the cap. Days 5/6 each sell **2,500** player packs (the daily picking ceiling), day 7 only **1,000**, and day 8 **zero**. W1 delivers **10,104**; W2/3 each **12,000** with empty end-week warehouse/shelves. | By W2 there are **53,516 new player GT requests**, not an undersized trial order. Three-week new requests **122,757** exceed **34,104 deliveries**. Minimum end-week cash **471,761,600 VND**, no end-week open POs; remaining partner credit ≥**104M VND**. Day-1 trial is real but is not an explanation for all-year 38% fill. |
| **W4–12** | **Own stock / weekly inventory-position space ceiling.** Exactly **12,000 packs delivered and sold every week**, warehouse and attributed GT shelves **zero** at every week end. New GT requests **17,523–17,524/week**. The daily picking cap **2,500** is reached, but only **12,000/17,500 = 68.57%** of the nominal weekly picking pool is used: availability is bunched around weekly receipts. `servicePlayer` reserves physical warehouse space for stock plus all POs and processes SKUs sequentially (`service-player.ts:14–20,38–44`), so zero stock does not imply unlimited orderable supply. | Only **five successful visits/week**, against **112 gross visits/week** and **12 partners**; no plausible global sales-visit shortage. Cash **475.904–481.952M VND**, minimum partner remaining credit **102M**, no end-week POs. Target all-seller sales **25,755/week** = player **12,000** + local **13,755**; reported LOST **63,156/week**. There is abundant unmet demand, not a shortage of customers. |
| **W13–52** | **Same stock/space ceiling through W50; picking/headcount binds in W51–52.** W13–50 still deliver **12,000/week**. At end W50, deterministic HRMS churn reduces two warehouse staff to one: actual daily pick falls from **2,500** to **1,250**, weekly base from **17,500** to **8,750**. W51 delivers **7,500**, leaves **4,500** warehouse packs and loses **90,000 VND**; W52 delivers **8,750**, leaves **3,250**, profits **1,145,000 VND**. Across W13–52: **472,250** sold, mean **11,806.25/week**, profit **29,783,000 VND**. | Cash ≥**482,707,600 VND** throughout this phase. All end-week player GT shelves remain empty; no end-week POs. The staffing drop is **not** a demand event/risk or inability to pay: `operations.hrms.advancedContent.churnBpsByRole` is **100 bps/week**, carrying fractional departures (`beta-operations.ts:80`; `hrms.ts:779–804`). At two staff, 50 × 2 × 100/10,000 yields the first whole departure. Two sales staff also lose one, but **56 visits/week** still exceeds the observed six/seven. |

**Rival supply is not the delivery bottleneck in this target seat.** Every baseline target week's all-seller sales equal player sales plus **13,755 local packs**; the residual NPC GT sell-out in industrial-C01 is zero. The seven NPCs still run elsewhere and affect the whole-market totals. Local supply is finite and consistently sells out its observed allotment; do not count it as player inventory or demand created by the player. In W4–12 the raw target-market pack ratio is **25,755 / (25,755 + 63,156) = 28.97%**, different from the player's SKU-weighted experiment fill **38.63%** in those weeks.

### What the two isolated relaxations establish

Both arms change **one content field only**, in a fresh in-memory copy after `experimentContent`, validated with `ContentSchema`; neither changes real content, opening inventory value, wages, prices, demand, supplier offers, local supply, policy, RNG/config or market rule. They are **global content interventions affecting all eight companies**, not player-only staffing gifts; downstream NPC decisions may respond. NPC setup scoring does not read warehouse space or role capacity (`npc/utility-v1.ts:43–72`), so these fields do not directly change initial seat selection.

1. **`warehouse-x2`: `startingWarehouseCapacityUnits` 12,000 → 24,000.** W4–12 delivery increases **12,000 → 17,500/week**, saturating all **17,500** weekly picking slots while retaining **6,490** warehouse packs. W3–50 weekly profit becomes **6,190,000 VND** instead of **756,000**. Annual profit **320,815,072 VND** (**+278,467,800**), W4–52 fill **0.5176432771** (**+13.4282 percentage points**), annual player retail sell-out **882,217** (**+267,863 packs**). This identifies a **space/weekly replenishment bottleneck before a picking bottleneck**—not a claim that a larger warehouse alone meets the 60% fill floor. After W50 churn it ships **8,750/week**, holding **15,240** warehouse packs: a clear stock-available, picking-bound state.
2. **`picking-x2`: `roles[role=warehouse].dailyCapacity` 1,250 → 2,500**, with the same two heads and wages, making initial aggregate player capacity **5,000/day, 35,000/week**. W1–50 sold packs and weekly profit are unchanged; W4–12 still deliver only **12,000/week**, end with no stock, and use **34.29%** of the weekly picking pool. Annual fill **0.3852448980** (**+0.1884 pp**), profit **50,004,272 VND** (**+7,657,000**), retail sell-out **622,104** (**+7,750 packs**). The **entire 7,750-pack gain is W51–52**, when one remaining worker at the doubled rate can again clear the weekly 12k batch. Do **not** recommend universally doubling opening warehouse headcount from this arm: it changes productivity without extra payroll, and extra staff would cost money.

**Secondary stock/mix and distribution limits remain.** Even with the larger warehouse the service policy's W3–52 PO traces purchase only **C01-01**, leaving C01-02/03 without replenishment: the first SKU takes all available inventory-position capacity before later SKUs (`service-player.ts:18–44`). The warehouse-x2 arm accumulates **21,374** player shelf packs by W21 while reported target losses remain **57,601–60,802/week** over W13–52. Thus “there is stock somewhere” is not evidence every outlet/SKU is served. Realized-sales reorder targeting, pack mix, oldest-order picking priority and spatial/assortment reach merit the next trace. No extra run here isolates their individual contributions. Annual warehouse-x2 sell-in is **886,604 packs**, retail sell-out **882,217**, final GT shelf stock **4,387**; profit is recognized on GT delivery, not again at household sell-out.

### Ranked concrete fixes / owner handoff

| Rank | Change to investigate/implement | Owner | Golden/replay effect |
| --- | --- | --- | --- |
| **1 — measured largest lever** | Calibrate a **new versioned content** alternative for `an-phu-beta.ts` **`startingWarehouseCapacityUnits: 24_000`**, the exact successful diagnostic arm. Keep five opening staff, equal-cost opening inventory and supplier economics unchanged. The default **12k is a GDD baseline**, so this is a coordinator-approved candidate, **not permission to silently replace it**. If 12k must remain, address the weekly replenishment/capacity-reservation policy instead; do not pretend pure picking solves it. | **D / T262 + coordinator** | **New Beta goldens move: yes** (all companies). Historical saves/goldens: **no**; new content version and pinned old content required. |
| **2 — policy before another broad capacity increase** | In **`service-player.ts:18–44`**, allocate scarce warehouse/PO space across all selected SKUs before spending it on the first SKU's full cover target; start with the existing opening/reference mix and owner sell-out/stockout observations. Retain nonzero recovery, MOQ, affordability and safe-integer checks. Add a focused test where SKU1's requested cover exceeds all space but SKU2/3 have known positive demand. This is a concrete first-SKU starvation mechanism, not a calibrated mix proposal. Preserve the current policy as a named baseline. | **H / T260** | Engine/historical goldens: **no**. Selected policy/experiment command/state baselines: **yes**. No content/schema change needed. |
| **3 — late-year workforce maintenance** | Add owner-visible headcount monitoring to the player policy and schedule a warehouse replacement with the existing **HIRE + seven-day `operations.hrms.staffingRules[].hireDelayDays`** before the W51 gap; compare hiring cost, new wages and retention rather than eliminating churn. Do not silently zero **`operations.hrms.advancedContent.churnBpsByRole.warehouse`** to hide the missing policy. Include an attrition/replacement test at the W50 boundary. Once 24k space is approved, measure **`roles[].dailyCapacity`** or warehouse staffing as the *next* capacity lever, including its real cost. | **H / T260; HRMS owner for observable projections; D / T262 for any subsequent capacity calibration** | Policy-only: no engine legacy changes; harness baselines move. A new content productivity/churn arm changes new Beta goldens only. |
| **4 — order/distribution and startup, not a wholesale trial-pack multiplier** | Add opt-in/versioned startup-cover/reorder inputs if needed: **`setup.ts:96–102`** and **`market/reorder.ts:79–101`** currently hard-code one trial pack and 14-day realized-sales cover. Inspect **`round.ts:673–705`** oldest-order private-stock/picking priority against per-outlet/SKU unmet demand before changing allocation. A bounded startup batch can improve day 1, but baseline day-2/3 requests already jump to 504/3,780; it is not the main annual lever. There is **no current content field** that raises the trial constant, so no such content-only arm was fabricated. Any new field/model needs coordinator contract/replay approval and shelf/credit/stock/staff bounds. | **E / setup + market + R; C / coordinator for optional content fields; D supplies measured cover** | New opt-in content/model goldens: **yes**. Absent-field/old-model historical behavior: **unchanged**. |
| **5 — measurement correctness** | Persist exact per-day/per-company due-order attempts, newly generated/admitted requests, pre/post-delivery stock and the binding limiter; distinguish nominal vs effective staff and before/after settlement. Preserve demand units by use group and explicitly expose unavailable supplier-level unmet demand. Avoid teaching policy or gates that weighted market fill is own delivery fill. | **H + R**, coordinator if report contracts change | Read-only diagnostic telemetry: **no economic goldens**. Persisted report/schema changes require explicit coordinator approval. |

**Not recommended from this evidence:** reduce household demand to match constrained stock; raise sales headcount; raise GT credit; cut wages/rent to conceal the volume shortfall; globally enlarge trial orders; assume rival supply caused the player's empty warehouse. The baseline stays solvent and unit contribution is positive. With fast C01-01 supply, per-pack contribution is **4,000 − 2,912 − 100 = 988 VND**; **12,000 × 988 − 11,100,000 = 756,000 VND/week**, exactly the steady baseline. At **17,500 packs**, the same arithmetic yields **6,190,000 VND/week**, exactly the warehouse-x2 steady result. Low profit is predominantly low throughput/mix against fixed costs, not negative small-bottle unit economics.

### Cheapest Modal confirmation

On the frozen revision/content, run **seed 1 × industrial-C01 × only p100-c14/service × baseline vs `startingWarehouseCapacityUnits=24_000`**. **W1–12 first** is enough to check the 12k → 17.5k delivery plateau, stock remaining, exact due/new/admitted request counters, SKU starvation and daily picking utilization; do not launch the 12-arm price/cover grid. Keep config duration 52 even if stopping the diagnostic at W12. Then **extend that same pair through W52** to verify W50 attrition, whole-year sell-in/sell-out/profit and insolvency before approving any content change. Expected local references: fill **0.3833611805 vs 0.5176432771**, annual profit **42,347,272 vs 320,815,072 VND**, final player cash **515,270,600 vs 758,823,520 VND**. These are single-seed diagnostic expectations, not cross-platform goldens or release acceptance.

For the next policy change, use the same **12k** content and one policy-only comparison first; do not combine fair SKU allocation, 24k space, staff hiring, startup orders and cheaper supply in one arm. Only after causal confirmation should the coordinator run all-seat/held-out G1→G2 and seasonal/risk-on acceptance. **51.76% remains below the 60% diagnostic floor; R15 does not turn G2 green.**

## Verification

- Baseline: `npm test -w packages/test-harness -- test/tmp-r15-bottleneck.test.ts` — **`Test Files  1 passed (1)`; `Tests  1 passed (1)`; `Duration  238.16s`** (232.82s test body). One 52-week match.
- Two controls in the revised temporary test: same command — **`Test Files  1 passed (1)`; `Tests  2 passed (2)`; `Duration  226.00s`** (221.82s combined test bodies). Two 52-week matches. Both attempted shell environment-selector invocations returned “requires approval” without launching; selection was moved into the temporary test and the prescribed npm command was used instead. They are not extra matches.
- Formatting captured evidence only: `npm test -w packages/test-harness -- test/tmp-r15-report.test.ts` — **`Test Files  1 passed (1)`; `Tests  1 passed (1)`; `Duration  555ms`**. Zero simulated weeks. This converts the captured baseline/controls into the tables below and explicitly marks baseline attempted-request lower bounds; it is not another economy experiment.
- `npm run typecheck -w packages/test-harness` — **exit 0**, **`> tsc -p . --noEmit`**, no diagnostics; run with temporary tests present **and again after both were deleted**. Final `git status --short` shows only this new review and the pre-existing untracked task brief; `Glob packages/test-harness/test/tmp-r15-*.test.ts` returns no files.
- Focused assertions verify 52 completed weeks / 364 observed days per match, positive observed deliveries, valid request/admission pairing and integral admitted pack quantities. Control reconstruction also checks every delivery is allocated to accepted orders. This is **not** a full invariant suite, all-seat balance run or uninstrumented replay-equivalence test.
- Final artifact is this document only. No source, real content, contracts, permanent tests, dependency, package version, PROGRESS, install, commit, push or Modal job changed/run. No new exports required. Both temporary test files are removed before handoff.

### Known measurement limits

Supplier-specific household demand/LOST and a unique pre-choice pack denominator are not observable; equivalents and market losses are labelled accordingly. Baseline whole-market per-week new GT requests are unavailable, with exact phase totals and weekly attempted-request lower bounds retained instead. Nominal beginning-week staff totals do not prove daily NPC effective capacity; the player daily max/picking shifts and control plateaus provide the direct binding evidence. This is a one-seed, one-seat, stationary-policy diagnostic; content arms affect all companies, not just the player. No causal quantitative split is claimed for residual SKU mix, reorder distribution, pantry/no-buy or rival-price effects.

## Controlled results

| Arm | W4–52 fill % | Δ fill pp | Annual profit VND | Δ profit VND | Annual player GT packs | Insolvent |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 38.34 | 0 | 42347272 | 0 | 614354 | 0 |
| warehouse-x2 | 51.76 | 13.43 | 320815072 | 278467800 | 882217 | 0 |
| picking-x2 | 38.52 | 0.19 | 50004272 | 7657000 | 622104 | 0 |

## Baseline weekly evidence

### Household demand and physical sell-out

| W | Target units / small-pack eq | Player sold | Target all sold | Target LOST | Target local sold | Whole-map unit checksum | Whole-map min-pack eq | Whole-map sold | Whole-map LOST |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 147200 | 10104 | 23859 | 72492 | 13755 | 38667227 | 6194457.04 | 872541 | 2766078 |
| 2 | 147200 | 12000 | 25755 | 63713 | 13755 | 38667285 | 6194470.28 | 875503 | 2804768 |
| 3 | 147200 | 12000 | 25755 | 63158 | 13755 | 38667269 | 6194463.78 | 875787 | 2804120 |
| 4 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667288 | 6194472.62 | 875961 | 2803978 |
| 5 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667287 | 6194466.53 | 876214 | 2803830 |
| 6 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667258 | 6194465.26 | 876155 | 2803854 |
| 7 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667274 | 6194464.72 | 876017 | 2803917 |
| 8 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667280 | 6194470.98 | 876002 | 2803942 |
| 9 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667271 | 6194464.53 | 875964 | 2803996 |
| 10 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667306 | 6194473.23 | 875902 | 2804040 |
| 11 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667242 | 6194458.56 | 875868 | 2803957 |
| 12 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667290 | 6194472.88 | 875899 | 2803990 |
| 13 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667259 | 6194462.65 | 876081 | 2803849 |
| 14 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667291 | 6194471.24 | 876111 | 2803919 |
| 15 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667289 | 6194466.47 | 876059 | 2803885 |
| 16 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667261 | 6194467.09 | 875710 | 2804044 |
| 17 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667266 | 6194464.04 | 875945 | 2803892 |
| 18 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667287 | 6194470.50 | 875941 | 2803965 |
| 19 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667270 | 6194464.16 | 875468 | 2804147 |
| 20 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667314 | 6194476.32 | 875760 | 2804091 |
| 21 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667234 | 6194458.07 | 875612 | 2804015 |
| 22 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667285 | 6194469.81 | 875813 | 2803980 |
| 23 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667268 | 6194463.95 | 875870 | 2803956 |
| 24 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667290 | 6194472.64 | 875945 | 2804033 |
| 25 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667289 | 6194466.55 | 876012 | 2803911 |
| 26 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667253 | 6194464.54 | 876137 | 2803791 |
| 27 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667277 | 6194465.50 | 876117 | 2803887 |
| 28 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667283 | 6194471.49 | 876076 | 2803892 |
| 29 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667266 | 6194463.80 | 876154 | 2803801 |
| 30 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667307 | 6194473.24 | 876084 | 2803963 |
| 31 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667241 | 6194458.55 | 875922 | 2803893 |
| 32 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667290 | 6194472.69 | 875500 | 2804211 |
| 33 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667260 | 6194462.90 | 875917 | 2803905 |
| 34 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667289 | 6194470.84 | 875999 | 2803915 |
| 35 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667293 | 6194467.18 | 875620 | 2804025 |
| 36 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667260 | 6194466.98 | 875914 | 2803972 |
| 37 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667266 | 6194464.04 | 876142 | 2803840 |
| 38 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667283 | 6194469.65 | 875985 | 2803899 |
| 39 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667269 | 6194464.15 | 876026 | 2803957 |
| 40 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667318 | 6194476.93 | 875808 | 2804032 |
| 41 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667233 | 6194458.06 | 875895 | 2803880 |
| 42 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667289 | 6194470.33 | 875995 | 2803974 |
| 43 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667264 | 6194463.24 | 875426 | 2804165 |
| 44 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667291 | 6194472.65 | 876033 | 2803911 |
| 45 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667286 | 6194466.89 | 875916 | 2804027 |
| 46 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667261 | 6194465.30 | 875853 | 2803921 |
| 47 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667271 | 6194464.68 | 875397 | 2804181 |
| 48 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667285 | 6194471.51 | 875707 | 2804087 |
| 49 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667265 | 6194464.08 | 875907 | 2803929 |
| 50 | 147200 | 12000 | 25755 | 63156 | 13755 | 38667313 | 6194473.31 | 875718 | 2804056 |
| 51 | 147200 | 7500 | 21255 | 67651 | 13755 | 38667233 | 6194457.51 | 871261 | 2808474 |
| 52 | 147200 | 8750 | 22505 | 66422 | 13755 | 38667290 | 6194472.88 | 867247 | 2807357 |

### End-week stocks

| W | Player WH packs | Player WH space used | Player GT shelf | All stock at player partners | Eight-company WH packs | Eight-company GT shelf |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 0 | 0 | 0 | 3284 | 415 |
| 2 | 0 | 0 | 0 | 0 | 499 | 2438 |
| 3 | 0 | 0 | 0 | 0 | 2539 | 2650 |
| 4 | 0 | 0 | 0 | 0 | 2668 | 4539 |
| 5 | 0 | 0 | 0 | 0 | 3238 | 4740 |
| 6 | 0 | 0 | 0 | 0 | 3185 | 4661 |
| 7 | 0 | 0 | 0 | 0 | 2650 | 4527 |
| 8 | 0 | 0 | 0 | 0 | 3822 | 3903 |
| 9 | 0 | 0 | 0 | 0 | 3302 | 4339 |
| 10 | 0 | 0 | 0 | 0 | 4220 | 4304 |
| 11 | 0 | 0 | 0 | 0 | 3593 | 3965 |
| 12 | 0 | 0 | 0 | 0 | 3212 | 4145 |
| 13 | 0 | 0 | 0 | 0 | 2567 | 4403 |
| 14 | 0 | 0 | 0 | 0 | 3782 | 4349 |
| 15 | 0 | 0 | 0 | 0 | 3524 | 4564 |
| 16 | 0 | 0 | 0 | 0 | 3410 | 4289 |
| 17 | 0 | 0 | 0 | 0 | 3460 | 3278 |
| 18 | 0 | 0 | 0 | 0 | 2011 | 4592 |
| 19 | 0 | 0 | 0 | 0 | 4244 | 3826 |
| 20 | 0 | 0 | 0 | 0 | 4098 | 2789 |
| 21 | 0 | 0 | 0 | 0 | 3159 | 4040 |
| 22 | 0 | 0 | 0 | 0 | 3006 | 3211 |
| 23 | 0 | 0 | 0 | 0 | 3552 | 4049 |
| 24 | 0 | 0 | 0 | 0 | 3440 | 4383 |
| 25 | 0 | 0 | 0 | 0 | 3668 | 3699 |
| 26 | 0 | 0 | 0 | 0 | 3094 | 4807 |
| 27 | 0 | 0 | 0 | 0 | 2760 | 4434 |
| 28 | 0 | 0 | 0 | 0 | 2542 | 4461 |
| 29 | 0 | 0 | 0 | 0 | 3183 | 4653 |
| 30 | 0 | 0 | 0 | 0 | 4021 | 4446 |
| 31 | 0 | 0 | 0 | 0 | 4467 | 4380 |
| 32 | 0 | 0 | 0 | 0 | 4809 | 3767 |
| 33 | 0 | 0 | 0 | 0 | 4297 | 2909 |
| 34 | 0 | 0 | 0 | 0 | 3294 | 4662 |
| 35 | 0 | 0 | 0 | 0 | 4890 | 3900 |
| 36 | 0 | 0 | 0 | 0 | 4242 | 3410 |
| 37 | 0 | 0 | 0 | 0 | 2198 | 4538 |
| 38 | 0 | 0 | 0 | 0 | 3705 | 4457 |
| 39 | 0 | 0 | 0 | 0 | 4048 | 4226 |
| 40 | 0 | 0 | 0 | 0 | 4751 | 4301 |
| 41 | 0 | 0 | 0 | 0 | 4972 | 3189 |
| 42 | 0 | 0 | 0 | 0 | 2326 | 4544 |
| 43 | 0 | 0 | 0 | 0 | 5625 | 3815 |
| 44 | 0 | 0 | 0 | 0 | 5530 | 2330 |
| 45 | 0 | 0 | 0 | 0 | 3747 | 4314 |
| 46 | 0 | 0 | 0 | 0 | 3696 | 4345 |
| 47 | 0 | 0 | 0 | 0 | 4589 | 3456 |
| 48 | 0 | 0 | 0 | 0 | 4070 | 2610 |
| 49 | 0 | 0 | 0 | 0 | 3557 | 4290 |
| 50 | 0 | 0 | 0 | 0 | 4161 | 4222 |
| 51 | 4500 | 4500 | 0 | 0 | 8848 | 3760 |
| 52 | 3250 | 3250 | 0 | 0 | 7182 | 3807 |

### Deliveries, requested GT packs, picking and visits

| W | Player delivered / pick used | Player new requested = admitted | Player due attempts ≥ | Player pick base | Player max/day | Player visits used | Player visit base | Eight-company delivered / pick used | Eight-company due attempts ≥ | Eight-company pick base | Eight-company visits used | Eight-company visit base |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 10104 | 32409 | 63344 | 17500 | 2500 | 51 | 112 | 11507 | 75777 | 140000 | 366 | 896 |
| 2 | 12000 | 53516 | 160767 | 17500 | 2500 | 8 | 112 | 15965 | 168462 | 140000 | 324 | 896 |
| 3 | 12000 | 36832 | 100923 | 17500 | 2500 | 5 | 112 | 14452 | 112308 | 140000 | 189 | 896 |
| 4 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 16287 | 33775 | 140000 | 372 | 896 |
| 5 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14858 | 31000 | 140000 | 412 | 896 |
| 6 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14529 | 30424 | 140000 | 427 | 896 |
| 7 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14327 | 29534 | 140000 | 440 | 896 |
| 8 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 13816 | 29953 | 140000 | 367 | 896 |
| 9 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14864 | 30493 | 140000 | 398 | 896 |
| 10 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14290 | 29492 | 140000 | 407 | 896 |
| 11 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13983 | 30038 | 140000 | 418 | 896 |
| 12 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14505 | 29881 | 140000 | 330 | 896 |
| 13 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14805 | 31025 | 140000 | 380 | 896 |
| 14 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14493 | 30703 | 140000 | 445 | 896 |
| 15 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 14710 | 30191 | 140000 | 401 | 896 |
| 16 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 13886 | 29007 | 140000 | 407 | 896 |
| 17 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13394 | 30572 | 140000 | 349 | 896 |
| 18 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 15693 | 31188 | 140000 | 409 | 896 |
| 19 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13139 | 28226 | 140000 | 334 | 896 |
| 20 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13158 | 31425 | 140000 | 297 | 896 |
| 21 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 15323 | 30777 | 140000 | 413 | 896 |
| 22 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13433 | 30680 | 140000 | 329 | 896 |
| 23 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 15158 | 31470 | 140000 | 377 | 896 |
| 24 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14696 | 30522 | 140000 | 420 | 896 |
| 25 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13792 | 30419 | 140000 | 429 | 896 |
| 26 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 15698 | 31306 | 140000 | 428 | 896 |
| 27 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14190 | 30152 | 140000 | 434 | 896 |
| 28 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14526 | 29657 | 140000 | 387 | 896 |
| 29 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14805 | 30621 | 140000 | 416 | 896 |
| 30 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14302 | 30149 | 140000 | 402 | 896 |
| 31 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 14318 | 29726 | 140000 | 380 | 896 |
| 32 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13322 | 28372 | 140000 | 362 | 896 |
| 33 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 13520 | 32479 | 140000 | 352 | 896 |
| 34 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 16181 | 31627 | 140000 | 428 | 896 |
| 35 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 13316 | 28983 | 140000 | 347 | 896 |
| 36 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13860 | 30630 | 140000 | 391 | 896 |
| 37 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 15712 | 31388 | 140000 | 391 | 896 |
| 38 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14353 | 30285 | 140000 | 364 | 896 |
| 39 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14237 | 29864 | 140000 | 365 | 896 |
| 40 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14312 | 29638 | 140000 | 422 | 896 |
| 41 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 13259 | 30705 | 140000 | 397 | 896 |
| 42 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 15782 | 30935 | 140000 | 389 | 896 |
| 43 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13169 | 28167 | 140000 | 352 | 896 |
| 44 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 12975 | 33506 | 140000 | 285 | 896 |
| 45 | 12000 | 17523 | 26817 | 17500 | 2500 | 5 | 112 | 16332 | 31538 | 140000 | 393 | 896 |
| 46 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14331 | 29892 | 140000 | 391 | 896 |
| 47 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 12951 | 28630 | 140000 | 307 | 896 |
| 48 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 13287 | 31925 | 140000 | 371 | 896 |
| 49 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 16057 | 32046 | 140000 | 373 | 896 |
| 50 | 12000 | 17524 | 26818 | 17500 | 2500 | 5 | 112 | 14084 | 30120 | 140000 | 354 | 896 |
| 51 | 7500 | 24033 | 38316 | 8750 | 1250 | 6 | 56 | 9257 | 41073 | 70000 | 375 | 448 |
| 52 | 8750 | 17272 | 36077 | 8750 | 1250 | 7 | 56 | 10830 | 38176 | 70000 | 365 | 840 |

### Open POs, cash and weekly profit

| W | Player open POs | Player PO packs | Player cash VND | Player profit VND | Eight-company open POs | Eight-company PO packs | Eight-company cash VND | Eight-company profit VND | Minimum partner credit VND |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 0 | 471761600 | 4248272 | 0 | 0 | 3462274420 | -3839548 | 123990000 |
| 2 | 0 | 0 | 474391600 | 756000 | 0 | 0 | 3528436560 | 125399700 | 123990000 |
| 3 | 0 | 0 | 475147600 | 756000 | 0 | 0 | 3688830520 | 27309760 | 104000000 |
| 4 | 0 | 0 | 475903600 | 756000 | 0 | 0 | 3598202220 | 81521360 | 102000000 |
| 5 | 0 | 0 | 476659600 | 756000 | 0 | 0 | 3703123200 | 29580920 | 102000000 |
| 6 | 0 | 0 | 477415600 | 756000 | 0 | 0 | 3773204620 | 36013140 | 102000000 |
| 7 | 0 | 0 | 478171600 | 756000 | 0 | 0 | 3853541720 | 6679100 | 102000000 |
| 8 | 0 | 0 | 478927600 | 756000 | 0 | 0 | 3772001360 | 20180100 | 102000000 |
| 9 | 0 | 0 | 479683600 | 756000 | 0 | 0 | 3817471780 | 7063800 | 102000000 |
| 10 | 0 | 0 | 480439600 | 756000 | 0 | 0 | 3680387060 | 24149620 | 102000000 |
| 11 | 0 | 0 | 481195600 | 756000 | 0 | 0 | 3806478340 | 1682900 | 102000000 |
| 12 | 0 | 0 | 481951600 | 756000 | 0 | 0 | 3846749280 | 3611840 | 102000000 |
| 13 | 0 | 0 | 482707600 | 756000 | 0 | 0 | 3877028720 | 43038220 | 102000000 |
| 14 | 0 | 0 | 483463600 | 756000 | 0 | 0 | 3875314860 | 29925380 | 102000000 |
| 15 | 0 | 0 | 484219600 | 756000 | 0 | 0 | 3903779980 | 22723560 | 102000000 |
| 16 | 0 | 0 | 484975600 | 756000 | 0 | 0 | 4014882420 | -28826320 | 102000000 |
| 17 | 0 | 0 | 485731600 | 756000 | 0 | 0 | 3951735380 | -16947900 | 102000000 |
| 18 | 0 | 0 | 486487600 | 756000 | 0 | 0 | 3937052380 | 76241080 | 102000000 |
| 19 | 0 | 0 | 487243600 | 756000 | 0 | 0 | 3981725580 | -37487600 | 102000000 |
| 20 | 0 | 0 | 487999600 | 756000 | 0 | 0 | 3935507520 | -28033420 | 102000000 |
| 21 | 0 | 0 | 488755600 | 756000 | 0 | 0 | 3902527200 | 36070880 | 102000000 |
| 22 | 0 | 0 | 489511600 | 756000 | 0 | 0 | 4034859560 | -21187800 | 102000000 |
| 23 | 0 | 0 | 490267600 | 756000 | 0 | 0 | 3907032860 | 41310860 | 102000000 |
| 24 | 0 | 0 | 491023600 | 756000 | 0 | 0 | 3958777360 | 30902380 | 102000000 |
| 25 | 0 | 0 | 491779600 | 756000 | 0 | 0 | 4005101820 | 13206600 | 102000000 |
| 26 | 0 | 0 | 492535600 | 756000 | 0 | 0 | 3963932060 | 58498680 | 102000000 |
| 27 | 0 | 0 | 493291600 | 756000 | 0 | 0 | 4111279780 | 10710160 | 102000000 |
| 28 | 0 | 0 | 494047600 | 756000 | 0 | 0 | 4137948980 | 22878500 | 102000000 |
| 29 | 0 | 0 | 494803600 | 756000 | 0 | 0 | 4087899580 | 31640220 | 102000000 |
| 30 | 0 | 0 | 495559600 | 756000 | 0 | 0 | 4101672900 | 20458160 | 102000000 |
| 31 | 0 | 0 | 496315600 | 756000 | 0 | 0 | 4081441540 | -4756680 | 102000000 |
| 32 | 0 | 0 | 497071600 | 756000 | 0 | 0 | 4109087260 | -15388820 | 102000000 |
| 33 | 0 | 0 | 497827600 | 756000 | 0 | 0 | 4120842800 | -6574340 | 102000000 |
| 34 | 0 | 0 | 498583600 | 756000 | 0 | 0 | 4111909320 | 52685120 | 102000000 |
| 35 | 0 | 0 | 499339600 | 756000 | 0 | 0 | 4147469180 | -37967820 | 102000000 |
| 36 | 0 | 0 | 500095600 | 756000 | 0 | 0 | 4082418880 | -29896600 | 102000000 |
| 37 | 0 | 0 | 500851600 | 756000 | 0 | 0 | 4031238200 | 110693320 | 102000000 |
| 38 | 0 | 0 | 501607600 | 756000 | 0 | 0 | 4201825980 | 23355760 | 102000000 |
| 39 | 0 | 0 | 502363600 | 756000 | 0 | 0 | 4206355980 | 10699380 | 102000000 |
| 40 | 0 | 0 | 503119600 | 756000 | 0 | 0 | 4140570900 | -10473160 | 102000000 |
| 41 | 0 | 0 | 503875600 | 756000 | 0 | 0 | 4172945120 | -33955860 | 102000000 |
| 42 | 0 | 0 | 504631600 | 756000 | 0 | 0 | 4145346560 | 109311360 | 102000000 |
| 43 | 0 | 0 | 505387600 | 756000 | 0 | 0 | 4216946420 | -21151320 | 102000000 |
| 44 | 0 | 0 | 506143600 | 756000 | 0 | 0 | 4217982580 | -32289820 | 102000000 |
| 45 | 0 | 0 | 506899600 | 756000 | 0 | 0 | 4124905140 | 80589760 | 102000000 |
| 46 | 0 | 0 | 507655600 | 756000 | 0 | 0 | 4316522440 | -7059200 | 102000000 |
| 47 | 0 | 0 | 508411600 | 756000 | 0 | 0 | 4319561000 | -54406580 | 102000000 |
| 48 | 0 | 0 | 509167600 | 756000 | 0 | 0 | 4253534580 | 29966780 | 102000000 |
| 49 | 0 | 0 | 509923600 | 756000 | 0 | 0 | 4271294680 | 38687760 | 102000000 |
| 50 | 0 | 0 | 510679600 | 756000 | 0 | 0 | 4337862300 | -16294800 | 102000000 |
| 51 | 0 | 0 | 515485600 | -90000 | 0 | 0 | 4324408600 | -6224780 | 107000000 |
| 52 | 0 | 0 | 515270600 | 1145000 | 0 | 0 | 4337381480 | 11801580 | 120000000 |

### Startup daily observation

| Day | Target units | Player pre-buy GT shelf | Player sold | Player post-buy GT shelf | Target all sold | Target LOST | Player new GT requested | Player admitted |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 21028 | 36 | 36 | 0 | 2001 | 11489 | 504 | 504 |
| 2 | 21029 | 504 | 504 | 0 | 2469 | 10710 | 3780 | 3780 |
| 3 | 21028 | 2162 | 2105 | 57 | 4070 | 8400 | 6720 | 6720 |
| 4 | 21029 | 1459 | 1459 | 0 | 3424 | 10660 | 5889 | 5889 |
| 5 | 21028 | 2500 | 2500 | 0 | 4465 | 9906 | 8323 | 8323 |
| 6 | 21029 | 2500 | 2500 | 0 | 4465 | 9923 | 7193 | 7193 |
| 7 | 21029 | 1000 | 1000 | 0 | 2965 | 11404 | 0 | 0 |
| 8 | 21028 | 0 | 0 | 0 | 1965 | 10832 | 11506 | 11506 |
| 9 | 21029 | 2500 | 2404 | 96 | 4369 | 8373 | 10726 | 10726 |
| 10 | 21028 | 2596 | 2348 | 248 | 4313 | 8443 | 6596 | 6596 |
| 11 | 21029 | 2748 | 1968 | 780 | 3933 | 8868 | 7992 | 7992 |
| 12 | 21028 | 3280 | 3280 | 0 | 5245 | 7538 | 16696 | 16696 |
| 13 | 21029 | 2000 | 2000 | 0 | 3965 | 8831 | 0 | 0 |
| 14 | 21029 | 0 | 0 | 0 | 1965 | 10828 | 0 | 0 |

## Phase-level auditable metrics


### baseline

| Weeks | Player sold sum | Player delivery mean | Player profit sum VND | Minimum cash VND | New player GT requested | New eight-company GT requested | Credit-admitted GT | Min end WH | Max end WH | Max end GT shelf | Min partner credit VND | Mean player visits/week | Min target LOST/week | Max target LOST/week |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-3 | 34104 | 11368 | 5760272 | 471761600 | 122757 | 138177 | 138177 | 0 | 0 | 0 | 104000000 | 21.33 | 63158 | 72492 |
| 4-12 | 108000 | 12000 | 6804000 | 475903600 | 157714 | 181505 | 181505 | 0 | 0 | 0 | 102000000 | 5 | 63156 | 63156 |
| 13-52 | 472250 | 11806.25 | 29783000 | 482707600 | 707209 | 808568 | 808568 | 0 | 4500 | 0 | 102000000 | 5.08 | 63156 | 67651 |

### warehouse-x2

| Weeks | Player sold sum | Player delivery mean | Player profit sum VND | Minimum cash VND | New player GT requested | New eight-company GT requested | Credit-admitted GT | Min end WH | Max end WH | Max end GT shelf | Min partner credit VND | Mean player visits/week | Min target LOST/week | Max target LOST/week |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-3 | 41615 | 15534.67 | 27595072 | 441613520 | 142763 | 158107 | 158107 | 3240 | 6490 | 4989 | 117184000 | 34 | 58652 | 66278 |
| 4-12 | 147496 | 17500 | 55710000 | 462273520 | 254737 | 278836 | 278836 | 6490 | 6490 | 14993 | 114828000 | 18.89 | 58490 | 60548 |
| 13-52 | 693106 | 17062.50 | 237510000 | 517983520 | 1318536 | 1417595 | 1417595 | 6490 | 15240 | 21374 | 102500000 | 29.15 | 57601 | 60802 |

### picking-x2

| Weeks | Player sold sum | Player delivery mean | Player profit sum VND | Minimum cash VND | New player GT requested | New eight-company GT requested | Credit-admitted GT | Min end WH | Max end WH | Max end GT shelf | Min partner credit VND | Mean player visits/week | Min target LOST/week | Max target LOST/week |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1-3 | 34104 | 11368 | 5760272 | 471761600 | 95998 | 111424 | 111424 | 0 | 0 | 0 | 119068000 | 22.33 | 63444 | 72494 |
| 4-12 | 108000 | 12000 | 6804000 | 475903600 | 191244 | 214692 | 214692 | 0 | 0 | 0 | 108000000 | 4 | 63262 | 63265 |
| 13-52 | 480000 | 12000 | 37440000 | 482707600 | 829233 | 931562 | 931562 | 0 | 0 | 0 | 102000000 | 4.05 | 63156 | 63262 |

## warehouse-x2: weekly player comparison

| W | Sold | Delivered | Due requested attempts | New GT requested | End-week pick run-rate | Max daily pick | End WH packs | End shelf | Visits | Cash VND | Profit VND | Weekly weighted fill bps |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 9585 | 11604 | 72103 | 37874 | 17500 | 2500 | 3240 | 2019 | 55 | 441613520 | 12198560 | 5405.04 |
| 2 | 16628 | 17500 | 140520 | 55503 | 17500 | 2500 | 5315 | 2891 | 32 | 446331120 | 9206512 | 4561.86 |
| 3 | 15402 | 17500 | 174432 | 49386 | 17500 | 2500 | 6490 | 4989 | 15 | 456083520 | 6190000 | 4738 |
| 4 | 14924 | 17500 | 99166 | 33191 | 17500 | 2500 | 6490 | 7565 | 16 | 462273520 | 6190000 | 4625 |
| 5 | 15573 | 17500 | 89964 | 26577 | 17500 | 2500 | 6490 | 9492 | 16 | 468463520 | 6190000 | 4804 |
| 6 | 15791 | 17500 | 77929 | 28878 | 17500 | 2500 | 6490 | 11201 | 17 | 474653520 | 6190000 | 4860 |
| 7 | 16281 | 17500 | 77601 | 26570 | 17500 | 2500 | 6490 | 12420 | 16 | 480843520 | 6190000 | 4993 |
| 8 | 16985 | 17500 | 90778 | 29008 | 17500 | 2500 | 6490 | 12935 | 21 | 487033520 | 6190000 | 5185 |
| 9 | 16986 | 17500 | 87176 | 31569 | 17500 | 2500 | 6490 | 13449 | 21 | 493223520 | 6190000 | 5184 |
| 10 | 16985 | 17500 | 83575 | 26084 | 17500 | 2500 | 6490 | 13964 | 21 | 499413520 | 6190000 | 5185 |
| 11 | 16986 | 17500 | 79973 | 25203 | 17500 | 2500 | 6490 | 14478 | 21 | 505603520 | 6190000 | 5184 |
| 12 | 16985 | 17500 | 76372 | 27657 | 17500 | 2500 | 6490 | 14993 | 21 | 511793520 | 6190000 | 5185 |
| 13 | 16986 | 17500 | 72770 | 22998 | 17500 | 2500 | 6490 | 15507 | 21 | 517983520 | 6190000 | 5184 |
| 14 | 16985 | 17500 | 69169 | 22115 | 17500 | 2500 | 6490 | 16022 | 21 | 524173520 | 6190000 | 5185 |
| 15 | 16986 | 17500 | 65567 | 23027 | 17500 | 2500 | 6490 | 16536 | 21 | 530363520 | 6190000 | 5184 |
| 16 | 16985 | 17500 | 61966 | 19910 | 17500 | 2500 | 6490 | 17051 | 21 | 536553520 | 6190000 | 5185 |
| 17 | 16986 | 17500 | 58364 | 19029 | 17500 | 2500 | 6490 | 17565 | 21 | 542743520 | 6190000 | 5184 |
| 18 | 16985 | 17500 | 54763 | 18396 | 17500 | 2500 | 6490 | 18080 | 21 | 548933520 | 6190000 | 5185 |
| 19 | 17003 | 17500 | 51184 | 17041 | 17500 | 2500 | 6490 | 18577 | 30 | 555123520 | 6190000 | 5170.38 |
| 20 | 16138 | 17500 | 46519 | 16282 | 17500 | 2500 | 6490 | 19939 | 39 | 561313520 | 6190000 | 4883.15 |
| 21 | 16065 | 17500 | 39453 | 20597 | 17500 | 2500 | 6490 | 21374 | 53 | 567503520 | 6190000 | 4219.62 |
| 22 | 18368 | 17500 | 103872 | 39765 | 17500 | 2500 | 6490 | 20506 | 34 | 573693520 | 6190000 | 4641.34 |
| 23 | 17652 | 17500 | 113540 | 35951 | 17500 | 2500 | 6490 | 20354 | 31 | 579883520 | 6190000 | 5205.95 |
| 24 | 17551 | 17500 | 101997 | 34629 | 17500 | 2500 | 6490 | 20303 | 30 | 586073520 | 6190000 | 5301 |
| 25 | 17790 | 17500 | 106904 | 35619 | 17500 | 2500 | 6490 | 20013 | 31 | 592263520 | 6190000 | 5363 |
| 26 | 17742 | 17500 | 108646 | 36357 | 17500 | 2500 | 6490 | 19771 | 30 | 598453520 | 6190000 | 5350 |
| 27 | 17227 | 17500 | 106605 | 36074 | 17500 | 2500 | 6490 | 20044 | 31 | 604643520 | 6190000 | 5212 |
| 28 | 17606 | 17500 | 105812 | 34954 | 17500 | 2500 | 6490 | 19938 | 31 | 610833520 | 6190000 | 5313 |
| 29 | 18152 | 17500 | 111587 | 35216 | 17500 | 2500 | 6490 | 19286 | 33 | 617023520 | 6190000 | 5460 |
| 30 | 18024 | 17500 | 115102 | 42782 | 17500 | 2500 | 6490 | 18762 | 32 | 623213520 | 6190000 | 5427 |
| 31 | 17412 | 17500 | 116880 | 36706 | 17500 | 2500 | 6490 | 18850 | 32 | 629403520 | 6190000 | 5262 |
| 32 | 17475 | 17500 | 109279 | 34140 | 17500 | 2500 | 6490 | 18875 | 31 | 635593520 | 6190000 | 5278 |
| 33 | 17293 | 17500 | 109886 | 38642 | 17500 | 2500 | 6490 | 19082 | 29 | 641783520 | 6190000 | 5230 |
| 34 | 17270 | 17500 | 106537 | 35322 | 17500 | 2500 | 6490 | 19312 | 28 | 647973520 | 6190000 | 5224 |
| 35 | 17097 | 17500 | 98827 | 30897 | 17500 | 2500 | 6490 | 19715 | 29 | 654163520 | 6190000 | 5177 |
| 36 | 17561 | 17500 | 103429 | 37029 | 17500 | 2500 | 6490 | 19654 | 30 | 660353520 | 6190000 | 5306 |
| 37 | 17700 | 17500 | 111148 | 37108 | 17500 | 2500 | 6490 | 19454 | 30 | 666543520 | 6190000 | 5341 |
| 38 | 17734 | 17500 | 112874 | 37077 | 17500 | 2500 | 6490 | 19220 | 31 | 672733520 | 6190000 | 5347 |
| 39 | 17336 | 17500 | 111458 | 36972 | 17500 | 2500 | 6490 | 19384 | 30 | 678923520 | 6190000 | 5242 |
| 40 | 16991 | 17500 | 107341 | 36287 | 17500 | 2500 | 6490 | 19893 | 27 | 685113520 | 6190000 | 5150 |
| 41 | 17820 | 17500 | 105539 | 35327 | 17500 | 2500 | 6490 | 19573 | 31 | 691303520 | 6190000 | 5371 |
| 42 | 17740 | 17500 | 111565 | 36289 | 17500 | 2500 | 6490 | 19333 | 31 | 697493520 | 6190000 | 5350 |
| 43 | 17798 | 17500 | 115514 | 40939 | 17500 | 2500 | 6490 | 19035 | 31 | 703683520 | 6190000 | 5366 |
| 44 | 17561 | 17500 | 116350 | 37327 | 17500 | 2500 | 6490 | 18974 | 31 | 709873520 | 6190000 | 5301 |
| 45 | 17058 | 17500 | 110492 | 33795 | 17500 | 2500 | 6490 | 19416 | 31 | 716063520 | 6190000 | 5167 |
| 46 | 18058 | 17500 | 103998 | 39089 | 17500 | 2500 | 6490 | 18858 | 28 | 722253520 | 6190000 | 5434 |
| 47 | 17282 | 17500 | 114070 | 35274 | 17500 | 2500 | 6490 | 19076 | 31 | 728443520 | 6190000 | 5228 |
| 48 | 17280 | 17500 | 106345 | 34931 | 17500 | 2500 | 6490 | 19296 | 29 | 734633520 | 6190000 | 5232 |
| 49 | 17236 | 17500 | 105855 | 36995 | 17500 | 2500 | 6490 | 19560 | 28 | 740823520 | 6190000 | 5216 |
| 50 | 17179 | 17500 | 103200 | 34218 | 8750 | 2500 | 6490 | 19881 | 32 | 747013520 | 6190000 | 5196.46 |
| 51 | 16697 | 8750 | 120328 | 42695 | 8750 | 1250 | 15240 | 11934 | 21 | 757678520 | 1145000 | 5071 |
| 52 | 16297 | 8750 | 127976 | 40735 | 8750 | 1250 | 15240 | 4387 | 14 | 758823520 | 1145000 | 4999 |

Selected SKU and command traces (W1–4, W50–52):

```json
[{"week":1,"skuStock":[["C01-01",2852,7390],["C01-02",0,3407],["C01-03",388,807]],"commands":[{"type":"SET_PRICE_INDEX","indexBps":10000},{"type":"PLACE_PO","supplierId":"sup_C01_economy","skuId":"C01-01","qty":7400},{"type":"PLACE_PO","supplierId":"sup_C01_economy","skuId":"C01-02","qty":2460},{"type":"PLACE_PO","supplierId":"sup_C01_economy","skuId":"C01-03","qty":880}]},{"week":2,"skuStock":[["C01-01",5315,17112],["C01-02",0,0],["C01-03",0,388]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":19575}]},{"week":3,"skuStock":[["C01-01",6490,17500],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":18675}]},{"week":4,"skuStock":[["C01-01",6490,17500],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":17500}]},{"week":50,"skuStock":[["C01-01",6490,17500],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":17500}]},{"week":51,"skuStock":[["C01-01",15240,8750],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":17500}]},{"week":52,"skuStock":[["C01-01",15240,8750],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":8750}]}]
```

## picking-x2: weekly player comparison

| W | Sold | Delivered | Due requested attempts | New GT requested | End-week pick run-rate | Max daily pick | End WH packs | End shelf | Visits | Cash VND | Profit VND | Weekly weighted fill bps |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 10104 | 10104 | 70303 | 33596 | 35000 | 5000 | 0 | 0 | 51 | 471761600 | 4248272 | 2653.99 |
| 2 | 12000 | 12000 | 100049 | 32782 | 35000 | 5000 | 0 | 0 | 10 | 474391600 | 756000 | 2718.82 |
| 3 | 12000 | 12000 | 73860 | 29620 | 35000 | 5000 | 0 | 0 | 6 | 475147600 | 756000 | 3833 |
| 4 | 12000 | 12000 | 64296 | 26432 | 35000 | 5000 | 0 | 0 | 4 | 475903600 | 756000 | 3852 |
| 5 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 476659600 | 756000 | 3852 |
| 6 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 477415600 | 756000 | 3852 |
| 7 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 478171600 | 756000 | 3852 |
| 8 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 478927600 | 756000 | 3852 |
| 9 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 479683600 | 756000 | 3852 |
| 10 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 480439600 | 756000 | 3852 |
| 11 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 481195600 | 756000 | 3852 |
| 12 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 481951600 | 756000 | 3852 |
| 13 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 482707600 | 756000 | 3852 |
| 14 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 483463600 | 756000 | 3852 |
| 15 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 484219600 | 756000 | 3852 |
| 16 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 484975600 | 756000 | 3852 |
| 17 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 485731600 | 756000 | 3852 |
| 18 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 486487600 | 756000 | 3852 |
| 19 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 487243600 | 756000 | 3852 |
| 20 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 487999600 | 756000 | 3852 |
| 21 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 488755600 | 756000 | 3852 |
| 22 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 489511600 | 756000 | 3852 |
| 23 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 490267600 | 756000 | 3852 |
| 24 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 491023600 | 756000 | 3852 |
| 25 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 491779600 | 756000 | 3852 |
| 26 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 492535600 | 756000 | 3852 |
| 27 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 493291600 | 756000 | 3852 |
| 28 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 494047600 | 756000 | 3852 |
| 29 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 494803600 | 756000 | 3852 |
| 30 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 495559600 | 756000 | 3852 |
| 31 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 496315600 | 756000 | 3852 |
| 32 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 497071600 | 756000 | 3852 |
| 33 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 497827600 | 756000 | 3852 |
| 34 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 498583600 | 756000 | 3852 |
| 35 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 499339600 | 756000 | 3852 |
| 36 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 500095600 | 756000 | 3852 |
| 37 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 500851600 | 756000 | 3852 |
| 38 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 501607600 | 756000 | 3852 |
| 39 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 502363600 | 756000 | 3852 |
| 40 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 503119600 | 756000 | 3852 |
| 41 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 503875600 | 756000 | 3852 |
| 42 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 504631600 | 756000 | 3852 |
| 43 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 505387600 | 756000 | 3852 |
| 44 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 506143600 | 756000 | 3852 |
| 45 | 12000 | 12000 | 46803 | 20601 | 35000 | 5000 | 0 | 0 | 4 | 506899600 | 756000 | 3852 |
| 46 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 507655600 | 756000 | 3852 |
| 47 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 508411600 | 756000 | 3852 |
| 48 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 509167600 | 756000 | 3852 |
| 49 | 12000 | 12000 | 46806 | 20602 | 35000 | 5000 | 0 | 0 | 4 | 509923600 | 756000 | 3852 |
| 50 | 12000 | 12000 | 46806 | 20602 | 17500 | 5000 | 0 | 0 | 4 | 510679600 | 756000 | 3852 |
| 51 | 12000 | 12000 | 76524 | 28841 | 17500 | 2500 | 0 | 0 | 5 | 515035600 | 4356000 | 3863 |
| 52 | 12000 | 12000 | 44824 | 17524 | 17500 | 2500 | 0 | 0 | 5 | 519391600 | 4356000 | 3863 |

Selected SKU and command traces (W1–4, W50–52):

```json
[{"week":1,"skuStock":[["C01-01",0,8842],["C01-02",0,947],["C01-03",0,315]],"commands":[{"type":"SET_PRICE_INDEX","indexBps":10000},{"type":"PLACE_PO","supplierId":"sup_C01_economy","skuId":"C01-01","qty":6000}]},{"week":2,"skuStock":[["C01-01",0,12000],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":12000}]},{"week":3,"skuStock":[["C01-01",0,12000],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":12000}]},{"week":4,"skuStock":[["C01-01",0,12000],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":12000}]},{"week":50,"skuStock":[["C01-01",0,12000],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":12000}]},{"week":51,"skuStock":[["C01-01",0,12000],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":12000}]},{"week":52,"skuStock":[["C01-01",0,12000],["C01-02",0,0],["C01-03",0,0]],"commands":[{"type":"PLACE_PO","supplierId":"sup_C01_fast","skuId":"C01-01","qty":12000}]}]
```
