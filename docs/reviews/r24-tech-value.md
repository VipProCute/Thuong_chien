# R24 — technology value: narrow policy, expensive live benefits

## Scope and verdict

Read-only review at `dd2eb58`, 2026-12-10. Only this report is written. No code, content, contracts, fixtures, exports or goldens change; no tests, match simulations, experiments or cloud jobs are run.

**Both policy and content matter; an absent engine consumer is not the primary explanation.** The current buyer already values CRM, receiving loss, theft and variable admin work. The historical statements that these consumers are unwired are superseded by T352/T367. Current prices nevertheless make several live benefits uneconomic at starter operating scale. Meanwhile, `tech1` can use only DMS/CRM meaningfully: it deliberately does not buy HRMS1 alone, and the risks-off experiment cannot value Anti-DDoS/WAF. DMS's expansion-only valuation has demanding staffing/headroom gates and ignores its paid SKU-pricing/discount controls.

**Recommendation:** first retain/report the correct comparator and rejection evidence; then test the existing T367 candidate on cloud, isolating CRM economics before adopting the whole five-family discount. Follow with a small, benefit-priced DMS policy correction if ties persist. Do not remove the 3★ gate, weaken cash protection, invent an ACTIVE passive buff, or retune security to make this risks-off B-2 trial pass.

## Evidence boundary and an important comparator correction

The task supplies Actions `tv-current-be3d4e1` (8 seeds × 4 seats × 52 weeks, utility-v3). The already-present export `packages/test-harness/results/beta-tech-value/arms/summary.md:65-85` matches its headline exactly: tech spend median **20.275M**, p90 **96.960M**, no 3★ in 32 runs, reference **10/32 wins, 11 ties**. No provenance manifest or `.match.json` checkpoints are present alongside that local export, so matching numbers are not independent verification of the Actions revision/model. They are retained evidence, not a rerun. The CSV header has no decision columns (`packages/test-harness/results/beta-tech-value/arms/rows.csv:1`).

**The task's `tech1` 11/32, 13 ties is versus `tech`, not versus `none`.** The timing/spend table explicitly pairs every row against `tech` (`packages/test-harness/src/experiments/beta-tech-value.ts:318-331`). Its B-2 per-seat tables compare against `none`. Summing those four tables gives:

| Seat | tech vs none wins / ties / no purchase | tech1 vs none wins / ties / no purchase |
|---|---|---|
| industrial-C01 | 3/8 / 3 / 3 | 3/8 / 3 / 3 |
| residential-C02 | 1/8 / 0 / 0 | 2/8 / 4 / 4 |
| central_market-C03 | 6/8 / 0 / 0 | 0/8 / 7 / 7 |
| new_urban-C04 | 0/8 / 8 / 8 | 0/8 / 8 / 8 |
| **Total** | **10/32 / 11 / 11** | **5/32 / 22 / 22** |

Evidence: export `summary.md:4,8,20,24,36,40,52,56`; reference confirmation at `:84`. Thus full-tech buys in **21/32**, not “rarely” across most observations; tier-1-only buys in just **10/32**. All eleven full-tech ties coincide with no-purchase counts by seat; all 22 tier-1 ties likewise do. This supports policy inactivity as the tie explanation, not a claim that every paid product is inert. Among full-tech buyers, strict wins are only **10/21 ≈ 47.6%**: removing inactivity alone does not establish good economics. The tier-1 comparison is **15.6% versus none**, not 34.4%.

The full arm has eight observed portfolio paybacks (industrial 2, central 6); central's median is **42.5 elapsed weeks**. Tier-1 has five observed portfolio paybacks; each seat's complete-cohort median is unavailable. Neither statistic establishes per-SKU median ≤6 weeks. Seats share seeds, so pooled 32-observation Wilson intervals are descriptive, not 32 independent seeds. Earlier utility-v2 results are not a paired price control for this utility-v3 cohort.

