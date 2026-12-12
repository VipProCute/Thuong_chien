# R34 — B-10 after force-open: content, stock policy, and the next bounded probe

## Verdict

- **Do not certify a content-only B-10 fix.** Force-open exposes opening-policy effects, not unconstrained online businesses: it retains the stock-fit/provisioning rule. C05/C16/C17 marketplace still sell zero orders. Their results do not establish that online cannot pay in those categories.
- **There is a concrete bot dimensional error:** `channel-player.ts:250` and `service-player.ts:72` floor a demand measured in **sale packs** by `pack.standardUnits` (consumption units per pack). That reserves 108 milk packs, 80 laundry-liquid packs, or 76 dish-liquid packs before commitments, even when measured pack demand is tiny. Fix the units before subsidizing freight.
- **Stock-fit is also all-or-nothing.** `channel-player.ts:285,289–291` requires an entire forecast online week alongside GT and deletes a smaller feasible allocation. Actual capacity, lead time and MOQ remain real constraints, but the saved CSVs omit the operands needed to attribute each rejection to them. Do not report “warehouse full” as a measured fact.
- **Keep C20 Hợp.** Two tissue boxes are genuinely too little value for these costs, but two six-roll packs can pay; Hợp is not a guarantee that every SKU/two-pack/new-customer order pays. The automatic LARGE classification picks 180 tissues rather than the physical toilet-roll lốc, and higher replacement costs can erase even the lốc margin.
- **C18/C19 strength is valuable packs × map-wide access × current choice mechanics, not a special online demand quota.** C19 remains 8/8 in both modes; force-open C18 is already 7/8 in each arm and the envelope, versus normal marketplace/envelope 8/8. Economically small orders already lose in the forced sample.
- **No two-number change is demonstrated to deliver the requested 2/8 losses while retaining majority wins.** Recommend the existing-literal probe **residential reach 1,200 → 600; new-urban reach 1,600 → 800**, not a claimed passing patch. It preserves per-order economics and targets two high-reach buyer pools. Its seed outcomes require Actions; aggregate baseline files cannot identify them.
- **The −32M D2C cluster is a stopped six-week trial:** 20M setup + 6 × 2M fixed, not 52 weeks of fixed fees and not a 32M variable loss. No other category demonstrates recovery at the observed exposure. The GDD explicitly allows small players to stay on marketplace; do not make D2C universally viable with a setup subsidy.
- **Separate tasks:** repair/instrument the bot; independently run the two-number reach probe in normal and force-open modes on the same revision/model. Keep current costs, prices, packs and demand frequencies unchanged in that probe. This review changes only this file and runs no tests or simulations.

## Evidence and accounting conventions

Artifact abbreviations, used in citations below:

- **F** = `I:/AnhTu/Side_Project/_tc_gha_out/b10f-67ffdb9/merged/`.
- **N** = `I:/AnhTu/Side_Project/_tc_gha_out/b10t-3d2020b/merged/`.
- **FM** = `I:/AnhTu/Side_Project/_tc_gha_out/b10f-67ffdb9/b10f-67ffdb9-0/b10f/s0/manifest.json`.

Read AGENTS, channel/content contracts, all of R33, T408 and T406, the requested GDD section, content, player/provisioning and online accounting; demand-model tracing was delegated read-only. Contract boundaries distinguish sale-pack quantity from consumption and capacity units (`packages/contracts/src/content.ts:59–75`; `packages/contracts/src/channels.ts:31–65,123–131`). No schema changes are proposed here.

FM:44–81 records force-open, revision `67ffdb9`, contracts `0.12.18`, unchanged content SHA `a726f2b5d9576b9ae5094cd8a7d7c45cce28742e1a9de2e775962d233aab7621`, **logit-v3**, neutral capacity, integer prices, utility-v3, events/risks off. Its shard has 21 runs; merged evidence covers eight seeds, seven industrial seats, three arms, 52 weeks. This is not all-region or risk-on acceptance. Keep market-model revisions separate from the experiment.

**Do not sum cumulative weekly columns.** Money/order columns are cumulative; the weekly rejection is the current decision, `provisionedPacks` is the current extra-stock target, and `admittedSkus` can include surplus-only SKUs. Final rows contain rejection logs and SKU unions, not terminal stock quantities (FM:83–99; `packages/test-harness/src/experiments/beta-channels.ts:350–380`). A blank rejection during the trial does not prove profitable stock provisioning.

Reference arithmetic uses catalogue price at price index 10,000, cheapest procurement and usable returns. Let `P` = basket retail value, `C` = COGS, and `A = 5,000` base admin per order. Expected variable lifecycle contribution, including admin, is:

