# R27 — B-6 after last-four-week share and calibrated NPC pivots

Date: 2026-12-11. Task: `docs/tasks/R27-b6-after-pivots.md`.

## Decision

**Keep B-6 failed. Do not raise the pivot floor again or change scoring weights on this evidence.** The current archive has two different problems: weak opening-rank predictiveness and almost no midpoint-last comebacks. Fixing one does not automatically fix the other.

- B-6a is approximately **0.2849**, versus 0.5–0.8. Week 13 is approximately **0.4679**, not the brief's approximately 0.6.
- B-6b is **2/112 = 1.79%**, versus 10–25%. At least **10 additional** matches must become comebacks to reach the lower band: 12/112 = 10.71%.
- **99/112** midpoint-last companies finish seventh or eighth. The problem is not just a handful of narrow third-place misses.
- Final resilience contributes **2,250 weighted score bps to all 896 companies**. It explains **none** of the final last-versus-second gaps. Financial deficits are substantial in the examples below, but share is the decisive blocker in other examples; there is no defensible single-component explanation for every company.
- There are **115 switched-sector companies**, not necessarily 115 switch commands, across 112 matches. Both comebacks occur in matches with **no observed pivot**. This does not establish that pivots cause failure.
- Even an intentionally optimistic, outcome-selected diagnostic that promotes the **ten closest failed comebacks** to second place gives B-6b 10.71% but B-6a approximately **0.2736**. This is arithmetic on existing ranks, **not a legal policy, proposed subsidy, simulation, or forecast**.

The stationary run looks **unlikely to reach both bands through a small pivot-frequency adjustment alone**. It does **not** prove that the bands are unreachable within the GDD: the GDD's announced market events are disabled here. No GDD change is demonstrated to be necessary. If the PO requires these bands specifically in this stationary eight-company diagnostic, accept a larger policy/content investigation or explicitly revise the acceptance scope; do not silently redefine week 4, the midpoint, or cumulative financial scoring.

## 1. Evidence, semantics, and limits

### Archive and provenance

Root: `I:/AnhTu/Side_Project/_tc_gha_out/npcs16-c016d3e/`.

For shard `k = 0..3`, evidence is `npcs16-c016d3e-k/npcs/sk/rows.csv` and sibling `run-k.log`. Below, `sK:L` means line L of that shard's CSV; match identifiers are **seed/profileShift**, not company-ID/profile-name pairs. Profiles rotate between fixed company IDs.

The manifest records engine commit `c016d3e`, contracts `0.12.16`, content SHA-256 `a726f2b5d9576b9ae5094cd8a7d7c45cce28742e1a9de2e775962d233aab7621`, logit-v3, utility-v3, service2, 52 weeks, and seven rotations of each of 16 seeds. `industrial-C01` is a scheduled sample label, not the player's actual seat; the public-best player picks residential-C11. `holdoutSeeds` is empty. Effective events are **off**, despite the manifest's preset saying on; the manifest also says seasons/cards/hazards/cyber are off. These are correlated training diagnostics, not full Beta acceptance or independent 112-seed evidence.

### What the CSV can and cannot answer

`rankTrace` on each final row retains canonical ranks for weeks 1–52: week 4 is index 3; week 26 index 25. Canonical rankings retain insolvency and deterministic tie-breaks.

**The score-part columns are final-only.** `packages/test-harness/src/experiments/beta-common.ts:153–177` reads them from `report.finalResult`; its interim rank-trace path retains rank, not components. Blank interim parts mean unavailable, not zero. Consequently:

- Final component gaps and observed rank reversals are measurable.
- Exact component *movement* from week 4 to week 52 is not available. Cash is not liquidation equity; weekly profit is not cumulative profit; sell-in revenue and GT packs are not the scorer's sell-out-value share.
- Cumulative profit and the profit/par part could be reconstructed from weekly profit, full occupancy history, and the matching frozen par table. That reconstruction was not executed here. Equity/EVA, share, and resilience still require missing interim scorer inputs or retained parts.
- Changed-policy profit, rival responses, changed occupancy/par, and new-event outcomes are not observed counterfactuals. A precise expected new B-6a/B-6b pair for a policy cannot be inferred from this archive.