## Findings table

Paths below are repository-relative. M = 1,000,000 integer VND. Effect estimates are arithmetic or observed export counts, not new simulated outcomes.

| Cause / tag | Evidence file:line | Effect estimate | Smallest fix | Confirm-with |
|---|---|---|---|---|
| **Comparator ambiguity — policy/reporting** | `packages/test-harness/src/experiments/beta-tech-value.ts:318-331`; retained export `summary.md:8,24,40,56,69` | tech1 is 11/32 against tech, but **5/32 against none**; conflating them hides tier-1 inactivity | Label comparator in any handoff; use B-2's per-seat `tech1` tables, not the timing-table win column | C0/C1 below; no economic effect from relabelling |
| **DMS expansion-only gate leaves paid controls unused — policy** | `packages/test-harness/src/tech-player.ts:119-130,271,296-305`; `packages/test-harness/src/service2-player.ts:23-58` | Two sales × 8 capacity = 16; reserving one sales worker for an expansion leaves 8 < 12 home partners. Starter-state modeled DMS expansion gain is **zero**. service2 replaces staffing, rather than deliberately adding expansion staff | Price one feasible expansion/staffing plan from observed demand, including hire delay/wages, or one bounded SKU-price use case; keep engine caps and common base orders | C2; count actual DMS control commands and their incremental contribution, not ownership |
| **Several tier-1 families have no return under this trial/policy — policy** | `packages/test-harness/src/tech-player.ts:233-275`; `packages/test-harness/src/experiments/beta-common.ts:85-88` | HRMS1 has no standalone valued use; Anti-DDoS/WAF have zero risk benefit with risk removed; ERP/WMS/TMS are tier 2 even at 1★ | Keep useful-only purchasing; report family-tier coverage honestly; do not force inert purchases or call a tier-1 portfolio a per-family trial | C1/C2; dedicated risk experiment for security |
| **Live passive economics exceed operating scale — content** | `packages/content/src/beta-tech.ts:82-93,106-108,246-280`; `packages/content/src/an-phu-beta.ts:243-260`; `packages/test-harness/src/tech-player.ts:246-267` | At illustrative bases below, CRM gross 0.300M/w equals its current fee; TMS gross 0.140M/w < 0.500M fee. WMS/Camera/RPA likewise have weak current returns | First isolate CRM **15M/300k → 1.5M/30k**; use existing full T367 as a diagnostic, not proof every discount is required | C1, then owner-added single-family copied-catalogue comparison; C3 for global balance |
| **Annual projection is not six-week payback; proxies can misprice CRM — policy** | `packages/test-harness/src/tech-player.ts:39-41,73-79,259-275`; `packages/sim-core/src/round.ts:1405-1423` | At W2, P=15M/f=0.3M accepts gross >0.6M/w over 50 weeks, while six useful weeks require ≥2.8M/w. Delivered/sold scopes are not actual allocated repeat orders; whole-pack rounding and credit occur downstream | Add exact owner-visible activity/rejection telemetry before changing valuation; distinguish remaining-match positive return from six-week suitable-SKU payback | C1 decisions; exact repeat-allocation/family cash-flow capture requires an owner change, no existing flag supplies it |
| **No 3★ partly follows rational marginal valuation — policy/content, not proven engine blockage** | `packages/test-harness/src/tech-player.ts:238,260-290`; `packages/content/src/beta-tech.ts:88-90`; `packages/contracts/src/tech.ts:140,147,157` | DMS/ERP upgrades unvalued; HRMS stops at 2★. CRM alone is **92/95/95%**, so 2→3★ retention gain is zero. Current TMS3 adds only 0.2625M/w at 17,500 packs, versus +1M/w upkeep | Do not buy zero-return stars for a timing statistic. Lower justified passive costs first; separately assess focused, positive-marginal WMS/TMS paths | C1 five-arm comparison; keep gate-off/focus-15 blocked |
| **T367 changes the opponents too — content/NPC policy** | `packages/test-harness/src/experiments/beta-tech-value.ts:367-384`; `packages/sim-core/src/npc/utility-v3-compose.ts:226-260` | Cheaper WMS/TMS and search can make NPC purchases viable in both none and tech matches. NPC estimates omit CRM/Camera/RPA/ACTIVE gains, unlike the player | Keep catalogue match-wide and remeasure NPC profiles; do not report full T367 minus current as a player-only price effect | C1 plus C3; use identical source/seed/model across catalogue contrasts |
| **Acquisition gates are real, but skip-frequency attribution is missing — policy/measurement** | `packages/test-harness/src/tech-player.ts:139-181,201-235,272-294`; `packages/sim-core/src/tech/equipment.ts:79-107`; `packages/sim-core/src/tech/lifecycle.ts:201-218` | 11/32 tech and 22/32 tech1 have no purchase. Export does not say how many were cash-, offer-, or gain-blocked. Inapplicable families are filtered before decision logging | Use existing `--decisions`; inspect `BLOCKED.detail`, `NO_OFFER`, `NOT_PROFITABLE`, `NO_LIVE_GAIN`, `PATH_UNFUNDED`; instrument prefilter exclusions only if needed | C1/C2; never infer exact rejection percentages from aggregate P&L |

