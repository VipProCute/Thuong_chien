# R28 — B-4 ablation: exposure before magnitude

## Verdict

**B-4 fails, but these results do not establish that all five mechanisms are intrinsically weak.** In the quoted eight base observations, the policy buys WMS in only three, buys TMS in none, and usually has no useful vendor threshold. Pantry is configured directly for only one of the four sampled player categories. Immediate stock-out retry is the only mechanism with broad, strong exposure; its effect includes market-wide replenishment, SKU-mix, capacity and adaptive-policy feedback.

**Recommendation:** retain the existing adaptive `techPlayer` ablation as a policy-realization diagnostic; add a separate, explicitly equipped/exposed B-4 player arm before tuning production content. No content edit can be certified here to produce >2% while preserving B-2/B-8: that is an empirical claim requiring paired runs, expressly excluded from this review. Concrete small candidates and arithmetic constraints are below, not claimed passes.

## Evidence and scope

Reviewed the named GDD sections (§§4.2, 5.2–5.5, 6, 12.5), `docs/content-beta/ablation-smoke.md`, contracts, experiment/policy implementation, relevant content and engine consumers. No experiments or match-simulating tests were run. Only this report is changed.

Artifact shorthand, with CSV line numbers including the header:

- `A0` = `I:/AnhTu/Side_Project/_tc_gha_out/b4-7ed90eb/b4-7ed90eb-0/b4/s0/` (seeds **1–2**).
- `A1`, `A2`, `A3` use the analogous `-1/b4/s1/`, `-2/b4/s2/`, `-3/b4/s3/` paths (seeds **3–4**, **5–6**, **7–8**).
- `L0`…`L3` = adjacent `run-0.log`…`run-3.log`. Log excerpts were read with ANSI-excluding matches, not raw terminal escape sequences.

The task's −39.25/0/−0.375/−280.625/+444.875-bps means are **A0 only**, not the combined four folders. Each folder contains eight pairs (two seeds × four seats); together they cover 32 observations but only eight distinct seeds. All four logs contain the saved summary `B-4 >2% score rule: FAIL; no mechanism >50% of summed absolute score delta: FAIL.` at line 86, with result paths at line 90.

`A0/manifest.json:2–34,120–139` pins commit `7ed90eb`, contracts `0.12.16`, Node `v26.14.0`, 52 weeks, the four seats, **effective** `logit-v3`/`utility-v3`, neutral capacity, integer prices and events off. Do not substitute the manifest's generic preset `events: on` for the effective configuration. Risk content is removed by `packages/test-harness/src/experiments/beta-common.ts:85–88`. The old smoke document's utility-v2 and zero-terminal-tech observation describe its older run, not these artifacts.

Source comparison with `7ed90eb` found no changes in the reviewed contracts, content, engine, `tech-player.ts`, `service2-player.ts` or `beta-ablation.ts`; the relevant common-runner difference is the later events option whose default remains off. This is a source trace of saved evidence, not a rerun.

### Actual gate, not mean signed delta

`packages/test-harness/src/experiments/beta-ablation.ts:89–115` uses the **median paired absolute relative** score change, strictly >2%, and the **sum of absolute** gaps for dominance. It does not test whether the signed mean exceeds 200 absolute bps. Positive and negative seats must not cancel in the gate.

| A0 mechanism off | Mean score delta, bps | Score ties | Median absolute relative change | Share of absolute gaps |
| --- | ---: | ---: | ---: | ---: |
| WMS | −39.25 | 5/8 | 0% | 0.85% |
| TMS | 0 | 8/8 | 0% | 0% |
| Synergy | −0.375 | 7/8 | 0% | about 0.01% |
| Pantry | −280.625 | 2/8 | 1.9266% | 7.06% |
| Reallocation | +444.875 | 0/8 | 29.7301% | 92.08% |

Source: `A0/summary.md:4–9`. WMS and TMS have zero median changes in **every** shard; TMS has 8/8 score and profit ties in **every** shard. Synergy is not universally inert: `A3/summary.md:31` shows a residential mean −1,296 bps, one tie, and median absolute change 13.2097%. Pantry passes the pooled score rule in A1 (2.9752%), but not A0/A2/A3. Reallocation's dominance shares are 92.08%, 61.22%, 79.14%, 72.61% (`A0`…`A3/summary.md:5–9`). Merely nudging each small mechanism past 2% would not necessarily solve dominance.

