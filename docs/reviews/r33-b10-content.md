# R33 — B-10 content economics after T404

## Verdict

- **Do not ship a content-only “B-10 fix.”** No set of three content numbers is demonstrated to meet all three conditions. More strongly, making **every one-sale-pack order lose** is incompatible with the current player's cold-start admission rule: it needs a positive one-pack forecast before it can acquire basket history.
- T404 is meaningful progress: C18/C19 sell online, but C03/C05/C16/C17/C20 never open. Those are **unexposed ties**, not profitable online businesses. All five have 416/416 marketplace weeks rejected as `forecast`; D2C has 399 forecast and 17 no-tech weeks each.
- The question's “other five negative even on a basket” premise is false. At catalogue prices and cheap procurement, two packs of a suitable SKU have positive expected contribution in **all seven categories, both kinds**, even after a reference 5,000 VND/order admin charge. Demand for such baskets remains unproved for unopened channels.
- The never-open result is a **content × forecast interaction**, not missing reach or an engine prohibition. One-pack/no-return-recovery/new-customer assumptions plus admin reject the five; actual baskets and recovered returns can pay. Reach/conversion are not used by this forecast at all.
- C18 bottles and C19 diapers have enough absolute procurement spread to pay today's flat freight on one sale pack. A 388,800 VND/88-diaper pack is counted as “small” by the harness; the GDD instead motivates losses on economically small orders and suitability of large physical packs.
- Saved T404 results still fail the requested gate: only 2/7 categories exposed profitably, roughly 2% of measured one-pack orders lose, and C19 marketplace wins 8/8. **C18 also wins 8/8 under the ex-post best-of-two-online-arms envelope**, although each individual arm wins 7/8.
- Ranked probes below change at most three distinct content numbers, with before/after arithmetic. None is an acceptance configuration. **First numerical probe, if the coordinator requires one: marketplace seller shipping 10,000 → 2,000 VND, alone**, to isolate weak-category opening sensitivity—not to claim balance. It strengthens C19 and is not a production recommendation.
- First actual action: resolve “small” and authorize evidence-backed cold-start basket coverage with the harness owner. Keep content unchanged meanwhile; validate any later candidate in paired GitHub Actions runs, including B-1 and other regions. No local simulations/tests, code/content changes, or merges were performed.

## Evidence, scope and arithmetic conventions

Read `AGENTS.md`, relevant channel contracts, R30, GDD B-10/§4.12, content, online lifecycle, T401/T404 policy, and saved T404 evidence. This report is the only written file.

Artifact root **A** = `I:/AnhTu/Side_Project/_tc_gha_out/b10s-09ba662/`.

- `A/b10s-09ba662-0/b10s/s0/manifest.json:44–80,100–101`: revision `09ba662`, contracts `0.12.17`, content SHA-256 `a726f2b5d9576b9ae5094cd8a7d7c45cce28742e1a9de2e775962d233aab7621`, fingerprint `3c42980627429ac6ad0191371642c8476b5ac3c00f05854f717bb982fe2170fb`; logit-v3, neutral capacity, integer pricing, utility-v3, events/risks off. Each shard covers one of eight seeds and 21 runs; the requested design is 168 runs, 52 weeks each.
- `A/merged/summary.json:8407–8998` is the B-10 aggregate, not a newly run experiment. `A/merged/rows.csv:14–19` gives seed-1 C18/C19 examples; `A/merged/weekly.csv:2–4` illustrates current-week rejection telemetry. Weekly money/order fields are cumulative: **do not sum cumulative weeks**.
- The saved run predates merged T405's logit-v3r. Current per-order accounting and policy can be inspected, but counterfactual win rates on the current market model are not established by logit-v3 evidence.
- R30's older C18-loss diagnosis is not the T404 result (`docs/reviews/r30-b10-hop.md:121–180`). Its warnings about common-tech GT, overhead and paired company profit still apply.

All amounts below are VND. Reference pricing is **catalogue price, price index 10,000**, and COGS is the cheapest supplier, not a claim that every saved order used that supplier. Actual lot/replacement costs and index changes require recalculation. Expected margins can be fractional; engine postings remain integer. Tables use percentage arithmetic before integer fee rounding; actual engine fee flooring changes expected order contribution by less than 1 VND, while the forecast uses a ceiling. Displayed decimals are rounded, not executable ledger values.

