# R32 — Market path noise over 52 weeks

Date: 2026-12-11. Review of `b4c-4154c08`; no engine/content changes or new simulations.

## Verdict

- **Fact:** this is deterministic path sensitivity, not failed reproducibility. The exact null reproduces base. Jitter changes seeded market allocation ties **and neutral shared-capacity allocation**, not an independently sampled household demand total. Calling it a single different household draw overstates what the control isolates.
- **Fact:** the supplied shard q95 values are actually **sample maxima**: each eligible shard contains only 9–18 jitter comparisons. They range from 7.6106% to 24.7403%; they are neither eight precise population tail estimates nor the typical match effect. Reallocation clears the reported threshold in **6/8**, not the brief's 7/8 shards.
- **Fact:** a traced industrial-C01 player has a one-pack difference in W1, a P&L difference in W2, million-VND weekly differences by W4–6, then a reversal of direction and a final **+141.445M VND annual profit / +1,468 score bps**. Other seats start differently. This supports stateful amplification, **not a demonstrated exponential growth law**.
- **Fact:** small profit-par denominators and rank-in-score are not the explanation. The scorer floors financial normalization at starting capital; rank is an output. All eight shard-tail observations are mainly profit/capital effects. Final resilience is 2,250 weighted bps in all 5,120 final rows and contributes **zero** to final jitter differences. Last-four-trading-week share can nevertheless dominate individual smaller score changes.
- **Fact, hand census:** player final rank changes in **82/192 = 42.7%** of scheduled jitter comparisons, ranging from 20.8% in C03 to 64.6% in C04. An NPC census restricted to shard 0 finds **79/168 = 47.0%** changes. These are correlated observations, not independent trials or an all-shard NPC estimate.
- **Inference:** the strongest supported amplification path is shelf allocation → observed sell-out → reorder/inventory/delivery → realized profit; adaptive procurement and NPC thresholds can further separate paths. Pantry/deferrals are real memory. **Purchase/stockout-driven learned household loyalty is not implemented**, so that loop cannot explain this archive.
- **Decision:** treat this as a **competitive-balance and measurement defect requiring investigation before acceptance**, not a determinism defect or proof that all skill is overwhelmed. Keep B-4/B-5/B-6 unresolved/failed on their own evidence. First isolate RNG displacement and operational thresholds; do not conceal economic variance by changing score denominators, removing all randomness, or loosening gates.

## Evidence, scope, and method

### Citation key and provenance

`A_i` means:

`I:/AnhTu/Side_Project/_tc_gha_out/b4c-4154c08/b4c-4154c08-<i>/b4c/s<i>/`, for `i = 0…7`.

Thus `A_0/rows.csv:826` is a physical CSV line, including the header at line 1. These paths are outside the repository; this review does not copy or modify them.

`A_0/manifest.json:1–160` records commit `4154c08`, contracts `0.12.17`, Node `v26.14.0`, 52 weeks, the four sampled seats, seeds 1–2, and salts j1/j2/j3. Successive shards cover seeds 3–16. Content hash is `a726f2b5d9576b9ae5094cd8a7d7c45cce28742e1a9de2e775962d233aab7621`. Effective events/risks are off. This is paid **b4-equipped**, not an unequipped tech experiment.

Review surface: contracts/config and report schemas; engine RNG, choice/allocation, reorder, round accounting, memory, scoring and NPC policies; service2/equipped player; B-4 runner/summary; related B-5/B-6 evidence. Read `AGENTS.md`, `docs/reviews/r31-b4-equipped.md`, and `docs/ENGINE-INTEGRATION.md`. No callers, exports, fixtures, schemas or content are changed. Unrelated in-progress T402 sensitivity edits are not R32 changes or evidence of a completed run.

### What is measured, and what is not

- Pair by `(sampleSeat, seed, profileShift, companyId, week)`; compare jitter-1/2/3 with that cohort's base. Revenue/profit columns are **weekly ledger flows**, not cumulative values. Annual profit is their 52-week sum (`packages/test-harness/src/experiments/beta-common.ts:131–162`; `beta-ablation.ts:125–141`).
- `gtPacksSold` is attributed **consumer shelf sell-out**. GT wholesale revenue is booked on delivery to outlets; it is not that week's consumer shelf value. A lower pack count alongside higher revenue is not automatically a ledger contradiction.
- `scoreBps`, v2 parts and `finalRank` come from `report.finalResult`, hence are available at W52 only in these B-4 rows (`beta-common.ts:157–180`). Blank interim score is **missing, not zero**. There is no retained weekly rank trace here. Cash alone cannot reconstruct equity/EVA; GT packs cannot reconstruct value-share.
- `fillBps` weights **aggregate cluster/SKU consumer demand served** by the company's shelf sales (`beta-common.ts:142–163`; `packages/sim-core/src/round.ts:1623–1626`). It is neither the company's own GT order fill nor an input that policies directly read. NPC fill is missing in this archive, not zero.
- The same match `stateHash` is repeated on every company row. Its first difference cannot identify which company or economic variable changed first.
- Read-only Python/PowerShell processing required approval and did not execute. Results below use file reads/searches and hand arithmetic. **No automated weekly population aggregation, growth fit, seed-block interval, or all-shard NPC census was completed.** Selected trajectories and the restricted NPC count are labeled accordingly. No tests or match simulations were run.

### Eligibility and the reported noise threshold

B-4 keeps complete **ten-arm** cohorts with at least 26 common active WMS2/TMS2/Vin-4 weeks (`beta-ablation.ts:104–124`). This leaves 37/64 cohorts: 15 incomplete and 12 with insufficient common exposure. It yields 111 eligible jitter comparisons, not 111 independent seeds. Completeness depends on post-intervention paths, so it is a selected-cohort estimand; do not silently transfer its tail to all scheduled matches.