## 1. Does the base policy actually own/equip the systems?

### What the saved rows can and cannot prove

The CSV records **counts**, acquisition amounts and aggregate fees, not product IDs, stars, suspension flags or vendor thresholds (`packages/test-harness/src/experiments/beta-common.ts:142,163–164`). The portfolio reconstruction below distinguishes inference from directly recorded state. It is supported by purchase/fee ladders and the counterfactual arm; it is **not** a missing product trace reconstructed with certainty about vendor identity.

The policy starts empty, waits for its own previous report, values purchases, and buys only when estimated gain strictly exceeds acquisition + remaining marginal fees + path costs (`packages/test-harness/src/tech-player.ts:39,357–387,424–475`). It requests `equip: true` and verifies the authoritative transition actually equips the valued product (`:266–289`). It does not contain sell/unequip logic. A no-benefit item is skipped, not bought for experimental coverage.

### A0 base portfolios (all ranges inclusive)

| Seat / seed | Reconstructed paid portfolio and weeks | Direct row evidence in `A0/rows.csv` |
| --- | --- | --- |
| industrial / 1 | CRM 1★ w2–3, 2★ w4–52; DMS 1★ w11–52. **No WMS/TMS.** | `:10,26,82,402,410`: 1.5M/30k; 3M/60k upgrade; then +3M, total fee 100k, count 2/2 |
| industrial / 2 | CRM 1★ w3–6, 2★ w7–52; DMS 1★ w14–52. **No WMS/TMS.** | `:434,466,522,818,826`: same ladder; DMS direct acquisition 3.75M |
| residential / 1 | DMS 1★ and CRM 1★ w2; CRM 2★ from w10. **No WMS/TMS.** | `:842,906,1234,1242`: 4.5M, fee 70k, count 2/2; then 3M upgrade, fee 100k |
| residential / 2 | DMS 1★ w2–52; **WMS 1★ w4–16, 2★ w17–52**; CRM 1★ w13–52. No TMS. | `:1258,1274,1346,1378,1650,1658`: +20M/500k then +40M/500k incremental fee; count 3/3 after CRM |
| central_market / 1 | **WMS 1★ w9–52**, no other paid family, no TMS; empty w1–8 | `:1722,1730,2066,2074`: count 0→1, purchase 20M, fee 500k through w51 |
| central_market / 2 | **WMS 1★ w7–52**, no other paid family, no TMS; empty w1–6 | `:2130,2482,2490`: same purchase/fee, terminal count 1/1 |
| new_urban / 1 | DMS 1★ and CRM 1★ w2; CRM 2★ from w9. **No WMS/TMS.** | `:2506,2562,2898,2906`: 4.5M/70k then 3M upgrade/100k |
| new_urban / 2 | DMS 1★ w2; CRM 1★ from w13, 2★ from w17. **No WMS/TMS.** | `:2922,3010,3042,3322`: 3M/40k, +1.5M/30k, +3M/30k |

Prices/fees identifying these ladders: `packages/content/src/beta-tech.ts:67–89,265–274`. WMS and TMS have identical 20M/500k entry economics, so amounts alone do not distinguish them. However, the WMS purchases disappear in `no-wms` while `no-tms` retains the base terminal rows/hashes (`A0/rows.csv:4586,4674,4986,5402,5818` versus `:8314,8730,9146`). The policy's TMS valuation also rules out profitable entry at these normal throughputs (§2).

Week-52 fee columns are zero even for retained equipped products; do not infer unequipping from that. The preceding w51 rows and terminal owned/equipped counts are cited separately.

### WMS coverage across the other saved shards

WMS is inferred in **10/32** base observations, not a majority. No industrial/new_urban base run buys it. Additional owners beyond A0:

| Artifact / seat / seed | WMS star weeks through w52 | Purchase-row citations |
| --- | --- | --- |
| A1 / residential / 3 | 1★ w5–12; 2★ w13–52 | `rows.csv:866,930` |
| A1 / central / 3 | 1★ w5–8; 2★ w9–52 | `rows.csv:1698,1730` |
| A1 / central / 4 | 1★ w26–39; 2★ w40–52 | `rows.csv:2282,2394` |
| A2 / residential / 5 | 1★ w17–18; 2★ w19–52 | `rows.csv:962,978` |
| A2 / central / 6 | 1★ w3–11; 2★ w12–52 | `rows.csv:2098,2170` |
| A3 / residential / 7 | 1★ w14–18; 2★ w19–25; 3★ w26–52 | `rows.csv:938,978,1034` |
| A3 / central / 8 | 1★ w7–10; 2★ w11–52 | `rows.csv:2130,2162` |

