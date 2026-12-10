# R29 — B-10 channel losses: policy, economics and acceptance gaps

## Decision

**Do not cut channel costs again or mark B-10 passed from this pack.** The equal-share hybrid combines three decisions that need separate evaluation: a store, marketplace and D2C. Its losses are not simply an allocation percentage mechanically withholding GT deliveries.

- **Industrial-C07, seed 1:** hybrid loses **300,934,330 VND** against GT. Online contributes **−128,400,000**, the wage-inclusive store contributes **−173,701,130**, and the rest of company P&L changes by **+1,166,800**. This is overwhelmingly paying for unused/poorly utilized channels, not evidence of hundreds of millions of lost GT contribution.
- **Industrial-C11, seed 1:** hybrid loses **492,254,340 VND**. Online contributes **−113,407,120**, the store **−37,436,800**, and remaining company P&L changes by **−341,410,420**. Here the larger failure lies outside directly measured store/online contribution. Procurement, competing physical sales, shared picking and GT opportunity cost need disentangling; these CSVs do not expose enough to call that entire residual “lost GT volume.”
- “Payback week 2” is a historical crossing for a **zero-setup marketplace before the later D2C/store investments**, not recovery of the eventual hybrid investment or incremental profit over GT.
- **None of the four sampled categories is in the GDD's unconditional “Hợp” row.** C07/C10/C11 are “Chỉ hợp quy cách lớn”; C15 is online-excluded. This pack cannot establish profitable online operation in the actual Hợp group, even if every hybrid had won.
- C10 has a substantial **baseline operating-policy/seat problem before extra channels**, and channels add further losses. Crowding is plausible, not demonstrated by this pack; its historical par is positive, not a negative-par seat.

## Scope, provenance and source map

Review only; the sole authored file is this report. No code/content/schema changes, dependencies, simulations, experiments, match-simulating tests, commits or gate-status edits.

Evidence root: `I:/AnhTu/Side_Project/_tc_gha_out/b10-7ed90eb/`. For shard `i=0..3`, read `b10-7ed90eb-i/b10/si/{manifest.json,rows.csv,weekly.csv,sites.csv}` and the shard's `run-i.log`; shard i corresponds to seed i+1. The four manifests identify:

- revision **7ed90eb**, contracts **0.12.16**, Node **v26.14.0**;
- common fingerprint **87b19e3063dd64617fa0f3c0187d53a65124cd5329f1e87e89c8ccd29e17ec83**;
- effective content SHA-256 **a726f2b5d9576b9ae5094cd8a7d7c45cce28742e1a9de2e775962d233aab7621**;
- 52 weeks, seven utility-v3 opponents, logit-v3, integer prices, neutral capacity, v2 state, events/risks off;
- **16 completed runs per shard**, four arms × four seats. Each supplied log contains the final summary `beta-channels: 1 seeds, 4 seats, 16 runs`. Searching the logs found no ESC characters, so ANSI stripping is a no-op for these supplied files.

The four `rows.csv` files give **0/16 strict wins versus GT for each non-control arm**. This is not 16 independent seeds: there are four seeds and four correlated industrial seats. Ties count as non-wins; C10 seed 3's GT-owned and cluster-chain never open a store and exactly tie GT. Do not count those as realized losing store builds.

Read contracts first (`packages/contracts/src/channels.ts`), then the named GDD sections, T341/T347 and subsequent appended channel-smoke history, the experiment, policy and assembled Beta content. The supplied source snapshot remains the economic evidence: local HEAD was `a0610d0` when checked, not 7ed90eb. `git diff 7ed90eb` shows no changes to `beta-channels.ts`, `channel-player.ts`, `service-player.ts`, `match.ts` or content `beta-channels.ts`; `beta-common.ts` subsequently adds an events option while preserving the default-off transformation. No current-HEAD match was substituted for the supplied runs.

Relevant callers, tests, fixtures and exports for any owner follow-up (none changed here):