| Shard / seeds | Included / 8 | Jitter pairs | Reported n % | Reallocation median absolute effect % | Clears n? |
|---|---:|---:|---:|---:|---|
| 0 / 1–2 | 4 | 12 | 13.0061 | 19.7748 | Yes |
| 1 / 3–4 | 3 | 9 | 7.6106 | 38.6823 | Yes |
| 2 / 5–6 | 6 | 18 | 8.2178 | 11.2856 | Yes |
| 3 / 7–8 | 3 | 9 | 20.4091 | 33.9593 | Yes |
| 4 / 9–10 | 6 | 18 | 9.6530 | 7.4462 | **No** |
| 5 / 11–12 | 6 | 18 | 24.7403 | 16.7033 | **No** |
| 6 / 13–14 | 3 | 9 | 15.2400 | 29.1565 | Yes |
| 7 / 15–16 | 6 | 18 | 19.2484 | 25.6460 | Yes |

Sources: every `A_i/summary.md:2,64,69`. `beta-ablation.ts:143–165` takes sorted element `ceil(0.95*N)-1`. With N = 9, 12 or 18 this is the maximum. Do not average these eight maxima to obtain a pooled q95. The comparison also deliberately puts a mechanism **median** against a jitter **tail**, a conservative screening rule rather than an effect confidence interval.

## 1. Shape and onset of divergence

### 1.1 A fully traceable player example: seed 2, industrial-C01, jitter-3

Weekly flows below are millions of VND, rounded to three decimals. Each row cites base / jitter-3 lines in `A_0/rows.csv`. Showing both flows preserves sign; their absolute difference answers the local magnitude question.

| Week | Revenue base / jitter | Profit base / jitter | CSV lines base / jitter |
|---|---|---|---|
| 1 | 78.050 / 78.050 | 12.171 / 12.171 | 418 / 30370 |
| 2 | 103.290 / 103.410 | 15.130 / 15.165 | 426 / 30378 |
| 3 | 106.758 / 106.738 | 15.284 / 15.288 | 434 / 30386 |
| 4 | 100.426 / 95.492 | 12.555 / 11.209 | 442 / 30394 |
| 5 | 89.320 / 79.960 | 9.624 / 7.120 | 450 / 30402 |
| 6 | 101.832 / 92.552 | 13.381 / 10.338 | 458 / 30410 |
| 7 | 100.852 / 104.858 | 12.490 / 13.204 | 466 / 30418 |
| 8 | 101.790 / 104.492 | 12.614 / 12.982 | 474 / 30426 |
| 9 | 100.512 / 103.602 | 12.753 / 13.486 | 482 / 30434 |
| 10 | 99.606 / 100.150 | 12.574 / 12.676 | 490 / 30442 |
| 11 | 98.882 / 98.762 | 12.340 / 12.353 | 498 / 30450 |
| 12 | 100.616 / 98.036 | 12.875 / 12.121 | 506 / 30458 |
| 13 | 102.350 / 98.202 | 13.415 / 12.118 | 514 / 30466 |
| 20 | 102.350 / 107.768 | 13.445 / 14.893 | 570 / 30522 |
| 26 | 102.350 / 115.836 | 13.450 / 17.307 | 618 / 30570 |
| 39 | 102.350 / 119.376 | 13.450 / 18.303 | 722 / 30674 |
| 52 | 102.350 / 119.822 | 15.550 / 20.529 | 826 / 30778 |

At W1, sell-out differs by **one pack** (10,444 versus 10,443), with identical revenue, profit and cash. Aggregate weighted fill differs already: 5,149.34594 versus 5,149.24313 bps. W2's profit difference is only 34,140 VND. By W6 it is −3,042,944 VND, while cash is 423.579M versus 419.342M and weighted fill 5,611.45 versus 4,577.78 bps. W7 changes the profit sign despite still lower jitter fill. Thus fill divergence precedes visible P&L here, but this **does not identify fill as a causal variable** or prove a universal fill→profit timing rule.

Annual profit is 690,052,248 → 831,496,808 VND, **+141,444,560 (+20.5%)**; final score 11,287 → 12,755, **+1,468 (+13.0061%)** (`A_0/summary.md:31,40`). Final cash is 974.969M → 1,098.941M. The late path favors jitter, although W4–6 favored base. This is not a monotonic exponentially growing absolute gap.

### 1.2 Seat heterogeneity, not one universal onset

The following are **four seed-2/jitter-3 examples**, not median trajectories over all seeds. For player weekly rows, line offset is eight per week.

| Scheduled seat | First observed player difference | Later weekly evidence | Annual profit delta / final score delta |
|---|---|---|---|
| industrial-C01 | W1 packs/fill; W2 P&L | Million-VND profit gap by W4; direction later reverses | +141.445M / +1,468 |
| residential-C02 | W1 identical; W2 +1 pack and +1,186 VND profit | W10 revenue 77.040M / 121.808M; profit 4.430M / 15.117M | +33.550M / **−97** |
| central_market-C03 | W1–2 player economics identical; W3 +2 packs, +3,320 VND profit | W26 profit 15.659M / 21.363M; W39 26.007M / 12.952M; W52 20.986M / 30.284M | +16.639M / +51 |
| new_urban-C04 | W1 identical; W2 +3 packs with identical P&L; W3 P&L differs | W13 profit 5.829M / 5.949M; W39 5.665M / 6.109M; W52 16.001M / 6.041M | −2.374M / **+567** |