**Definitions:** `P` = gross basket price; `C` = basket procurement COGS; `r = .02`; `H = 5,000` return handling; `A` = applicable admin/order; `m = 12,000` for a new D2C customer, otherwise zero. Marketplace's content marketing value 2,000 is **not charged** by the engine. Fulfilment terms: `packages/content/src/beta-channels.ts:18–21,57–64`; inactive marketplace acquisition field also documented at `docs/content-beta/decisions.md:232–233`.

## 1. Per-order economics for all seven categories and both kinds

### The correct lifecycle formula

For marketplace or prepaid D2C, with returned stock still usable:

```
g = P - percentage fee - C
Expected lifecycle contribution E = .98g - packing - seller shipping - m - .02 × 5,000
Marketplace: E = .98(.82P - C) - 12,100
D2C new:     E = .98(.98P - C) - 30,100
D2C repeat:  E = .98(.98P - C) - 18,100
Fully loaded marginal reference = E - A
```

Equivalently, expected returns subtract `.02g + 100` from the successful-delivery margin. Do **not** subtract a full lost sale and retain full COGS on returned stock: the engine reverses revenue, COGS and percentage fees, restores original lots, and retains outbound packing/shipping/marketing plus return handling (`packages/sim-core/src/channels/online.ts:246–285,332–346,379–419`). Expiry, subsequent loss and resale delay can reduce the economic value of that recovery; it is not free cash. These SKUs have 180–730 day catalogue lives; the reference calculation assumes a complete, usable return.

Marketing is keyed by company/channel/cohort, not charged on every repeat (`online.ts:187–220,247–249,294–309`). The saved player uses prepaid D2C; COD's 5% refusal risk would need an additional branch, not another 5% deduction from prepaid results. Delivery is two days, settlement seven days marketplace/two days prepaid; settlement converts receivable to cash and **does not create a second profit** (`online.ts:42–47,315–375`).

Weekly fixed fees (200,000 marketplace; 2,000,000 D2C) and D2C setup (20,000,000) are **not per-order variable contribution**. Subtract them once at business level. Admin is separately booked outside reported online contribution; base admin is `10 minutes × 500 = 5,000/order`, with applicable tech reductions (`packages/content/src/an-phu-beta.ts:258–260`; `packages/test-harness/src/channel-player.ts:207–226`; `packages/test-harness/src/experiments/beta-channels.ts:630–636`).

### Catalogue/COGS input and reproducible arithmetic

This covers every eligible SKU in these seats. `gM = .82p − c`; `gD = .98p − c`, per sale pack, before fixed-per-order costs and returns. Thus any basket is reproducible by summing its `g` values and using the formulas above.

| SKU / physical sale pack | p | cheap c | gM | gD |
|---|---:|---:|---:|---:|
| C03-01 / coffee sachet 16g | 3,500 | 1,344 | 1,526 | 2,086 |
| C03-02 / ground coffee 200g | 75,000 | 43,200 | 18,300 | 30,300 |
| C03-03 / coffee filter 10g | 10,000 | 5,760 | 2,440 | 4,040 |
| C05-03 / six milk cartons | 55,200 | 32,256 | 13,008 | 21,840 |
| C16-01 / detergent 800g | 31,000 | 19,000 | 6,420 | 11,380 |
| C16-02 / laundry liquid 2kg | 80,000 | 50,000 | 15,600 | 28,400 |
| C16-03 / softener 1L | 48,000 | 29,000 | 10,360 | 18,040 |
| C17-01 / dish liquid 1.9L | 55,460 | 33,840 | 11,637.20 | 20,510.80 |
| C17-02 / floor cleaner 1L | 35,400 | 21,600 | 7,428 | 13,092 |
| C17-03 / kitchen cleaner 500ml | 47,200 | 28,800 | 9,904 | 17,456 |
| C18-01 / shampoo sachet 6ml | 2,000 | 152 | 1,488 | 1,808 |
| C18-02 / shampoo bottle 600ml | 140,000 | 80,640 | 34,160 | 56,560 |
| C18-03 / body wash 800g | 105,000 | 60,480 | 25,620 | 42,420 |
| C19-01 / 60 diapers | 172,800 | 79,200 | 62,496 | 90,144 |
| C19-02 / 88 diapers | 388,800 | 178,200 | 140,616 | 202,824 |
| C19-03 / 80 wipes | 32,400 | 14,850 | 11,718 | 16,902 |
| C20-01 / six toilet rolls | 53,100 | 32,400 | 11,142 | 19,638 |
| C20-02 / tissue box | 23,600 | 14,400 | 4,952 | 8,728 |
| C20-03 / kitchen roll | 18,880 | 11,520 | 3,961.60 | 6,982.40 |