| Concern | Existing path |
|---|---|
| CLI dispatch / annual runner / checkpoint and CSV schemas | `packages/test-harness/src/experiment-cli.ts:25`; `src/experiments/beta-channels.ts:160–265,298–365,417–475` |
| Channel decisions / shared operations | `packages/test-harness/src/channel-player.ts:12–205`; `src/service-player.ts:5–131` |
| Exports / other callers | `packages/test-harness/src/index.ts:4`; `src/experiments/beta-common.ts:18` re-export `channelPlayer`; preserve callers without an explicit build |
| Existing bounded harness tests and funded fixtures | `packages/test-harness/test/beta-channels.test.ts`; `test/channel-player.test.ts` |
| Catalogue assembly / economics / eligibility | `packages/content/src/an-phu-beta.ts:297–314`; `src/beta-channels.ts:11–89`; industry SKU/supplier fragments |
| Content regressions and historical assumptions | `packages/content/test/beta-channels.test.ts`, `t358-owned-store-traffic.test.ts`, `t369-owned-store-economics.test.ts`; `docs/content-beta/channels-smoke.md` and `decisions.md` |
| Trust-boundary schemas | `packages/contracts/src/channels.ts:13–65,119–122`; any schema change requires coordinator approval |

## 1. Exact seed-1 decomposition from the CSVs

All amounts below are **integer VND**. These are paired accounting decompositions, not causal counterfactual simulations. The controls have zero owned/online contribution.

Define:

- `O = onlineContributionVnd`, which **includes D2C setup expense**.
- `S = channelContributionVnd − O − onlineSetupVnd`. The combined contribution excludes setup and already deducts allocated store wages; therefore subtracting the setup adjustment is necessary to isolate the store.
- `R = profitVnd − O − S`: remaining company P&L, including GT contribution and shared/non-channel costs.
- Then exactly `hybridProfit − gtProfit = S + O + (hybridR − gtProfit)`.

Both selected hybrids open marketplace W1, D2C W4 and the dorm store W12; each pays 20M D2C setup and 20M store fit-out. Fit-out is an asset, **not another annual P&L charge**. Online setup is both reported as investment and expensed in P&L; do not charge it twice.

| Annual metric, seed 1 | Industrial-C07 hybrid | Industrial-C11 hybrid |
|---|---:|---:|
| GT-only company profit | 420,612,250 | 971,290,090 |
| Hybrid company profit | 119,677,920 | 479,035,750 |
| **Paired company-profit change** | **−300,934,330** | **−492,254,340** |
| Owned packs sold, sum of weekly `ownedPacks` | 444 | 16,883 |
| Owned revenue | 3,233,600 | 364,672,800 |
| Owned COGS | −1,867,530 | −236,109,600 |
| **Owned gross contribution** | **1,366,070** | **128,563,200** |
| Owned spoilage | −9,067,200 | 0 |
| Inclusive site fixed cost (W12–52, 41 × 2M) | −82,000,000 | −82,000,000 |
| Allocated store wages (W11–52, 42 × 2M) | −84,000,000 | −84,000,000 |
| **S: store contribution after wages** | **−173,701,130** | **−37,436,800** |
| Marketplace fixed fees (52 × 200k) | −10,400,000 | −10,400,000 |
| D2C fixed fees (49 × 2M) | −98,000,000 | −98,000,000 |
| D2C setup expense | −20,000,000 | −20,000,000 |
| Online trading contribution net of variable fees, before preceding fixed/setup rows | 0 | 14,992,880 |
| **O: online contribution including setup** | **−128,400,000** | **−113,407,120** |
| **Remaining company-P&L change** | **+1,166,800** | **−341,410,420** |
| Of that remainder: lower tech upkeep | +1,000,000 | +1,000,000 |
| Remainder after tech-upkeep difference | +166,800 | −342,410,420 |

Reconciliation to the saved combined contribution:

- C07: `−173,701,130 − 128,400,000 + 20,000,000 = −282,101,130`.
- C11: `−37,436,800 − 113,407,120 + 20,000,000 = −130,843,920`.

Sources: shard 0 `rows.csv:3–5,11–13`; C07 hybrid weekly rows `weekly.csv:158–209`, C11 hybrid `weekly.csv:574–625`. Weekly physical revenue/COGS/spoilage are flows; `channelContributionVnd`, online contribution, wages and fees are **cumulative**, so use the terminal value, not their sum. Site cost/wage fields repeat across three SKU rows; deduplicate site/week if using `sites.csv`.

### C07: idle channels and actual spoilage, not a demonstrated GT collapse

There are **zero completed online orders** at seed 1, and the entire online loss reconciles to fixed fees and setup. This is not the old T341 null-content blocker: saved `blockers` is empty and both channels open. Across seeds 1–4, C07 completes only **0 / 13 / 4 / 6** online orders and loses approximately **127.7–128.4M** online annually. Opening both channels as soon as eligible is economically indefensible at this throughput.