Sources: C02 base/jitter W1 `1250/31202`, W2 `1258/31210`, W10 `1322/31274`, final `1658/31610`; C03 W1 `2082/32034`, W3 `2098/32050`, W26 `2282/32234`, W39 `2386/32338`, final `2490/32442`; C04 W1 `2914/32866`, W2 `2922/32874`, W3 `2930/32882`, W13 `3010/32962`, W39 `3218/33170`, final `3322/33274`, all in `A_0/rows.csv`. Annual sums are also in `A_0/summary.md:21,30,41,50,51,60`.

### 1.3 NPCs diverge too

In the same industrial-C01 match, COST_LEADER has W1 sell-out 8,777 / 8,773 with identical revenue/profit/cash (`A_0/rows.csv:419,30371`). W2 profit is 9,262,808 / 9,267,408 and packs 13,252 / 13,396 (`427,30379`). BALANCED's W2 profit is 26,593,485 / 26,537,166 (`433,30385`). LEAN_OPERATOR has W2 pack differences before P&L differences (`432,30384`). An unsalted NPC RNG does not make their actions invariant once observed state diverges.

A later discontinuity is visible for LEAN_OPERATOR: base stays central_market-C10, whereas jitter-3 is still C10 at W29, then C07 at W30, C11 at W33, C07 at W37 and C11 at W41 (`A_0/rows.csv:30600,30608,30632,30664,30696`; LEAN_OPERATOR's final base/jitter rows are `832/30784`). These sector changes can propagate path differences, but happen far too late to explain the first W1/W2 differences.

### 1.4 Linear versus exponential: what can actually be concluded

**Fact:** current flows separate quickly in some examples, reconverge/change sign, and can settle onto different persistent plateaus. Final score separation is measurable; **weekly canonical score separation is unavailable**. No population growth exponent or common divergence week is established.

**Inference:** the code and traces reject a useful model of purely independent, state-free weekly rounding noise. They support a nonlinear adaptive dynamical system with thresholds and constrained stocks. They do **not** prove exponential instability: both arms are re-salted repeatedly throughout the match, so continued input perturbations are mixed with propagation of earlier differences.

The statistical alternatives also need correct definitions. Independent zero-mean weekly signed profit shocks produce cumulative RMS approximately proportional to √t, not automatically linear absolute cumulative divergence; persistent bias can produce linear drift. Neither is tested by fitting a straight line to a final score percentage. A future authorized analysis should retain weekly signed and absolute flow differences, signed cumulative P&L differences, RMS/quantiles across **seed blocks**, and canonical interim parts. Use an identical-state, one-time perturbation followed by common future RNG to isolate propagation; compare with ongoing jitter and a fixed-command diagnostic. Do not label an endpoint ratio a Lyapunov exponent.

## 2. Amplification paths, ranked by evidence

### 2.1 What the salt changes

- `packages/contracts/src/state.ts:23–35`: optional `rngSalt` promises unchanged legacy keys when absent, and limits the salt to market/shared-capacity streams.
- `packages/sim-core/src/round.ts:838–839`: salted market RNG; `1062–1105`, especially `1078`: salted neutral per-outlet/day capacity allocation.
- `packages/sim-core/src/market/allocation.ts:136–185`: proportional integer floors and largest remainders, with seeded rotation for equal remainders. This is **not multinomial household sampling**.
- `packages/sim-core/src/market/models/choice.ts:27–57`: demand generation uses deterministic quantities and carry. `run-round.ts:30–45` leaves NPC streams unsalted; `round.ts:1219` uses a separate owned-service stream.

There are two distinct sensitivities: a genuine changed allocation/tie under the salt, and a sequential-stream **draw-displacement** effect when a state-dependent branch changes later RNG calls. Re-salting both streams throughout 52 weeks does not isolate one from the other. Identical seeds still reproduce each complete path exactly.

### 2.2 Ranked loop inventory

| Rank | Path and source | Evidence in these rows | Strength / limit |
|---|---|---|---|
| 1 | Shelf sell-out → recent sales → outlet reorder → shelf/warehouse stock and delivery → new sales/profit. `round.ts:1337–1346,1378–1395`; `market/reorder.ts:103–147`; delivery accounting `round.ts:1123–1163`. | One-pack W1 differences precede small W2 P&L and large W4–6 gaps; later industrial paths sustain different revenue levels. | Strongest supported economic propagation path. Rows lack per-SKU orders/stock, so its causal contribution is not numerically isolated. |
| 2 | Shortages → substitution/loss/deferral and pantry → changed next demand, wallet use and reorder history. `market/models/choice.ts:267–321`; `market/models/logit-v3.ts:55–101,126–137`; `market/models/pantry.ts:118–132`; memory persists at `round.ts:1502–1504`. | Aggregate fill differs before P&L in C01; packs/fill subsequently separate; no-pantry/no-reallocation are real global interventions. | Implemented feedback, but no daily retry/pantry telemetry in these CSVs; fill is an outcome, not proof of a specific branch. No-pantry effect below jitter does not imply no pantry propagation. |
| 3 | Realized sell-in → AR/cash → affordable procurement, MOQ, warehouse space/capacity → deliverable stock. `round.ts:942–968,1123–1163,1234–1235,1427–1436`; `service2-player.ts:61–140`; `npc/utility-v3.ts:13–30,82–135,170–175,218–223`. | C01 cash diverges after sales differences; final raw annual-profit differences reach 95–245M in shard-tail examples. | Mechanically present. Cash is ample in the traced player later, so do not claim a binding cash shortage without command/rejection/PO evidence. Capacity, credit and MOQ can bind without insolvency. |
| 4 | Observed own demand/stockouts → discrete NPC pricing/procurement; ≥3-stockout-day censoring and candidate/clearing-price thresholds → changed operations. `npc/utility-v3.ts:111–135,170–175,218–223`; softmax `npc/utility-v1.ts:29–41`. | NPC economics change early; substantial final-rank changes despite unsalted NPC streams. | Strong code plausibility, not an observed command-level decomposition. Same draw plus changed candidate set/weights can select a different action. |
| 5 | Profit/cash thresholds → tech/channel investment or sector pivot → different cost/competition/occupancy/par trajectory. `npc/utility-v3-compose.ts:175–250`; `npc/sector-policy.ts:63–95`; `sector.ts:242–265`. | LEAN_OPERATOR's repeated later pivots differ in the traced match. | A demonstrated later path difference; not the initiating W1 loop, and no population variance share is measured. |
| 6 | Staffing/service capacity and attrition → picking/routes/site feasibility → sales. `round.ts:988–1033`; `tech/hrms.ts:771–807`; `service2-player.ts:14–58`. | These CSVs have no workforce/capacity trace proving a staffing discontinuity. | Present but weakest row-level attribution here. Service2 restores starting staffing with attrition/cash checks, **not sales-proportional staffing growth**. Do not invent automatic growth or a universal unpaid-wages→quitting rule. |

### 2.3 Important qualifications about customers and recovery

Known physical offers can retain attraction after stock reaches zero (`choice.ts:204–216,267–272`). A household can therefore allocate to an exhausted offer, then retry/defer/lose its need. Same/other-outlet retry is bounded; deferred need gets one retry (`188–196,294–321`). This is intentionally not unlimited demand recovery.

Outlet reorder uses the previous seven days' outlet/SKU sales, a cover target capped at 14 days, shelf-life limits, stock and open orders. History is **aggregated across suppliers**, not a learned preference for the original company. After day seven, a no-history SKU can fall back to one trial pack (`reorder.ts:103–147`). Censored sales history can thus sustain low restocking after a shortage; shared shelf room, supplier viability, credit and price allocation complicate recovery.

**No learned household loyalty loop:** `choice.ts:260–261,335–337` reads brand/outlet affinity from memory, but purchases and stockouts do not update it. `docs/ENGINE-INTEGRATION.md:266–269` explicitly lists loyalty learning as absent. Pantry, future-demand debits, integer carry and deferrals are persistent state; a LOST need is not permanent customer churn. Separate B2B retention can reduce allocated GT orders (`round.ts:1409–1424`); it must not be relabeled household brand learning. No evidence supports attributing this noise to accumulated affinity changes.

The B-4 player is also not fully frozen: paid **tech commands** are replayed on exact weeks, while service2 operations stay adaptive (`packages/test-harness/src/b4-equipped-player.ts:14–17,42–58`; `beta-ablation.ts:222–255`). All companies receive the content variant. Consequently an ablation's annual score difference includes rival responses and operating-policy feedback, not just a passive local mechanism coefficient.

## 3. Score formula versus real economic divergence

### 3.1 The active formula is v2

`packages/sim-core/src/scoring.ts:8,39–95` weights profit versus frozen seat par 50%, own-seat share 20%, capital/EVA 15%, resilience 15%. Do not use the legacy `profitScoreBps`/`marketShareScoreBps` columns to decompose `scoreBps`; use **`v2*ScoreBps`**. Their integer weighted parts sum to the score.

For a 52-week match, let P be total profit, B the average of the 52 applicable annual seat-par entries, S starting cash (500M VND), and E terminal liquidation equity. Ignoring integer truncation solely to display the formula:

- F = clamp(1 + (P − B) / max(|B|, S), 0, 2).
- EVA = P − 0.05 × (S + max(E, 0)).
- parEVA = 0.95B − 0.10S.
- K = clamp(1 + (EVA − parEVA) / max(|parEVA|, S), 0, 2).
- Score = floor(5000F) + floor(2000 × share component) + floor(1500K) + floor(1500 × resilience component).

Source: `scoring.ts:44–49,59–95`; starting cash and capital charge/share window `packages/content/src/an-phu-beta.ts:244,256`. The engine uses exact BigInt arithmetic, not this floating-point presentation. B changes with actual weekly seat/occupancy; it is **not** current opponents' profit. Occupancy for par caps at three, while share uses actual seat occupancy.

**Tiny par:** financial normalization is floored at S. A small/negative frozen par cannot create an arbitrarily large profit ratio. These rows also have positive ~10k-bps base scores: the harness's relative-score denominator is not near zero in the examples. Profit and capital are economically correlated because EVA contains profit; they are not two independent operational causes.

**Share:** latest four **trading** weeks, occupancy-adjusted within-seat consumer shelf-value share (`scoring.ts:61–78`). This is not whole-map public share and excludes local supply from its own-seat denominator. A small trading denominator can make a modest pack/value change influential, though the component is bounded 0–2. Changing rival occupancy can affect both this term and the frozen-par path.

**Resilience/rank:** coverage ratios are capped and have neutral zero-obligation fallbacks (`scoring.ts:130–150`). Rank is assigned **after** scoring, with insolvency, score, equity, uncapped coverage and ID ordering (`167–182`); no rank enters F/K/share. Close scores can create unstable ranks without unstable arithmetic.

### 3.2 Exact decomposition of every observation determining shard n

Each row is the eligible player pair attaining that shard's reported q95/max. Deltas are **signed weighted score bps**; profit delta is the 52-week ledger sum in millions of VND. These are selected extremes, not a population component variance decomposition.

| Shard / seed / seat / jitter | n % | Δ annual profit M | Δ score | Δ profit part | Δ share part | Δ capital part | Δ resilience |
|---|---:|---:|---:|---:|---:|---:|---:|
| 0 / 2 / C01 / j3 | 13.0061 | +141.445 | +1468 | +1106 | 0 | +362 | 0 |
| 1 / 4 / C03 / j3 | 7.6106 | −94.935 | −867 | −640 | −20 | −207 | 0 |
| 2 / 6 / C01 / j1 | 8.2178 | −101.180 | −1049 | −791 | 0 | −258 | 0 |
| 3 / 7 / C03 / j1 | 20.4091 | +185.203 | +2165 | +1248 | +514 | +403 | 0 |
| 4 / 10 / C01 / j1 | 9.6530 | −115.437 | −1199 | −903 | 0 | −296 | 0 |
| 5 / 12 / C01 / j3 | 24.7403 | +245.447 | +2548 | +1921 | 0 | +627 | 0 |
| 6 / 13 / C03 / j1 | 15.2400 | −225.719 | −2188 | −1522 | −175 | −491 | 0 |
| 7 / 15 / C03 / j1 | 19.2484 | +206.661 | +2146 | +1393 | +304 | +449 | 0 |

CSV sources, base / jitter: `A_0:826/30778`; `A_1:2490/32442`; `A_2:826/24122`; `A_3:2074/25370`; `A_4:826/24122`; `A_5:826/30778`; `A_6:2074/25370`; `A_7:2074/25370`, all `rows.csv`. Annual profit sources: corresponding `summary.json` pair entries: shards 0/5 `953–963`, shard 1 `1005–1015`, shards 2/4 `745–755`, shards 3/6/7 `784–794`.

For the largest tail, seed 12 C01, profit is 594,948,480 → 840,395,524 (**+41.3%**); score is 10,299 → 12,847 (+24.7403%). Profit part explains 1,921/2,548 ≈75.4% and capital 627/2,548 ≈24.6%, with **no share or resilience movement**. This alone rules out an explanation purely in terms of volatile share or rank normalization.

A search census finds `,2250,complete,` or `,2250,incomplete,` at the v2-resilience/exposure boundary in **640 final rows per shard = 5,120 total**, matching 8 cohorts × 10 arms × 8 companies × 8 shards. Thus final resilience is equal across all arms/companies here. This does not establish constant interim resilience or make the resilience formula universally harmless.

### 3.3 Share can still reverse the economic sign

Seed 2 jitter-3 examples, `A_0/rows.csv`:

- **C02**, `1658/31610`: annual profit **+33.550M**, but score −97 = **+152 profit −297 share +48 capital +0 resilience**. Final rank remains eighth.
- **C04**, `3322/33274`: annual profit **−2.374M**, but score +567 = **−23 profit +597 share −7 capital +0 resilience**; final rank seventh → sixth.
- **C03**, `2490/32442`: +16.639M profit, +51 score = **+112 −97 +36 +0**; rank first unchanged.

Therefore: financial path divergence dominates the measured shard tails, while a short share window can dominate other pairs. Neither “all noise is the score” nor “the score never amplifies noise” is supported. Do not infer an overall variance percentage from these selected pairs; covariances and clipped components require a full paired population analysis.

## 4. Luck versus skill and rank stability

### 4.1 Player: all scheduled cohorts, hand-counted

Compare the W52 player `finalRank` of each jitter with its own base. Include **all 64 scheduled cohorts**, regardless of B-4 equipment eligibility; this answers scheduled-game rank sensitivity rather than the selected 37-cohort gate estimand.

| Shard | j1 changes / 8 | j2 changes / 8 | j3 changes / 8 | Total / 24 |
|---|---:|---:|---:|---:|
| 0 | 3 | 4 | 5 | 12 |
| 1 | 6 | 4 | 3 | 13 |
| 2 | 3 | 3 | 3 | 9 |
| 3 | 4 | 5 | 6 | 15 |
| 4 | 1 | 2 | 2 | 5 |
| 5 | 4 | 3 | 4 | 11 |
| 6 | 4 | 1 | 3 | 8 |
| 7 | 2 | 4 | 3 | 9 |
| **Total** | **27** | **26** | **29** | **82 / 192 = 42.7%** |

| Scheduled seat | Rank changes / 48 | Rate |
|---|---:|---:|
| industrial-C01 | 14 | 29.2% |
| residential-C02 | 27 | 56.3% |
| central_market-C03 | 10 | 20.8% |
| new_urban-C04 | 31 | 64.6% |

Audit citation for **every** `A_i/rows.csv`: base final player lines `410,826,1242,1658,2074,2490,2906,3322`; j1 `23706,24122,24538,24954,25370,25786,26202,26618`; j2 `27034,27450,27866,28282,28698,29114,29530,29946`; j3 `30362,30778,31194,31610,32026,32442,32858,33274`. Within an arm these are C01 odd/even seed, C02 odd/even, C03 odd/even, C04 odd/even. These are a **hand tally**, not an automated calculation or a confidence interval. Seat/seed/jitter comparisons share a baseline and opponents; resample whole seeds for uncertainty.

### 4.2 NPCs: measured shard-0 subset, not a full census

For shard 0's eight scheduled matches × seven NPCs, rank changes versus base are j1 **21/56**, j2 **32/56**, j3 **26/56**: **79/168 = 47.0%**. For each player line in the preceding citation, the next seven CSV lines contain NPCs in setup-slot order 1–7. This supplies all 224 final base/jitter NPC rows used by this subset tally. No all-eight-shard NPC rate is claimed; the full requested census would compare **1,344** jitter NPC finals against their matched bases and remains uncomputed.

A concrete full match illustrates why rank variation is not player-only. Seed 2/C01 ranks in company order PLAYER, COST_LEADER, COVERAGE_BUILDER, DIGITAL_OPTIMIZER, SERVICE_CHAMPION, BRAND_BUILDER, LEAN_OPERATOR, BALANCED:

| Arm | Eight final ranks |
|---|---|
| base | 2, 3, 5, 8, 7, 4, 6, 1 |
| jitter-1 | 1, 2, 6, 5, 7, 4, 8, 3 |
| jitter-2 | 3, 2, 7, 6, 8, 1, 5, 4 |
| jitter-3 | 1, 4, 5, 8, 7, 2, 6, 3 |

Sources: `A_0/rows.csv:826–833,24122–24129,27450–27457,30778–30785`.

Rank changes do not themselves measure player skill: these are the **same policies** under changed market/capacity streams. A frequent seventh↔eighth change is not equivalent to frequent winner reversal. A complete follow-up should report winner/top-two changes, absolute rank displacement, pairwise ordering reversals and score-margin crossing separately.

### 4.3 Comparison with actual gate-relevant margins

- In the traced C01 base, the player scores 11,287 and winning BALANCED 11,523: just **236 bps** apart (`A_0/rows.csv:826,833`). Jitter-3 moves the player +1,468 bps and from second to first; j1 also wins, j2 finishes third. Noise is large enough to cross this actual competitive margin.
- B-4's intended >2% score effects are often much smaller than the observed tails: at an 11k base score, 2% is about **220 bps**. `A_0/summary.md:12–16,64–69` shows TMS median 0.8927%, WMS 3.1078%, synergy 2.7373%, pantry 1.6591%, against n 13.0061%. This does not show each mechanism is economically useless; it shows annual adaptive score differences cannot cleanly attribute such small effects in this small sample. R31's direct TMS cost-base explanation still applies (`docs/reviews/r31-b4-equipped.md`).
- B-6 is related but not the same experiment. `docs/reviews/r27-b6-after-pivots.md:9–16,88–115` reports W4/final rho ≈0.2849 and only 2/112 midpoint-last comebacks. A successful comeback wins by **117 bps**; close failed-comeback deficits include **297,351,405,439,581,689,798,900,996,1065 bps**. B-4 tail movements can exceed those margins. But other B-6 deficits are **2,964/3,077/6,181 bps**, and 99/112 midpoint-last companies finish seventh/eighth. Different populations/rotations mean these comparisons are scale diagnostics, **not a calculation of how many B-6 outcomes jitter would reverse**.
- B-2 tests a paired **annual-profit win probability** of 55–70%, not a global-rank gap (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:1130–1164`; `packages/test-harness/src/experiments/beta-tech-value.ts:1–110`). Rank sensitivity cannot be substituted for its profit estimand, nor can these B-4 rows estimate a human skill distribution.

**Inference:** the observed luck can plausibly obscure modest strategic advantages and flip close contests, but these data do not establish that good and bad strategies are indistinguishable, or that every match's winner is random. That requires deliberately contrasted policies under repeated paired market paths.

## 5. Design judgment and measurement requirements

### 5.1 Acceptable stochastic competition versus a defect

Some irreducible market uncertainty is compatible with a competitive game. The acceptance issue is **variance relative to actionable strategy advantage, recoverability and player feedback**, not nonzero variance alone. Here the actual micro-allocation randomness is small, yet the observed 52-week path tails produce 95–245M VND profit changes and frequent rank reversals under identical policies. Alongside failing B-5/B-6 diagnostics, this is too large to dismiss without a stability budget and stronger measurements.

**Decision/inference:** classify as an unresolved design/balance defect before competitive acceptance. It is not evidence of nondeterminism, learned-loyalty bugs, or a numerical division blow-up. Do not promise that a small patch will pass all gates. More seeds reduce **uncertainty about noise and treatment effects**; they do not reduce the luck in a single played match.

### 5.2 Smallest candidate levers, in recommended order

These are hypotheses for separate authorized owner work, **not changes made or verified by R32**. Adopt one at a time only after diagnostics identify its contribution.

| Priority / lever | Expected directional effect | What it could break / how to constrain it |
|---|---|---|
| 1. Stable operation-keyed tie RNG, preserving seeded fair tie rotation (`round.ts:838–839`, `market/allocation.ts:136–185`, choice call sites). | Stop an unrelated branch from displacing all subsequent market tie draws. Improves counterfactual coupling; may reduce spillover noise, but genuine altered ties and feedback remain. | Changes deterministic outputs/goldens. Need unique stable day/cohort/need/stage keys; no collisions, clock or unseeded RNG. Keying alone **does not guarantee lower marginal outcome variance**. Version model/replay semantics; preserve old saves. Never replace fair ties with lexical-ID preference. |
| 2. Stabilize reorder recovery using existing sales windows/targets (`market/reorder.ts:103–147`). | Reduce a transient shortage becoming a persistent low-sales/low-reorder trap; consider a bounded recovery/trial floor or target hysteresis. | More stock, working capital, spoilage and shelf competition; can blunt meaningful logistics skill. Respect wallets, MOQ, credit, shelf life and space. Use allowed observations, not hidden unmet demand. Simply shortening cover can worsen shortages. A new persistent target requires coordinator-approved state contracts. |
| 3. NPC hysteresis around censored-demand/price and procurement thresholds (`npc/utility-v3.ts:111–135,170–175,218–223`). | Avoid a one-day stockout-count or tiny demand/profit change causing a large discrete action switch. Prefer an existing-history bounded estimate/deadband before adding new state. | Slower recovery and response to real trends; may reduce profile differences or bias demand estimates. Must not treat a stockout as true zero demand, read private rival data, or change policy information privileges. |
| 4. Investment/pivot decision hysteresis (`npc/utility-v3-compose.ts:175–250`; `npc/sector-policy.ts:63–95`). | Reduce tiny threshold crossings that trigger long-lived cost/sector changes. | Suppresses real strategic adaptation and may worsen B-6 comebacks/profile balance. Existing preparation/cooldown/opportunity-cost rules must remain; do not tune purely to make fewer pivots. The observed early noise predates these pivots. |
| 5. Review share-window/weight only if measured variance remains chiefly score-local (`scoring.ts:61–78`; `an-phu-beta.ts:256`). | A longer share window reduces terminal-window sensitivity, but not raw P&L divergence. | Increases early lock-in and may worsen B-6 recovery; changes approved scoring/content and all score goldens. **Not the first fix:** the eight measured shard tails are financial. Requires PO approval, not an engine cleanup. |

All options retain exact seed determinism, integer money/units, pure sim-core and runtime validation. Behavior-changing RNG/policy/content work needs owner tests, replay/golden updates and a version decision; R32 does not authorize silent contracts/schema changes. Do not add loyalty learning as a damping fix—it adds another potential positive-feedback channel. Do not smooth/erase ledger profit or inflate financial denominators to hide genuine differences.

### 5.3 Shared measurement design

1. **Separate controls.** Keep exact null equality over weekly hashes/scores; jitter only market ties and only capacity ties as separate arms, then both. Add a short-horizon identical-snapshot, one-time perturbation with common future streams. Compare fixed-command versus adaptive-policy continuations as diagnostics; the real gate still uses the intended adaptive policy. Stable RNG keys make pairing more interpretable but cannot remove real economic interactions.
2. **Retain sufficient telemetry.** At W1–52 retain canonical interim score parts/ranks without mutating the match, and per-company profit/cash/equity, physical stockouts, own GT ordered/delivered/expired packs, lost/retried/deferred demand, pantry flows, PO/rejection causes, capacity utilization, staffing and command/pivot timestamps. Use daily/per-SKU detail for a small diagnostic subset, not blindly enormous CSVs. Aggregate consumer fill must not substitute for own order-fill. New telemetry is a request to the harness/engine owners, not invented data in this review.
3. **Pair and block correctly.** Same seed/seat/rotation/setup and market replicate across treatment/control; retain signed score and annual-profit differences as well as absolute effects. Seed is the outer independent block; seats, NPCs, rotations, horizons and salts inside it are correlated. Use seed-block bootstrap/randomization or an explicit hierarchical model; report intervals by seat and pooled with declared weighting. Do not treat company rows or three jitters sharing base as independent sample size.
4. **Predeclare estimands/exclusions.** Show all scheduled runs, exposure failures and an explicitly eligible subset. Freeze exposure/setup before treatment where feasible; separately report infeasibility rather than dropping the inconvenient arm. A mechanically well-equipped diagnostic and an adaptive paid-equipment feasibility test answer different questions. Global content ablations are not player-only tech tests.
5. **Do not noise-subtract absolute effects.** A treatment below a single-run jitter tail may still have a precisely estimable expected effect across enough independent seeds. Conversely a large median absolute effect can be directionless path disruption. Report signed benefit, signs/ties, absolute sensitivity and rank stability separately. Keep the contractual >2%/dominance rules, but label the added above-noise rule as a diagnostic unless approved as a gate.

### 5.4 B-4

- Retain exact null and salts, but pool raw eligible observations with declared weights; do not average shard quantiles. Estimate uncertainty of q95 with seed blocks and publish its effective sample limits. With 9–18 pairs a shard q95 is a maximum, not a calibrated tolerance.
- For each mechanism, record its **direct binding work**: WMS pick constraints avoided, TMS delivered packs × applicable savings, live synergy thresholds, pantry-eligible transactions/future debits, retry mass that actually recovered sales. Equipment/configuration exposure alone does not establish monetized benefit (`beta-ablation.ts:107–124`; `A_0/summary.md:3–8`). Keep ledger benefit and fees/capital costs distinct.
- Cross mechanism × market replicate, with common random numbers within each comparison. Report signed P&L/score components and mechanism-by-market interaction; pair-level difference is not purified by merely replaying tech commands. Do not infer no benefit solely from a below-tail annual score effect.
- Keep B-4 failed/unresolved as currently measured; do not turn six reallocation above-noise shards into an acceptance of all five mechanisms.

### 5.5 B-5

`I:/AnhTu/Side_Project/_tc_gha_out/b5-3cfb84f/b5-3cfb84f-0/b5/s0/summary.txt:1–25` supplies a related, different estimand: public-share folds at W13/26/52, seed 1/20 seats. Example ALL q95 folds are beta-down 2.6811, beta-up 3.7511, lambda-down 2.6929, lambda-up 3.3898; price-down has infinite folds. These rows cannot be calibrated by subtracting a B-4 **score-percent** n. The brief's all-shard 26–37% row-failure range was not recomputed here.

- Add same-content jitter controls for **the same public share**, baseline-share inclusion rule, company/seat pairs and checkpoints. Estimate the noise distribution of log share ratio/fold, share-bps delta and probability of crossing 2×. Keep zeros explicit; use a separate zero-transition category rather than a convenient invented epsilon or silently dropping infinities.
- Freeze baseline setup as already intended; report movers/changed sector or profile separately, with both an intention-to-treat outcome and an explicitly stable-seat conditional diagnostic. Current moved rows are counted but not compared; they must not disappear from sensitivity interpretation.
- Separate an immediate/common-state demand/choice response to ±20% beta/lambda/price from 52-week adaptive equilibrium response. Price changes alter reference wholesale/shelf economics, not just household elasticity; demand-unit perturbations do not change wallets/population/local supply. Compare like interventions and declare these limits.
- Preserve the GDD B-5 share bound; report jitter crossing it alongside treatment crossing it. More jitter-induced failures would diagnose an unstable outcome/measurement, not automatically absolve beta/lambda/price sensitivity. T402 local edits are not new results in this review.

### 5.6 B-6

- Retain canonical W4/W26/W52 ranks and components for each replicate. Compute W4/final correlation and the specified midpoint-last→top-two rate on each actual trajectory. Cluster across seeds/rotations; jointly bootstrap the two metrics. Do not replace W4 with W13, redefine the midpoint, average ranks before evaluating the original gate, or select a favorable salt.
- Report same-policy rank reproducibility under redraws and, separately, genuine policy/strategy separation. Cross opening policy variants with repeated market paths; a policy-to-policy score/profit contrast is the skill estimand, jitter within a policy is noise. Inference about competitive play needs more than one scripted player.
- Keep stationary events-off diagnostics separate from intended announced-event gameplay. R27's two successful comebacks and many persistent bottom-two outcomes do not imply adding arbitrary late randomness will help. Increasing late luck can lower W4/final correlation further without rescuing midpoint-last firms.
- Check B-1/B-2 and profile fairness after any damping change; a more stable but systematically biased winner is not a successful repair.

### 5.7 Seeds needed: explicit planning assumptions, not a magic number

All counts below are **independent seed blocks**, with seat/rotation/market replicates nested inside; no runs are requested or performed by this review.

- **Diagnostic pilot:** 64 independent seeds × the four fixed seats × four market replicates, plus exact null and the selected mechanism/policy contrasts. Use this to estimate block-level standard deviations, tail stability and interactions. If cloud cost requires fewer initial diagnostic traces, trace a predeclared subset in detail while keeping complete summary outcomes. The existing 16 seeds are exploratory, not a stable tail calibration.
- **Mean paired effect:** an approximate two-sided 5% / 80%-power planning formula is `N ≈ 7.84 × (SD_block / target_effect)^2`. If the block-level relative-score difference SD were **10 percentage points**, detecting a 2-point mean effect needs about **196 seeds**; at SD 20 points, about **784**. These are assumed SDs, **not estimated from the maxima**. Start a confirmation plan near 256 seeds only if the pilot supports it; recalculate and retain an independent holdout. This formula is for a mean, not a median/q95 gate: use pilot-based block resampling for those.
- **Win/comeback probabilities:** worst-case independent Bernoulli precision of ±5 percentage points at 95% needs about **385** observations; ±3 points needs about **1,068**. At a true 10% comeback probability, ±3 points needs about **385** independent observations. Rotations/NPCs do not multiply independent seeds by seven/eight; actual design effect and boundary proximity determine the required budget. A point estimate inside a 55–70% band is not automatically a statistically secure B-2 pass.
- **Tail noise:** under independent draws, 59 observations give roughly a 95% chance of seeing at least one observation above the population 95th percentile, but that is **not** precise q95 estimation. About 200 independent observations yield only ten expected upper-5% observations. Plan at least ~200 seed blocks for a serious tail diagnostic and publish a seed-block quantile interval; add within-seed salts to estimate within-match variance, not to pretend to have hundreds of independent seeds.
- Predeclare sequential expansion/stop rules based on interval width and effect precision; avoid repeatedly rerunning until a gate happens to pass. None of these sample sizes reduces single-match design noise.

## Recommendation and handoff

**Do next:** keep current gate decisions, correct the reallocation result to **6/8**, and authorize a narrowly scoped telemetry/analysis task before a production damping patch. Complete the blocked population analysis first: full weekly signed/cumulative trajectories by company/seat, all **1,344** NPC rank comparisons, eligible-only versus all-scheduled rank rates, winner/top-two reversal rates, and seed-block intervals. These are missing measurements, not zeros or negative findings.

Then isolate market versus capacity jitter and one-time versus ongoing perturbations. Trial stable operation-keyed fair ties first as an RNG-coupling diagnostic; only trial reorder recovery or NPC threshold hysteresis if recorded orders/stock/commands show those boundaries carrying the amplification. Require unchanged exact replay per version, explicit golden/version updates, preserved solvency/money/units invariants, and independent B-1/B-2/B-4/B-5/B-6 checks. Do not compensate for raw-profit instability with a score-only change.

**Known limits:** this is a source review plus archived-row hand analysis, not a completed automated longitudinal study. Interim canonical scores are absent; NPC fill is unavailable; daily orders/stock/commands are absent; the NPC count is shard-0-only; population loop contributions and exponential/linear growth coefficients are unmeasured. Tail decompositions are exact selected pair differences, not causal percentages or pooled variance estimates. B-5/B-6 evidence has different populations and is only a scale/measurement comparison.

**Requests to owners:** harness/coordinator—complete read-only CSV aggregation with approved execution, then add missing telemetry and preregister cloud sampling; sim-core/market owner—evaluate RNG keying/reorder recovery without changing contracts silently; NPC owner—evaluate threshold hysteresis conditional on command traces; PO/content owner—approve any balance/score-window/version change and a competitive noise budget. No new dependency, schema change, experiment, commit, push, merge or PROGRESS update is made by R32.