Sources: `packages/content/src/beta-industries-01-10.ts:25–33,57–65` (economy COGS = balanced × .96); `packages/content/src/beta-industries-11-20.ts:49–78,156–230`. Beta joins these catalogues/suppliers and generates channels (`packages/content/src/an-phu-beta.ts:68–76,211–212,312–314`). C05-01/02 are excluded online: physical-largest mapping selects C05-03. All three SKUs in each other listed category are permitted, **not just the one marked LARGE** (`packages/content/src/beta-channels.ts:11–16,66–76`; `packages/test-harness/src/channel-player.ts:176–177`).

### One pack and reference basket

There is **no measured typical basket for an unopened channel**. The CSV retains category/kind aggregates, not the order-level SKU/quantity distribution needed for a median basket. Use **two identical sale packs of the representative SKU below** as a transparent reference basket, not an observed average or a demand assumption. It also exposes why an all-one-pack forecast cannot test bulk economics. Subtract `A` once per order, not once per pack.

| Category / reference SKU | MP one | MP two | D2C new one | D2C new two | D2C repeat one | D2C repeat two |
|---|---:|---:|---:|---:|---:|---:|
| C03 / -02 | 5,834 | 23,768 | −406 | 29,288 | 11,594 | 41,288 |
| C05 / -03 | 647.84 | 13,395.68 | −8,696.80 | 12,706.40 | 3,303.20 | 24,706.40 |
| C16 / -02 | 3,188 | 18,476 | −2,268 | 25,564 | 9,732 | 37,564 |
| C17 / -01 | −695.54 | 10,708.91 | −9,999.42 | 10,101.17 | 2,000.58 | 22,101.17 |
| C18 / -02 | 21,376.80 | 54,853.60 | 25,328.80 | 80,757.60 | 37,328.80 | 92,757.60 |
| C19 / -02 | 125,703.68 | 263,507.36 | 168,667.52 | 367,435.04 | 180,667.52 | 379,435.04 |
| C20 / -01 | −1,180.84 | 9,738.32 | −10,854.76 | 8,390.48 | 1,145.24 | 20,390.48 |

Examples with every deduction exposed:

- C03 marketplace one: `75,000 − 43,200 − 13,500 − 10,000 − 2,000 − (.02 × 18,300 + 100) = 5,834`; two: `150,000 − 86,400 − 27,000 − 10,000 − 2,000 − (732 + 100) = 23,768`.
- C05 D2C new two: `110,400 − 64,512 − 2,208 − 16,000 − 2,000 − 12,000 − (.02 × 43,680 + 100) = 12,706.40`.
- C16 marketplace two: `.98 × (160,000 − 28,800 − 100,000) − 12,100 = 18,476`.
- C17 D2C new two: `.98 × (110,920 − 2,218.40 − 67,680) − 30,100 = 10,101.168` before integer fee rounding.
- C18 marketplace one: `140,000 − 80,640 − 25,200 − 10,000 − 2,000 − (683.20 + 100) = 21,376.80`.
- C19 D2C new one: `388,800 − 178,200 − 7,776 − 16,000 − 2,000 − 12,000 − (4,056.48 + 100) = 168,667.52`.
- C20 marketplace two: `.98 × (106,200 − 19,116 − 64,800) − 12,100 = 9,738.32`.

**Answer to the contrast:** C18/C19's admitted SKUs are high-value bottles/diaper packs, with large absolute `g`. The saved admitted unions exclude C18 sachets and C19 wipes (`A/merged/summary.json:8729,8757,8803,8831`). C18 sachet one is **−10,641.76 MP / −28,328.16 D2C new**; C19 wipes one **−616.36 / −13,536.04**. Those losses were selected out by admission, not removed from content. The other five are **not all negative before admin even on one pack**, much less on two; their conservative forecast is a different quantity.

## 2. Never-open: content or forecast?

### Exact cold-start structure

`packages/test-harness/src/channel-player.ts:35–51` defaults to one pack, one order, one new D2C customer, 2% returns and **no COGS recovery**. For a single SKU at cheap replacement cost, ignoring sub-VND rounding:

```
F0 = .98(P - percentage fee) - C - packing - shipping - m - A - 100
   = E(one) - .02C - A
```