Thus the zero pooled WMS medians are unsurprising: 22/32 observations have no owned WMS to remove. Conversely, existing 2★/3★ coverage can matter substantially; it is not valid to summarize all WMS exposure as 1★ or universally negligible.

### Arm-by-arm interpretation

- **`no-wms`:** real content intervention, zeroing passive vectors but retaining eligibility and prices (`packages/test-harness/src/experiments/beta-ablation.ts:22–32`). In A0, a player-mechanism no-op in five base runs; a real intervention in the three WMS-owning runs. The treated policy then declines WMS, saving fees and preserving acquisition cash. E.g. central ends 0/0 rather than 1/1; residential seed 2 ends 2/2 rather than 3/3 (`A0/rows.csv:5402,5818,4986`). This is not a fixed-owned-product marginal-effect experiment.
- **`no-tms`:** real catalogue switch, but **no realized player exposure** in these bases. The purchase ladders and all-shard score/profit ties support zero TMS ownership, not a broken freight consumer. A0 terminal rows, including state hashes, match base (`A0/rows.csv:7066–9978`, PLAYER rows). The artefacts do not establish that every NPC in every intermediate week had zero TMS; the intervention applies market-wide.
- **`no-synergy`:** zeroes all threshold vectors, not ownership (`beta-ablation.ts:33–37`). Central's single WMS cannot meet any vendor minimum (all start at ≥2). Other A0 portfolios contain only 2–3 distinct families; stars do not add stacks. Exact vendor identities and threshold-start weeks are **unavailable** in these rows. Industrial seed 1 changes −3 bps and −342,750 VND over the match, with the same purchase ladder; seed 2 is a tie (`A0/rows.csv:82,410,826,10066,10394,10810`; `A0/summary.md:19`). This proves at least some realized synergy effect, not that synergy is wholly absent. No evidence supports claiming a particular named vendor was equipped from a count alone.
- **`no-pantry`:** pantry is household state, **not a buyable/equippable technology**; stars and ownership are N/A. Content enables it only for C01/C07/C16 (`packages/content/src/an-phu-beta.ts:159–169`). Only industrial-C01 has direct player-category exposure among these four seats. The other seats can still change via shared household wallets, NPC categories, choice/reorder randomness and adaptive decisions. In A0, industrial changes about 8.23% while central is about 0.043%; the pooled 1.9266% narrowly fails (`A0/summary.md:14,20`). It is not a bot-forgot-to-buy no-op.
- **`no-reallocation`:** also a universal market rule, not owned/equipped; stars N/A. Immediate retries fall from 85% of shortages for C01/C02 and 76% for C03/C04 to zero; their mass abandons, while deferral remains (`packages/content/src/an-phu-beta.ts:148–168`; `beta-ablation.ts:41–50`). All A0 pairs change. The technology portfolio may change too: central seed 1 switches from WMS-only to CRM 1★ w2, 2★ w43; seed 2 keeps WMS w7 and adds CRM w40 (`A0/rows.csv:18314,18642,18770,19034`). Do not hold base ownership fixed when interpreting this arm.

## 2. Why owned systems can be small; smallest defensible tuning

### WMS: a small loss base plus an intermittent capacity benefit

