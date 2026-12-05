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