It admits only positive SKU forecasts; prior GT sell-through supplies weekly pack demand, and procurement must fit GT cover/capacity and pay at its replacement cost (`channel-player.ts:230–278`). The channel must then recover fixed fees and setup over remaining weeks, and fit cash/tech gates (`:280–297`). T404 adds prospective stock provisioning; it does **not** supply prior basket/customer history.

| Reference SKU | MP F0, A=5,000 | D2C new F0, A=5,000 | Positive two-pack E−5,000: MP / D2C new |
|---|---:|---:|---:|
| C03-02 | −30 | −6,270 | 18,768 / 24,288 |
| C05-03 | −4,997.28 | −14,341.92 | 8,395.68 / 7,706.40 |
| C16-02 | −2,812 | −8,268 | 13,476 / 20,564 |
| C17-01 | −6,372.34 | −15,676.22 | 5,708.91 / 5,101.17 |
| C18-02 | 14,764 | 18,716 | 49,853.60 / 75,757.60 |
| C19-02 | 117,139.68 | 160,103.52 | 258,507.36 / 362,435.04 |
| C20-01 | −6,828.84 | −16,502.76 | 4,738.32 / 3,390.48 |

For example, C03 marketplace is `5,834 − 864 − 5,000 = −30`; that razor-thin cold-start rejection is **not** proof of inherently bad coffee-basket economics. Its no-history MP value before admin is 4,970. Different tech reductions can change its sign; actual lot/replacement costs and sufficient weekly volume still matter. Do not reconstruct every saved weekly decision from the cheap-cost table. The trace records the combined rejection, not every guard operand. All other eligible SKUs in the five categories have lower cold-start reference margins, using the full input table in §1.

### What is right, conservative, or uncalibrated

- **Right under its stated assumptions:** no-tech D2C weeks aside, the five fail conservatively at the shown terms. Higher cost suppliers worsen that. T404 cannot provision SKUs filtered out before `extraStock` exists. Marketplace has no engine category/tech prohibition here (`packages/contracts/src/channels.ts:40–65`; `packages/sim-core/src/channels/online.ts:84–100`).
- **Pessimistic cold start:** treating every order as one pack ignores freight amortization; withholding return COGS recovery subtracts `.02C` too much relative to the complete usable-return lifecycle; treating all first D2C orders as new is appropriate for acquisition, but not a steady-state repeat model. Own finalized history later changes packs/order, COGS recovery and new-customer share (`channel-player.ts:18–51`). An unopened kind cannot generate that history itself. No arbitrary assumed profitable basket should replace missing evidence.
- **Demand is not forecast from reach/conversion:** weekly packs before own history are recent online deliveries or observed GT shelf sell-through; initial observations can be zero (`channel-player.ts:240–252`). The forecast does not multiply by the 600 bps industrial reach or estimate incremental online conversion, rival share, household pantry effects or GT displacement. It can underpredict cross-region demand, or overpredict online volume by treating GT pack flow as attainable online pack flow. The bias is **not uniformly downward**.
- **Reach is a choice weight, not a six-percent sales quota:** content is industrial/residential/central/new-urban/suburban = 600/1,200/900/1,600/400 bps, immediate-use zero (`beta-channels.ts:3–9,79–85`). Online offers are available across cohort clusters while physical offers are cluster-local; reach scales online place attraction (`packages/sim-core/src/market/models/choice.ts:198–229,324–338`). Altering industrial reach changes industrial **buyers**, not just these industrial sellers. There is no separate calibrated conversion number in this opening helper.
- **Marketing cannot cure five marketplace non-openings:** the marketplace marketing field is inactive. D2C actually pays 12,000 only on first cohort acquisition. Reducing setup does not change negative marginal forecasts, and more reach cannot change a SKU rejected before opening.
- **B-10 is total-company economics:** fixed/setup coverage in a forecast is not measured incremental demand or profit. Shared admin, GT stock/cash feedback and possible cannibalization remain material. Zero online orders cannot establish either profitable exposure or absence of small-order losses (`packages/test-harness/src/experiments/beta-channels.ts:630–636`).

## 3. GDD intent and numeric targets

Short quotations, each at most 15 words:

- B-10: **“Online có lãi ở nhóm ngành \"Hợp\"”** (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:1155`).
- B-10: **“lỗ ở đơn nhỏ”** (same line).
- B-10: **“không ngành nào mà online thắng GT ở mọi seed”** (same line).
- §4.12: **“Cước cố định trên mỗi đơn khiến đơn nhỏ lỗ”** (`:400`).
- §4.12: **“quy cách lớn (lốc, thùng, túi lớn) mới hợp kênh này”** (`:400`).
- §4.12: **“web riêng dành cho ngành mua lặp”** (`:405`).