No simulation, experiment, test, or new bootstrap was run. Read-only Python/Node CSV-processing calls required execution approval and did not execute; analysis below uses file reads/searches and hand arithmetic. In particular, this is **not** a completed automated census of component dominance or pivot timing within all 112 midpoint-last trajectories. The complete total-gap table is in Appendix A; component and pivot attributions below are explicitly identified examples, not population percentages.

### Approved scoring, not the obsolete v1 proposal

Read together: GDD §8.3, the superseding PO ruling in `docs/content-beta/decisions.md:110–113`, `docs/design/scoring-options.md`, `docs/prs/T387-seat-share-last4.md`, and `packages/sim-core/src/scoring.ts:59–95`.

Beta v2 is **50% profit versus frozen seat par / 20% occupancy-adjusted own-seat share / 15% capital efficiency / 15% resilience**, with 10% annual capital charge. Components clamp to 0–2 before weighting. Profit/par and EVA retain all completed weeks. Only share uses the last **four trading weeks**, which need not be four calendar weeks. Par occupancy is capped at three; share uses actual occupancy. Insolvent companies rank last; score ties use equity, unrounded coverage, then ID.

The current par table is already a post-T379 calibration (`packages/content/src/beta-seat-par.ts`, seeds 1–4 at `4f0c5b6`). R23's criticism of an older par generation is **not evidence** that today's table has the same defect. Refreshing par must mean independent pre-release measurement and a new frozen content version, never live rival normalization or fitting pars to reward these losing rows.

## 2. Baseline: both bands still fail

| Shard / seeds | Matches | W4/final rho | W13/final rho | Switched companies | Matches with pivots | Comebacks |
|---|---:|---:|---:|---:|---:|---:|
| 0 / 1–4 | 28 | 0.3435 | 0.4303 | 32 | 21 | 1 |
| 1 / 5–8 | 28 | 0.2449 | 0.5094 | 33 | 24 | 0 |
| 2 / 9–12 | 28 | 0.2228 | 0.4337 | 23 | 19 | 0 |
| 3 / 13–16 | 28 | 0.3282 | 0.4983 | 27 | 21 | 1 |
| Combined | 112 | ≈0.2849 | ≈0.4679 | 115 | 85 | 2 |

Source: the four logs' B-6 sections. Combined correlations are the means of the **rounded logged values**, not a newly computed raw-row estimate. This pooling works because every complete match supplies the same unique ranks 1–8 at each horizon: identical marginal rank distributions and equal shard sizes. Rounding uncertainty is approximately ±0.00005. No pooled confidence interval is claimed; do not average shard confidence limits. Any future uncertainty calculation must resample whole seeds with rotations together.

Of the 112 midpoint-last companies, final ranks are:

| Final position | Count |
|---|---:|
| 8 | 79 |
| 7 | 20 |
| 3–6 | 11 |
| 1–2 | 2 |

Pivot matches have **0/85** comebacks; matches without observed pivots have **2/27 = 7.41%**. This is selection-confounded: struggling seats/profiles choose pivots. It is neither a treatment comparison nor proof that suppressing pivots would help.

### Existing B-1 exposure

Pooled wins, each over 112 appearances: PLAYER 24 (21.43%), COST_LEADER 2 (1.79%), COVERAGE_BUILDER 9 (8.04%), DIGITAL_OPTIMIZER 7 (6.25%), SERVICE_CHAMPION 14 (12.50%), BRAND_BUILDER 38 (33.93%), LEAN_OPERATOR 8 (7.14%), BALANCED 10 (8.93%). All logs report zero bankruptcy.

