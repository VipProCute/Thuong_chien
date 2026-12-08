# T341 / T347 — channel-build smoke (M10 / B-10)

The T341 sections below are historical pre-change evidence. T347's content candidate, fresh diagnosis and before/after results are recorded at the end; historical null blockers are not descriptions of the current candidate.

## Configuration and interpretation

- One paired seed (`1`), 52 weeks, Beta content, seven `utility-v3` NPCs, `logit-v3`, integer prices, neutral capacity, v2 state/scoring. Events/seasons/risks off to isolate channels.
- Default seats: the first offered region for each of **C10, C11, C15, C07**, taken from `eligibleSeats`. **C07** is the suitable ambient/large-pack online comparison. The brief's C06/C14 suggestion conflicts with the contract and O03: both categories are explicitly online-excluded. No eligibility override is used.
- All arms use the shared `servicePlayer` algorithm at **p100-c14**, with the existing `channelPlayer` prerequisite-tech buyer. The GT control also buys those prerequisites (DMS/ERP/TMS2 and CRM1 where online-eligible), so this isolates channel decisions rather than comparing channel+tech against no-tech. Actual available cash changes later PO amounts and purchases.
- **GT-only:** never opens an extra channel. **Chain:** cheapest compatible staffed regional site, then 100% owned allocation and explicit zero GT delivery limits after activation (GT before activation; existing third-party shelf stock may still sell out). **Hybrid:** same site, marketplace and D2C when allowed; equal GT/owned/eligible-online shares. Publicly occupied sites are excluded before reserving capex. This reuses the existing one-site policy, not an optimized multi-store network.
- Hybrid equal shares are the **commanded mix weights**, not guaranteed realized throughput: the engine serves signed GT commitments before owned/online stock and picking. No market/capacity behavior is changed by this experiment.
- Unlock = actual first OPEN activation week, not signing or theoretical gate week. Unopened = `null`. The CSVs retain weekly profit, cumulative investment/fees/contribution, earliest minimum cash, unlocks, bankruptcy and state hashes.
- Minimum cash includes initial cash (week 0) and daily closing cash reconstructed from the ledger, reconciled to weekly engine cash. It is not an intraday liquidity bound.
- Profit is ledger P&L (including online setup and tech upkeep; fixed/tech purchases remain assets). Channel capex is site capex plus online setup. Fees include site rent/other fixed costs, online fixed and per-order fees, net of refunds; setup is reported under capex, not charged twice in fees.
- Payback = first OPEN week in which cumulative owned+online contribution covers cumulative channel capex. Contribution deducts COGS, channel fees, store fixed costs and owned spoilage; excludes setup (already in capex), shared payroll/logistics and prerequisite tech. Tech spend/fees are separate diagnostics. Earlier recovery remains recorded after a later loss. No opening/no recovery = `null`, not week 53 or zero.
- Viable share uses exactly profit > 0 and no canonical sticky insolvency. **Realized-build counts are separate**: a profitable arm that never opened its intended channels is not M10 build evidence. Hybrid realization requires owned plus at least one online channel where online is eligible (owned suffices for excluded C15); an online opening alone does not prove online sales/profitability.
- Paired wins compare total net profit strictly against GT at the same seed/seat, with ties in the denominator. Wilson 95% intervals are per-seat seed diagnostics; `ALL` pools correlated seats and is descriptive, not independent-seed inference. Payback medians condition on recovery.

## Local run

```sh
npm run experiment -w packages/test-harness -- beta-channels --seeds 1
```

Completed on **2026-12-05**, base revision `29fdf90`, contracts `0.12.8`, Node `v25.0.0`, four workers; **2,357,539 ms (39.29 minutes)**. Summary line: `beta-channels: 1 seeds, 4 seats, 12 runs, 624 weekly traces`. Exit 0 means the experiment completed, **not** that M10/B-10 passed. Earlier interrupted development runs are not used as evidence.

Effective content SHA-256: `4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7`.

### Seed 1, W52 outcomes

All four seats are in **industrial**. Money is integer VND. `Cash @ W` is the earliest daily-closing minimum and its week. GT unlocks in W1 for every arm; marketplace never opened in any run. `null` means unopened/unrecovered, not zero.

| Category | Arm | Net profit VND | Minimum cash VND @ W | Owned / D2C unlock W | Channel capex VND | Channel fees VND | Payback W | Bankrupt | V2 score / rank |
|---|---|---:|---:|---|---:|---:|---|---|---|
| C10 | GT-only | -384,877,166 | 0 @ 18 | null / null | 0 | 0 | null | yes | 1,416 / 8 |
| C10 | Chain | -631,281,726 | 0 @ 31 | 13 / null | 60,000,000 | 240,000,000 | null | yes | 1,252 / 8 |
| C10 | Hybrid | -527,953,392 | 0 @ 34 | null / 4 | 20,000,000 | 98,000,000 | null | yes | 1,284 / 8 |
| C11 | GT-only | 321,939,516 | 43,556,220 @ 2 | null / null | 0 | 0 | null | no | 7,361 / 8 |
| C11 | Chain | -511,859,444 | 0 @ 13 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 1,369 / 8 |
| C11 | Hybrid | -651,159,924 | 0 @ 13 | 11 / 4 | 80,000,000 | 350,000,000 | null | yes | 1,347 / 8 |
| C15 | GT-only | 1,350,573,236 | 25,030,836 @ 6 | null / null | 0 | 0 | null | no | 18,230 / 1 |
| C15 | Chain | -737,164,604 | 0 @ 25 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 2,594 / 8 |
| C15 | Hybrid | -848,073,764 | 0 @ 19 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 1,903 / 8 |
| C07 | GT-only | 336,820,392 | 294,064,612 @ 9 | null / null | 0 | 0 | null | no | 7,349 / 8 |
| C07 | Chain | -615,094,648 | 0 @ 27 | 11 / null | 60,000,000 | 252,000,000 | null | yes | 1,337 / 8 |
| C07 | Hybrid | -735,279,860 | 0 @ 23 | 11 / 4 | 80,000,000 | 350,000,000 | null | yes | 1,311 / 8 |

### Per-arm smoke summary (four correlated seat observations, one seed)

| Arm | Median profit VND | P10 profit VND | P90 profit VND | Viable | Intended build realized | Median payback | Paired wins vs GT | Wilson 95% (descriptive pooled seats) |
|---|---:|---:|---:|---|---|---|---|---|
| GT-only | 329,379,954 | -384,877,166 | 1,350,573,236 | 3/4 (75%) | 4/4 | null | control | n/a |
| Chain | -623,188,187 | -737,164,604 | -511,859,444 | 0/4 (0%) | 4/4 | null | 0/4 (0%) | [0%, 48.99%] |
| Hybrid | -693,219,892 | -848,073,764 | -527,953,392 | 0/4 (0%) | 3/4 | null | 0/4 (0%) | [0%, 48.99%] |

For **each seat**, chain and hybrid have 0/1 paired wins; their seed-based Wilson 95% interval is **[0%, 79.35%]**. Per-seat median/P10/P90 all equal that arm's single profit shown above. Neither these very wide intervals nor the pooled seat interval establish a release balance result.

### Why the builds fail in this smoke (not a tuning change)