The Hợp list is C03, C05 by case, C16, C17, C18, C19, C20 (`:407–411`). It does **not** say that one 88-diaper pack must lose or that every SKU in a Hợp category must profit. The harness currently defines small as `sum(line.qty) === 1`, independent of monetary value or `standardUnits` (`packages/test-harness/src/experiments/beta-channels.ts:134–154`). The GDD's milk “case” is currently represented by a six-carton pack, not a newly invented case SKU. The GDD's 120,000 VND basket example is illustrative, not a category's measured typical order (`:405`).

### Proposed measurable targets, not invented GDD thresholds

For **each category separately**, require actual online exposure, positive variable margin on a supported bulk basket, positive total online contribution after fixed/setup, and positive median paired company Δ versus common-tech GT. At least one kind should work; requiring both kinds in every small business would conflict with the GDD's D2C scale warning. Still report and evaluate both arms. Use a sampled target of **1–7 strict wins/8** for a beneficial kind, rather than forcing every seed to win; the positive-median requirement is additional. For conservative non-dominance, require **any-online envelope ≤7/8 as well as each arm ≤7/8**. These sampled bounds are not universal guarantees or a statistical acceptance sample size.

| Category | Supported large/bulk basket to measure | Baseline two-pack E−5,000 target anchor, MP / new D2C |
|---|---|---:|
| C03 | 2 × 200g coffee | 18,768 / 24,288 > 0 |
| C05 | 2 × six-carton milk packs; explicitly validate “case” coverage | 8,395.68 / 7,706.40 > 0 |
| C16 | 2 × 2kg laundry packs | 13,476 / 20,564 > 0 |
| C17 | 2 × 1.9L cleaner | 5,708.91 / 5,101.17 > 0 |
| C18 | 2 × 600ml bottles | 49,853.60 / 75,757.60 > 0 |
| C19 | 2 × 88-diaper packs | 258,507.36 / 362,435.04 > 0 |
| C20 | 2 × six-roll packs | 4,738.32 / 3,390.48 > 0 |

These anchors are **not demand forecasts**. Recover `200,000/week` MP or `2,000,000/week + 20,000,000/L` D2C over `L` selling weeks from actual supported order volumes. E.g. at `L=50`, D2C needs 2.4M/week before other shared effects; C20 at the reference new two-pack margin needs 708 such orders/week, while C19 needs seven. “Positive basket margin” alone plainly does not make every D2C business sensible.

For small-order validation, choose and publish one of two interpretations before tuning:

1. **GDD-economic-small interpretation (recommended):** category/kind low-VND small-basket fixtures must have `E−A < 0` while bulk fixtures have `E−A > 0`. Fix the fixture's SKU, physical contents, price and supplier; measure delivered-order losses as well as returns, so a ~2% return rate alone cannot pass the gate. Low-value C03 sachets, C16 800g, C17 small cleaners, C18 sachets, C19 wipes and C20 tissues already provide negative one-pack examples on marketplace with base admin; C05 has only a six-carton eligible pack and needs an explicit decision on what economically small means there. No unsupported basket-value ceiling is supplied by the GDD.
2. **Task's stronger every-one-pack interpretation:** for each of all seven categories and both kinds, require negative contribution for every eligible one-pack SKU, including delivered D2C repeats. This is a new/stronger acceptance definition and creates the cold-start impossibility in §4. Do not silently label it canonical GDD intent.

Saved result audit: `A/merged/summary.json:8720–8851` gives C18 MP/D2C Δ medians **+146,771,020/+210,370,584**, 7/8 each; C19 **+322,456,687/+127,874,808**, 8/8 and 7/8. One-pack losses are C18 **89/3,954 and 73/3,902**, C19 **91/4,670 and 65/2,958**, roughly the return rate. Both C18 and C19 have any-online 8/8. Five unopened categories' zero deltas and null loss evidence cannot fill the remaining profitability targets.

## 4. Smallest content changes: feasibility, arithmetic and breakage

### Why no qualifying three-number set can be claimed