**B-1 already fails for COST_LEADER**; player share is only one win above the minimum integer passing count, 23/112. Losing two wins takes the player to 22/112 = 19.64%. At least six COST_LEADER wins would be needed for the 5% lower gate. A nominal B-6 improvement is not permission to worsen this gate.

## 3. What keeps midpoint-last companies below second?

All numbers in this section are **weighted final score bps**, not raw component bps. For candidate L (last at week 26) and actual final second B:

`gap = score(B) − score(L) = Δprofit + Δshare + Δcapital + Δresilience`.

Positive means a deficit for L; negative means an advantage. A positive gap needs to be exceeded, not merely tied, unless the full canonical tie-break is known. For the existing second-place comeback the gap is zero because B is L itself.

### Decompositions: financial lock-in and share exceptions

| Seed/shift | Midpoint-last company ID / profile | Final rank | Total gap | Δprofit | Δshare | Δcapital | Δresilience |
|---|---|---:|---:|---:|---:|---:|---:|
| 1/0 | lean_operator / LEAN_OPERATOR | 8 | 2,964 | 2,343 | −144 | 765 | 0 |
| 3/0 | lean_operator / LEAN_OPERATOR | 8 | 3,077 | 2,741 | −565 | 901 | 0 |
| 3/6 | digital_optimizer / COVERAGE_BUILDER | 3 | 351 | 76 | 255 | 20 | 0 |
| 7/0 | brand_builder / BRAND_BUILDER | 6 | 439 | −157 | 655 | −59 | 0 |
| 7/1 | lean_operator / BALANCED | 7 | 581 | 165 | 366 | 50 | 0 |
| 7/3 | player / PLAYER | 5 | 297 | −60 | 376 | −19 | 0 |
| 9/0 | lean_operator / LEAN_OPERATOR | 8 | 6,181 | 2,791 | 2,475 | 915 | 0 |
| 10/4 | brand_builder / COVERAGE_BUILDER | 8 | 2,268 | 1,734 | 0 | 534 | 0 |
| 12/1 | coverage_builder / DIGITAL_OPTIMIZER | 7 | 1,480 | 215 | 1,201 | 64 | 0 |
| 12/2 | coverage_builder / SERVICE_CHAMPION | 8 | 798 | 1,008 | −531 | 321 | 0 |
| 1/5 | coverage_builder / BALANCED | 4 | 900 | 633 | 73 | 194 | 0 |
| 15/5 | cost_leader / LEAN_OPERATOR | 5 | 405 | 305 | 0 | 100 | 0 |
| 15/6 | service_champion / DIGITAL_OPTIMIZER | 8 | 996 | 844 | −109 | 261 | 0 |
| 16/3 | brand_builder / COST_LEADER | 7 | 689 | 255 | 355 | 79 | 0 |
| 2/3 | brand_builder / COST_LEADER | 7 | 1,065 | 601 | 278 | 186 | 0 |

Examples 1/0 and 3/0 already beat second on share. Giving them fair share again does not repay their cumulative financial deficits. In 7/0 and 7/3, conversely, they already beat second on combined profit/capital: share is what keeps them below the cutoff. In 9/0 both channels are severely deficient. In 10/4 and 15/5 share is exactly equal, so the remaining hurdle is financial.

Do not call capital an independent proof of a separate operational problem: retained profit also changes EVA. Do not replace the normalized-profit gap with the raw cash difference between companies in different seats.

### The two successful comebacks

- **3/3, PLAYER, final first** (`s0:7482`): score 11,653 = 5,183 profit + 2,667 share + 1,553 capital + 2,250 resilience. Final second (`s0:7484`, coverage_builder ID / BRAND_BUILDER profile) has 11,536 = 5,754 + 1,794 + 1,738 + 2,250. PLAYER's **873-bps share advantage** outweighs a **756-bps financial disadvantage**, winning by 117. No observed pivot; residential-C11 throughout.
- **15/3, PLAYER, final second** (`s3:7482`): 11,166 = 5,094 + 2,296 + 1,526 + 2,250. Gap to actual second is zero; a prospective entry hurdle would instead use the second-highest rival. No observed pivot.