- **Store gates were reachable:** all chain arms signed one site, with no unsigned/lost bids. Owned activation was W11, except C10 W13. All terminal equipped portfolios retained DMS2/ERP2/TMS2, plus CRM1 in C10/C11/C07. These are equipped-star diagnostics, not a claim that effects remained unsuspended after insolvency.
- **Fixed store cost exceeds measured contribution:** each site costs **60M** to open and **6M/week** thereafter. Chain fees were **240M–252M**; chain channel contribution after those costs was **−120,341,004 (C10), −89,762,240 (C11), −134,853,920 (C15), −157,006,240 VND (C07)**. Even before recovering capex, the store contribution is negative. All four chain arms exhausted cash and became canonically insolvent. Hybrid channel contribution was also negative: **−98M, −210,464,880, −264,294,920, −268,460,670 VND** respectively. No payback crossing occurred in the weekly traces.
- **Online is blocked, not economically calibrated:** C10/C11/C07 hybrid activated D2C in W4, but all marketplace opening attempts were rejected for `Unresolved online content: weeklyFixedVnd`, and online mixes were rejected for `Online fulfilment content is unresolved`. Each paid **20M setup + 49 × 2M weekly fees = 118M VND**, with **zero completed online orders and −118M online contribution**. C10 hybrid never opened its store and is not a realized hybrid build. C15 correctly made no online opening attempt. **No suitable-category online profitability or small-order freight-loss evidence was produced.** Zero small-order loss counts with zero orders do not satisfy B-10.
- **Prerequisite cost is visible in the control:** every eligible-category arm bought **195M** of tech assets; C15 bought **180M**. GT-only tech fees were **147.8M (C10), 161M (C11), 146M (C15), 161M VND (C07)**. C10 GT-only itself lost money and became insolvent; this is not a no-tech GT viability benchmark. No grants or cross-arm cash compensation were used.
- **Scope of the conclusion:** this policy/seed/seat sample provides **no viable chain or hybrid observation** and leaves M10 unproven. It does not prove that no other seed, region, multi-site strategy or operating policy can work. B-10 remains blocked by production null costs; no engine, contracts, content or gate status was changed to rescue the result.

Artifacts (generated, not committed): `packages/test-harness/results/beta-channels/{rows.csv,weekly.csv,summary.json,manifest.json}`. The manifest retains effective config, exact seeds/seats, content hash, harness source hashes, git revision and contracts version.

## Historical T341 online content blockers (resolved by the T347 candidate)

At the T341 snapshot, production marketplace `weeklyFixedVnd` is `null`; both online channels' packing, seller shipping, returns, marketing and delivery fields remain `null`; D2C COD fields are also unresolved. These are **unknown**, never zero. The experiment records authoritative command rejection reasons and never replaces them with unit-test terms.

Small-order measurement uses completed one-pack online orders, snapshot COGS including lot remainder, and actual fulfilment fees; returned orders exclude refunded platform/payment fees. An absent order/loss example is `null`, not evidence that freight is free or that online is profitable. The focused test has synthetic, explicitly test-only terms to prove loss arithmetic; that is not production B-10 economic evidence.

## Local verification

- `npm test -w @tc/test-harness -- test/beta-channels.test.ts`: `Test Files 1 passed (1)`; `Tests 10 passed (10)` (108.59 s). Covers 1 seed × 4 weeks for all arms, shared service/pricing, gated channel mixes, real CRM offers, payback censoring, one-pack freight/COGS arithmetic, summary counts/percentiles/Wilson bounds and missing-pair rejection. Additional resolver proof checks zero GT shipment with positive owned stock after chain activation; occupied-site regression checks no phantom operating-cash reservation.
- `npm test -w @tc/test-harness -- test/channel-player.test.ts`: `Test Files 1 passed (1)`; `Tests 12 passed (12)` (10.47 s). Existing default callers retain their behavior.
- Root `npm run typecheck`: **exit 0**, all seven workspaces completed without diagnostics. An earlier attempt hit its 10-minute limit under concurrent smoke load; the longer rerun completed.

## Coordinator / Kaggle follow-up (not run locally)

From the repository root in the prepared Kaggle environment with dependencies already installed:

```sh
npm run experiment -w packages/test-harness -- beta-channels --seeds 20 --seed-from 1 --seats default --output-dir /kaggle/working/beta-channels-20
```

For an explicit offered-seat list, use comma-separated IDs, e.g. `--seats industrial-C10,industrial-C11,industrial-C15,industrial-C07` if those IDs remain offered in that content version. The current root experiment CLI defaults to two worker threads locally; set `TC_THREADS` to the prepared Kaggle worker budget to override it (T341 historically used four). Shard disjoint seed ranges/output directories across Kaggle jobs if needed, preserving each seed's complete three-arm pairing. Run the 20+ seed confirmation **after online content is resolved**; repeating null-blocked dispatch cannot establish B-10. No engine/content tuning or gate-status edits belong to T341.

## T347 — cost/throughput candidate and new diagnosis (2026-12-05)