Under the strong requirement, let every permitted one-pack/new-customer order have `E−A < 0` at the policy's posted price and procurement cost. The cold-start forecast is `F0 = E−A−.02C`, with conservative fee rounding and a replacement-cost floor. Consequently **every F0 is negative**. The player requests no extra stock, credits no projected contribution and refuses opening. Lowering fixed fees/setup, raising reach, or T404 stock provisioning cannot reverse that SKU-level condition (`channel-player.ts:260–287`). Making repeat one-pack orders lose is stronger still.

This is not a proof that profitable bulk online commerce is impossible. It is a proof that the current player cannot discover it from zero history under that requirement. It holds for nonnegative content costs and the current admission logic, not merely three selected scalars. Relaxing “every one pack” to low-value small orders avoids the logical contradiction, but neither all-category profitable exposure nor non-dominance can then be certified from per-order arithmetic. Those depend on volume, competition, GT displacement and fixed-cost recovery.

Thus there is **no honestly demonstrated content-only set meeting all three conditions on paper and in this player**. Below are three independent one-number probes, using only existing fields. They are alternatives, not a jointly recommended patch. Only these three distinct numbers are nominated for change.

### Candidate A — marketplace seller shipping 10,000 → 2,000 (one number)

Location: shared shipping default at `packages/content/src/beta-channels.ts:19`; D2C explicitly overrides it to 16,000 at `:64`, so this edit affects marketplace only. Packing stays 2,000, platform fee stays 18%, all reach unchanged.

Arithmetic **for every SKU/category/basket**: `E'M = EM + 8,000`; `F'0M = F0M + 8,000`. Both D2C new/repeat one/two-pack values remain **exactly the §1 table**. Representative before/after MP:

| Category | One: before → after | Two: before → after | F0 after, A=5,000 |
|---|---:|---:|---:|
| C03 | 5,834 → 13,834 | 23,768 → 31,768 | 7,970 |
| C05 | 647.84 → 8,647.84 | 13,395.68 → 21,395.68 | 3,002.72 |
| C16 | 3,188 → 11,188 | 18,476 → 26,476 | 5,188 |
| C17 | −695.54 → 7,304.46 | 10,708.91 → 18,708.91 | 1,627.66 |
| C18 | 21,376.80 → 29,376.80 | 54,853.60 → 62,853.60 | 22,764 |
| C19 | 125,703.68 → 133,703.68 | 263,507.36 → 271,507.36 | 125,139.68 |
| C20 | −1,180.84 → 6,819.16 | 9,738.32 → 17,738.32 | 1,171.16 |

This is a one-number way to make **all seven representative MP cold-start margins positive** under reference costs/admin. It does not guarantee openings: fixed payback, GT-derived pack demand, capacity and cash still apply. The weak five require approximately 26/67/39/123/171 forecast one-pack orders per week for C03/C05/C16/C17/C20 respectively to cover MP fixed fees, before other company effects.

It **fails the strong small-order requirement** and strengthens C19's dominant arm. Economically tiny orders can still lose: C18 sachet MP becomes `−10,641.76 + 8,000 = −2,641.76` before admin; C19 wipes become positive before admin but remain `7,383.64 − 5,000 = +2,383.64` after it, so even a low-value definition needs retesting. Seller subsidy is now implicit; full physical delivery is not really 2,000. This is a sensitivity probe to measure admission elasticity, not a researched freight quote or a passing balance candidate. R30 explicitly warned against shipping blanket subsidies without paired evidence (`docs/reviews/r30-b10-hop.md:172–180`).

### Candidate B — common packing 2,000 → 187,000 (one number; rejection bound)

Location: `beta-channels.ts:19`, inherited by both kinds. This deliberately implausible value is a **numerical bound demonstrating the cost of “all one-pack orders lose,” not a proposed realistic tariff**. With unchanged fees, the highest delivered one-pack repeat contribution before packing is C19-02 D2C: `388,800 − 7,776 − 178,200 − 16,000 = 186,824`. Packing 187,000 makes even that successful order **−176** before admin; expected repeat becomes **−4,332.48**. All other eligible catalogue one-pack orders are lower. This bound is conditional on the reference prices/costs, not arbitrary player markups.

Arithmetic for **all seven categories, both kinds, new/repeat and all basket sizes**: `E' = E − 185,000`. The table lists the after-values; the matching before-values are in §1. Add 12,000 to new-D2C entries for repeats.