Both were **first at week 4**, eighth at week 26, and top two at the end. They are oscillating leaders, not evidence that a weak opening company was rescued by a pivot.

## 4. Pivots happen, but frequency is not recovery quality

Current path: `packages/sim-core/src/npc/utility-v3-compose.ts:221–250` and `npc/sector-policy.ts`. Every fourth preparation week with at least 12 weeks remaining, the NPC compares its own recent four-week net-profit proxy to public target-seat contribution. Candidate calibration is `max(0.5, min(1, stay / ownProxy))`. Selection requires positive surplus after preparation, fees/refit/storage, conservative inventory-liquidation loss, and foregone contribution. Full inventory book value is a **loss ceiling**, not measured recovery value. These are own/public facts, not rival private accounts or hidden future demand.

**14** midpoint-last companies finish in C07 (three, three, two and six by shard); that endpoint count is not itself a verified count of switches. The directly traced examples below establish C11→C07 and C10→C11 transitions. This is **not** a full subgroup pivot census: every opening/weekly category history must be compared, and endpoint checks can miss switchbacks and observations before the first report. The all-match count of 115 must not be substituted for this subgroup.

Three traced examples (profit and cash below are millions of VND, rounded):

| Match / company | First observed new sector | First four new-sector weekly profits | Corresponding cash | Final outcome |
|---|---|---|---|---|
| 1/0 lean_operator / LEAN_OPERATOR | W9, industrial C11→C07 (`s0:72`) | 8.41, 19.02, 21.84, 11.64 | 439.12, 508.24, 536.66, 553.51 | 8th; cash 857.05M; 2,964-bps gap, financial deficit 3,108 partly offset by share |
| 10/4 brand_builder / COVERAGE_BUILDER | W13, central_market C10→C11 (`s2:4679`) | 0.33, 10.71, 45.06, 35.57 | 588.92, 545.22, 464.00, 358.55 | 8th; cash 1,125.45M; 2,268-bps purely financial gap |
| 15/5 cost_leader / LEAN_OPERATOR | W9, residential C11→C07 (`s3:7971`) | 7.90, 30.24, 21.39, 10.25 | 415.73, 495.62, 506.99, 530.52 | 5th; cash 1,018.61M; 405-bps purely financial gap |

All three pivots predate the midpoint. Positive post-pivot weekly profit and even billion-VND terminal cash do **not** imply sufficient profit above the frozen seat-par path or sufficient EVA to reach second. These observations show what followed the switch, not its incremental effect versus staying.

T395's supplied comparisons are also a warning against a frequency target: floor 0.75 produced approximately 2.7 pivots/match but BRAND 43.8%; floor 0.75 plus a margin produced approximately 1.1 but player 19.6%. The selected floor 0.5/no margin gives approximately one and player 21.4%. Those are historical aggregate contrasts, not matched B-6 causal estimates.

## 5. B-6a: observable reversals, incomplete historical attribution

Three mechanisms can reorder ranks under the present scorer:

1. The four-week share window moves with ordering, inventory and sell-out; it can change much faster than cumulative profit.
2. Cumulative profit versus the accumulating seat-par path moves with realized profitability and occupancy changes. Profit and retained-equity EVA together carry 65% of nominal weight.
3. Resilience may differ early even though it is tied at the end. The archive does not retain the early inputs needed to exclude that contribution.

There is an additional early-scale effect: the profit differential denominator is `max(abs(accrued par), starting cash)`. Early accrued par is small relative to 500M starting cash, compressing early financial differences, whereas the share component is already fully weighted. This is a **source-derived mechanism**, not a measured component attribution for week 4.

Two row-derived illustrations:

- **1/0 digital_optimizer / DIGITAL_OPTIMIZER:** W4 second → final seventh (`s0:29`, `s0:413`). Final score 9,538 = 4,663/1,232/1,393/2,250. coverage_builder starts W4 sixth and finishes fifth (`s0:412`), with 10,179 = 3,988/2,767/1,174/2,250. Digital's **894-bps financial advantage** is outweighed by **1,535 bps less share**, leaving it 641 behind. This final ordering is share-driven.
- **1/1 brand_builder ID / LEAN_OPERATOR:** W4 seventh → final second (`s0:447`, `s0:831`), final 11,937 = 5,493/2,537/1,657/2,250. PLAYER goes W4 first → final third (`s0:826`), 11,759 = 5,434/2,436/1,639/2,250. LEAN's final advantage is **59 profit + 101 share + 18 capital = 178 bps**. It is not a one-part reversal.

**Answer:** share demonstrably determines some final reversals even against superior financial scores, while other final orders combine share and financial performance. The claim “early share versus later profit explains the population's low rho” remains **unverified**. Neither the final table nor rankTrace can identify which component changed most from week 4 to the end. Retain horizon components before choosing a scoring fix. Moving the checkpoint to week 13 would not solve the reported lower band either: pooled rho is approximately 0.4679.

## 6. Row-derived hurdles for both B-6 metrics

These calculations are diagnostics, not outcome predictions. They deliberately hold opening/midpoint ranks and all nonselected final ranks fixed, apart from displacement when a selected candidate enters second. No behavior is run or changed.

### Ten closest failed comebacks

| Match | Candidate final rank | Gap to second | Candidate W4 rank | W4 ranks of rivals currently in final positions 2 through r−1 | Change in rank cross-product if candidate becomes second |
|---|---:|---:|---:|---|---:|
| 7/3 | 5 | 297 | 1 | 7, 3, 8 | +15 |
| 3/6 | 3 | 351 | 4 | 8 | +4 |
| 15/5 | 5 | 405 | 8 | 1, 3, 5 | −15 |
| 7/0 | 6 | 439 | 8 | 7, 2, 5, 4 | −14 |
| 7/1 | 7 | 581 | 3 | 4, 5, 6, 2, 8 | +10 |
| 16/3 | 7 | 689 | 5 | 2, 8, 3, 6, 4 | −2 |
| 12/2 | 8 | 798 | 5 | 1, 2, 4, 6, 3, 8 | −6 |
| 1/5 | 4 | 900 | 6 | 4, 3 | −5 |
| 15/6 | 8 | 996 | 8 | 4, 5, 6, 3, 2, 1 | −27 |
| 2/3 | 7 | 1,065 | 7 | 8, 4, 6, 3, 1 | −13 |

For each match, with opening ranks a and candidate final rank r:

`ΔC = sum(a of displaced rivals) − (r−2) × a(candidate)`.

With complete eight-company ranks, `sum((rank−4.5)^2) = 42` per match, so pooled `Δrho = sum(ΔC)/(112×42) = sum(ΔC)/4704`. Candidate improvement to second reduces its final numerical rank; displaced rivals' ranks increase. The signs above account for both. The first two ΔC sum to +19; the first five to zero; all ten to −53.

| Outcome-selected threshold diagnostic | Extra comebacks | B-6b, preserving existing two | Conditional B-6a |
|---|---:|---:|---:|
| Promote only failed candidates with gap <400 to second | 2 | 4/112 = 3.57% | ≈0.2889 |
| Same, gap <600 | 5 | 7/112 = 6.25% | ≈0.2849 |
| Same, gap <1,100 | 10 | 12/112 = 10.71% | ≈0.2736 |

Each promoted company only needs its own `gap+1` in this arithmetic; these are **not** uniform bonuses. The operation selects by observed outcome and would be an impermissible rank subsidy if implemented. It is useful only as a lower-cost recovery hurdle. It does not predict that any legal shared-market change will help exactly these companies, preserve both existing comebacks, leave week-26 last unchanged, or leave rivals fixed. In particular, share gains redistribute rivals' share; they are not independent bonus bps.