- Receiving process loss is **50 bps = 0.5%**, applied to each receipt with integer flooring (`packages/content/src/an-phu-beta.ts:259`; `packages/sim-core/src/round.ts:961–965`). WMS 1★ reduces that loss by 15%, not receipts by 15%: the continuous approximation is only **0.075% of received packs** saved, before rounding (integer floors can change the per-receipt saving). It does not reduce expiry or theft.
- Capacity bonuses are **5/12/25%** at 1/2/3★, with 15/35/65% process-loss reduction (`packages/content/src/beta-tech.ts:82–84`). `packages/sim-core/src/tech/supply.ts:55–80` applies the current vector, floors integer results and limits fulfilment by other capacity. It cannot monetize unused pick headroom or create stock/demand.
- Two initial warehouse staff × 1,250 packs/day × seven days = **17,500 packs/week** (`packages/content/src/an-phu-m1.ts:643–661`; Beta keeps capacities at `an-phu-beta.ts:243–245`). At a continuously binding warehouse, 1★ adds only **875 packs/week**. A0 central w52 base reaches 18,375 versus no-WMS 17,500 (`A0/rows.csv:2074,5402`), consistent with exactly that small increment.
- The policy values pick gain only when delivered volume reaches prior pick capacity **and** usable backlog is positive (`packages/test-harness/src/tech-player.ts:107–108,424–427`). A 20M purchase and 500k weekly fee then offset the small gross benefit. The ablated policy avoids these costs, explaining why a real capacity change can leave only about 1.1% score impact at central (`A0/summary.md:11`).

**Small candidate, not a proven fix:** for an actually equipped 1★/binding-capacity diagnostic, change only `pick_capacity` **500→1,000 bps**. This doubles the gross 1★ pick increment without touching security economics or artificially increasing loss. It does **not** guarantee >2% net score, does not fix the five unexposed A0 bases, and may alter purchase decisions. For ownership rather than magnitude, reuse the existing **WMS-only T367 economics** (2M; 50k/100k/200k fees) instead of inventing another catalogue (`packages/content/src/beta-tech.ts:282–303`). Neither should be adopted as a B-4 pass without measurement. Raising receiving damage globally is the wrong first lever: it changes every firm's working-capital/profit baseline to make one software item look useful.

### TMS: the normal freight base does not cover entry upkeep

Freight is **100 VND per delivered pack**, inherited from M1 (`packages/content/src/an-phu-beta.ts:257`; `an-phu-m1.ts:654`). TMS reduces only that variable freight by **8/20/35%**; normal 1★ costs **20M + 500k/week** (`beta-tech.ts:85–87`). The engine consumer exists and reduces accumulated GT freight (`packages/sim-core/src/round.ts:1157–1167`; `tech/supply.ts:80`).

At 17,500 deliveries/week, the 1★ saving is only **140,000 VND/week**, below the 500,000 fee even with a free acquisition. Fee-only break-even needs **62,500 deliveries/week**. Even at the global +60% pick cap, the untrained starting warehouse yields 28,000/week and only 224,000 savings. The tech policy therefore correctly rejects entry under the observed ordinary operating scale (`tech-player.ts:428–429,454–456`); focusing upgrades cannot help an item never bought.

**Smallest existing ownership candidate:** override only TMS with T367's **500k acquisition, 40k/80k/160k fees**, retaining effects and all other families. At 17,500 deliveries this gives 100k/week net at 1★ before acquisition; it is a credible buy, **not** a >2% score promise. `packages/content/test/beta-tech.test.ts:304–335` explicitly labels its arithmetic hypothetical, not observed ROI. Do not claim those tests or the whole T367 catalogue are adopted here.

If the question is strictly a **one-field** production change sufficient to make normal entry profitable, changing the effect alone cannot do it at 17,500/week: even the 45% cost-reduction cap saves only 787,500/week, and 50 weeks' net 14.375M does not recover the 20M price. Changing price alone cannot overcome negative weekly net at the current 8% effect. A freight increase can, but the rough 50-week entry threshold is `freight > (500000 + 20000000/50)/(0.08 × 17500)`, i.e. **>642.86 VND/pack**. That is a >6× global cost change, not a small safe balance repair; it would also harm no-tech firms and change B-2/B-8 economics.

### Synergy: count distinct equipped families, then require a live benefit base

`packages/sim-core/src/tech/equipment.ts:79–107` filters inactive/suspended/inapplicable products; `tech/vendors.ts:12–28` counts equipped eligible products by vendor and chooses the highest eligible threshold, **not the sum of tiers**. `packages/content/src/beta-tech.ts:147–191` supplies narrow effects:

- Viettel needs **three** families just to reduce recurring fees by 5%; an ordinary 2-family portfolio cannot trigger it.
- FPT's 2-family bonus needs live Forecast/DWH prerequisites to reduce forecast error. A same-vendor DMS/CRM pair is not a monetized forecasting build.
- MISA's 2-family bonus saves **5% of variable admin**, not fixed wages. Admin base is only **10 minutes × 500 VND = 5,000 per eligible activity** (`an-phu-beta.ts:259–260`; `round.ts:748–755`). At 5%, that is **250 VND/activity**. The A0 industrial seed-1 342,750-VND match difference is consistent with such a narrow saving, but vendor identity is not recorded and is not asserted.
- VNPT needs outlet acquisition activity; Vin needs facility spending or **four families** for a 5% pick bonus; Bkav cannot monetize cyber loss with risk content removed. Thresholds/exposures, not just effect magnitudes, matter.

The policy values each family's marginal star effects, including currently active synergy in its baseline, but does not search same-vendor sets or explicitly value the **new threshold unlocked by a purchase** (`tech-player.ts:71–74,357–387,417–456`). It can build incidental stacks, not assured experimental ones.

**Smallest defensible first change: no production synergy buff.** Require a chosen, live threshold in the diagnostic arm (§4). Once that is present, a narrow candidate is **Vin's four-family `pick_capacity` 500→1,000 bps**, not a multiplier across every vendor. It preserves the scope and avoids touching Bkav. It is only relevant to an equipped Vin-4, warehouse-constrained build. Inflating MISA's 500-bps reduction up to the 4,500-bps cost cap would give at most roughly 9× its isolated 342,750 saving on the same base (~3.08M), still far short of a typical tens-of-millions profit-equivalent score target. Feedback can be nonlinear—as A3 residential demonstrates—so neither bound certifies the actual paired result.

### Pantry: sparse applicability, conditional price trigger and borrowed future demand

Pantry extra buys require a shelf price **strictly below SKU list price**, residual stock, wallet/envelope room, a valid transaction size and eligible use-group demand (`packages/sim-core/src/market/models/logit-v3.ts:19–31,55–70`). Configured horizons are C01 one week, C07 two, C16 three, with finite household capacity and zero weekly decay (`an-phu-beta.ts:159–169`). The engine borrows future scheduled needs, bounds by expiry/end-of-match, then debits future consumption; it is not permanent extra demand (GDD `:207–211`; `docs/ENGINE-INTEGRATION.md:121`).

**Smallest exposure correction:** sample existing pantry categories C01/C07/C16 with a legal, funded price-cut policy, rather than add pantry to every category to satisfy one sample. If content expansion is independently desired, one C02 rule using the existing one-week capacity formula is a smaller candidate than a global horizon/demand multiplier; that is a new game assumption, not evidence of >2%. Increasing only C01's horizon while keeping capacity fixed need not increase purchases. A0 industrial already exceeds the score threshold; the current pooled weakness is chiefly coverage/conditional exposure, not proof its one-week number is universally too small.

### What “>2% without breaking B-2/B-8” can honestly mean here

With v2 score near 10,000, >2% is roughly >200 weighted bps. Before clamps and with seat share/resilience unchanged, profit contributes about `5000 × Δprofit / max(|par|, opening cash)`; capital adds an approximate further `1500 × 0.95 × Δprofit / scale` for a 52-week cash-like improvement. With a 0.74bn scale, 200 bps is approximately **23M VND** of profit improvement, not a few hundred thousand. This is only a local sensitivity: actual share, equity, occupancy-dependent par and clamps matter (`packages/sim-core/src/scoring.ts:8,39–49,59–95`).

B-2 at **18/32 = 56.25%** is fragile: one lost positive pair is 17/32 = 53.125%, below 55%; 23/32 = 71.875% exceeds the upper 70% band. A direct economic buff can break either side. B-8 also depends on underlying earnings, cash/exposure and targeting, even when no security constant changes. Do not change shared reroll fees, security economics, cyber residual reductions or hazard rules to repair B-4.

**There is no verified safe minimum content delta in these artifacts.** The smallest change that preserves the currently accepted production B-2/B-8 configuration is an **experiment-only policy/exposure change, with zero production-content edits**. Any numeric candidates above require separate one-knob, paired owner-run validation of B-4 and B-2, plus the established B-8 protocol if production economics change. This report does not claim that validation occurred.

## 3. Why no-reallocation raises central profit by about 1bn

### Verified annual outcome, not a sign/aggregation error

`A0/summary.json:524–599` stores these paired observations:

| Seat / seed | Base 52-week profit VND | No-reallocation profit VND | Delta VND |
| --- | ---: | ---: | ---: |
| central / 1 | 528,827,024 | 1,615,058,548 | +1,086,231,524 |
| central / 2 | 537,048,676 | 1,578,367,704 | +1,041,319,028 |
| industrial / 1 | 782,926,862 | 297,121,396 | −485,805,466 |
| industrial / 2 | 696,787,612 | 120,711,900 | −576,075,712 |

Central's mean profit change is **+1,063,775,276**, score +9,344.5 bps; industrial's is **−530,940,589**, score −5,512 (`A0/summary.md:15,21`). The mean pooled score delta masks this opposite-seat response.

### Sell-in profit is not consumer packs × a single price

`gtPacksSold` is consumer sell-out from `recentSales`; revenue/profit are ledger flows (`packages/test-harness/src/experiments/beta-common.ts:125–159`). GT delivery posts Dr receivable / Cr revenue and Dr COGS / Cr inventory, and moves stock to the outlet (`packages/sim-core/src/round.ts:1137–1167`). Collection posts cash/receivable, **not a second revenue** (`ledger/index.ts:33–37`). Subsequent consumer GT checkout consumes outlet stock and records history, without another supplier revenue/COGS posting (`round.ts:1318–1345`).

A representative **seed-1 week 52**, with expenses defined only as the exact aggregate residual `revenue − profit`:

| Seat / arm | Consumer GT packs | Revenue VND | Expense residual VND | Profit VND |
| --- | ---: | ---: | ---: | ---: |
| central / base | 18,375 | 51,450,000 | 40,147,884 | 11,302,116 |
| central / no-reallocation | 13,493 | 234,452,400 | 184,466,720 | 49,985,680 |
| industrial / base | 9,769 | 110,340,000 | 94,935,840 | 15,404,160 |
| industrial / no-reallocation | 16,309 | 70,300,000 | 66,776,688 | 3,523,312 |

Sources: `A0/rows.csv:2074,18714,410,17050`. Central earns **38,683,564 more** that week with **183,002,400 more revenue** and **144,318,836 more expenses**, despite fewer consumer packs. It is not simply saving transport, spoilage or upkeep. Industrial has the inverse revenue/profit response despite more consumer packs. Dividing these revenue and pack columns would mix sell-in and sell-out; it does not recover a shipment unit price.

### Concrete feedback path and verdict

1. Removing retries changes which existing offers sell, the shared wallet and demand abandoned/deferred; the same/use-edge restrictions still apply (`packages/sim-core/src/market/models/choice.ts:204–216,267–321`).
2. GT replenishment sums recent **outlet/SKU** sales across suppliers, targets stock cover and subtracts stock/open orders, then allocates under shared shelf and credit limits. SKU processing is sorted, not profit-ranked (`market/reorder.ts:69–76,103–139`).
3. Deliveries compete for **pack-based** warehouse capacity. Neutral capacity retains oldest-order priority, with outlet/SKU IDs as tie ordering, not contribution margin (`round.ts:1067–1098`).
4. `service2Player` also adapts procurement to prior per-SKU sell-out plus outstanding requests and cash/warehouse constraints (`packages/test-harness/src/service2-player.ts:61–98`). `techPlayer` can consequently buy different technology.

C03's wholesale pack values are **2,800 / 60,000 / 8,000 VND**, versus C01's **4,000 / 8,000 / 22,000** (`packages/content/src/beta-industries-01-10.ts:19–27`). Changing the pack mix can radically alter revenue/contribution per scarce pick slot. C03-01 is instant-sweet coffee; C03-02/03 share black-brew use. Do **not** claim automatic instant→ground substitution without an allowed directed edge. The mechanism can operate through aggregate replenishment competition, not only direct cross-use switching.

**Verdict: no demonstrated accounting bug; a credible endogenous sell-in/mix/capacity trade-off, potentially amplified by allocation-order artifacts.** Retry can sell more consumer packs yet cause less profitable replenishment under a pack bottleneck. Turning it off can free capacity/credit for other SKU sell-in and/or change downstream inventory accumulation. The saved aggregates do not prove how much of central's gain comes from each channel. It would overstate the evidence to claim a fully measured “all-sachet starvation” explanation or blanket “engine correct.” Detailed per-SKU deliveries/COGS, outlet opening/closing stock/expiry and unfilled-order traces are needed to distinguish those causes. The profit sign alone is not a reason to reverse or remove reallocation.