## Tier-1 arithmetic: benefit, fees, acquisition and payback

### Definition and representative operating scale

Use GDD §5.4: **payback = acquisition / positive weekly net benefit**, net = gross benefit − recurring fee; otherwise no finite payback. For benefit starting the following week, purchasing at elapsed 0 also incurs one prepaid fee. After six useful weeks, this lifecycle has charged seven fees, so a conservative elapsed-six screen is **6g ≥ P + 7f**. Final-week upkeep is omitted by the engine (`packages/sim-core/src/tech/lifecycle.ts:201-211`). Tables show steady-state payback; waiting, search, expansion cost and startup fees are additional, not omitted claims about measured payback. Actual fees can fall with vendor discounts.

Representative **archetype, not a measured median seat**: two warehouse workers × 1,250 packs/day × 7 = **17,500 packs/week**, two sales × 8 outlets/day, 12 starting partners. Sources: `packages/content/src/an-phu-m1.ts:637-661`, inherited by `packages/content/src/an-phu-beta.ts:243-245`, and `packages/content/src/beta-regions.ts:125`. For CRM choose 15,000 eligible *pre-retention* allocated repeat packs/week and contribution 1,000 VND/pack: baseline retained deliveries 13,500, unretained contribution base **15M/week**, incremental CRM1 packs **300**, spare picking capacity 4,000. The chosen margin/activity is an explicit suitable-seat assumption, not recovered from aggregate revenue; the existing T367 arithmetic fixture also uses a 15M CRM contribution base (`packages/content/test/beta-tech.test.ts:276-293`).