The B-6a lower bound also requires roughly **+1,012** aggregate rank cross-product units above the present value (`(0.5−0.28485)×4704`), not the −53 in the ten-recovery diagnostic. That is a separate early-predictiveness requirement. Stronger late randomness alone can work against it.

### Financial recovery sensitivity, not a profit forecast

Let P be final cumulative profit, B accrued full-year par, S = 500M, and E final liquidation equity. Ignoring final integer floors:

- Profit component: `F = clamp(1 + (P−B)/max(abs(B),S), 0, 2)`.
- `EVA = P − 0.05×(S+max(E,0))` at week 52.
- `parEVA = 0.95×B − 0.10×S`.
- Capital component: `K = clamp(1 + (EVA−parEVA)/max(abs(parEVA),S), 0, 2)`.
- Financial weighted score is `5000F + 1500K`.

If extra profit is retained one-for-one in positive equity, neither financial part hits a cap, and seat/par and other parts stay fixed, extra final profit has slope:

`A = 5000/max(abs(B),S) + 1425/max(abs(0.95B−0.10S),S)` bps/VND.

Thus a gap G needs approximately `G/A` extra profit, or `G/(26A)` per remaining week after week 26, with an integer/tie margin. Example hurdles using the candidates' own final pars:

| Candidate | B, million VND | Approx. bps per extra million retained profit | Profit to close observed total gap | Per week over 26 weeks |
|---|---:|---:|---:|---:|
| 7/3 PLAYER | 537.537 | 12.15 | 24.4M | 0.94M |
| 3/6 COVERAGE_BUILDER | 922.447 | 7.14 | 49.1M | 1.89M |
| 15/5 LEAN_OPERATOR | 595.426 | 11.16 | 36.3M | 1.40M |
| 2/3 COST_LEADER | 759.380 | 8.71 | 122.3M | 4.70M |

These are local accounting sensitivities, not guaranteed attainable improvements. A pivot changes the par path, inventory liquidation, equity and competitors; use the full piecewise scorer then. Paying investment or expensing technology is not “retained profit one-for-one.” Even solving the ten cheapest financial/operational hurdles only provides the conditional B-6 pair above, not a policy effect estimate.

## 7. At most three legal levers, smallest first

All are proposals to the relevant owners, not edits or experiments performed here. Keep the approved weights, 10% capital charge, frozen par, accounting and public-information boundary. **The archive does not identify a numerical causal expectation for either B-6 metric for any of these changes.** The numerical columns are the achievable-outcome requirements against which to judge a future result; treating them as predicted treatment effects would be fabrication.