The owned stock path is also poor: the terminal dorm store holds **1,691 packs of C07-02**, admits **10,500 packs over W52** but sells **one**; C07-01/03 have zero admission and sales that week (`sites.csv:497–499`). Admission repeatedly counts stock offered on different days; it is not distinct packs, visits or demand. Annual store revenue of 3.23M cannot support 166M fixed cost and payroll, and 9.07M spoilage exceeds its gross margin. A bigger shelf or a cheaper fit-out does not repair this utilization problem.

### C11: a weak store plus a much larger non-channel residual

C11's 730-day shelf life rules out owned expiry during the 364-day match; the measured owned-spoilage column is zero. W13 and W52 show nearly full shelves of **only C11-01**: 5,917/5,954 closing packs, 10,500 weekly service-admitted packs, and 497/393 sales. C11-02/03 have **zero** closing stock, admission and sales in those snapshots (`sites.csv:1376–1378,1493–1495`). This is an assortment/stock-placement problem, not evidence of a service ceiling reached by sales. C11's different uses are not interchangeable; filling the site with fish does not serve meat or beans demand.

Online has **1,495 completed orders**, **464 one-pack orders, all 464 loss-making**, with worst observed one-pack profit **−23,000** and seller freight **16,000**. Yet annual online trading before fixed/setup costs is **+14,992,880**. Thus neither “every online order loses” nor “online business is profitable” is correct. The trading margin is far below the **128.4M** annual fixed/setup burden. CSVs combine marketplace and D2C; the split of orders, recognized revenue and variable fees by kind is unavailable here.

The **−341.41M residual must remain explicit**. No saved GT sell-in/sell-out packs, GT revenue/COGS, warehouse spoilage, logistics or picking-rejection series exists in these channel CSVs/checkpoint trace fields. It cannot be converted into lost packs with one assumed margin. Nor can it be attributed solely to initial channel diversion: counterpart NPC and procurement paths evolve.

The existing physical-only arm helps locate the failure without pretending to isolate one factor:

| Seed-1 diagnostic | C07 | C11 |
|---|---:|---:|
| GT-owned company profit | 255,539,230 | 873,495,650 |
| GT-owned store contribution | −166,984,410 | −38,366,080 |
| GT-owned minus GT company profit | −165,073,020 | −97,794,440 |
| Hybrid minus GT-owned company profit | −135,861,310 | −394,459,900 |

C11's hybrid store contribution is actually **929,280 better** than GT-owned; online loses 113.41M and upkeep saves 1M, leaving **−282,982,060** of the hybrid-versus-GT-owned difference elsewhere. That is a strong reason to inspect replenishment/GT paths before subsidizing store rent. These arms differ in online openings, allocation, cash and subsequent decisions; this is not a controlled estimate of a marketplace fee effect.

## 2. Policy versus content: both matter, but equal shares are not GT quotas

The current policy (`channel-player.ts:129–196`) opens **both** eligible online kinds at the first affordable gate, prices at p100, opens one store, and gives equal commanded shares to GT, staffed open owned and eligible active online. Once all four are usable, an eligible SKU gets 2,500 bps per channel. Ineligible SKUs still get **50/50 GT/owned**, not a 25% GT share. For these categories only SKU03 is online-eligible; the problematic C11-01 store filling cannot be explained as splitting that SKU four ways.

The engine sequence is decisive (`packages/sim-core/src/round.ts:1144–1202,1254–1287`):

1. Serve signed GT orders subject to real stock, route/picking and delivery caps. GT sales and COGS are booked here.
2. Transfer a fraction of **remaining** warehouse stock to owned shelves, in site/SKU order, capped by shelf room and leftover picking.
3. Offer online a fraction of the warehouse stock left after that; dispatch shares remaining picking and requires cash/valid lots.

Consequently `gtBps=2500` is **not a hard cap that rejects 75% of signed GT deliveries**. Additive hybrid does not install the chain's zero-GT delivery limits. But owned transfers lock stock away from later GT deliveries, online can consume next-day stock/cash, and all offers compete for the same household wallets. Both inventory opportunity cost and real cannibalization remain possible. The cluster-chain deliberately zeros GT only after full home-region coverage; its 100% owned results answer a different question.

Two concrete replenishment mismatches strengthen the policy diagnosis:

- `service-player.ts:59–83` forecasts from `report.clusterSku.shelfSold` and stockout days. `round.ts:1318–1334` includes physical owned sales there, but online admission updates **regional demand**, not that company's physical `shelfSold` (`round.ts:1283–1296`). Online throughput therefore is not an explicit replenishment demand signal.
- The stock target subtracts warehouse stock and POs only. The operational state passed at `channel-player.ts:201–204` omits channel-owned shelf/transit state. Thousands of unsold store packs do not reduce that stock target. The forecast can miss online replenishment while failing to account for slow paid stock already on a store shelf.

These are read-only code observations, not proof of the exact magnitude of C11's residual. Record them as hypotheses with the missing measurements, not a new engine defect or an assertion that surplus allocation will necessarily win.

Content economics also impose genuine limits:

- Industrial physical site: **20M fit-out, 2M inclusive fixed cost/week, one additional paid operator around 2M/week**, 6,000 shelf packs and 1,500 daily service packs. Rent (1.8M) is already included in the 2M; do not add it twice. T369 already reduced staffing from two to one; do not assume another free worker reduction.
- Marketplace: 18% fee, **12k packing+freight/order**, 200k/week fixed, no setup.
- D2C: 2% payment fee, **18k packing+freight/order**, another **12k for a new customer**, 2M/week fixed and 20M setup. Marketplace's marketing field is not charged by the existing dispatcher; the saved run uses **prepaid D2C**, not COD (`round.ts:1286`; `channels/online.ts:246–260`). Do not blame these losses on a simulated COD refusal rate that this path does not use.
- GDD §4.12 calls C07 suitable **as a carton**. Actual eligible C07-03 is a **single 90g phở pack at 6,500 VND**, marked LARGE relative to this catalogue's physical packs (`beta-channels.ts:11–15,66–76`; `beta-industries-01-10.ts:37–39`). That is not a real carton basket. Eligibility is not an economic suitability certificate.

### Why “payback W2” and a large annual loss coexist

`beta-channels.ts:72–73,203–232` records the **first** week opened-channel cumulative contribution exceeds **then-current** capex and never resets it. C11 seed 1 has capex **0**, contribution **−200,000** in W1 and **+370,400** in W2, so it records W2. D2C setup raises capex to **20M in W3**, store signing raises it to **40M in W11**, and final combined contribution is **−130.84M**. None of those later facts invalidates the stored historical crossing under its definition. C07 seed 1 never crosses and correctly has null payback.

Keep first-crossing as a diagnostic, but add separate eventual-build recovery, final contribution-minus-investment and incremental company profit. Relabeling W2 as “hybrid payback” is misleading; changing that label does not repair economics.

## 3. Smallest sensible candidate: policy first, no blanket content subsidy

**Recommendation:** retain current content for the first follow-up; separate the online decisions from store ownership, then make investment/stock decisions on marginal contribution and realistic turnover. This is a candidate requiring measurement, not a proven profitable replacement from a prohibited rerun.

1. **Do not auto-open D2C.** Start with GT plus marketplace only, only on an actually eligible suitable SKU. Open D2C only when observed contribution after fulfilment and expected returns covers its additional fixed cost, setup over remaining weeks, and displaced GT/marketplace contribution. No channel is preferable to an idle paid channel. C07 seed 1's fixed/setup burden identifies 128.4M of avoidable charges on the frozen path, not a guaranteed 128.4M counterfactual profit increase.
2. **Stock to expected extra sales, not equal-share shelf saturation.** Preserve GT commitments and forward cover; allocate only genuinely surplus, unexpired stock and picking to online. For a store, derive its per-SKU transfer fraction from sell-through and existing shelf stock, rather than continuously filling 6,000 packs. Include owned stock and fulfilled online demand in replenishment accounting. Because fractions are applied repeatedly each day, merely changing 50% to a smaller constant can still fill an unproductive shelf eventually. A weekly public-information policy can approximate a target; exact daily reserves/transfer caps are not existing commands and would require a separate owner-approved extension.
3. **Keep the option not to build.** A single physical site serves its own cluster, not the whole region. Approve fit-out only if expected store margin exceeds paid wages, inclusive fixed cost, plausible spoilage, capex recovery and the GT contribution it displaces. Do not count positive store contribution as incremental success: C15 seed 1's GT-owned store contributes **+55,377,400**, pays back in W49, yet company profit is **430,068,040 below GT**. Physical contribution can already be positive under current content without the build being a sensible substitution.
4. **Separate acceptance arms:** GT / GT+marketplace / GT+D2C on offered seats in the GDD Hợp categories (C03, C05 large packs, C16–C20 as eligible), with no compulsory store. Retain the physical arm separately for M10. Keep small-order loss fixtures and observations; do not declare universal online profitability an objective.