| Tier-1 family, 1★ | Current P / weekly f | Gross g/week at this archetype and policy | Weekly net and static payback | Gross needed for six useful weeks including startup fee | T367 / limit |
|---|---|---|---|---|---|
| **DMS** | **3M / 40k** shop; **3.75M** direct | **0** when expansion staffing/headroom checks fail. For a feasible plan: incremental delivered packs × contribution, less incremental operating costs; not a passive revenue buff | At g=0: −40k/w, **no payback**. At conditional g=600k/w: net 560k, **5.36 weeks** shop / **6.70** direct, **before** expansion/search/delay | **546,667/w** shop; **671,667/w** direct, before expansion/hire costs | Unchanged. At 500 VND/pack, shop hurdle alone needs ≈1,094 additional packs/week; one training/pricing/expansion decision must actually earn it |
| **HRMS** | **3M / 40k** shop; **3.75M** direct | **0** for unchanged home-region hiring; that is already free. Tier-1-only excludes the 2★ training path | −40k/w, **no payback** for an idle 1★ license | Same **546,667 / 671,667 per week**, but no valued standalone use in this policy | Unchanged. Wage/transfer decisions may add value; none is priced here. HRMS2 is a different investment path, not HRMS1 passive ROI |
| **CRM** | **15M / 300k** | **300k/w** = 15M × 2pp; only fulfilled incremental repeat allocations count | net **0**, **no finite payback**. At lower repeat business or binding headroom, worse | **2.85M/w** gross, equivalent to **142.5M/w** eligible unretained contribution at +2pp | T367 **1.5M / 30k**: net **270k/w**, static **5.56 weeks**; elapsed-six check 1.8M ≥ 1.71M. Threshold becomes **14.25M/w** eligible contribution |
| **Anti-DDoS** | **10M / 150k** | **0**: risks removed; buyer opens no D2C channel | −150k/w, **no payback** | **1.841667M/w** gross; at 40% mitigation requires ≈**4.604167M/w** eligible expected impact before defense | T367 unchanged. At security 25% / 12.5% of P **and fees**, required eligible impact is ≈1.151042M / 575,521 per week, still **absent here** |
| **WAF** | **10M / 150k** | **0**: no enabled web-incident risk to reduce | −150k/w, **no payback** | **1.841667M/w** gross; at 35% prevention requires ≈**5.261905M/w** eligible expected web loss | T367 unchanged. At security 25% / 12.5% P and fees, eligible expected-loss hurdle ≈1.315476M / 657,738 per week, still **absent here** |

Tier-1 prices/effects: `packages/content/src/beta-tech.ts:67-90,115-120,246-280`. Free versus paid DMS/HRMS gates: `packages/sim-core/src/tech/dms.ts:286-290,387-423,563-604`; `packages/sim-core/src/tech/hrms.ts:377-379,488-541`. None of these ACTIVE permissions is a content-tunable passive multiplier (`packages/contracts/src/tech.ts:24-39,104-120`). Security expected-loss formulas are linear diagnostic thresholds, **not** measured attack frequency, immunity or B-8 pass predictions.

CRM's actual consumer floors **each newly allocated repeat outlet/SKU/company request**, then applies credit headroom (`packages/sim-core/src/round.ts:1405-1423`). Thus 300 packs/week assumes eligible quantities large enough for rounding, sufficient inventory/sales/credit and realizable margin. The buyer instead estimates repeat allocations from prior sold-and-delivered scopes, divides by current retention and caps by spare pick capacity (`packages/test-harness/src/tech-player.ts:259-267`). This can over- or under-estimate the true base. Missing exact repeat allocations prevents a numeric claim about the typical *observed* seat or its causal payback.

### Why full-tech also needs content attention

The following non-tier-1 examples explain the mixed arm, not the tier-1 gate. They use the existing suitable-base fixture at `packages/content/test/beta-tech.test.ts:276-306`; they are not cloud measurements.

| Family / illustrative base | Gross benefit/week | Current P / f → static payback | T367 P / f → static payback |
|---|---:|---|---|
| WMS, saturated 17,500 picking; 875 extra packs × 500 VND contribution; stock-backed demand | **437.5k** | 20M / 500k → **none**, net −62.5k | 2M / 50k → **5.16 weeks** |
| TMS, 17,500 GT deliveries × 100 VND freight × 8% | **140k** | 20M / 500k → **none**, net −360k | 500k / 40k → **5 weeks** |
| Camera AI, 250M usable warehouse book value × 0.2% theft × 20% reduction | **100k**, before whole-pack loss rounding | 20M / 300k → **none**, net −200k | 500k / 10k → **5.56 weeks** |
| RPA, 50 charged orders × 10 minutes × 500 VND × 10% workload reduction | **25k** | 20M / 300k → **none**, net −275k | 100k / 5k → **5 weeks** |