| Order / lever | Smallest useful change and evidence | Quantification for B-6a and B-6b | B-1 and B-2/B-7 risk |
|---|---|---|---|
| **1. Stabilize own operational feedback, not ranks** | Inspect the pricing/replenishment response of utility-v3 to its own recent demand/stockout reports. Prefer a bounded multi-week estimate if single-report chasing is confirmed; keep public facts, working-capital limits and the current pivot floor. Ranks oscillate, and 7/3 and 3/6 miss by only 297 and 351 bps; their share deficits are 376 and 255. Do not change a policy merely because its final rank is low. | If operations close **only these two** gaps and move them to second with opening/midpoint unchanged, the computed pair is **rho≈0.2889; 4/112=3.57%**. This is insufficient for both gates. A share-only explanation still needs measured sell-out responses and rival redistribution. Earlier smoothing may change W4 ranks too; its causal rho is **not identifiable** here. | Changes recurring margins and which profiles exploit stockouts; could help or hurt the player and COST_LEADER. Recheck all profile gates, not just mean NPC strength. Operational improvements can substitute for DMS benefits, changing B-2 relative payback even with technology prices untouched. B-7 accounting must remain fixed. |
| **2. Improve pivot economics, not frequency** | Refine the explicitly documented own-profit/contribution and inventory-loss-ceiling shortcuts when owner-report/real recovery facts exist. Evaluate genuine cash-feasible operating surplus, downtime and par-path implications; apply the same information rule to every NPC. Do not add a last-place trigger, invent recovery quotes, or use hidden rival books. The early pivots in §4 show why an extra switch is not itself a comeback. | 15/5 has a **405-bps** financial gap, roughly **36.3M retained profit** under fixed-par assumptions; 2/3's **1,065-bps** gap needs roughly **122.3M**. Merely adding 15/5 to the two recoveries above gives **5/112=4.46%**, with ΔC=+4 overall and **rho≈0.2857**. Closing all ten cheapest misses reaches **10.71% but rho≈0.2736**. No matched stay-versus-switch outcome is available, so the expected change from this refinement is **unknown**, not +10 comebacks. | T395 already shows aggressive floors can break BRAND's 40% ceiling or push the player below 20%. Recovery targeting must be based on economics, not score position. Pivot fees, inventory losses and tech portability affect B-2 returns; retain asset capitalization/40% technology liquidation and repeat B-7 sensitivity under owner authorization. |
| **3. Exercise announced market opportunities already in the GDD** | Restore the intended public content scenario before deciding that stationary results require a scoring rewrite: GDD §8.1 permits region/category/timing-based demand, supply and cost events, approximately every 3–5 rounds, announced where possible. Use existing event/content semantics and non-rank-conditioned opportunities. Do not add a catch-up buff. Verify frozen pars against the intended release rules independently; refresh/version only if measurement justifies it. | Events were removed from this archive: a fixed-row comparison has **zero change**, while the actual behavioral effect is **unidentified**, not zero. To pass at this sample size, retain the two recoveries and add at least **10**, while also gaining roughly **1,012 rank cross-product units** for W4 predictiveness. The ten-cheapest diagnostic shows that late comeback opportunities alone do not meet the second requirement. Announced early conditions must make opening decisions informative, not simply increase late variance. | Seat-specific shocks may concentrate BRAND wins, remove player wins or change occupancy. Full content also changes the payoff to ERP/HRMS, resilience and defensive technology; event-free B-2 evidence cannot certify it. Preserve public warnings and non-tech responses; do not force purchases or alter accounting to make the gate pass. |

Do not use “par proration” as an unapproved fourth tuning knob. Current linear accrual follows frozen expected annual profit over completed weeks. A nonlinear early par schedule must be justified by independently observed public startup economics and explicitly versioned/approved; schemas accepting a value do not authorize new scoring semantics. Changing the early score alone would leave final scores fixed, but can change the identity of week-26 last if applied there; its B-6 numbers cannot be read off the present traces.

## 8. Reachability and owner handoff

**Plain answer:** small changes to pivot frequency do not look sufficient to put this stationary run into both B-6 bands. There is no evidence here that legal GDD content plus improved economic policies cannot do it; therefore a GDD change is **not yet shown to be required**. Do not declare mathematical impossibility or claim the three proposals will pass.

If stationary-run acceptance is non-negotiable and legal changes do not close the measured hurdles, the PO must choose explicitly between:

- Revising **GDD §12.5 B-6's acceptance scope**, distinguishing stationary policy diagnostics from full announced-event gameplay, and recording separate agreed bands for the stationary diagnostic. Do not select new passing bands from these training rows.
- Revising the **Beta scoring-v2 ruling superseding GDD §8.3** if the design intentionally wants profit/EVA recovery based on recent rather than lifetime performance. That changes the meaning of winning and requires a versioned approval, replay routing, and new B-2/B-7 evidence; it is **outside** this task's approved levers. More late recency can also lower B-6a, so it is not an automatic solution.

Do not quietly move B-6a to week 13: it changes the requirement and the present pooled diagnostic still falls below 0.5. Do not count final top three, exclude pivot matches, or condition on only selected profiles to manufacture a pass.

### Requests