```
MP:          E = .98(.82P − C) − 17,100
D2C new:     E = .98(.98P − C) − 35,100
D2C repeat:  E = .98(.98P − C) − 23,100
```

The constants include packing, shipping, admin and `.02 × 5,000` return handling; new D2C adds 12,000 acquisition. Marketplace's 2,000 marketing content field is not charged. Returned usable stock restores COGS and percentage fees; dispatch/admin expenses remain. Settlement is not another profit (`packages/content/src/beta-channels.ts:18–20,57–64`; `packages/content/src/an-phu-beta.ts:258–260`; `packages/sim-core/src/channels/online.ts:247–285,332–345,362–418`). Values below use percentage arithmetic before integer rounding; actual order fees floor, the forecast ceilings them. Expected fractional VND are explanatory, not ledger postings. Tech can reduce actual admin; actual lot/replacement cost can exceed cheapest cost.

## 1. C05/C16/C17: game constraint or bot artefact?

### Saved seed/week evidence

These are actual fields from the saved traces, not reconstructed warehouse snapshots:

| Category / seed / MP week | Current rejection | Admitted SKUs / extra target | Cumulative finalized orders | Cumulative online fees / contribution | Closing cash |
|---|---|---|---:|---:|---:|
| C05 / 1 / 8 | no-stock-fit | empty / 0 packs | 0 | 1,200,000 / −1,200,000 | 448,092,142 |
| C16 / 1 / 8 | no-stock-fit | empty / 0 packs | 0 | 1,200,000 / −1,200,000 | 391,507,902 |
| C17 / 1 / 8 | no-stock-fit | empty / 0 packs | 0 | 1,200,000 / −1,200,000 | 226,549,500 |
| C05 / 2 / 11 | no-demand | empty / 0 packs | 0 | 1,200,000 / −1,200,000 | 490,068,860 |

Citations: F/weekly.csv:217,373,529,1312, respectively. For all three seed-1 MP runs, week 1 already has an actual marketplace unlock, zero provisioning/admitted SKUs, zero orders and a 200,000 fee (F/weekly.csv:210,366,522). The forced opening has **not** forced an online stock purchase. Final seed-1 results retain zero orders and 1.2M channel loss; C05/C17 company Δ is exactly −1.2M, whereas C16's changed company trajectory produces a larger loss (F/rows.csv:6–13).

The rejection ordering proves only that some eligible SKU had positive unit contribution and observed demand, but **none passed the stock-fit test**. For C05 seed 2/week 11, only C05-03 is eligible; no own online history/recent deliveries and zero observed GT shelf sales for it make `weeklyDemand = 0`. That is an owner-observation result, not zero population demand (`packages/test-harness/src/channel-player.ts:179–180,245–267,280–287,317–322`).

### Where the bot creates the restriction

1. **Wrong units in the GT floor.** `clusterSku.shelfSold`, inventory quantities and POs are packs. Nevertheless the channel reserve sets `demand = max(estimate, sku.pack.standardUnits)`, then `surplus = durable − committed − 2 × demand` (`channel-player.ts:245–252`). `servicePlayer` repeats the same floor before sizing GT replenishment (`packages/test-harness/src/service-player.ts:61–85`). A consumption quantum is not a number of physical sale packs.

   | SKU | Price / cheap COGS | Consumption units per sale pack / warehouse capacity units | Minimum two-week reserve induced by the floor |
   |---|---:|---:|---:|
   | C05-03, six nut-milk cartons | 55,200 / 32,256 | 54 / 4 | 108 packs = 648 cartons = 432 capacity units |
   | C16-02, laundry liquid 2kg | 80,000 / 50,000 | 40 / 4 | 80 packs = 160kg = 320 capacity units |
   | C17-01, dish liquid 1.9L | 55,460 / 33,840 | 38 / 4 | 76 packs = 144.4L = 304 capacity units |

   These are **static policy lower bounds when the estimate is below the floor**, not measured seed-1 inventory. Signed GT commitments are reserved in addition. For C20-02 the same mistake gives a 360-box floor because a box contains 180 tissues. The replenisher's cheap five-day, 14-day-cover target, before stock/inbound subtraction and MOQ rounding, is `ceil(demand × 26 / 7)`: at the above floors, **201 / 149 / 142 packs**, respectively. That replenishment is itself capacity-consuming even if real sell-through is only a few packs.

   Sources: `packages/content/src/beta-industries-01-10.ts:31–33,57–65`; `packages/content/src/beta-industries-11-20.ts:49–60,73–78,156–184`; `service-player.ts:72–91`.

   **Minimal dimensional fix:** use a one-sale-pack floor (`1n`) rather than `BigInt(sku.pack.standardUnits)` at **both** `channel-player.ts:250` and `service-player.ts:72`. Keep measured/censored-demand estimates, opening-stock fallback, GT commitments and capacity checks. This removes a unit conversion error, not the entire safety reserve. It will change GT controls too: rerun paired baselines rather than mixing old controls with repaired online arms.