| Category | MP one after | MP two after | D2C new one after | D2C new two after | D2C repeat one after |
|---|---:|---:|---:|---:|---:|
| C03 | −179,166 | −161,232 | −185,406 | −155,712 | −173,406 |
| C05 | −184,352.16 | −171,604.32 | −193,696.80 | −172,293.60 | −181,696.80 |
| C16 | −181,812 | −166,524 | −187,268 | −159,436 | −175,268 |
| C17 | −185,695.54 | −174,291.09 | −194,999.42 | −174,898.83 | −182,999.42 |
| C18 | −163,623.20 | −130,146.40 | −159,671.20 | −104,242.40 | −147,671.20 |
| C19 | −59,296.32 | 78,507.36 | −16,332.48 | 182,435.04 | −4,332.48 |
| C20 | −186,180.84 | −175,261.68 | −195,854.76 | −176,609.52 | −183,854.76 |

It makes one-pack losses universal in the reference catalogue, but destroys ordinary baskets in six categories and cold-start exposure in **all seven**, including C19 whose two-pack margins remain positive. Even if combined with A, every MP reference one-pack is still negative (add 8,000 to the MP columns); D2C is unchanged. Adding free setup cannot fix that. Non-dominance from unopened ties would be vacuous, not acceptance. **Reject.**

### Candidate C — D2C setup 20,000,000 → 0 (one number)

Location: `beta-channels.ts:61`. Per-order margins for **all seven categories, both kinds, one/two-pack, new/repeat** are unchanged: `E' = E`, exactly the §1 table. MP is wholly unchanged. The only before/after amortized change, if a D2C channel actually opens once and serves `N` orders, is `E − 20,000,000/N → E`, with weekly 2M still payable. At `N=1,000`, each category's amortized contribution improves 20,000/order; this is an allocation illustration, not another changed content number.

For `L=50`, the forecast burden changes from **2.4M to 2M/week**; C18's reference cold-start demand threshold falls from 129 to 107 one-pack orders/week, C19 from 15 to 13. The other five have negative D2C F0, so still admit no SKU. Reopening in the saved run can pay setup repeatedly (`A/merged/rows.csv:14,17` records seed-1 C18/C19 D2C setup 40M/160M), making an actual subsidy potentially larger than 20M; do not treat it as one setup per match. It may reduce D2C losses but strengthen already strong channels; it does nothing to the C19 **marketplace** 8/8 failure or small-order economics. It also changes the GDD's D2C scale/entry-cost design. **Reject as a B-10 fix.**

### Why not fee/reach tuning instead?

A fee change has calculable category effects: changing fee rate from `f` to `f'` adds approximately `.98P(f−f')` per order, both one-pack and baskets. It disproportionately subsidizes expensive C19 packs if fees are reduced; increasing fees hurts the thin-margin five first. A reach change leaves **every §1 margin unchanged**, affects demand/competition rather than a cold-start negative margin, and cannot guarantee one seed's Δ reverses. No additional fee/reach numerical candidate is nominated here; the three-number budget is not a reason to pretend these knobs solve unmeasured demand.

### Affected callers, tests, fixtures, exports and balance risks

This is the impact list for a future authorized content patch; **none was edited or run**:

- **Assembly/export:** `createBetaChannels` → `anPhuBeta` (`packages/content/src/beta-channels.ts:24–25,88–89`; `packages/content/src/an-phu-beta.ts:312–314`). The same terms reach player forecast, engine dispatch/lifecycle, NPC ROI and every consumer of production Beta content. No contracts need changing for existing-number probes; minimum baskets, new tariffs or new exposed telemetry would require coordinator/schema approval (`packages/contracts/src/channels.ts:31–65,239–248`).
- **Content pins/docs:** `packages/content/test/beta-channels.test.ts:129–181` pins costs, D2C setup and documented T347 assumptions; `:241–245` pins reach. Update only intentionally changed assertions and `docs/content-beta/decisions.md:215–233` / `docs/seed-rationale.md` provenance under content ownership. A floor changes both kinds; MP shipping does not alter the D2C override. Keep trust-boundary parsing intact.
- **Player fixtures:** `packages/test-harness/test/channel-player.test.ts:324–410,510–646` covers provisioning/cost/cash/closure, economic admission, history/admin/setup and rejection diagnostics. Extend the relevant fixture for the chosen number and cold-start decision; do not silently rewrite the policy's definition of small or manufacture basket demand.
- **Telemetry/engine tests:** `packages/test-harness/test/beta-channels.test.ts` and `packages/sim-core/test/channels-online.test.ts`, `channels-online-history.test.ts`, `t248-channels.test.ts` cover finalization/fees/returns/history/replay. Recheck exact-cost fixtures that use production content; synthetic isolated fixtures need not all change.
- **Goldens/fingerprints:** Beta conformance goldens exist in `packages/test-harness/test/conformance.test.ts:375–377`; tech goldens at `:464–466`. Content SHA/fingerprint and affected Beta trajectories must be regenerated/reviewed in CI if a patch is adopted. Do not mechanically replace unrelated M1 hashes or assume every synthetic golden changes. No new hashes or acceptance outcomes were generated here.
- **B-1/profile balance:** NPCs use the same costs in `packages/sim-core/src/npc/channel-risk-policy.ts:104–133,158–200`, with a different conservative policy. Cheaper freight/free setup changes NPC opening, mixes, tech usefulness, competition and score, not merely player P&L. Recheck the **≤40% four-player profile win** gate; the 8/8 treatment comparison is not that statistic (`GDD:1146`). Updated equilibrium can invalidate seat-par calibration (`packages/content/src/beta-seat-par.ts:1–3`).
- **GT economics:** SKU/wholesale/COGS and GT tariff fields remain untouched by these probes, but GT volumes, procurement/cash, shared picking/admin and household purchases do not. Keep the common prerequisite-tech GT control, paired company P&L and a separate lean-GT diagnostic; do not count a price/channel subsidy as an isolated online-only volume effect.
- **Other regions:** shared fulfilment/setup changes all sellers/regions and all permitted online categories, including categories outside these seven. The flat tariff ignores parcel weight/remoteness, particularly paper and diapers. Lower regional reach would target buyers and could shift cross-region business rather than just this seat. One industrial seat/category cannot establish all-region Hợp or large-pack-only balance.
- **Other gates:** D2C opening changes web exposure and CRM/DMS ROI; recheck B-2's 55–70% tech win / tier-1 payback ≤6 weeks and B-8's profile movement ≤10 percentage points with risk enabled (`GDD:1147,1153`). These risk-off artifacts cannot establish those outcomes.

## 5. Ranking and recommendation

| Rank | Candidate | What it can establish | Why it is not a passing patch |
|---|---|---|---|
| 1, diagnostic only | A: MP shipping 10,000 → 2,000, alone | Tests whether positive conservative MP unit economics yield exposure in the weak five | More profitable one-pack orders; stronger C19; D2C unchanged; actual volume/payback unproved |
| 2, low priority | C: D2C setup 20M → 0, alone | Separates entry/reopening burden from D2C contribution in already admitted categories | Cannot admit five negative-margin categories, fix MP dominance or create small-order losses |
| 3, reject | B: packing 2,000 → 187,000 | Bounds a literal universal one-pack-loss requirement | Eliminates cold-start exposure and most ordinary basket profitability; implausible flat charge |

**Recommendation:** no production content change now. There is no supported “smallest three-number set” satisfying all requested conditions; the admission contradiction and missing counterfactual demand evidence must be reported rather than hidden.

Ask the coordinator/harness owner to settle the economic-small versus every-one-pack definition and authorize a bounded, public/owner-evidence-based cold-start basket evaluation. Do not force channels open indefinitely or invent a typical basket. Retain actual finalized SKU quantities, delivered/returned outcomes, new/repeat charges, replacement costs, admin, GT delivered/sold quantities and the company-P&L bridge. The reference two-pack table is a useful fixture specification, not evidence to inject as player knowledge.

**If a content probe is requested before that policy work, try A first, unchanged policy and no other numerical edits**, in GitHub Actions only, with explicit authorization and the unchanged paired baseline. Treat it as a falsifiable admission-sensitivity experiment. Stop calling it a candidate fix if it increases C19 dominance or sacrifices small-order evidence. It must not be bundled with a market-model change: compare on the same model first, then separately validate current logit-v3r. After a defensible proposal exists, require actual exposure/profit for all seven Hợp categories, economically defined small-order losses and sampled per-arm/any-online non-dominance together, followed by B-1/B-2/B-8 and all-region checks.

**Verification and limits:** source/artifact inspection and static arithmetic only. `git diff --no-index --check /dev/null docs/reviews/r33-b10-content.md` completed with no output (no whitespace errors); `git status --short` showed only this new report plus the pre-existing untracked `.jsonl`. No tests, typechecks, package suites, simulations, experiments, Node or npm were run. The optional Python calculation calls required approval and produced no execution result; no script output is claimed as verification. No measured typical basket or counterfactual win rate is supplied. No code/content/contracts/dependencies/PROGRESS changes, commits, pushes or merges.