WMS additionally saves receiving damage, approximately **0.075% of received book cost** (0.5% × 15%) before integer pack rounding; ordinary expiry is not process loss. Nonbinding picking makes its capacity benefit zero. TMS needs **>62,500 delivered packs/week** just to cover current upkeep, versus two workers' 17,500 baseline. RPA needs **>600 actual charged orders/week** just to cover current upkeep. These are structural content hurdles, not reasons to expand the effect scopes to all freight, payroll or spoilage.

HRMS training is a separate expensive path: shop 1★+2★ purchases **9M**, one warehouse course **800k**, HRMS2 fee **80k/week**, plus training downtime and waiting for the upgrade. One worker's +10% skill adds **875 packs/week** before other bottlenecks, not 1,750 for two workers; at 500 VND/extra pack gross is 437.5k/w and simple acquisition+course payback is **9.8M / 357.5k ≈27.4 useful weeks**, before downtime. Terms: `packages/content/src/beta-operations.ts:64-67`, `packages/content/src/an-phu-beta.ts:243`, `packages/test-harness/src/tech-player.ts:104-118,268-277,313-315`. Do not infer HRMS1's six-week return from a profitable long-horizon HRMS2 purchase.

## Why the ties and missing stars are not evidence for removing engine gates

1. **Common operating baseline is already repaired.** `techPlayer` calls service2 with actual state/cash (`packages/test-harness/src/tech-player.ts:139-142`), then reserves fixed obligations, due payables, equipped upkeep, two payrolls, pending/new POs and funded hires for discretionary spending (`:131-181`). The historical T364 reduced-cash bug must not be offered as a current fix. Preserve those protections; a `BLOCKED` purchase is not proof the reserve is wrong.
2. **DMS is structurally hard to use at the starter staffing.** With 12 home partners, leaving one of two sales workers behind fails `1 × 8 ≥ 12` (`:128`). A target requiring two sales workers fails `requiredSales < sales` (`:122`). service2 normally restores the starting workforce rather than grows a cross-region team (`service2-player.ts:54-55`). The buyer neither budgets incremental expansion hires nor tries SKU pricing/discounts. This is a conservative policy restriction, not evidence the engine could never run an expansion. Temporary staffing/history differences need decision traces before attributing a particular seat.
3. **Only two tier-1 candidates can produce a positive modeled gain.** The branch for HRMS requires `!tier1Only` and positive training gain; no branch prices security, data or new ERP (`tech-player.ts:246-275`). W1 has no prior report, so everyone skips (`:39,272`). `tech1` also forbids repurchases and rerolls (`:28,233-235`).
4. **An offer is necessary for passives.** Quotes on `NO_OFFER` rows are not purchasable inventory; ACTIVE first-copy direct purchases alone have a fallback (`:221-228,279-285`). Default tech does not reroll (`:293-294`). Price cuts cannot repair zero gain, missing exposure, missing offers or exhausted protected cash. Applicability filtering at `:201-203` happens before logging, so an absent family row is not itself a `NO_OFFER` count.
5. **Prerequisites/slots/suspension remain authoritative.** Equipped, enabled, applicable, unsuspended products and valid prerequisites determine effects (`packages/sim-core/src/tech/equipment.ts:79-107`); equipped inert products can still be billed (`packages/sim-core/src/tech/maintenance.ts:14-45`). Five tier-1 families have no DWH/history prerequisite; Forecast/iPaaS gates cannot directly explain the tier-1 no-buy counts. Four starting slots can block a larger portfolio, but no evidence here counts slot-blocked runs. The policy buys no IT-capacity upgrades.
6. **Most valued paths deliberately stop before 3★.** DMS/ERP upgrades and HRMS beyond 2★ are unvalued; CRM's 90% base + 5pp already hits the 95% cap at 2★. The gate opens at W10, leaving many later rounds; removing it does not manufacture positive CRM3 or HRMS3 returns. Focus targets an already-owned SKU, cannot obtain the first copy, and chooses one path (`tech-player.ts:288-290`). A positive pre-price valuation can also hold focus even when the upgrade fails the profitability check (`:274-275`), so no 3★ alone does not identify unlucky offers.