2. **Whole-week-or-nothing allocation.** Positive forecast and nonzero owner demand first request an extra week (`channel-player.ts:265–269`). T404 calls `servicePlayer` with unlimited forecast cash but real warehouse capacity/MOQs; then `surplus + inbound + PO qty` must cover **all** requested packs (`:272–291`). A feasible smaller online lot is discarded, even if it could pay the weekly channel fee.

   **Minimal allocation fix:** at `:284–291`, derive nonnegative feasible packs as `min(requested, max(0, surplus + inbound + qty))`, retain/credit that amount and use the same amount in provisioning/payback. Do not merely flip `>=` to `>`, credit a full week, or delete GT reservations. A zero feasible amount must remain zero. Add a focused partial-fit fixture alongside the existing no-capacity fixture (`packages/test-harness/test/channel-player.test.ts:373–380,471–517,676`); partial feasibility still need not recover fixed fees.

3. **No-demand is an exploration limit, not proof of no customers.** Before own history, the forecast uses recent online delivery packs or observed GT sales, not reach, population demand or the replenisher's fallback (`channel-player.ts:245–256`). C05 online is **nut milk only**, while most milk demand is cow milk: residential group demand is 18 nut-milk versus 88 cow-milk standard units/household/week. These are different uses, not substitute channels for identical milk (`packages/content/src/an-phu-beta.ts:37–70,111–121`; `beta-industries-01-10.ts:31–33`; `beta-channels.ts:12–15,66–75`). Expanding eligibility to all milk would silently change the physical-pack design.

   Do not substitute hidden cohort demand into the bot. If the coordinator wants exploration beyond owner sell-through, authorize a separately labelled, cash/capacity-bounded trial-stock policy and record its actual orders. For now, repair the units and partial fit first; do not rename a speculative two-pack trial stock quantity “observed weekly demand.”

### Which constraints are real, and should a sensible player expand?

Starting warehouse capacity is **24,000 capacity units**, not 24,000 packs; initial inventory is a weighted equal-asset-value basket, **not a full warehouse** (`packages/content/src/an-phu-beta.ts:214–229,244–249`). Actual space planning deducts all warehouse lots and outstanding POs and then shares capacity/cash across SKU plans. MOQ and supplier timing are real: cheap/balanced/fast lead times are 5/3/2 days; relevant cheap MOQs are C05-03 **20**, C16-02 **32**, C17-01 **24** packs. The replenisher can select a faster, dearer supplier and round/ration quantities (`beta-industries-01-10.ts:33,57–65`; `beta-industries-11-20.ts:156–184`; `service-player.ts:14–18,74–91,94–133`). Inbound is counted without a dated within-week availability simulation in the admission check; do not treat this as exact daily service feasibility.

**The CSVs do not contain warehouse occupancy, lots, signed GT commitments, per-SKU censored demand, selected supplier/MOQ, or the proposed POs.** Thus the numerical seed/week evidence above cannot establish that capacity was full, which supplier prevented fit, or how many additional packs would fit. High cash does not disprove a capacity bottleneck. Conversely `no-stock-fit` is not an engine “capacity exceeded” error. The correct diagnosis is **a restrictive bot predicate, with a confirmed unit error, on top of real but unquantified operational limits**.

A sensible player first stops over-ordering slow stock, trims uncommitted cover and allocates scarce space to better marginal uses; they do not dump signed GT orders. If measured incremental contribution justifies it, they buy additional capacity. Existing offers are **6,000 units for 27.3M** or **12,000 for 54.6M**, 60% resale value; implemented as `BUY_ERP_ASSET`, not a free-space/rent command (`an-phu-beta.ts:246–249`; `packages/sim-core/src/validate.ts:393–405`). For a 6,000-unit purchase the 40% unrecovered purchase value is 10.92M before holding/opportunity costs; do not expense the full purchase as channel P&L or assume resale will occur. The channel bot currently issues no asset purchase. **It should not automatically buy space for a zero-order channel before the unit fix and occupancy/ROI evidence.**

## 2. C20 unit loss: what is off, and should it remain Hợp?