## 4. The appropriate B-4 player arm

**Yes: add a distinct `b4-equipped` diagnostic arm. It does not currently exist.** The available shared players are `service`, `service2`, `baseline`, `tech`, `tech1` (`packages/test-harness/src/experiments/beta-common.ts:22`). `tech1` excludes tier-2 WMS/TMS; the channel player seeks TMS gates but does not assure WMS/synergy exposure. Renaming either would not solve the problem.

Smallest useful specification for the owner:

- Keep `service2Player`, price/cover/operating reserves and seeded market/NPC setup fixed. Add a **predeclared, legal paid portfolio schedule**, not ROI-dependent purchases or free seeded technology. A concrete four-slot build is **Vin DMS 1★ + ERP 1★ + WMS 2★ + TMS 2★**: all four products exist, and Vin-4 provides a live 5% pick-capacity synergy (`beta-tech.ts:176–180,200`). No IT-capacity expansion is needed just to hold four items.
- Acquire passives through actual offers, focus upgrades, honor affordability/upkeep and record acquisition/active weeks. Replay the same baseline-derived legal tech schedule across the six mechanism variants so `no-tms` still **owns/equips TMS with zero effect**. A failed/unfunded replay is an exposure failure/UNMEASURED, not a silently substituted no-tech result. Do not require free passive direct buys or a contract change.
- Record family/product/vendor/stars, equipped **and active** status, threshold/effect eligibility, fee payments and suspension for every week. Require a declared substantial common exposure window before the endpoint; retain the existing final-score gate rather than claim a new window's result is the same test.
- Use seats with a warehouse backlog to exercise WMS/Vin pick benefits, adequate deliveries for TMS, and an additional pantry-exposed cohort using **existing C01/C07/C16 content plus legal price cuts**. Pantry/reallocation need no ownership. They need actual eligible household purchases/stock-outs. Report any seat failing those preconditions rather than pooling zero exposure as a system-strength result.
- Keep the existing whole-market ablation semantics and report that explicitly. A player-only effect intervention is a different estimand, not achieved by silently changing this content switch.
- Retain the current adaptive `techPlayer` arm alongside it: it answers **“does a sensible buyer realize value under current prices?”** The equipped arm answers **“does a live mechanism change outcomes when used?”** A forced buyer is not evidence that natural B-2 adoption improves, and must not replace B-2's tech-versus-none policy comparison.

The fixture isolates uptake from magnitude; it does not guarantee any gate passes. In particular, a fixed paid TMS can expose gross freight savings even when its purchase is a poor commercial choice, and a correctly exposed mechanism can still be small. The report must show that distinction rather than force a pass with higher global costs.

## Delivery, limits and requests

**Files changed:** only `docs/reviews/r28-b4-ablation.md`. No source, contracts, content, fixtures, exports or dependency changes; no merge/commit/push/install. Reviewed call path: ablation CLI → tech experiment arm → common `playerPolicy` → `techPlayer`/`service2Player` → authoritative commands/effect consumers. Relevant existing fixture coverage is `packages/test-harness/test/beta-ablation.test.ts` and `packages/content/test/beta-tech.test.ts`; neither was modified or run.

**Tests run and result:** not run, per the task's read-only/no-experiments/no-match-tests restriction. The FAIL summary quoted above belongs to the supplied saved run, not a test executed during this review. Static whitespace/diff verification is reported separately in the final handoff.

**Known limits:** exact product/vendor/active-threshold histories and per-account/per-SKU annual decomposition are absent from saved CSVs; inferred stars are labeled. Whole-market, adaptive-policy ablation is not isolated product ROI; shared wallets and downstream RNG consumption can change other seats even without direct category exposure. Eight seeds/four player categories do not establish release-wide balance or a safe minimal parameter setting.

**Requests to other owners:** harness owner to implement the separate equipped/exposed diagnostic and product/threshold telemetry; content owner to evaluate one narrow candidate only after exposure is verified, leaving production/security economics unchanged until validated; engine owner to inspect any already-retained per-SKU ledger/stock/order traces for central's mix/capacity effect before labeling it a bug or changing allocation; coordinator to rerun paired B-4/B-2 and applicable B-8 validation before adopting production changes. No such runs are requested from this read-only worktree.