## Smallest fix sequence and expected outcomes

**Predictions below are conditional planning estimates, not measured B-2 shares.** From 10/32 wins, the 55–70% band corresponds to **18–22/32** in this sample. If existing wins/losses stayed fixed, converting 8 of 11 ties to wins reaches **18/32 = 56.25%**, and converting all 11 reaches **21/32 = 65.625%**. These are arithmetic requirements, not proof a change can achieve them. T367 may also change existing winners and opponents.

1. **Policy/reporting — zero economic change:** correct the comparator and collect `--decisions`. Expected replay share remains **31.25%** with unchanged content/source/seed; payback unchanged. Separate NO_LIVE_GAIN, NOT_PROFITABLE, NO_OFFER and cash/slot BLOCKED details, by family/seat/week and first purchase. Record prefilter exclusions and expansion subconditions only in a subsequent owner-approved telemetry patch if current traces are insufficient. Do not tune on guessed rejection frequencies.
2. **Content — smallest economic treatment:** keep effects unchanged and test **CRM P=1.5M, f=30/60/120k** first, exactly the already-defined candidate row. At the explicit suitable base above, expected CRM1 static payback **5.56 weeks**, elapsed-six screen passes; at zero headroom/low activity it remains uneconomic. This can turn NOT_PROFITABLE into BOUGHT but cannot fix NO_LIVE_GAIN/NO_OFFER. Full T367 is the immediately runnable benchmark; a CRM-only experiment copy needs a small owner change. Desired B-2 outcome is 55–70%, but a defensible population forecast is **not identifiable** from these exports. Do not claim that 55–70% is an expected measured result or that every tier-1 SKU now pays back.
3. **Policy — fix remaining DMS inactivity, only if traces justify it:** value one actual paid control path. For expansion, include the extra sales hire(s), wages, lead time, capacity and expansion cash; do not merely delete staffing constraints or spend protected replenishment cash. Alternatively, use existing DMS1 SKU pricing/discount commands where prior public/own observations support positive incremental contribution; leave identical service2 orders/control price-index baseline intact. Acquire only when the actual funded plan pays. A DMS shop purchase needs gross ≥546,667/w for six useful weeks **before** expansion/hiring costs; direct needs ≥671,667/w. A feasible plan clearing the fully loaded hurdle can have ≤6-week payback; one that does not must stay a no-buy. For a successful combined fix, the conditional 18–21/32 tie-conversion band above is a useful planning goal, not a promise.
4. **Content — only then broaden to WMS/TMS/Camera/RPA rows from T367 if required:** their illustrative paybacks become roughly **5–5.56 useful weeks**, with startup-fee checks also passing the fixture's six-week screen. Their family tiers do not change. Expect broader positive full-arm opportunities and potentially more 3★ upgrades; magnitude of B-2 share and first-3★ week needs cloud data. Do not add universal six-week pressure to HRMS1/security/information licenses lacking a suitable use case.
5. **Engine — no effect/gate rewrite warranted:** existing consumers work. If exact eligible repeat orders/receipts/admin counts are required to establish family ROI, add backward-compatible own-event telemetry, not a new economic effect. Such telemetry alone should change **neither B-2 share nor payback**. Treat frozen timing, caps, integer rounding, validation and cash accounting as invariants.

### B-7, B-8 and NPC guardrails