1. **Harness/coordinator:** retain weighted components and their scoring inputs at W4, W13, W26 and W52 in the next authorized run, together with sector-command/ready dates, own contribution estimates, quoted loss and realized recovery. No schema change is made here; contract ownership remains with the coordinator.
2. **Coordinator/analysis owner:** authorize read-only aggregation to verify the full 112-company component-gap/pivot-history census and the hand calculations below. A full component-movement analysis requires the missing horizon telemetry or matching replay inputs, not just permission to parse these CSVs. Use held-out seeds and whole-seed uncertainty for any subsequent acceptance decision; no such runs are authorized by this review.
3. **NPC/content owners and PO:** investigate the three levers in order, preserve public information and frozen-par semantics, and predeclare joint B-1/B-2/B-6/B-7 guards. Decide the stationary-versus-full-content acceptance scope before changing scoring semantics.

## Appendix A — all 112 midpoint-last gaps to actual final second

Each entry is `second score − midpoint-last company's final score`, in weighted bps, with shifts 0–6 as columns. Selection is from final-row `rankTrace[25] = 8`; reference is that match's actual `finalRank = 2`. Negative means the candidate finishes above second. This is a manually transcribed/differenced total-gap table, not an automated component-dominance census. The two special cases are 3/3 (first, −117) and 15/3 (second, 0). Losing gaps range from 297 to 6,181. The ten smallest positive entries are exactly those in §6; the next is 1,198 (11/3).

| Seed | Shift 0 | Shift 1 | Shift 2 | Shift 3 | Shift 4 | Shift 5 | Shift 6 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 2964 | 3278 | 1883 | 2157 | 3281 | 900 | 2447 |
| 2 | 1212 | 3559 | 1400 | 1065 | 2465 | 3859 | 2964 |
| 3 | 3077 | 2474 | 1565 | −117 | 2065 | 4764 | 351 |
| 4 | 3423 | 2199 | 2513 | 1676 | 2309 | 3537 | 4078 |
| 5 | 2616 | 2814 | 1734 | 1210 | 2440 | 4150 | 2324 |
| 6 | 2331 | 2959 | 2387 | 3561 | 1496 | 1958 | 3692 |
| 7 | 439 | 581 | 2566 | 297 | 1938 | 3572 | 4475 |
| 8 | 2965 | 2178 | 4305 | 4597 | 2459 | 3847 | 3271 |
| 9 | 6181 | 3268 | 1369 | 4293 | 2082 | 4427 | 4856 |
| 10 | 1783 | 2665 | 2236 | 1581 | 2268 | 2588 | 1949 |
| 11 | 2871 | 1493 | 2138 | 1198 | 1535 | 2823 | 3085 |
| 12 | 5022 | 1480 | 798 | 1815 | 2929 | 4015 | 3500 |
| 13 | 5643 | 3325 | 2094 | 2050 | 2195 | 1480 | 3422 |
| 14 | 5075 | 3064 | 2155 | 1891 | 2745 | 4187 | 2731 |
| 15 | 5704 | 4469 | 2414 | 0 | 2379 | 405 | 996 |
| 16 | 4692 | 2369 | 2625 | 689 | 3066 | 2416 | 1471 |

## Execution report

- **Task:** R27 read-only B-6 review after T387/T395.
- **Files changed:** only `docs/reviews/r27-b6-after-pivots.md`. No callers, fixtures, exports, contracts, code or content changed; no package tests need updating.
- **Tests run and result:** Not run — the task prohibits experiments and match-simulating tests. No passing test summary is claimed. Historical T387/T395 test counts are not this review's results.
- **Known limits:** final-only components prevent exact W4→W52 attribution; no new execution-based CSV aggregation, full subgroup pivot census, causal forecasts, holdout or pooled bootstrap. Threshold/rank and profit-slope calculations are conditional hand calculations, not effects promised for a legal policy.
- **Requests to other owners:** retain horizon telemetry; verify the complete component/pivot census under authorized analysis; investigate public-information operations/pivot-quality/content in order; obtain PO approval before changing B-6 acceptance scope or v2 scoring semantics.