### Non-simulated break-even bounds

For a delivered, non-returned order with q identical packs, price p, actual COGS c and percentage fee f:

`trading contribution = q × (p × (1 − f) − c) − packing − freight − new-customer marketing`.

This optimistic arithmetic excludes returns, fixed costs, shared overhead and GT opportunity cost. Integer fee rounding can move thresholds at a boundary.

| Existing SKU, conservative fast supplier COGS | Marketplace packs/order to cover 12k | D2C repeat packs/order to cover 18k | D2C new packs/order to cover 30k |
|---|---:|---:|---:|
| C07-03: p=6,500, c=3,900 | 9 | 8 | 13 |
| C11-03: p=24,000, c=16,000 | 4 | 3 | 4 |

C11's marketplace one-pack arithmetic is `24,000 − 16,000 − 4,320 − 12,000 = −8,320`; a new D2C one-pack order is `24,000 − 16,000 − 480 − 18,000 − 12,000 = −22,480`. Both agree with early observed loss examples. Lowering shares does not make these baskets profitable. An online price high enough to repair a one-pack basket may eliminate demand or shift it back to GT.

**A harness policy cannot currently enforce minimum basket size.** Commands expose price and mix, not an order-value floor or basket bundler. Choice dispatches one selected SKU with quantity bounded by that purchase's need/wallet (`choice.ts:267–277`; `round.ts:1286–1287`); it does not promise a multi-SKU consolidated cart. Rejecting small baskets at dispatch, adding cartons or altering pack economics would be a separate engine/contracts or content task, not a hidden assumption in a “surplus-only” policy.

For suitable eligible SKUs with sufficiently high one-pack margin, policy alone can plausibly work; for these cheap C07/C11 baskets it may rationally choose no online allocation. Test a real Hợp category before claiming a content defect common to online. If Hợp still fails under the isolated policy, the smallest next content candidate should be **one demonstrated large-pack SKU/basket correction**, preserving price/COGS/pack-unit/footprint/demand consistency—not globally cheaper freight or zero fees. A carton cannot be created by merely relabeling the 90g pack LARGE. Owner must preserve small-order losses and baseline demand/value, validate schemas, update affected fixtures and pin a new snapshot.

For owned C11 seed 1, measured gross **128,563,200** falls **57,436,800** short of the **166M wages+fixed + 20M fit-out** recovery target. Cutting fixed costs alone would require about **1.401M/week** over 41 open weeks, pushing inclusive fixed cost below existing 1.8M rent unless rent also changes. That is not a harmless overhead trim. An extra **7,978 packs at 7,200 margin** over the open period would cover that arithmetic gap before extra costs, but no evidence guarantees that additional demand. Fix assortment/overstock and measure; do not increase service capacity or add household demand as a substitute.

### Risks to B-1 / B-2 / B-8

- **B-1:** global channel subsidies change NPC investment/strategy advantages too; cheap owned coverage or cheap online may privilege expansion-oriented profiles. Preserve four-party profile-balance checks (no profile >40% wins), not merely the player's 0/16 statistic from eight-company matches.
- **B-2:** store DMS2/ERP2/TMS2 and D2C DMS1/CRM1 gates make channel ROI part of technology value. Free prerequisites, staffing or setup would confound the target tech win range **55–70%** and tier-1 median payback **≤6 weeks**. Keep paired controls and real purchases; isolate online from unnecessary store-prerequisite buying in a separately specified experiment, not by granting equal free tech.
- **B-8:** postponing/omitting D2C changes web exposure; moving volume onto marketplace changes the impact of D2C-targeted disruptions and defensive ROI. With risks off, this pack says nothing about the 26-week correctly typed 1★ defense break-even or the ≤10 percentage-point profile win-rate change when cards are enabled. Do not “solve” economics by removing exposure or making defenses free.

The minimum first change is harness policy/measurement, leaving engine demand, fees, eligibility, security and tech costs intact. Any later content correction still affects all actors and needs paired B-1/B-2/B-8 follow-up; no non-dominance guarantee follows from these arithmetic bounds.

## 4. C10: baseline seat/policy failure plus incremental channel harm