- **B-7:** retained export `summary.md:78-85` preserves the negative reference sign today: asset P&L 10/32, expense P&L 6/32; score wins 11/32 and 7/32 respectively under all three weight vectors. This is not a recommendation to keep tech losing. Re-score every changed policy/content cohort under all six combinations. A successful new positive B-2 reference must remain positive under expense accounting and score weights; asset P&L wins can coexist with negative purchase-expensed returns when gains do not cover acquisition. Never retune score weights to rescue a poor purchase. Frozen pars and acquisition/fees must remain internally consistent; do not subtract fees twice.
- **B-8:** security families must not inherit a blanket B-2 price cut. Full T367 changes **no security family P/f**, but does lower shared rerolls **5M →175k** (`packages/content/src/beta-tech.ts:259-280`). Default tech player never rerolls, so a reroll-only reduction has **zero direct player search effect in this arm**; NPC search and B-8 defense acquisition can still change. B-8 candidate security scaling is a separate **12.5–25% of both purchase and weekly fees**, with reroll 175k. Current 25%/card-fee×2 cell is **−3.1M…+2.1M**, not a confirmed pass; ×4 is **−1.9M…+7.1M** and base player wins move 46→39/48 (`docs/content-beta/risk-arms.md:178-189`). Reconfirm top-two net CI/compliance and cards-off per-profile shift ≤10pp before adoption. Security scaling must be match-wide, not treatment-only (`packages/test-harness/src/experiments/beta-risk.ts:131-146`). A risks-off B-2 run cannot decide security ROI.
- **NPCs:** utility-v3 currently supplies WMS/TMS estimates only (`packages/sim-core/src/npc/utility-v3-compose.ts:226-260`); it does not gain CRM/Camera/RPA/ACTIVE valuations when their prices fall. Thus broad T367 can create asymmetric opportunities and change profile balance. Keep catalogue global in each paired run; rerun the current service2/public-best/rotated-profile strength protocol on source revisions with the proposed catalogue wired consistently. Do not grant NPC money/stars or silently rewrite their strategy during the price contrast. Re-measure seat pars only in a separately labelled follow-up, not inside the B-7 accounting perturbation.

## Cloud confirmation flags — handoff only, not executed

Use the **direct source entry**, serial per process; it inserts the `beta-tech-value` positional internally (`packages/test-harness/src/experiments/beta-tech-value.ts:423-465`). Do not add that positional, `--threads`, `--weeks`, `--risks`, a made-up policy flag, or gate-off/focus-15. Shared experiment CLI does not accept these tech-specific selectors. Run from a trusted installed cloud checkout at a published revision, not locally. Bound shards to the cloud time limit; example uses two seeds/four seats per shard. Repeat seed starts 1/3/5/7 for attribution to the supplied sample, then 9+ for held-out confirmation, with distinct output directories.

### C0 — inspect/merge existing checkpoints, no new match

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --summarize CLOUD_CURRENT_S0 CLOUD_CURRENT_S1 CLOUD_CURRENT_S2 CLOUD_CURRENT_S3 --output-dir results/r24/current-merged
```

Requires the original `.match.json` files; local CSV/summary alone cannot reconstruct raw B-7 scoring inputs or decisions. It will not invent decision rows absent from the original run.

### C1 — current versus existing full T367; purchase and pricing diagnosis

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1 --seeds 2 --seed-from 1 --seats 4 --npc-model utility-v3 --catalogue current --decisions --output-dir results/r24/current-s0
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1 --seeds 2 --seed-from 1 --seats 4 --npc-model utility-v3 --catalogue t367 --decisions --output-dir results/r24/t367-s0
```

Measure paired profit/score/cash, no purchases, acceptance reasons, family/star/price/fees, first purchases, use of controls and censored payback. `--decisions` currently records quoted gain/price/surplus and authoritative rejection detail, **not** exact family cash-flow attribution or every expansion gate. Merge each catalogue's compatible shards separately; **never merge current and T367 checkpoint identities**. All six B-7 re-scores are produced automatically by the checkpoint summary (`beta-tech-value.ts:341-355`).