The GDD explicitly lists **“C20 giấy”** as Hợp (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:407–410`). The operative qualification is **“quy cách lớn (lốc, thùng, túi lớn) mới hợp kênh này”** and **“Cước cố định trên mỗi đơn khiến đơn nhỏ lỗ”** (`:400`). Its category description also warns that large paper packs consume vehicle/shelf volume (`:276`). Do not delete Hợp to pass an unopened-channel test.

### The arithmetic identifies a pack-value mismatch, not an accounting bug

| Basket | P / cheap C | MP E including base admin | New D2C E including base admin |
|---|---:|---:|---:|
| 1 × C20-02 tissue box | 23,600 / 14,400 | −12,247.04 | −26,546.56 |
| 2 × C20-02 tissue boxes | 47,200 / 28,800 | **−7,394.08** | **−17,993.12** |
| 2 × C20-01 six-roll lốc | 106,200 / 64,800 | **+4,738.32** | **+3,390.48** |

For two boxes, `gMP = .82 × 47,200 − 28,800 = 9,904`, so `.98 × 9,904 − 17,100 = −7,394.08`. New D2C has `g = .98 × 47,200 − 28,800 = 17,456`, so `.98 × 17,456 − 35,100 = −17,993.12`. Paper price/COGS sources: `packages/content/src/beta-industries-11-20.ts:73–78,216–229`.

Two boxes would need approximately **28,201 VND/box MP**, **32,968 VND/box new D2C**, at unchanged COGS/admin/other terms, just to cross expected zero. These are break-even bounds, **not recommended price edits**; raising shelf price also changes buyer choice/GT economics. Cutting MP shipping by at least 7,395 could make this two-box reference positive; curing its new-D2C deficit through shipping alone would require more than the entire 16,000 shipping charge. Blanket freight subsidies would strengthen C19 and do not solve stock/demand exposure.

The main wrong “number” is **180 being used as a proxy for physical/basket size**: automatic LARGE selects C20-02 because 180 tissues exceeds six toilet rolls (`packages/content/src/beta-channels.ts:69–75`). T406's test deliberately uses that designation and records C20 as an expected failure (`packages/test-harness/test/b10-order-economics.test.ts:38–60`). Four tissue boxes have MP E `+.98 × 4 × 4,952 − 17,100 = +2,311.84`; five have new-D2C E `.98 × 5 × 8,728 − 35,100 = +7,667.20`. Those are possible bulk economics, **not evidence that households will order four/five boxes**, and the bot cannot command a minimum basket.

A physical-pack override choosing C20-01 would correct the reference classification, as already done for other categories, but **would not fix runtime profit by itself**: all three paper SKUs are already online-eligible, and `forecastContribution` evaluates each eligible SKU, not only LARGE. Also fix the pack-demand floor described in §1; C20-02 currently protects at least 360 boxes.

### Why 312 unit-loss weeks do not contradict the profitable six-roll reference

F/summary.json:9734–9803 records 312 MP unit-loss weeks, 48 no-stock-fit weeks, zero MP orders; D2C has 37 orders, 328 unit-loss weeks and admitted union C20-02. Seed 1 MP has `unit-loss` at week 10 and no sales at all (F/rows.csv:20–22). `unit-loss` means **no eligible SKU's forecast at current cost/history/admin is positive**, not “all possible paper baskets lose.”

For C20-01's two-pack MP basket, the maximum unit COGS at base admin is about **34,817.51**: `(.82 × 106,200 − 17,100/.98)/2`. Cheap 32,400 passes, balanced 34,200 yields **+1,210.32**, fast 36,000 yields **−2,317.68**. New-D2C two-pack values are **+3,390.48 / −137.52 / −3,665.52** for the same suppliers. The forecast takes the highest usable stock-lot unit cost and floors history cost at replacement cost (`channel-player.ts:258–279`; `:37–54`). Cost pressure can therefore explain the sign without altering public tariffs; the saved rows cannot identify which lot caused each week.

**Recommendation:** keep C20 Hợp; distinguish physical bulk from consumption-unit counts, fix the bot's dimensional floor, and remeasure six-roll/actual paper baskets. Do not change paper shelf prices or global shipping in the first content probe. A new true multipack SKU would require consistent label, quantity, price, COGS, capacity, demand and tests—not a one-number `standardUnits` hack.

## 3. C18/C19 dominance and the smallest defensible content probe

### Demand sizing and shared choice

There is no independent online-demand pot. Beta generates use-group demand from frequency × physical consumption units × eligibility × regional fit × cohort count; choice apportions that daily demand to physical/online/no-buy alternatives (`packages/content/src/an-phu-beta.ts:20–86,111–121`; `packages/sim-core/src/market/models/choice.ts:27–47,204–229`). Relevant residential group totals, standard units per household/week:

| Category | Demand split before regional modifiers |
|---|---|
| C03 | instant coffee 7; black-brew coffee 6 |
| C05 | cow milk 88; nut milk 18 |
| C16 | detergent 18; softener 10 |
| C17 | dishwashing 6.175; floor cleaner 1.3; kitchen cleaner 1.3 |
| C18 | shampoo 7 (2 sachet units + .05 × 100 bottle units); body wash 8 |
| C19 | S diapers .9; L diapers 1.386; wipes 3, after respective residential eligibility |
| C20 | toilet paper 1.65; facial tissue 39.6; kitchen paper 11 |

Sources: `an-phu-beta.ts:20–70`; `beta-industries-01-10.ts:25–33`; `beta-industries-11-20.ts:49–78`. Do not compare raw totals across unlike uses as if all standard units had equal value. All listed SKU mix weights are one, but weights normalize **within brand/use**, not into equal thirds of category demand (`an-phu-beta.ts:68–70`; `beta-industries-01-10.ts:51–54`; `choice.ts:232–262`). S diapers cannot satisfy L demand; C18 bottle and sachet compete for the same shampoo need.

Physical points are buyer-cluster-local; online companies can serve across clusters/regions. Buyer-region reach is industrial/residential/central/new-urban/suburban **600/1,200/900/1,600/400 bps**; it weights online attraction, not a fixed 6% sales allowance for an industrial seller (`beta-channels.ts:3–9,79–85`; `choice.ts:204–229,307–343`; `packages/sim-core/src/round.ts:1256–1289`). A generated online order is one SKU with potentially multiple packs. Need, category budget, wallet, transaction cap, stock and dispatch constrain quantity (`choice.ts:267–291`; `round.ts:1285–1289`).

The present attraction uses the same product price-sensitivity selection as physical offers; there is no explicit online delivery-wait term in point attraction or fixed common marketplace traffic pool split across sellers (`choice.ts:253–262,324–343`). The GDD describes higher marketplace price sensitivity and a delivery-wait penalty (`GDD:391,399`); those are **engine/model fidelity questions**, not reasons to insert category exceptions into sim-core. Do not bundle their repair into this content test.

### Why these packs can carry the costs

C18-02 is a 140,000 bottle, 100 shampoo units, cheap COGS 80,640; C19-02 is a 388,800, 88-diaper pack, cheap COGS 178,200. Their single-pack absolute margins pay freight where tissue boxes cannot. C18's bottle is also only **1,400/shampoo unit versus 2,000/sachet unit**, attractive within their common use group at C18's sensitivity (`beta-industries-11-20.ts:61–72,186–214`; `an-phu-beta.ts:108–109`; `choice.ts:248–262`).

This is **not** proof that marketplace has better same-pack margin than GT. C19 MP retains `.82 × 388,800 = 318,816`, less than the **324,000 wholesale** GT receipt, before freight. GT cheap-cost gross spread is **145,800**, versus MP expected contribution **120,703.68 including base admin**. C18 GT spread is **31,360**, versus MP **16,376.80**. Online's geographic access, realized volume, baskets and changed GT stock/cash trajectory matter; D2C's 2% fee helps at sufficiently large baskets.

Observed aggregate MP profit is substantial: C18 `6,371,027,000 − 3,113,882,304 − 1,592,658,860 = 1,664,485,836`; C19 `14,096,041,200 − 6,541,087,950 − 3,183,780,416 = 4,371,172,834`, **before shared admin/overhead** (F/summary.json:9560–9568,9648–9656). These are not the paired company deltas. Seed-1 C19 GT loses **180,310,244**, while MP earns **254,731,862**, Δ **435,042,106** (F/rows.csv:18–19). A weak GT control trajectory is part of the 8/8 comparison.

### Before/after evidence and the identification limit

| Category / mode | MP orders; wins; median company Δ | D2C orders; wins; median company Δ | Any-online wins |
|---|---|---|---:|
| C18 normal | 12,946; 8/8; +150.19M | 12,973; 5/8; +187.62M | 8/8 |
| C18 forced | 31,057; 7/8; +235.32M | 32,589; 7/8; +193.15M | 7/8 |
| C19 normal | 47,017; 8/8; +475.34M | 10,269; 8/8; +251.85M | 8/8 |
| C19 forced | 46,959; 8/8; +478.81M | 44,016; 8/8; +520.89M | 8/8 |

Citations: N/summary.json:9418–9583; F/summary.json:9546–9719. Normal-vs-forced effects alone are not content effects. In particular, force-open admits surplus-only sachets/wipes the ordinary forecast would filter out.

The forced value-small loss rates are **8,351/15,133** C18 MP and **9,566/17,141** C19 MP; their D2C counterparts are **10,524/14,523** and **8,961/16,162** (F/summary.json:9572–9573,9607–9608,9660–9661,9695–9696). These are lifecycle losses excluding shared admin/fixed/setup, not merely returned orders. Normal C18 reports **zero value-small orders**, so forced evidence must not be substituted for normal-policy small-order coverage.

**No changed-content trajectory exists in either artifact set.** Profit/order arithmetic cannot establish an endogenous price/volume/GT response on a specified seed. Even a frozen-tape fee calculation `Δ' = Δ − extra charge × orders` changes neither opening/closing nor procurement and is not a valid rerun. For example, C18 MP seed 2 wins by only **11,642,764** with 3,800 orders, about **3,064/order** of frozen-tape headroom, while C19 MP seed 1 has about **80,015/order** (F/rows.csv:36–37,18–19). A uniform freight hike large enough to challenge C19 would crush fragile C18/weak-category economics. There is no justified claim that a single common cost increase balances both.

### Recommended two-number set: `R34-reach-half-RU` — diagnostic, not acceptance

Change only these existing content literals:

1. `packages/content/src/beta-channels.ts:5`: residential planned reach **1,200 → 600**.
2. `packages/content/src/beta-channels.ts:7`: new-urban planned reach **1,600 → 800**.

These are the two highest-reach buyer pools; changing only industrial 600 would not constrain all demand an industrial seller can reach. No new fields, tariff, category-specific engine branch or “for later” configuration is needed. This is the smallest recommended **bounded two-literal probe**, not proof that one edit cannot work or that these values are a calibrated optimum.

**Per-order before → after, exactly unchanged under the same basket/cost/admin assumptions:**

| Basket | MP E | D2C new E | D2C repeat E |
|---|---:|---:|---:|
| 1 × C18-02 | 16,376.80 → 16,376.80 | 20,328.80 → 20,328.80 | 32,328.80 → 32,328.80 |
| 2 × C18-02 | 49,853.60 → 49,853.60 | 75,757.60 → 75,757.60 | 87,757.60 → 87,757.60 |
| 1 × C19-02 | 120,703.68 → 120,703.68 | 163,667.52 → 163,667.52 | 175,667.52 → 175,667.52 |
| 2 × C19-02 | 258,507.36 → 258,507.36 | 362,435.04 → 362,435.04 | 374,435.04 → 374,435.04 |

Example: C19 MP one remains `.98 × (.82 × 388,800 − 178,200) − 17,100 = 120,703.68`. Low-value C18 sachet MP remains **−15,641.76**, C19 wipe MP **−5,616.36** with base admin; larger baskets still pay. This avoids pretending freight has become cheap or suppressing the intended low-value loss.

For fixed competing attraction `T`, halving one online attraction `O` changes its first-stage share from `O/(T+O)` to `O/(2T+O)`, **not automatically half its orders**. Other online points also change in the affected buyer regions, while buyer need/budget/stock and next-week policies respond. Demand can shift to GT, other channels or no-buy. The probe tests **volume/access advantage and fixed-cost recovery**, not per-order margin. It can harm weak categories and might not weaken C19 enough.

**Required result, not a prediction:** in each C18/C19 category, retain positive median paired Δ and **5–6 strict wins/8** for the intended beneficial kind, with at least two strict losses rather than manufactured unopened ties. Report both kinds and require the any-online envelope to lose on at least two seeds as well. The GDD itself only prohibits winning every seed (`GDD:1155`); the two-loss requirement is this task's stronger sampled target. If the probe does not hit it, report failure. There is presently **no verified ≤2-number set satisfying that target**, and claiming otherwise would fabricate evidence.

### What this could break

- **Content pins/provenance:** regional rates and documented rationale are pinned in `packages/content/test/beta-channels.test.ts:239–246,337–356`. Update those expectations plus `docs/content-beta/decisions.md` / `docs/seed-rationale.md` under content ownership. Per-order cost pins at `:129–181` must remain unchanged.
- **Actual consumers:** `createBetaChannels` → production content (`beta-channels.ts:24,79–89`; `an-phu-beta.ts:312–314`) → online choice for every eligible seller/category, not just these two seats. Player admission does not directly read hidden reach; realized history changes later decisions. NPC ROI uses public channel costs and own observations (`packages/sim-core/src/npc/channel-risk-policy.ts:104–133,158–200`).
- **Tests/fixtures:** reach-only edits should leave `packages/test-harness/test/b10-order-economics.test.ts:11–63` arithmetic unchanged, including the intentional C20 finding. Synthetic reach fixtures in `packages/sim-core/test/market/online-choice.test.ts:12–17,51–85,117–149` are not production literal pins; do not rewrite them mechanically. Channel-player/experiment fixtures still need the bot's separate regression coverage.
- **Goldens/identity:** content SHA/fingerprint changes (`packages/test-harness/src/experiments/beta-channels.ts:643–650`). Inspect production `an-phu-beta` **techGoldens** at `packages/test-harness/test/conformance.test.ts:450–466`. The earlier `betaGoldens` block uses M1 passed through `betaContent`, not production Beta (`:362–377`); do not blindly replace those or unrelated M1 hashes. Regenerate only affected trajectories, on Actions.
- **B-1/B-2 and score pars:** reduced online traffic can favor GT/service profiles, change CRM/DMS/WMS/TMS utility, working capital and NPC competition. Recheck B-1's **≤40% four-player profile win share**, B-2's **55–70% tech paired wins and tier-1 median payback ≤6 weeks** (`GDD:1146–1147`), and seat-par calibration (`packages/content/src/beta-seat-par.ts:1–2`). A B-10 6/8 is not a B-1 win-share statistic. Later risk-on/all-region checks remain necessary.

## 4. C03 D2C, the −32M cluster, and 52-week recovery

The GDD's entry/fixed values are explicit: **20M setup, one-week build, 2M/week fixed** (`GDD:390`). It concludes **“Người chơi nhỏ nên ở lại sàn”** and reserves D2C for repeat-purchase industries with established order volume (`:405`). Hợp does not promise both online kinds beat GT in every seat.

### What the saved losses actually mean

C05/C16/C17/C20 seed-1 D2C each has 20M setup and 12M channel fixed fees, zero orders and **−32M online contribution** (F/rows.csv:5,8,11,20). Opening after tech availability, selling for six trial weeks and closing explains the amount exactly. Do not subtract setup again from `d2cFeesVnd`: the per-kind ledger metric **already includes setup** (`packages/test-harness/src/experiments/beta-channels.ts:185–201,314–319`). Company Δ can differ from channel contribution through GT/admin/cash effects; C16's occasional paired wins with zero MP orders do not establish a profitable online operation.

C03 seed 1 provides an actual partial recovery calculation: **36 finalized D2C orders**, revenue **17,860,000**, COGS **11,114,400**, total D2C fees **33,125,200** give `17,860,000 − 11,114,400 − 33,125,200 = −26,379,600`. Removing only setup plus six fixed weeks gives positive variable contribution **5,620,400 before shared admin**. It simply lacks enough orders. The trace closes at week 10 after six selling weeks (F/weekly.csv:4–12; F/rows.csv:2). C03 aggregate has 221 orders across eight seeds, **0/8 wins**, median company Δ **−24,723,142** (F/summary.json:9243–9275). Cheap positive basket arithmetic is not realized annual recovery.

### Recoverable in principle versus shown in this seat

For a transparent **50 selling-week reference**, setup plus fixed is **120M**, or 2.4M/week including amortized setup. An earliest possible week-2 D2C activation would allow 51 fixed weeks and cost **122M**; later activation leaves fewer weeks, not free recovery. With two packs of the representative SKU, cheapest cost, base admin and every customer new:

| Category / basket | E per order | Orders/week needed for the 50-week reference burden |
|---|---:|---:|
| C03 / 2 × ground coffee 200g | 24,288 | 99 |
| C05 / 2 × six-carton nut milk | 7,706.40 | 312 |
| C16 / 2 × laundry liquid 2kg | 20,564 | 117 |
| C17 / 2 × dish liquid 1.9L | 5,101.17 | 471 |
| C18 / 2 × shampoo bottle 600ml | 75,757.60 | 32 |
| C19 / 2 × 88-diaper pack | 362,435.04 | 7 |
| C20 / 2 × six-roll lốc | 3,390.48 | 708 |

Each threshold is `ceil(2,400,000/E)`, **not an assumed household basket or projected sales volume**, and excludes additional shared fixed costs and GT opportunity cost. Repeat-customer contribution is 12,000/order higher, reducing the thresholds; more expensive suppliers raise them. C05's nut-only eligible demand and bulky paper's capacity make their optimistic thresholds especially demanding.

**Answer:** no category outside C18/C19 demonstrates D2C setup/fixed recovery at observed exposure in these runs. Positive bulk margins show it is not mathematically impossible in C03/C05/C16/C17 or suitable paper baskets at sufficient volume/repeat mix. Stock-policy blocking means the experiment also cannot prove recovery impossible anywhere else. The GDD supports conditional scale-based recoverability, not universal D2C profit within 52 weeks. Keep setup/fixed values unchanged; first allow a genuinely stocked marketplace trial in weak Hợp categories and evaluate D2C only against supported throughput, including a marketplace alternative, not just GT.

## 5. Ranked changes and recommended tasks

| Priority | Task / owner | Scope and acceptance |
|---|---|---|
| 1 | **Bot: correct pack units and expose stock-fit operands** / harness | Fix the two pack floors (§1), preserve measured demand and real capacity/GT/cash protection. Add per-SKU owner-fact diagnostics for durable stock, commitments, reserve demand, inbound, target, proposed PO/MOQ, free capacity and supplier/replacement cost. This distinguishes no headroom from the whole-week gate without running new local experiments. |
| 2 | **Bot: credit partial feasible online stock** / harness | At `channel-player.ts:284–291`, retain a positive feasible allocation and compute contribution/payback from it. Regressions: reserve intact, partial PO/stock, MOQ blocked, zero capacity, higher replacement cost, zero observed demand, trial closure. No hidden reach/population inputs, forced ongoing openings, or automatic warehouse purchase. A bounded no-demand exploration policy needs separate approval if still necessary. |
| 3 | **Content candidate `R34-reach-half-RU`** / content + coordinator | Exactly two economic literals: residential reach 1,200→600; new-urban 1,600→800. Update only their pins/provenance. No costs, fees, setup, SKU economics, demand frequencies, eligibility or market-model edits. Run normal and forced B-10 independently of bot changes; target positive median Δ and 5–6/8 wins with ≥2 actual losses in C18/C19, including the envelope. This is an unverified candidate, not a shipping recommendation. |
| 4 | **C20 physical bulk/reference clarification** / content + harness | Agree that a six-roll lốc is a physical bulk reference rather than ranking unrelated consumption units. Keep the current tissue-box negative fixture visible, add the positive lốc and dearer-supplier cases, and do not claim a designation-only change fixes runtime admission. Keep C20 Hợp. True new multipacks need a complete content proposal. |
| 5 | **Choice/GDD fidelity and capacity ROI** / coordinator + market owner | Separately decide higher MP sensitivity, wait penalty and traffic-pool intent; do not add category hacks. Consider warehouse investment only after owner-fact traces show sustained capacity-bound incremental profit. No engine change is part of the reach probe. |

### One content set, two Actions modes, without confounding bot work

Use `R34-reach-half-RU` on the **unchanged T408 bot/model first**. Run an unchanged-content normal/force control at the same source revision when needed to eliminate the differing saved source revisions. Then compare the separate bot patch with its own same-content controls. Do not attribute a combined bot+content rerun's differences to the two reach literals.

Coordinator-only Actions commands, from `packages/test-harness`, one seed per shard `i=0…7`, `from=i+1`:

```sh
node src/experiment-cli.ts beta-channels --b10 --seed-from {from} --seeds 1 --output-dir results/r34-reach-normal/s{i}
node src/experiment-cli.ts beta-channels --b10 --force-open --seed-from {from} --seeds 1 --output-dir results/r34-reach-forced/s{i}
```

These are **instructions for CI, not commands run on this PC**. Retain all seven Hợp seats and three arms; compare matched seed/seat company Δ, per-kind setup/fixed/net contribution, actual unlocks, orders, value-small losses, rejection logs and any-online envelope. Require exposure/profitable supported baskets for weak Hợp categories before calling B-10 fixed; 0-order ties or a repaired label do not pass. Record failed targets plainly. Follow a promising candidate with B-1/B-2 and all-region/risk checks; review affected production goldens on Actions, never full local suites.

### Verification and limits

- **Files changed:** only `docs/reviews/r34-b10-forced.md`. `git diff --no-index --check /dev/null docs/reviews/r34-b10-forced.md` produced no whitespace diagnostics; `git status --short` showed this report plus the pre-existing untracked `.jsonl`. No code/content/contracts/dependencies/PROGRESS changes, merges, commits or pushes.
- **Tests/typechecks/experiments:** **NOT RUN**, as requested. No Node/npm commands were executed. Small Python artifact-inspection attempts returned approval-required messages without an execution result; artifact findings instead come from dedicated Read/Grep calls. No Python calculation or changed-content simulation is claimed.
- **Evidence limit:** the saved CSVs support the specific seed/week rows and rejection ordering, not numeric warehouse occupancy or a causal split of every no-stock-fit week. A stocked weak-category trial and the requested ≥2/8 counterfactual losses are unresolved until new owner-fact evidence/Actions results exist.
- **Requests:** harness owner for dimensional/partial-fit repairs and operand telemetry; content owner for the two-literal probe and physical-bulk clarification; coordinator for isolated paired Actions runs and any market-model decision. No unverified candidate should be merged as an accepted B-10 balance fix.