Scope remains the same paired p100-c14 `channelPlayer` policy, offered seats and seven `utility-v3` opponents. The policy, GT terms, prices, tech prerequisites, online eligibility/reach, market model, engine and contracts are untouched. [The appended T347 decision record](decisions.md#t347-candidate-record--online-costs-and-owned-store-economics-2026-12-05) contains the single old → new table and provenance for every resolved online field and changed site value. These are **game assumptions, to measure**, not release balance approval.

### Fresh baseline: industrial-C11, seed 1

```sh
npm run experiment -w packages/test-harness -- beta-channels --seeds 1 --seats industrial-C11 --output-dir results/beta-channels-t347-before
```

Completed in **462,083 ms (7.70 minutes)**, exit 0: `beta-channels: 1 seeds, 1 seats, 3 runs, 156 weekly traces`. Revision `24cd2c1`, contracts `0.12.8`, Node `v25.0.0`, four-worker limit (three jobs). Effective content SHA-256 **`4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7`**, exactly the T341 content hash. All three final profit/cash/payback results reproduce T341 exactly: GT **321,939,516**, chain **−511,859,444**, hybrid **−651,159,924 VND**. The executed output argument was package-relative `packages/test-harness/results/beta-channels-t347-before`; its nested output directory was moved afterward to `packages/test-harness/results/beta-channels-t347-before`. The command above reproduces that final location directly.

| Baseline chain term | W11 | W12–14, each week | Diagnosis |
|---|---:|---:|---|
| Owned packs sold | 436 | 336 | 48 packs/day in the steady period, versus a 300/day aggregate service ceiling. Sales are **not visits**. |
| Owned revenue VND | 9,417,600 | 7,257,600 | Realized mean sale price **21,600 VND/pack**, C11-01's unchanged p100 shelf price. |
| Owned COGS VND | 6,278,400 | 4,838,400 | Gross contribution **3,139,200 / 2,419,200 VND**. |
| Owned spoilage VND | 0 | 0 | No expiry explanation: C11's 730-day shelf life exceeds this 364-day match. |
| Closing owned shelf packs | 1,434 | 1,452 | Nearly full 1,500-pack shelf despite low realized sales; aggregate stock availability is not the problem. Per-SKU assortment/service admission is not exposed in this baseline. |
| Site rent VND | 1,800,000 | 1,800,000 | Included in, **not added to**, the next row. |
| Inclusive site fixed cost VND | 6,000,000 | 6,000,000 | **4.2M non-rent overhead** exceeds the entire steady gross contribution. Thus owned contribution is **−3,580,800/week**, before capex. |
| Company payroll expense VND | 9,000,000 | 9,000,000 | Two existing sales staff committed to the store; no extra site-specific wage charge is justified. Warehouse rent 2.1M and tech upkeep 3.3M also persist. |
| Whole-company weekly profit VND | −17,260,800 | −17,980,800 | Owned gross less site 6M and retained company overhead **14.4M**; cheaper capex alone cannot repair it. |

**Traffic / conversion / placement:** neither actual visits nor conversion probabilities/counters are exposed by the engine/report, so neither is invented here. The existing site already sits at the factory-gate cluster with **10,000 households** versus dorm's **8,400**. C11's source demand there is **7,800 potential packs/week across all sellers**, not store traffic or guaranteed sales. Zero regional distance penalty means moving the same site within its cluster does not buy extra attraction. Prices, wallets, no-buy and GT rivals remain unchanged.

**Why the capacity candidate as well as costs:** `round.ts` fills shared shelf space in catalogue order, then allocates the daily service allowance in proportion to stocked SKU quantities **before** household choice. A nearly full shelf with only 336 sales/week does not prove aggregate service saturation; it can still starve a desired SKU's admitted offer while slow stock occupies the budget. Site shelf **1,500→6,000** and service **300→1,500 packs/day** test this existing owned-only bottleneck. They do not multiply household demand or grant extra warehouse/picking/staff. Site capex **60M→20M**, fixed cost **6M→regional rent + 200k/week**, and staff **2 unchanged** remove unexplained duplicate overhead. Industrial rent stays **1.8M/week**. Whether that is enough must be judged from the actual after-run, not these capacity ceilings.

**Baseline instrumentation caveat:** the diagnostic rerun's new `ownedFixedVnd` column initially captured only the rent debit (1.8M), not its 4.2M `channel_fees` remainder. The 6M figure above uses the already-correct cumulative `channelFeesVnd` differences and the signed inclusive cost, not that mislabeled column. The candidate diagnostic sums both accounts. Baseline harness hashes were sampled at run end while measurement-only edits were in progress, so they are not an exact worker-source snapshot; the content hash, unchanged policy hashes, reproduced economic outputs and explicit column limitation are the baseline evidence. The candidate runner snapshots source hashes before launching workers; the coordinator must keep source/content pinned throughout the Kaggle run.

### Before / after measurement status

**Pending Kaggle.** Per the coordinator's latest T347 resume note (2026-12-05 afternoon), do **not** run `beta-channels` locally again. The coordinator stopped the local run and owns the four-seat seed-1 check and 20-seed confirmation after merge. No experiment was restarted in this continuation.

The earlier resumed candidate attempt used `npm run experiment -w packages/test-harness -- beta-channels --seeds 1` but did not complete within the 7,200,000 ms (two-hour) background limit. Its captured log contains W13 progress for C10 GT-only/chain/hybrid and C11 GT-only, but no `job=…/12` completion lines, final summary or newly written candidate artifacts. Progress logs contain no economic totals and do not establish a completed weekly trace set. The earlier attempt mentioned in the first resume note also left no usable candidate results.

`results/beta-channels/manifest.json` still identifies the **old** content SHA-256 `4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7` and older harness hashes. Its rows retain 60M site capex and null-cost blockers; they are **not T347 after results** and must not be paired against the historical T341 control as if they were. The runner writes artifacts only after all jobs finish; no candidate content hash or final profit/payback is inferred from the stale manifest.

All baseline rows below are the historical T341 seed-1 results above (C11 was also reproduced by the fresh baseline). Money is integer VND; “not measured” means no completed candidate W52 output, not zero or a failed-economics result.

| Industrial seat | Before GT profit VND | Before chain profit VND | Before hybrid profit VND | Before chain / hybrid payback W | After GT / chain / hybrid profit, cash, unlocks, payback, bankruptcy |
|---|---:|---:|---:|---|---|
| C10 | −384,877,166 | −631,281,726 | −527,953,392 | null / null | Pending Kaggle |
| C11 | 321,939,516 | −511,859,444 | −651,159,924 | null / null | Pending Kaggle |
| C15 | 1,350,573,236 | −737,164,604 | −848,073,764 | null / null | Pending Kaggle |
| C07 | 336,820,392 | −615,094,648 | −735,279,860 | null / null | Pending Kaggle |

**Acceptance remains unproven:** the short tests establish resolved-cost command behavior and controlled delivered one-pack freight losses, not a solvent chain/hybrid match, a single-store match payback, stable GT-only annual profits, or multi-seed online non-dominance. Do not label M10/B-10 passed or tune again based on this timeout. Coordinator must finish a pinned candidate run before judging those targets; the Kaggle command below retains complete pairings.

### T347 verification and handoff

The new content tests parse the production catalogue, assert that its fulfilment assumptions are resolved and positive, pin online and site values to the appended decisions table, and check C07-03's 6,500 VND one-pack shelf price cannot cover packing + freight before COGS/percentage fees. They also dispatch and deliver a one-pack order through the existing engine for each channel using production costs and real opening-lot COGS, asserting delivered loss and freight. These already-open fixtures use prepaid D2C, so losses are not artifacts of COD refusal/returns; they do not demonstrate opening reachability, sampled market baskets or multi-seed B-10 non-dominance. Marketplace marketing's resolved 2k field is inactive in the existing engine (only new D2C orders pay marketing); it is not included in marketplace loss arithmetic. Weekly diagnostics now retain owned revenue, packs, COGS, spoilage, inclusive fixed costs, closing shelf stock, sales headcount and payroll expense. Actual traffic/conversion remain unavailable.

Local checks on the final candidate:

- `npm test -w @tc/content`: **exit 0**, `Test Files 15 passed (15)`; `Tests 230 passed (230)` (11.60 s, latest continuation), including both real production-cost one-pack delivery fixtures.
- `npm run typecheck`: **exit 0**, all seven workspaces completed without diagnostics (verified again after the channel-player fixture fixes).
- `npm test -w @tc/test-harness -- test/channel-player.test.ts test/beta-channels.test.ts`: **exit 0**, `Test Files 2 passed (2)`; `Tests 23 passed (23)` (251.78 s, latest continuation). All **11** experiment tests and **12** channel-player tests pass. Funded policy/mix fixtures use production costs; the short smoke verifies actual first-crossing payback and resolved marketplace activation. Explicit null fixed/freight fixtures retain authoritative rejection coverage and unopened/unrecovered payback coverage remains. The four previously reported channel-player failures are fixed under the latest resume-note ownership: three unresolved regressions now construct null marketplace fixtures, while the site-only fixture disables online eligibility so activation, no-premature-allocation and signed-store survival after tech suspension remain isolated. Fallback allocation and rejected-mix assertions require nonempty results. No golden tests were run by this focused command, so no golden failure is claimed.

Heavy confirmation remains **pending Kaggle**, owned by the coordinator after merge. In the prepared Kaggle environment, pin this candidate's full content/source snapshot and run the four-seat seed-1 check, then the 20-seed confirmation:

```sh
npm run experiment -w packages/test-harness -- beta-channels --seeds 1 --seed-from 1 --seats default --output-dir /kaggle/working/beta-channels-t347-1
npm run experiment -w packages/test-harness -- beta-channels --seeds 20 --seed-from 1 --seats default --output-dir /kaggle/working/beta-channels-t347-20
```

Keep complete three-arm pairings per seed/seat; inspect eligible-category terminal one-pack orders separately from returns, and distinguish store-level contribution payback from whole-company solvency. Four correlated industrial seats at one seed do not establish dense/sparse coverage or multi-seed B-10 non-dominance. NPCs use channel policies too: unchanged GT terms do not guarantee unchanged GT-only outcomes once rival channel costs change. Coordinator owns replay version/hash routing and any Beta golden regeneration; no golden arrays or versions were edited. No new exports.

## T358 — owned-store traffic diagnosis (2026-12-08)

### Decision: (a), the one-site/no-GT arm is not a regional chain

Keep the T347 content unchanged. One store is one **cluster-local choice point**, not a replacement for twelve regional GT outlets. The current industrial store cannot sell to the dorm cluster at any shelf size, service capacity or within-cluster position. This is the intended reach rule, not a discovered engine bug. It does **not** prove that a store can never be profitable, or that it cannot outperform a GT company in some circumstances. It proves the current arm discards regional distribution without building comparable owned coverage. M10 asks for viable builds, not equal channel throughput; its economics still require measurement after that policy repair.

T358 is code/arithmetic diagnosis plus focused unit evidence, **not a new match run**. The task brief supplies partial post-T347 seed-1 observations (C15 chain −274.8M versus GT +952.8M; C10 chain −283.8M). These do not include per-SKU daily shelves/quotes or a completed paired multi-seed pack, and cannot identify exact realized traffic. The historical C11 336/week remains a measured pre-T347 fact, not the prediction of the equal-price illustration below.

### Authoritative path and formula

1. `sim-core/src/round.ts:1153–1195`: after signed GT deliveries, transfer paid residual warehouse goods into each open site's shared shelf, in catalogue SKU order. For SKU k, transfer `min(floor(warehouse_k × ownedStoreBps / 10000), remaining shelf space, remaining warehouse picking)`. A full early-SKU fill can crowd later use groups. Sales staff committed to pending/open sites are subtracted from GT capacity (`round.ts:1002–1010`); two starting sales staff minus the site's required two leaves **zero GT route capacity**, even if delivery-limit commands are removed.
2. Before choice, `allocateSharedCapacity(stock quantities, daily service, unlimited credit)` apportions the service allowance by **stock quantity**, not demand or SKU margin. With zero prices this is a proportional whole-pack allocation with seeded largest-remainder ties: approximately `admitted_k = Q_k × min(1, service / sum Q)`. It caps offers; it does not create household visits or give the store service utility. Illustrative, **not reconstructed baseline**: stock `[240,630,630]`, old service 300 → admitted `[48,126,126]`. Thus 48/day can coexist with a full shelf; this is not proof those were the historical SKU stocks. At T347 service 1500, that same 1500-pack stock is all admitted; a full 6000-pack shelf still receives only a 25% per-day slice.
3. Owned shelves enter the **same** `dayShelves` and sole `model.sellOutDay` call as GT/local (`round.ts:1206,1260`). Synthetic outlet `owned_site_industrial` uses the site's cluster and position; there is no second store demand pool. `market/models/logit-v3.ts` applies campaigns/pantry around `chooseDay`; neither C11 nor C15 has a pantry rule.
4. `market/models/choice.ts:125–130,195–242,303–332`: only the cohort's cluster is eligible. Physical outlets at identical **cluster,x,y** form one point, with unioned products; fragments and identical supplier quotes do not multiply attraction. For use group g and offer k at point j, write the unquantized product weight as

   `w_jk = (price per standard unit / lowest catalogue reference per standard unit in g)^(-beta) × exp(quality + brandWeight × brandAffinity) × normalized brand/use mix × substitutionEdge / quoteCount`.

   Quality and coefficients are bps divided by 10000. The actual engine uses fixed-point weights (scale 1,000,000, floor 1, cap 1000×), flooring/rounding intermediate products. Point attraction is

   `A_j = (sum_k w_jk)^lambda × exp(serviceWeight × max outletAffinity at j − distancePenalty × Manhattan(clusterPosition,j)/(map.width+map.height))`.

   First-pass needs use largest remainders with `P(j) = A_j / (sum_points A + noBuyWeightBps/10000)`, then split among products by w. The outside option terminates its allocation. Supplier attribution happens after choices; identical suppliers split the selected quote's purchases, not the upstream household pool.
5. Availability does **not** multiply initial utility: known zero-stock GT offers remain choices. Owned offers are only emitted for positive service-admitted quantities. Checkout caps by actual admitted stock, whole packs, source category envelope, shared weekly wallet and per-household transaction cap. A shortage gets the content's sole same-point / other-point / defer / abandon retry, not an unlimited reallocation. Other-point retries use product weights directly, **not** the initial point lambda/service/distance weight. C11 splits are 45/31/15/9%; C15 40/30/10/20%. Deferred needs return within their expiry; they are not new demand. Therefore a first-pass probability is **not** a total-sales hard maximum; rival stockouts/retries, SKU omissions, quotes and money change realized shares.

### C11 / C15 numbers

Production facts: `beta-regions.ts` puts **10000 households** at the factory gate and **8400** at the dorm. There are **six distinct GT positions per cluster**, twelve regionally. The single industrial site is at `(625,158)` in `ind_factory_gate`, distinct from all six GT points. Local supply adds a distinct `(0,0)` point. Industrial lambda = **0.8**, distance penalty = **0**. C11/C15 no-buy weight = **0.25**; quality = **1** for each product, service/brand weights absent (zero); loyalty starts empty and this choice model does not learn it. No site-specific visibility or attraction field exists. `beta-channels.ts`'s industrial **600-bps reach is online-only**, not physical store reach.

The following packs are the encoded source use-group units divided by each SKU's standard units, **not household visits**, and not the rounded legacy `weeklyDemandUnits` category field:

| Category | Gate source packs/week, SKU 01 / 02 / 03 | Gate total | Whole industrial region | Site's geographic source-demand ceiling |
|---|---|---|---|---|
| C11 | 4680 / 1560 / 1560 | 7800 | 14352 | 100% of gate; 54.3478% of region |
| C15 | 16000 / 8000 / 4000 | 28000 | 51520 | 100% of gate; 54.3478% of region |

**Hard reach versus conditional share:** the most source demand any one site can ever address is its own cluster (C11's **7800/week**, not all 14352 regional packs); it has **zero** reach to dorm demand. This is a source-demand/cumulative bound, not an exact weekly sales bound when packing/deferred carry crosses weeks. Daily service adds a hard **2100 packs/week pre-T347**, **10500/week now**. Ignoring money, assortment, outside choice and rivalry, that gives aggregate sustainable ceilings `min(cluster source packs, 7 × service)`: old/current C11 **2100/7800**, C15 **2100/10500**. The 6000-pack shelf limits instantaneous stock, not weekly turnover. There is **no unconditional 1/7 or 1/8 sales cap**: those ratios require particular stocked competitors and prices; removing rivals can increase share, and their stockouts can route retries to the store.

A useful controlled comparison, **not the seed-1 quote snapshot**: all six GT points and owned point offer the same reference-price SKU for each of these distinct uses, local offers it at 80% of reference, no online, initially empty loyalty, and no modifiers. Each group has one catalogue SKU, so mix/quote factors are 1. C11 beta = 10, C15 beta = 9. Then `A_owned = A_GT = exp(0.8)` and `A_local = exp(0.8) × 0.8^(-beta × 0.8)`. Hence

`P_owned = 1 / (7 + 0.8^(-0.8 beta) + 0.25/exp(0.8))`.

| Category | First-pass owned share, integer engine weights | Cluster packs × share, before packing/checkout/retries |
|---|---|---|
| C11 | 7.6495% | 596.66 |
| C15 | 8.2656% | 2314.37 |

For equally attractive reference-price physical points **without local supply**, the owned share would be about **14.06%**, slightly less than 1/7 because of no-buy. With six GT locations versus one store, larger shelves do not change that count or utility. With local supply, the inexpensive local point is initially **5.9605×** a reference point in C11, **about 4.986×** in C15. Actual production local stock is only **63 / 244 packs per SKU per day** respectively (derived from the rounded legacy demand path), so it can stock out and generate retries; do not read the table as unlimited cheap supply or the store's final-sales cap. GT shelf prices and assortments also need not stay at p100 when NPCs operate them.

The measured pre-T347 C11 store's **336/7800 = 4.3077%** of cluster packs, at **21600 VND**, implies **2,419,200 VND gross/week** at the historical COGS. Only C11-01's price is seen in the aggregate mean; it does not prove daily offer quantities of the other two SKUs. The 48/day service example above explains a possible admission bottleneck, while the point-count/cluster restriction explains why lifting capacity alone cannot create network reach. Holding that historical gross and quantity fixed solely for arithmetic, current industrial fixed cost 2M would leave **419200/week** before shared costs: 20M capex needs **48 operating weeks**, versus only 42 weeks from W11 through W52. This is not a current-content forecast (procurement, tech costs, NPC decisions and assortment can differ), and channel payback excludes shared payroll/warehouse/tech. C15's short expiry and paid stock replenishment add further costs; no C15 throughput is inferred from the partial annual loss.

### Precise requests to the harness/coordinator owners

1. **Immediate feasible M10 diagnostic:** in `test-harness/src/channel-player.ts` and `src/experiments/beta-channels.ts`, retain the old `chain` behavior under an explicit **one-site-replacement** label as the historical negative control. Add a **GT + owned-one** arm: exactly **one** cheapest unoccupied compatible home-region site, **GT retained**, **no online openings**; after activation command `gtBps=5000, ownedStoreBps=5000, marketplaceBps=d2cBps=0` for every industry SKU, and never install the chain's zero GT delivery limits. Start fresh matches rather than inheriting persistent zero caps. Reserve/pay for **two additional sales staff** before bidding: target the normal two available GT-route staff **plus two per pending/open store** (four total for one store); honor real hiring delay, attrition replacement, wages and capex cash reservations. Two starting staff reused for both channels is invalid. The GT control keeps its normal two staff and the same prerequisite-tech policy, seed, capital and p100-c14 operations. No free workers, grants or demand multipliers. Signed GT deliveries still precede owned transfers: report realized throughput rather than assuming the 50/50 command guarantees it. This arm tests a physical hybrid, **not** a pure chain and not B-10 online acceptance.
2. **Genuine industrial owned-only chain:** needs **two sites**, one in `ind_factory_gate`, one in `ind_worker_dorm`, at distinct positions from existing points; four paid sales staff committed to sites. Keep two additional route staff while GT is retained (**six total** once both sites are signed); after **both** stores are OPEN and staffed, zero GT delivery limits and use 100% owned allocation. Any later removal of those two route staff must follow actual layoff delay/severance rules, not erase payroll for free. This cannot be implemented by a harness edit alone: current content has only **one site per region**, and the policy both filters sites to the company's home region and guards on `!channels.retailSites.length`. A coordinator-approved second same-region site/content follow-up is prerequisite; do not quietly use another region's shop or duplicate a co-located shop to fabricate coverage. Preserve the existing SKU-order fill rule and expose per-site stock/sales to detect whether the first site drains all stock. For dense/sparse M10, define coverage explicitly: industrial has two clusters; suburban has four and currently only one listed site. Two industrial sites are not evidence of full suburban coverage.
3. Before Kaggle confirmation, retain per-site/SKU daily physical stock, service-admitted stock, shelf quote and owned sales alongside GT sell-in/sell-out, realized staffed route capacity, wages, all opening weeks, inclusive fixed costs, capex, channel contribution/payback, company profit/minimum cash and insolvency. Without those rows, equal-price shares cannot be attributed to a seed's actual offers. Compare paired 52-week seeds on suitable seats: intended build actually opened, payback by W52 on most seeds, solvent positive whole-company observations, and wins/losses versus GT rather than universal dominance. B-10 separately requires GT / GT+marketplace / GT+D2C online arms and small-order losses; a physical hybrid cannot close it. Coordinator alone runs heavy measurements on Kaggle; no gate status is changed here.

### T358 focused verification

- `npm test -w @tc/content`: exit 0; `Test Files 17 passed (17)`; `Tests 243 passed (243)`. This includes five T358 cases. An intermediate documentation check caught the C15 table's manually rounded share; it was corrected to the integer helper output and rechecked successfully.
- Root `npm run typecheck`: exit 0; all seven workspaces completed without diagnostics.
- `git diff --check`: exit 0.

No experiments, sweeps, plans, tuning, installs, engine/harness edits, content-value edits, versions, exports or golden changes are part of T358. The added content test validates the unchanged catalogue/decision table, source demand and point geometry, integer first-pass arithmetic against actual bounded `chooseDay` fixtures, stock-proportional service admission and a one-day case proving no cross-cluster owned reach. These are bounded unit fixtures, not annual matches or payback results.

## T361 — real cluster coverage and GT-retained arms (2026-12-08)

### What changed, and what was not measured

The catalogue now has **12 sites, one per cluster**, rather than five regional sites. Existing `site_<regionId>` identifiers and regional economics remain intact; new sites use `site_<clusterId>`. Positions start at their clusters and deterministically offset if equal to a GT point. This is a **game assumption, to measure**, not a demand increase. Industrial coverage needs two stores; suburban needs four. The full record is in [decisions.md, T361](decisions.md#t361--cluster-sites-and-gt-retained-channel-arms-2026-12-08).

Default paired builds (same seat, seed, initial capital and NPC profiles; p100-c14 shared service policy and prerequisite-tech buyer):

| Output arm | Build / staffing / allocation |
|---|---|
| `gt-only` | No new channel; normal route staff; same prerequisite-tech policy. |
| `gt-owned` | One cheapest compatible unoccupied home-region site, no online. Hire `staffRequired` **above** normal GT-route staff, respecting HRMS delay/limits/churn/cash. Once OPEN and staffed, command 5000 GT / 5000 owned per industry SKU. No zero-GT caps. |
| `cluster-chain` | Sequentially build every home-region cluster's site, hiring staff for each and retaining paid route staff. GT stays available until **all** home sites are OPEN and staffed; only then command 10000 owned and explicit zero GT delivery caps. No free layoffs after switching. A staffing shortage returns to GT and restores valid delivery caps bounded by actual partner orders. |
| `hybrid` | GT-retained `gt-owned`, plus eligible marketplace/D2C; equal shares among GT, staffed OPEN owned, and eligible active online channels. |
| `replace-one` (optional negative control) | Historical one-store/no-GT policy using existing sales staff. Legacy input `chain` is accepted and **output as `replace-one`**. |

**Naming:** T361 asks for the literal `chain` both as the genuine new chain and as the old replacement alias. Those meanings cannot share one input. The new arm is explicitly named `cluster-chain`; `chain` preserves legacy semantics. Default is four arms, not five; select the optional control with `--arms gt-only,chain` (or `gt-only,replace-one`).

GT orders still ship before owned transfers and share warehouse picking. Command weights are not realized volume guarantees. The original SKU/site fill order remains unchanged; per-site rows reveal whether earlier sites drain available goods. Publicly occupied sites are excluded before reserving bid capex; if another company prevents complete home coverage, the chain does not report a realized full build or shut GT down. Extra employees are hired, not taken from routes; normal route headcount remains on payroll even after the all-owned switch.

### Rows, payback and interruption safety

- `rows.csv`: whole-company profit, daily minimum cash/week, sticky insolvency (`bankrupt`), all channel opening weeks, `allSitesOpenWeek`, capex/fees, allocated `storeWagesVnd`, channel contribution/payback, final rank/score when W52 finishes, and online order loss evidence.
- `weekly.csv`: cumulative run metrics plus weekly company P&L/cash, owned revenue/packs/COGS/spoilage, inclusive site fixed costs, closing shelf packs, sales headcount, actual ledger payroll and state hash.
- `sites.csv`: one row per owned/pending-hire site and category SKU per week, with closing shelf packs, **actual service-admitted packs summed over the week**, actual owned sales, p100 shelf quote, site status/activation/staffing, inclusive fixed cost and allocated wages. Admission/sales are observed through the existing swappable market-model seam without changing model inputs, RNG or results. Closing shelf stock is **not** daily pre-service stock; visits/conversion are not available. Site fixed costs and wages repeat across SKU rows: **deduplicate `(seat, arm, seed, week, siteId)` before adding costs**.
- Store wages are an explicit accounting allocation of opening active sales wage groups to sites, after reserving normal GT route headcount (`replace-one` reserves none), including paid employees waiting for their next bid. Engine groups are not tagged by store. Allocated wages now reduce channel contribution/payback; shared route payroll/logistics/tech remain excluded. Whole-company P&L already includes all payroll. Historical T341/T347 payback excluded store payroll and is not directly comparable.
- Each finished arm is schema-validated and immediately written to `runs/<seat>-<seed>-<canonical-arm>.json` via `.partial` then rename **before scheduling its next job**. The startup `manifest.json` survives incomplete shards. Exact repeat checkpoint writes are idempotent; different results cannot overwrite an existing run. An unfinished arm has no published checkpoint; completed peers survive a 12-hour interruption.
- `--summarize <dir>...` merges those files into the CSVs and summary. It ignores `.partial` files, validates row/trace shape and weeks, and rejects duplicate run keys, mismatched content/source/config/commit fingerprints or missing paired arms. It does not infer missing results or call them losses. Use fresh output directories for new execution shards; an existing manifest is not silently overwritten. Full-run summaries require W52 for every supplied row.

### Kaggle commands — coordinator only, never run on the user's PC

Pin the **same source/content/commit snapshot** on every shard. Start with **one seat × four arms × one seed × 52 weeks**, using four cores; the target is **< 6 hours**, not a runtime measured by this task. Do not put all four default seats into one time-limited notebook. Each command below is a separate notebook/session; the first industrial command is a smoke, not a multi-seed acceptance sample.

```sh
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --seeds 1 --seed-from 1 --seats industrial-C11 --output-dir /kaggle/working/t361-industrial-c11-s1
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --seeds 1 --seed-from 1 --seats industrial-C15 --output-dir /kaggle/working/t361-industrial-c15-s1
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --seeds 1 --seed-from 1 --seats industrial-C07 --output-dir /kaggle/working/t361-industrial-c07-s1
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --seeds 1 --seed-from 1 --seats industrial-C10 --output-dir /kaggle/working/t361-industrial-c10-s1
```

For confirmation, repeat **one seat/seed per shard**, varying `--seed-from` (1…20) and retaining `--seeds 1`; use dense/sparse offered seats, including suburban where the four-site build can actually be funded. An unoffered seat is rejected rather than substituted. Move/download all published `runs/` directories and startup manifests before the notebook expires; copy completed files even if other arms are still running. A seed can be merged from separate incomplete directories once their union has all required arms.

Merge downloaded shards on Kaggle (no simulation is executed by summarize):

```sh
npm run experiment -w packages/test-harness -- beta-channels --summarize /kaggle/input/t361-results/industrial-c11-s1 /kaggle/input/t361-results/industrial-c15-s1 /kaggle/input/t361-results/industrial-c07-s1 /kaggle/input/t361-results/industrial-c10-s1 --output-dir /kaggle/working/t361-summary
```

Optional historical negative-control comparison, separately fingerprinted and paired:

```sh
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --arms gt-only,chain --seeds 1 --seed-from 1 --seats industrial-C11 --output-dir /kaggle/working/t361-replace-one-s1
npm run experiment -w packages/test-harness -- beta-channels --arms gt-only,replace-one --summarize /kaggle/input/t361-results/replace-one-s1 --output-dir /kaggle/working/t361-replace-one-summary
```

Do not label M10 or B-10 passed from these code changes or bounded tests. Acceptance still needs realized complete builds, payback by W52 on most independent seeds, solvent positive company results, and paired wins/losses rather than universal dominance. Physical hybrids do not replace B-10's separately isolated online arms. **Beta content hashes may change; coordinator owns snapshot versioning and Beta golden regeneration.** M1, contracts, engine and legacy golden arrays are untouched; old saves need their pinned prior Beta snapshot.

### T361 local verification

- `npm test -w @tc/content`: exit 0; `Test Files 17 passed (17)`; `Tests 246 passed (246)` (content worker). Includes unique IDs, exact cluster coverage, stable first-site values, collision offsets and the updated T358 count assertion.
- `npx vitest run packages/test-harness/test/beta-channels.test.ts packages/test-harness/test/channel-player.test.ts`: exit 0; `Test Files 2 passed (2)`; `Tests 28 passed (28)` (486.08 s). Includes the four-arm four-week smoke, per-site accounting fixture, six/eight-week staffing/coverage fixtures, schema-validated partial writes and shard merge/rejection cases, plus observer-vs-original state-hash equality.
- After adding the explicit output-alias assertion, `npx vitest run packages/test-harness/test/beta-channels.test.ts -t 'alias-output|site-rows|chain-deliveries'`: exit 0; `Test Files 1 passed (1)`; `Tests 3 passed | 10 skipped (13)` (20.09 s). The filtered run deliberately skips the four-week smoke already covered above; the three selected cases cover alias output, stock/admission/sales/wage separation, and unchanged resolver hashes.
- Final policy-only rerun: `npx vitest run packages/test-harness/test/channel-player.test.ts`: exit 0; `Test Files 1 passed (1)`; `Tests 16 passed (16)` (9.98 s).
- Final root `npm run typecheck`: exit 0; all seven workspaces completed without diagnostics. An intermediate check caught the new test fixture's inventory-owner union; the fixture was narrowed explicitly and the final check passes.
- `git diff --check`: exit 0.

No experiments, sweeps, plans, NPC tuning, installs, commits or full-harness suite were run. No annual viability or runtime claim follows from these bounded tests. New direct-module exports are `canonicalChannelBuild`, `CanonicalChannelBuild`, `ChannelSiteTrace`, `createChannelResolver`, `channelSiteRows`, `writeChannelRun` and `summarizeChannelDirectories`; **no root export wiring is requested**.

## T369 — one-operator store candidate (2026-12-08)

### Evidence, scope and one-field choice

The supplied Modal `93f3a24` industrial-C10 result is **16 paired seeds × 52 weeks**, utility-v3 opponents, channelPlayer p100-c14. GT-only median company profit **−198M** (−253…−140M), no bankruptcy; GT-owned **−386M** (−510…−155M), **5/16** bankrupt, **0/16** strict paired wins, median allocated store wages **162M** and store contribution **−60M VND**. These are the task's rounded baseline measurements, not recomputed candidate results. Prerequisite tech (about **99M capex plus fees**) remains in both arms; a losing GT control is not justification to make prerequisites free.

Raw source inspected as **data only**: `I:/AnhTu/Side_Project/_tc_modal_out/chan-93f3a24/s0/runs/industrial-C10-1-gt-owned.json`. This seed selects **`site_ind_worker_dorm`**, not the gate site used by T358's controlled illustration: equal-capex sites sort by ID and the player picks an available one. Its site rows show two operators at **4M/week**, two separate GT-route workers, inclusive fixed **2M/week** and 20M opening cost. In W13, C10-01 sells **990 packs**, revenue **22,176,000**, COGS **14,921,280**, gross **7,254,720 VND**, with **5862 packs** left on the shelf and **10500 service-admitted packs** across the week; C10-02/03 have zero store sales/admission. In W36 it sells **546** at the same **22,400** shelf price, COGS **8,915,088**, or **16,328/pack**, with gross **3,315,312**. Thus real lot costs and competitive/stock paths matter: early gross covers 6M recurring store costs; the later week does not even cover the proposed 4M. Neither annual throughput nor visits are inferred from these two weeks. Site costs repeat on each SKU row and must be deduplicated by site/week.

**Candidate: only `channels.retailSites[*].staffRequired: 2 → 1`**, across all 12 Beta sites. The [T369 decisions table](decisions.md#t369--one-operator-owned-store-economics-candidate-2026-12-08) is the complete changed-value record: **game assumption, to measure**. One paid operator retains the existing handling/service ceiling provisionally; no measured staffing-productivity claim is made. Existing policy automatically targets **three total sales staff** for GT-owned (two normal routes plus one store), rather than four; hiring delay, hiring cost, churn, wages and affordability remain authoritative. GT stays active, no online channel opens, and the mix remains commanded 50/50, not guaranteed realized throughput. Engine transfers still serve signed GT orders first.

No content-only attraction lever exists for these points: the choice service term reads saved outlet loyalty, not staffing or `dailyServiceCapacityPacks`; Beta has neither an initial outlet-affinity content field nor a nonzero service coefficient. Adding a site attraction field or inventing memory would require engine/contracts changes, which this candidate does not need or make. GT costs, rents, prices, COGS, populations, no-buy, outside supply, store capacity/position, fit-out and online terms remain unchanged.

### Per-store-week break-even and required share

At constant SKU mix, let `g = sale price − actual lot COGS` per pack, `F = inclusive site fixed cost` (**rent already included**), `s = paid operators`, `w = wage per operator`, `K = opening cost`, `N = productive weeks`:

- Operating break-even packs/week = **`ceil((s × w + F) / g)`**.
- Constant-flow fit-out recovery packs/week = **`ceil((N × (s × w + F) + K) / (N × g))`**. This is an optimistic benchmark excluding hiring/pre-opening payroll, spoilage and shared costs, not the harness's observed first-crossing payback.
- For a mixed basket, use `sum(q_k × (p_k − c_k)) ≥ s × w + F`; do not divide by one SKU's margin and call it a measured category mix. A common first-pass share `p` of known cluster source mix needs **`p ≥ (s × w + F) / sum(sourcePacks_k × g_k)`**, only before wallet/packing/checkout/retries and supply constraints.

Industrial wage **2M/operator/week**, unchanged fixed **2M**, so recurring store cost is **6M → 4M/week**. The table uses current production quotes, no GT uplift, and **N=42** productive weeks (illustrative W11–W52; actual openings vary). C10 economy COGS matches the W13 row; W36 matches fast cost. C11 fast COGS matches T347's historical per-pack example and is a conservative minimum per-pack gross among current C11 SKUs/suppliers.

| Supplier / benchmark | Shelf price VND | COGS VND | Gross/pack VND | Operating packs/week, old → candidate | Packs/week incl. 20M fit-out / 42 weeks, old → candidate |
|---|---:|---:|---:|---|---|
| sup_C10_economy | 22400 | 15072 | 7328 | 819 → 546 | 884 → 611 |
| sup_C10_balanced | 22400 | 15700 | 6700 | 896 → 598 | 967 → 669 |
| sup_C10_fast | 22400 | 16328 | 6072 | 989 → 659 | 1067 → 738 |
| sup_beta_c11_fast | 21600 | 14400 | 7200 | 834 → 556 | 900 → 622 |

**Versus the roughly 8% first-pass share:**

- For T358's gate C11 source **7800 packs/week**, the conservative **7200 gross/pack** benchmark requires **10.69% → 7.13%** to cover recurring costs, or **11.54% → 7.97%** including fit-out over 42 productive weeks. The unchanged **7.6495%** first pass yields about **596.66 packs/week**: enough for candidate operation at that margin, **not** enough for that conservative 42-week fit-out benchmark. Historical **336/week** at the same margin still loses **1,580,800/week** after the proposed 4M costs.
- If all three C11 uses actually receive their source-proportional first pass, current fast gross by SKU is **7200/12800/8000**. Source **4680/1560/1560** then offers **66,144,000 VND/week** gross at 100% share; operating share needed is **9.07% → 6.05%**, or about **9.79% → 6.77%** with fit-out over 42 productive weeks. The unchanged first pass gives about **5.06M/week** gross: old store roughly **−0.94M**, candidate roughly **+1.06M** before other costs, with about **19 productive weeks** to recover fit-out. This is a suitable-assortment arithmetic example, not observed production assortment; the raw C10 store stocks/sells only SKU01.
- For the raw seed's **dorm C10**, source cooking-oil demand is **36960 standard units/week**, or **9240 C10-01-equivalent packs**, not 9240 observed customer baskets or the mixed-pack source count. Assuming only SKU01 realizes that source, economy costs need **8.86% → 5.91%** operating share, fast costs **10.70% → 7.13%**. Candidate fit-out thresholds **611 / 738** need **6.61% / 7.99%** over 42 productive weeks. These denominators account for C10's shared use group and pack sizes; do not apply C11's distinct-use 7800 denominator or assert its exact first-pass percentage for C10.

Halving the supplied **162M** median wage allocation would save **81M** on frozen timing/payroll, moving supplied **−60M** median store contribution to about **+21M**, just over fit-out. This is only a coarse frozen-path rationale: medians need not belong to the same seed, hiring/opening/solvency/procurement/NPC paths change, and site payback is not company profit. The approximately **188M difference of company-profit medians** is not a paired median delta and is not repaired by an assumed 81M wage saving. **No 30–60% win-rate forecast or M10/B-10 PASS is claimed.**

### Bounded first-pass proof: traffic does not increase

The new focused `chooseDay` fixtures use T358's six reference-price GT points, one reference-price owned point and one local point at 80%, ample one-use stock/wallet, no online/modifiers/loyalty, integer arithmetic, seed 1/day 1. Both the two-staff baseline and one-staff candidate produce **identical complete choice results**, with owned sales within one pack of `7000 × predicted share` and no shortage retry. These are **not annual simulations** and not claimed measured traffic. The first-pass formula remains `1 / (7 + 0.8^(-0.8 beta) + 0.25/exp(0.8))`, subject to the existing integer weights.

| Category | First-pass owned share, old → candidate | Gate source packs × candidate share, before checkout/retries |
|---|---|---|
| C11 | 7.6495% → 7.6495% | 596.66 |
| C15 | 8.2656% → 8.2656% | 2314.37 |

There is **no new reach** beyond the store's cluster, and first-pass shares are not final-sales caps. C15's expiry and daily offer admission still require actual paid replenishment and can make it unsuitable. Regional rent, price sensitivity, competitors, churn and supply leave ample failure paths; lower staffing must not be accepted merely because it helps store accounting.

### Kaggle handoff — coordinator only, sharded by seat

**Do not run these on the user's PC.** Pin one candidate source/content/commit snapshot in all four prepared Kaggle sessions, with dependencies already installed. Each command is a separate **one-seat shard**, **two arms × 16 paired seeds × 52 weeks**; retain both arms per seed and the seven utility-v3 opponents. If the notebook budget is too short, use one seed per shard (`--seeds 1 --seed-from <1..16>`) and unique directories, preserving the same snapshot and arm selection. Do not run all four seats in one notebook.

```sh
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --arms gt-only,gt-owned --seeds 16 --seed-from 1 --seats industrial-C10 --output-dir /kaggle/working/t369-industrial-c10-s1-16
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --arms gt-only,gt-owned --seeds 16 --seed-from 1 --seats industrial-C11 --output-dir /kaggle/working/t369-industrial-c11-s1-16
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --arms gt-only,gt-owned --seeds 16 --seed-from 1 --seats industrial-C15 --output-dir /kaggle/working/t369-industrial-c15-s1-16
TC_THREADS=4 npm run experiment -w packages/test-harness -- beta-channels --arms gt-only,gt-owned --seeds 16 --seed-from 1 --seats industrial-C07 --output-dir /kaggle/working/t369-industrial-c07-s1-16
```

Copy startup manifests and every completed `runs/*.json` before interruption; partial shards retain completed arms. On Kaggle, after all paired checkpoints are present:

```sh
npm run experiment -w packages/test-harness -- beta-channels --arms gt-only,gt-owned --summarize /kaggle/input/t369-results/industrial-c10-s1-16 /kaggle/input/t369-results/industrial-c11-s1-16 /kaggle/input/t369-results/industrial-c15-s1-16 /kaggle/input/t369-results/industrial-c07-s1-16 --output-dir /kaggle/working/t369-summary
```

Archive matched pre-T369 source/content runs separately: do not merge different fingerprints or subtract historical GT profit as the candidate's paired control. Unchanged GT terms do not ensure identical GT outcomes when NPC staffing decisions also read changed content. Report per-seat strict paired profit wins/ties/losses and Wilson intervals, realized store openings and three-person staffing, paid waiting wages, source/SKU actual stock/admission/sales/COGS, inclusive fixed costs, company profit/minimum cash/insolvency, and **wage-inclusive** channel contribution/payback. On suitable seats aim for **roughly 30–60%** strict paired wins, not all seeds, and payback by W52 when winning; retained GT must remain viable rather than being made dearer. These four industrial seats do not establish dense/sparse or all-seat non-dominance. B-10 online arms and small-order freight-loss evidence remain separate; physical GT-owned cannot close them.

### Verification / replay boundary

T369 changes only the staffing content field, its content tests and these two appended documents. `createBetaChannels` and the parsed/public Beta catalogue expose the value; existing engine staffing gates/route commitment and harness hiring/store-wage allocation already consume it. No new exports, dependencies, engine/contracts/harness/version/golden changes. The new regression pins **all other Beta content bytes** using the pre-change SHA-256 after omitting only site staffing; the candidate validates through `ContentSchema`. T358 retains historical staffing documentation and still tests its unchanged economics/choice formula; the current staffing assertion now belongs to T369.

The **effective Beta content SHA changes for every match**, including GT-only; actual state hashes may change when policy reads staffing. Coordinator owns old-save snapshot routing and any approved current-Beta regeneration: harness `conformance.test.ts` **`beta-golden` / `tech-golden`** (seeds 1–3, 52 weeks), sim-core **`beta-perf.test.ts`** and the Beta case in **`scoring-v2-replay.test.ts`** are review candidates, not observed failures here. M1/S3/legacy goldens remain unchanged. No annual/full-harness/golden run is authorized locally.

Local verification (T369, no experiments):

- Pre-change checksum capture: `npx vitest run packages/content/test/t369-owned-store-economics.test.ts`, run twice while recording the original catalogue. Each invocation: exit 0; `Test Files 1 passed (1)`; `Tests 1 passed (1)`. The second wrote a new temporary inline checksum assertion in this new test only; the final test retains that pre-change checksum as an explicit assertion, not an update to existing golden arrays.
- Final `npm test -w @tc/content`: exit 0; **`Test Files 18 passed (18)`; `Tests 253 passed (253)`**, 11.43s. Includes seven T369 cases and the updated existing content regressions. No external checkpoint files are needed by these tests.
- Root `npm run typecheck`: **exit 1**. Web/content/contracts/sim-core/ui/server complete without diagnostics; test-harness fails at `src/experiments/beta-tune-profiles.ts(29,42)`, `(30,42)`, `(160,53)`, each **TS2339: Property 'npcV3ProfileTuning' does not exist** on the current `Content`/`ContentSchema.shape`. That untracked file was present before T369 and is outside ownership; no fix or schema addition is made here.
- `git diff --check`: exit 0.

**Requests to other owners:**

1. Harness owner: `packages/test-harness/test/beta-channels.test.ts:164–192` (`ERROR site-rows`) hardcodes two paid employees per site, six total sales staff for two sites, four for the pending-hire fixture, and twice-wage expectations. Make these fixture headcounts/expectations derive from `startingWorkforce.sales + sum(site.staffRequired)` and the selected site's `staffRequired`, or explicitly pin a two-operator historical fixture. Its production-content assertions are stale under T369; the test was **not run**, so no runtime failure is claimed. Production `channelSiteRows` already slices by the content field. The channel-player staffing lifecycle fixtures mostly derive their counts already; owner should run the focused harness checks after updating this one. Do not silently modify harness files from this content task.
2. Harness/contracts owners: reconcile the pre-existing `beta-tune-profiles.ts` use of absent `npcV3ProfileTuning` before requiring a root typecheck PASS.
3. Coordinator: run the pinned paired Kaggle shards, preserve prior Beta snapshots and review affected Beta-only goldens. No new exports require wiring.