For upgrade/search confirmation, repeat a bounded shard with:

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 1 --seats 4 --npc-model utility-v3 --catalogue t367 --decisions --output-dir results/r24/search-s0
```

A **CRM-only**, **reroll-only**, or other single-family price ablation is **not selectable today**: only `current|t367` exist (`beta-tech-value.ts:112-119,367-369`). Owner must provide validated experiment-only content copies/selection, then repeat identical C1 flags with the approved selector; do not invent a flag or describe the bundled T367 contrast as isolation of CRM or rerolls.

### C2 — changed DMS buyer / exact activity telemetry

After a separately reviewed policy/telemetry revision, rerun C1 with `--catalogue current` to isolate policy versus current source, then with T367 if testing the combination. Use identical seed/seat/model/arm options on both revisions; no existing `--policy` flag selects the revision. Source/content identity will change, so summarize each revision separately and compare matched seed/seat exports externally. Include actual DMS price/discount/expansion commands and realized incremental cost/gain; family-level exact ROI remains an owner telemetry requirement, not output promised by `--decisions`.

### C3 — B-8 security/search and global NPC checks

Existing match-wide B-8 flags allow this confirmation; repeat at security cost 1250 versus 2500 bps, and keep card-fee×2/×4 sensitivity separately labelled. The following 48-seed wave must itself be sharded to fit budget. Do not assume the existing straddling CI is a pass.

```sh
npm run experiment -w packages/test-harness -- beta-risk --arms defense-1,cards-off --seeds 48 --seed-from 49 --weeks 26 --seats 8 --reroll-cost-vnd 175000 --security-cost-bps 2500 --card-fee-x 2 --output-dir results/r24/risk-c2500
```

For an adopted proposed catalogue, run the same NPC protocol on baseline and candidate published revisions:

```sh
npm run experiment -w packages/test-harness -- beta-npc-strength --seeds 16 --player service2 --player-seat public-best --npc-model utility-v3 --rotate-profiles --output-dir results/r24/npc
```

The NPC runner has **no `--catalogue t367` selector**; it needs content consistently wired on the candidate revision or an owner-approved experiment seam. Likewise `beta-risk` does not select the whole T367 business catalogue: the existing flags independently confirm security/reroll scaling, while full joint business+security effects require a candidate revision. Confirm profile distribution, bankruptcies and acquisition compliance as well as headline player wins. Do not pool 26/52-week, v2/v3 or differing source/content cohorts.

## Handoff and verification

- **Task:** R24 read-only technology-value review; findings, tier-1 arithmetic, minimal policy/content sequence and cloud confirmation flags supplied.
- **Files changed:** `docs/reviews/r24-tech-value.md` only. Caller/fixture/export reach mapped above: `techPlayer` → direct/shared Beta runner; `betaTech`/`betaTechT367` → match-wide content; authoritative tech/round consumers and utility-v3 estimates; existing `tech-player`, `beta-tech-value(-arms)`, `beta-tech` and T352 consumer test sources inspected. No caller/test/export changes needed for a report.
- **Tests run and result:** **Not run — documentation-only, read-only review; no test summary or simulation PASS claimed.** No cloud job launched. Existing export/test-source evidence is explicitly distinguished from newly executed verification.
- **Known limits:** No retained decision columns/checkpoints/provenance beside the local export; no exact per-seat cash/offer/prerequisite rejection counts or causal family ROI. Representative margins/activity and conditional share arithmetic are not measurements. Full B-2/B-7/B-8/NPC acceptance is not established by this review.
- **Requests to other owners:** coordinator/harness owner: fetch original cloud checkpoints/decisions, preserve comparator labels, approve single-family ablations and exact own-activity/control telemetry; content owner: evaluate CRM-only then broader T367 without changing security implicitly; NPC/risk owners: confirm global balance and B-8 candidates separately. No dependency, schema, production-code, commit or push request is implemented here.