| Industrial-C10, seed | GT profit | GT-owned profit | Hybrid profit | Cluster-chain profit |
|---|---:|---:|---:|---:|
| 1 | −256,861,500 | −350,342,938 | −497,771,168 | −533,826,482 |
| 2 | −256,993,014 | −279,033,664 | −358,491,482 | −521,414,714 |
| 3 | −198,843,844 | −198,843,844 | −329,843,754 | −198,843,844 |
| 4 | −227,081,640 | −257,942,140 | −427,906,954 | −414,929,192 |

GT loses **198.8–257.0M with zero channel fees/capex**. All four GT runs avoid sticky insolvency; accounting loss is not synonymous with bankruptcy. Seed 3 never obtains the TMS prerequisite for a store: GT, GT-owned and cluster-chain exactly coincide, while hybrid loses a further **130,999,910** with online contribution **−123,018,522**. A paid store is not required for the baseline C10 failure. Conversely, cluster-chain seeds 1/2/4 become insolvent; extra-channel policy can make the situation worse.

R25 establishes a general mechanism: firms share a fixed household/outlet pool while each bears overhead. But its negative industrial par cells are **C04/C09/C12/C17, not C10**. Frozen industrial-C10 annual pars are **1,733,341,943 / 625,086,966 / 344,844,299 VND** at occupancy 1/2/3 (`packages/content/src/beta-seat-par.ts:91–93`, generated at **4f0c5b6**, after T379). Those positive historical means are neither guarantees for p100-c14 channelPlayer nor matched current GT controls. Par affects score normalization; changing it cannot repair an accounting P&L loss.

**Conclusion:** investigate baseline C10 procurement/pricing, shared prerequisite upkeep and actual competing seat occupancy before channel tuning. Crowding is a plausible mechanism, not a measured cause here: channel artifacts do not retain NPC weekly seat paths, rival prices, or occupancy. The GT control also buys store prerequisites, so it is not a lean no-tech/online-only baseline. Do not label C10 an intrinsically impossible industry or lower its par to manufacture solvency.

## Requests and verification

1. **Harness owner:** implement a separately specified GT / GT+marketplace / GT+D2C comparison on eligible Hợp seats; preserve old four-arm evidence. First change policy, not tariffs: defer unprofitable openings, account for owned stock/online sales, protect GT cover, and target per-SKU store turnover. Keep paid staffing and natural capital constraints. Update CLI selections, arm/schema/checkpoint/summary wiring and existing funded fixtures/tests together; preserve non-experiment `channelPlayer` callers.
2. **Harness/engine measurement owners:** retain GT sell-in/sell-out packs and revenue/COGS, online delivered packs/revenue/COGS/fees **by kind**, non-store spoilage/logistics/hiring/payroll, transfer quantities and picking/stock rejections, and NPC weekly seat/occupancy. Add eventual-build recovery alongside immutable first crossing. These measurements, not a guessed residual-to-packs conversion, can resolve C11's −341.41M and C10 crowding attribution. Schema extensions must go through the coordinator; no contracts changed here.
3. **Content owner, only if needed after isolated evidence:** inspect real large-pack/basket suitability (especially the C07 single-pack/carton mismatch). Propose one bounded, documented candidate with consistent units/value/demand and preserved small-order losses; do not cut rent/wages/freight across the catalogue to rescue the bundled policy.
4. **Coordinator:** own pinned remote confirmation and B-1/B-2/B-8 checks; retain prior replay snapshots. Compare incremental total company profit, solvency, realized openings, channel contribution and eventual recovery, on paired seeds with wins and losses. Four industrial seeds do not establish Hợp coverage, dense/sparse viability or universal non-dominance.

**Tests run:** none, intentionally. This is the requested read-only document review; no experiments or match-simulating tests were authorized or executed. Supplied CI completion lines above are historical evidence, not tests run by this review. Arithmetic is derived from the inspected saved CSV flows/cumulative fields; attempted local analysis-interpreter calls did not execute because approval was required. No fresh simulation or reconstructed hidden ledger is claimed.

**Static check:** `git diff --no-index --check /dev/null docs/reviews/r29-b10-channels.md` — exit 0, no whitespace diagnostics. `git status --short` showed only the new requested review file at verification time.

**Known limits:** the accounting bridges are exact for the reported columns, but the remaining company-P&L change is not a causal GT-volume estimate. Basket/fee bounds are optimistic arithmetic, not predicted sales or profits. Separate marketplace/D2C annual economics, rival responses and C10 occupancy are unavailable. No gate, guaranteed profitable policy, or universal economic impossibility is established.
