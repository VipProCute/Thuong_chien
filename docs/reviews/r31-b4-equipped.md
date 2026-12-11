# R31 — B-4 equipped: small freight base, unexposed pantry seller, amplified market feedback

## Verdict

**Keep B-4 FAIL; do not tune production content to these endpoint percentages yet.** T397 fixes the absent-tech problem for an explicitly filtered cohort. It does not isolate the player's mechanism from the rest of the market, fix pantry exposure, or ensure that matching seeds preserve matching random decisions after paths diverge.

- **TMS is genuinely active and consistently saves money, but the eligible freight base is small.** Removing it costs roughly 10–14M/year in the included cohorts; the same purchases and upkeep remain in both arms. That is a gross-benefit contrast, not evidence that TMS pays for itself.
- **Pantry's 0/48 is a player-policy eligibility count, not zero pantry activity in the match.** Local supply sells below list, including in all three pantry categories. Removing household stockpiling therefore changes a real market mechanism even if this player never discounts. Calling its entire endpoint effect either the player's pantry value or pure random noise is unjustified.
- **Reallocation has an immediate, economically material effect before technology activates.** Later sign flips are compatible with SKU-mix, sell-in, shared-capacity and policy feedback. Shared sequential RNG adds an identifiable amplification route. These rows establish neither pure chaos nor a complete causal decomposition.
- **A 2% absolute endpoint threshold is a descriptive sensitivity check, not an attribution test.** Add an exact identity control, a separately labeled tie-randomness robustness control, realized exposure telemetry and seed-block uncertainty before interpreting it as mechanism strength. Do not treat a genuine whole-market pantry intervention as a null.

No code/content changes, experiments or match-simulating tests were performed.

## 1. Evidence, population and what the gate actually measures

Artifact shorthand:

- `Ai` = `I:/AnhTu/Side_Project/_tc_gha_out/b4eq-72c4116/b4eq-72c4116-i/b4eq/si/`, for i = 0…7.
- `Li` = the adjacent `run-i.log`. Log citations below use only matched printable verdict text, excluding ANSI sequences. CSV line numbers include the header.

`A0/manifest.json:2–34,136–180` pins commit **72c4116**, contracts **0.12.16**, Node **v26.14.0**, 52 weeks, four C01–C04 seats, effective **logit-v3 / utility-v3**, neutral capacity, integer prices and **events off**. The generic preset's `events: on` is not the effective configuration; risks are also removed by the common runner. A source comparison against 72c4116 found no changes in the reviewed ablation/common/equipped-player files, `beta-tech.ts`, `round.ts`, `choice.ts` or `logit-v3.ts`.

The schedule is paid **Vin DMS1 + ERP1 + WMS2 + TMS2**, not free starter equipment. Base tech commands are replayed on the same weeks in all variants; **service2 operations and NPC behavior remain adaptive** (`packages/test-harness/src/b4-equipped-player.ts:6–80`; `src/experiments/beta-ablation.ts:182–211`). Purchases activate the following week. The counterfactual retains the item, price, vendor stack and upkeep but zeros its effect.

### Saved ALL results, not an average of signed seat effects

Percentages below are each shard's median paired `|arm score − base score| / base score`; the last column is reallocation's share of the sum of all five arms' absolute score gaps. Sources: every `Ai/summary.md:2,12–16,41`; matching verdicts in `Li:93`.

| Shard | Included / 8 | WMS off % | TMS off % | Synergy off % | Pantry off % | Reallocation off % | Reallocation share |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 4 | 3.1078 | 0.8927 | 2.7373 | 1.6591 | 19.7748 | 56.70% FAIL |
| 1 | 3 | 4.1772 | 0.7592 | 4.5451 | 7.7152 | 38.6823 | 63.80% FAIL |
| 2 | 6 | 2.6985 | 0.6192 | 3.7832 | 3.2387 | 11.2856 | 41.08% PASS |
| 3 | 3 | 6.3124 | 0.7100 | 2.9732 | 6.2902 | 33.9593 | 61.25% FAIL |
| 4 | 6 | 5.6358 | 0.7107 | 5.7272 | 7.1295 | 7.4462 | 32.60% PASS |
| 5 | 6 | 6.6092 | 0.8648 | 2.5741 | 9.5716 | 16.7033 | 49.67% PASS |
| 6 | 3 | 6.1029 | 1.0090 | 3.2405 | 5.9443 | 29.1565 | 43.45% PASS |
| 7 | 6 | 4.0785 | 0.6700 | 2.1560 | 5.8051 | 25.6460 | 62.14% FAIL |

Thus TMS fails 8/8 shard score rules; pantry fails shard 0; dominance fails 0/1/3/7. **37/64 cohorts are included**, with 15 incomplete and 12 insufficient common exposure (summing the saved exclusion counts). There are 16 scheduled seeds, not 37 independent seeds. Included cohorts are selected for successful, early-enough equipment replay across *all six* arms, so this is not an intention-to-treat estimate for the ordinary player. Never obtain a pooled median or confidence interval by averaging the eight displayed medians.

The implementation requires ≥26 common active weeks of WMS2, TMS2 and Vin-4, but **does not require pantry exposure** (`beta-ablation.ts:83–101,120–141`). Pantry is 0/48 runs in every shard. Reallocation's common-cohort count is zero because its off arm reports the retry rule disabled; that is expected neutralization, not absent base exposure. WMS/TMS/synergy flags instead count eligible equipment even with zero vectors. These flags are different kinds of proxy, not comparable realized-benefit counters (`beta-common.ts:269–273`).

## 2. TMS: why approximately −80 bps / −10M when removed?

### Engine/content arithmetic

The GDD specifies **8/20/35% variable-freight reduction**, **20M + 40M = 60M** paid to reach 2★, and **500k/1M/2M weekly upkeep** (§§5.2–5.5). Production Beta preserves those TMS numbers (`packages/content/src/beta-tech.ts:85–87,258–279`). Freight is **100 VND per delivered pack**, inherited at `an-phu-beta.ts:257` from `an-phu-m1.ts:654`—not the engine's unused 300-VND fallback.

`packages/sim-core/src/round.ts:1157–1167` accumulates delivered GT packs × that freight rate, then applies the eligible current-star vector once to the daily company freight base. `tech/supply.ts:55–80` floors the remaining cost and enforces the **45% cost-reduction cap**. It does not reduce wages, rent, warehouse cost or COGS. Consumer `gtPacksSold` is **not** the freight base: it counts shelf sell-out, whereas freight is charged on warehouse deliveries.

At 2★, each delivered pack therefore saves **20 VND** before daily rounding:

- At 17,500 delivered packs/week: **350k gross saving**, versus **1M upkeep**; net **−650k/week**, before acquiring the item.
- Adding WMS2's 12% and Vin-4's 5% pick bonuses gives a theoretical 20,475-pack week from that starting warehouse, assuming staffing and all other constraints permit it: only **409.5k gross**. Extra headroom without stock/orders is worth nothing.
- Fee-only break-even at 2★ is **50,000 delivered packs/week**. With 60M acquisition spread over a hypothetical full 52 active weeks, break-even is approximately **107,693 packs/week**, excluding consultant fees. Actual late acquisition makes that hurdle higher.
- The GDD §5.4 example assumes **30M eligible freight/week** and saves 6M; at this content rate that would require **300,000 deliveries/week**. The example is not the operating scale in these artifacts.

### A clean saved trace, not just a plausible formula

Use the **included seed 2 / industrial-C01** cohort in A0:

- `rows.csv:826` records TMS1 active from **w8**, TMS2 from **w9**, 60M purchase payments, equipped/active, no arrears/suspension; WMS2 starts w5. DMS/ERP start w2.
- Base and no-TMS player pack/revenue/profit/cash columns match through w7 (`:418–466` versus `:7074–7122`, PLAYER rows). At **w8**, packs/revenue still match, but base profit is **12,613,716**, off **12,513,500**, a **100,216-VND** saving (`:474,7130`). At w9 the saving becomes **250,420** (`:482,7138`). This timing follows the real star activation, not a content-hash artifact.
- At **w13**, both sell 11,425 consumer packs and recognize 102.35M revenue. Profits are **13,414,520 vs 13,186,020**, a **228,500** difference (`:514,7170`), consistent with 20 VND × 11,425 delivered packs for that week; delivered quantity itself is not separately stored. The same 228,500 gap appears at w26/w39/w52 (`:618,722,826` versus `:7274,7378,7482`).
- Annual profit difference is **−10,216,796**, score **−106 bps**, **0.9391%** (`A0/summary.md:25`). The final four-part score explains the conversion, not a universal VND-to-score exchange rate.

Across shard ALL rows, no-TMS mean profit changes range **−9.60M…−14.00M** and mean score changes **−67.17…−115 bps**. Every included profit pair is negative; scores are negative except one tie in shard 2 (`Ai/summary.md:13`). This is substantially cleaner evidence than the sign-flipping arms.

**Crucial distinction:** the 1M upkeep and 60M acquisition are present in **both** variants. They cancel directly in this contrast; they do not explain away the measured 10M marginal saving. They explain why a rational unforced buyer may avoid TMS and why this forced-equipped B-4 result cannot establish B-2 commercial value. Purchases are capitalized; upkeep/consultant fees hit P&L (`beta-common.ts:128–141,166`; GDD §5.4).

### Smallest content change: what can honestly be recommended

**There is no demonstrated one-field change that both clears >2% and preserves B-2/B-8. Recommend no production change until attribution is repaired.** In particular:

1. **Cheaper TMS is a commercial-value candidate, not a mechanical fix for this fixed-paid ablation.** The existing T367 TMS-only economics—500k entry, 40k/80k/160k weekly fees (`beta-tech.ts:283–301`)—would improve adoption/payback. With the same schedule in both arms, reducing common fees does not directly enlarge the lost freight saving; it can raise the base score denominator and *reduce* the relative percentage. Earlier funded acquisition is a separate, measurable feedback, not a guarantee.
2. **An effect-only buff is tightly bounded.** Going from 20% to the legal 45% cap multiplies the static gross contrast by at most **2.25**. Holding paths/denominator fixed, the weakest shard's 0.6192% becomes only **1.3932%**. Even the best existing 1.0090% becomes about 2.27%. Raising 2★ above 35% also requires reconsidering the 3★ ladder; do not silently make 2★ stronger than 3★ or raise the contractual cap.
3. **The smallest edit surface with enough approximate headroom is the freight-base field, not a fee.** A content-only *sensitivity candidate*, **100→350 VND/pack**, gives a 3.5× static gross gap; 0.6192% × 3.5 ≈ **2.17%**. This is **not a predicted pass or recommended adoption**: increased freight lowers base profits, can change staffing/orders/NPC choices, and charges every non-TMS company too. It is a +250% global operating-cost change; even 100→325 only barely clears the frozen-path arithmetic. Do not disguise it as a small balance repair or use it merely to satisfy B-4. An independently justified realistic freight calibration would be the reason to consider it.

B-2 is already borderline: 18/32 = 56.25% (and the other reference 19/32 ≈59%). One lost positive pair makes 17/32 = 53.125%; an excessive buff can breach the 70% ceiling. B-8 being risks-off here says nothing about safety: changed cash/profit can change top-two membership, NPC targeting and the opportunity cost of defense. Leave security costs, hazard/card parameters, consultant prices and caps unchanged; any adopted economics needs owner-run paired B-2 and the established 26-week B-8 validation. A simultaneous >2%/B-2/B-8 promise is not supported by saved runs.

## 3. Pantry: zero seller exposure does not imply a null market intervention

### Why 0/48, and what actually changes

`pantryLive` checks only the player's category rule and `priceIndexBps < 10000` (`beta-common.ts:272`). This policy stays at **10000/14**: service2 replenishes/staffs but does not discount. Of the sampled C01–C04 seats, only **C01** even has a pantry rule; current content enables **C01 one week / C07 two / C16 three**, zero weekly decay, finite capacity (`an-phu-beta.ts:159–169`). Merely owning DMS1 does not create a promotion.

The engine's actual trigger is **shelf price strictly below that SKU's list price**, not a company-policy flag (`market/models/logit-v3.ts:19–31,55–101`). It also requires residual stock, suitable use-group demand, source-envelope/shared-wallet funds, a transaction that fits, unexpired source lots and future needs before match end. Buying borrows future consumption rather than creating permanent demand. The player flag tests none of those realized conditions.

**There is a definite market-wide exposure source even with this player at list:** local supply's `priceBps` is normally **8000**, with residential C01 **8500** (`an-phu-beta.ts:174–185`); `round.ts:793–795` constructs its shelves at that fraction of list. Local C01/C07/C16 offers can therefore stockpile. NPCs may also discount eligible categories; NPCs in other categories still face changed wallets and reordering. In A0's seed-1 industrial match, for example, the listed NPC seats initially cover C01/C10/C11, not C07/C16 (`rows.csv:3–9`), yet local supply still supplies pantry categories.

`no-pantry` sets **all category pantry horizons to zero for everyone** (`beta-ablation.ts:39–41`). It disables qualifying extras from local suppliers, NPCs and the player, removes their future demand debits from the counterfactual trajectory, changes current wallet use, and feeds back through future needs and stocking. This is a real mechanism intervention, not a no-op or an NPC-tech purchase.

### Evidence of propagation; appropriate claim

An **included seed-2 central C03** player has no pantry category, yet the arm eventually changes score by +23 bps and profit by +5,348,560 (`A0/summary.md:21`). First two weeks' player pack/revenue/profit/cash columns match (`rows.csv:2082,2090` versus `:15394,15402`); at w3 the difference is **one consumer pack**, **8,000 revenue**, **1,660 profit** (`:2098,15410`). By w39 it is a substantially different path: **20,309 vs 15,447 consumer packs**, **125,351,200 vs 51,216,000 revenue**, **26,006,752 vs 8,345,336 profit** (`:2386,15698`). At w52 the profit difference reverses again (`:2490,15802`). Endpoint cancellation is not absence of a large interim divergence.

The excluded seed-1 central cohort provides an additional timing diagnostic, **not an included gate observation**: its C11 COVERAGE NPC already differs at w2 (**4,181 vs 4,179 consumer packs; 35,572,400 vs 35,633,300 profit**, `:1676,14988`), while the C03 player's first pack/profit difference is w3 (`:1682,14994`). This shows a saved cross-company propagation sequence, not proof of its unique daily cause.

**Answer:** the 1.7–9.6% shard-level changes are an **attribution/measurement mismatch if advertised as the player's pantry value**. They can include real household intertemporal demand effects, opponent response and RNG/path amplification. The CSV cannot partition them; do not label the entire amount “NPC noise,” infer that removing pantry is generally beneficial, or use it as an empirical numerical null floor. Positive score change can coexist with negative profit (`A0/summary.md:33`), because score also includes seat share, capital and resilience.

### Should neutralization be player-only; is that possible without engine changes?

Keep **two explicitly different estimands**:

- **Whole-market B-4 sensitivity:** retain the current content arm, label it global, and require actual match-wide pantry purchases/debits before calling it exposed. The GDD row says switch off a system; it does not require a player-only intervention. It is legitimate for competitors' pantry behavior to affect the player.
- **Own-system value diagnostic:** add a separate exposed player cohort using existing C01/C07/C16 and legal, funded below-list shelf offers. Retain the same price policy in both arms; changing price only in the off arm confounds ordinary price elasticity with pantry. Record player-attributed extra packs and future debits. Do not pool unexposed seller cohorts as evidence for this question.

**Exact player-only pantry neutralization is not available as a content switch.** Rules are category-wide and household state is shared, not owned by a company (`contracts/src/content.ts:99–121`; `market/models/pantry.ts:29–80`). Removing C01 pantry still affects its local/NPC sellers; only giving the player a unique category changes competition. Refusing to discount, unequipping DMS, or removing its shelves changes more than pantry and does not neutralize household demand debits from competitors.

A future engine/model-seam intervention could suppress only **extra pantry purchases attributed to the player's shelves**, retaining ordinary choice and other sellers' stockpiling. That needs a defined identical-offer attribution rule: excluding the player's eligible extra-stock source before splitting versus discarding its allocated share are different counterfactuals. Subsequent shared-wallet/future-demand effects must remain allowed; “player-only” means the intervention target, not independent household economies. Tech-vector neutralization is also not achievable merely by zeroing shared family content. Do not change public contracts or grant free/unequipped substitute items under this review.

## 4. Reallocation: a large real intervention plus feedback, not a proven chaos-only effect

Current content sends **85%** of C01/C02 shortages to immediate retry and **76%** for C03/C04 (analogue rows at `an-phu-beta.ts:147–168`). The off arm transfers that mass to abandon while retaining deferral. This is not a small perturbation. `choice.ts:307–321` checks same/other point, valid alternatives, remaining stock, wallet and transaction limits; only one retry is allowed. Changes across use groups need a directed content edge, not arbitrary substitutions.

### The included seed-2 paired path already differs in week 1

| Player seat / week | Base consumer packs | Off consumer packs | Base revenue VND | Off revenue VND | Base weekly profit VND | Off weekly profit VND |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| industrial C01 / 1 | 10,444 | 4,762 | 78,050,000 | 65,586,000 | 12,171,356 | 8,244,948 |
| industrial C01 / 26 | 11,425 | 16,805 | 102,350,000 | 89,926,000 | 13,449,520 | 9,205,360 |
| industrial C01 / 52 | 11,425 | 15,407 | 102,350,000 | 65,440,000 | 15,549,520 | 6,526,960 |
| central C03 / 1 | 10,045 | 7,450 | 52,415,600 | 57,906,800 | 7,777,356 | 8,580,260 |
| central C03 / 26 | 14,242 | 19,789 | 88,894,400 | 233,115,600 | 15,658,856 | 49,078,376 |
| central C03 / 52 | 24,681 | 19,044 | 109,849,200 | 263,566,400 | 20,985,864 | 58,262,472 |

Sources in A0 `rows.csv`: industrial base `:418,618,826`, off `:17058,17258,17466`; central base `:2082,2282,2490`, off `:18722,18922,19130`. At w1 no purchased tech is active; both portfolios later have TMS2 from w9 (`:826,2490,17466,19130`). This excludes a delayed technology-uptake-only explanation.

Annual outcomes, `A0/summary.md:22,28`:

- Central: profit **951,485,208→1,523,198,004**, **+571,712,796**, score **13,677→18,496**, **+4,819 bps**.
- Industrial: profit **690,052,248→448,013,132**, **−242,039,116**, score **11,287→8,774**, **−2,513 bps**.

The final score is not linear: central's off-arm profit and capital parts reach their **10,000 / 3,000 weighted caps**, while seat share also changes (`rows.csv:2490,19130`; `sim-core/src/scoring.ts:39–49,59–95`). Its score increase splits **+3,586 profit +196 seat share +1,037 capital = +4,819**, resilience unchanged. Industrial splits **−1,894 profit −619 capital = −2,513**, with seat share/resilience unchanged (`:826,17466`). Thus a relative-ranking-only effect does not explain the signs; actual P&L changes dominate these examples.

### Why signs can flip honestly

GT recognizes revenue/COGS on **sell-in delivery**, not consumer checkout (`round.ts:1137–1167,1318–1345`; `beta-common.ts:139–162`). Reorder targets use past outlet/SKU sell-out plus stocks/open orders, iterating SKU IDs under common shelf/credit bounds (`market/reorder.ts:69–85,103–139`). Warehouse capacity is pack-based; private capacity keeps oldest-order priority (`round.ts:1067–1098`). Service2 then changes procurement from sell-out and own backlog under cash/space limits (`service2-player.ts:61–98`).

C03 wholesale packs are **2,800 / 60,000 / 8,000 VND**, C01 **4,000 / 8,000 / 22,000** (`beta-industries-01-10.ts:19–27`). A retry rule that increases low-value pack turnover can change which orders occupy scarce picks/credit and the SKU mix, without increasing profitable sell-in. Central w52 earns more sell-in revenue with fewer consumer packs; industrial exhibits the reverse. These aggregate rows are consistent with that route, **not proof of particular per-SKU starvation or an accounting defect**.

### Why paired seeds are not paired random decisions

There is a single **market RNG per round** (`round.ts:838`), passed through daily choice and reorder (`:1299,1394`). Every nonempty `allocate` call consumes a rotation draw, including when no final remainder needs it (`market/allocation.ts:171–184`). Turning retries off can still enumerate alternatives and call allocation on zero branch quantities, but state-dependent calls/alternative counts later change; stockpile seller splitting can consume the same stream too (`logit-v3.ts:100–101`). Consequently a changed mechanism can move subsequent unrelated tie decisions. The stream resets next round, but different inventories, orders, wallets and policy decisions persist across that reset.

This is deterministic **path amplification**, not nondeterminism. A 52-week sign flip alone cannot tell how much comes from first-order economics versus altered ties. The immediate multi-thousand-pack loss and opposite sell-in response already in w1 make “only a tiny accidental perturbation grew” an inadequate explanation for reallocation. Conversely the pantry examples demonstrate that a few-pack initial change can later produce very different trajectories. Both routes exist.

### How to distinguish them, starting with saved rows

1. Pair by **seed + sampleSeat + profileShift + companyId + week**; keep the same eligible cohort across arms. Compare chosen seats, policy indices, tech schedule/active stars, then packs, weekly P&L/revenue/fees, cash, and cumulative profit gap. Do not mistake the match-wide `stateHash` (repeated on every company row) for evidence of which company changed first, or treat different content hashes as economic divergence.
2. Locate the first operational difference and its scale; inspect intervening and terminal weeks rather than only a final sign. The tables above provide actual checkpoints: reallocation is large at w1; the pantry C03 difference starts at one pack, then grows and changes sign. CSV weekly aggregation cannot order events within a week.
3. Reconcile score parts separately from economics; plot-free weekly tables/cumulative differences suffice. Record when NPC prices, categories/pivots, fees and procurement-dependent flows diverge. Matching paid technology does not freeze operating commands.
4. For missing causal attribution, the engine/harness owners need **per-day/per-SKU retry attempted/filled/lost units and attributed sellers, delivered quantities/margins, stock/expiry, outstanding orders and binding capacity**, plus random-allocation call keys. Existing CSV does not store these or intermediate canonical scores. Do not reconstruct delivery unit prices by dividing revenue by consumer packs.
5. A follow-up one-week branch from the same saved opening snapshot, with operating commands held common, measures the immediate rule effect; a full closed-loop run measures total response. Robustness across independent tie schedules or keyed common-random-number coupling tests whether signs/magnitudes survive tie changes. These require new owner-run work; they were **not** executed here. Changing RNG coupling is an engine/model versioning decision, not a silent balance fix or retroactive rerun of the same game.

### Bringing the share below 50% honestly

For mechanism sums `R = Σ|reallocation gap|` and `O = Σ|other four gaps|`, dominance passes exactly when **R ≤ O**. In shard 0, share 0.5670 means R/O ≈1.31: with R fixed, the other genuine gaps must increase approximately 31%; with O fixed, R must fall approximately 23.6%. Passing TMS's 2% rule alone does not ensure that.

First repair common-cohort exposure and null/robustness measurement. **Do not inflate the denominator with unexposed pantry/NPC drift, duplicate arms, signed cancellation, cherry-picked seeds or weaker scoring weights.** Player-only and global estimates should not be mixed in one dominance denominator. An UNMEASURED mechanism makes the corresponding attribution/dominance gate UNMEASURED, not a zero or free denominator contribution.

If reallocation remains dominant after that, legitimate design levers are (a) make other mechanisms economically useful where their eligible base truly binds, or (b) independently justify less severe retry probabilities or a less stock-out-prone supply/capacity balance. A diagnostic partial-retry dose (between current rule and zero) can check nonlinear response, but cannot replace the GDD's full off contrast without an explicit revised gate. Lowering 85%/76% retry changes a prominent household behavior, and improving supply changes the market, so neither is an evidence-free “fix.” It is also valid to accept that a demand-allocation rule has more systemic leverage than a freight optimizer and ask the lead to revise B-4's equal-importance assumption in an ADR (§12.5 permits that), rather than manufacture a pass.

## 5. A noise floor and an attributable gate

**Do not infer a 2–10% stochastic noise floor from no-pantry.** The model is deterministic and that arm materially changes household purchases. There is currently **no measured numerical null floor** in the supplied evidence. What is demonstrated is cross-mechanism interference and long-horizon sensitivity.

Recommended two controls, declared in advance:

1. **Exact identity/null arm:** clone/parse baseline content with no value changed, replay the same baseline tech commands on the same weeks, and use identical operating policy, seeds, model, effective configuration and sample keys. A separate arm label must not enter game RNG. Compare all company-week economics, active portfolios and canonical state hashes. Expected outcome is **exact zero**. A prose-only content label may legitimately change a content digest; that is not score noise. Nonzero economic differences here are an implementation/pairing/replay failure to investigate, **not a floor to subtract away**. The existing hash-preserving `base` content clone/test is useful but is not a saved full-run identity arm.
2. **Tie-jitter robustness null:** on the same baseline economics/policies, vary only the seed stream used for otherwise equivalent allocation tie rotations, with several predeclared independent labels; keep offers, event schedule, player/NPC setup and shop seeds fixed. This changes microscopic random outcomes but no economic parameter or rule distribution. An equivalent no-state-change RNG draw is another sensitivity probe, not an exact null. Run the full adaptive baseline for each label and measure final relative absolute gaps as well as weekly paths. A whole match-seed change is not an acceptable substitute because it also changes setup/shop/etc. This control requires a narrow harness/model seam (and engine-owner agreement if the canonical RNG must change); the current ablation CLI has no such switch.

Use the second control to estimate **seat/cohort-specific long-horizon dispersion**, not to assert a deterministic simulation contains measurement noise. Predeclare e.g. **q95 of relative |null − base|**, estimated with independent jitter replicates and uncertainty, as `n`. Report sample size/intervals; do not pick `n = 2%` or `n = 10%` from the desired verdict. Do not hand-select the quietest null or only null runs with favorable technology uptake.

### Proposed acceptance interpretation (lead decision, not an implemented gate)

- **Validity first:** exact-null equality; legal complete replay; predeclared common exposure window; actual eligible freight/pick demand, pantry extras/debits and retry attempts. A control which fails to expose the intended mechanism is **UNMEASURED**, even if an endpoint differs by >2%.
- **Magnitude plus robustness:** retain original median absolute relative effect `A` as a descriptive column. For attribution require an effect convincingly above both **2% and the matched null q95**, with an interval on `A − max(2%, n)` wholly positive. Estimate uncertainty by resampling **whole seed blocks**, preserving all seats, arms and jitter replicates; seed sets for calibration and confirmation must be distinct. A large q95 means collect more evidence or narrow the horizon/design, not automatically retune a mechanism until it exceeds chaos. Small N/overlapping interval = UNMEASURED, not PASS.
- **Direction and direct action:** also publish signed score/profit effects and monetized eligible-base/attempt counters. The original B-4 need not force a universally beneficial sign; a claim “TMS is valuable” must nevertheless show savings, and “pantry helps this seller” needs own pantry purchases. Report short-horizon common-snapshot effects separately from total 52-week closed-loop response.
- **Dominance:** compute the existing absolute-gap shares only for the same declared estimand, horizon and genuinely exposed common cohort, alongside seed-block intervals and jitter sensitivity. Do not subtract absolute null magnitudes mechanically from individual arm gaps, or use jitter as an extra sixth economic mechanism. If exposure/noise prevents identifying one of the five, retain raw shares as descriptive and mark the proposed attributable dominance gate UNMEASURED. A robust >50% share remains FAIL or an explicit design decision, not a statistical adjustment opportunity.

An exact null passing at zero does **not** establish a zero long-horizon sensitivity floor; a jitter null moving several percent does **not** erase a real one-week mechanism effect. Together with the saved weekly paths, these controls distinguish reproducibility, economic scope and robustness instead of conflating them.

## Delivery and ownership

**Task:** R31 read-only equipped B-4 review. Read the named GDD sections, R28, T397, contracts, policy/content/effect consumers and supplied saved results. Call chain considered before writing: ablation CLI → experiment/common job runner → equipped schedule/service2 → shared authoritative commands → tech supply/market choice/pantry/reorder → ledger/scorer. Existing affected verification surfaces are `packages/test-harness/test/beta-ablation.test.ts`, `test/b4-equipped.fixture.ts`, content tech tests and sim-core supply/market/scoring tests; no callers, fixtures, exports or schemas need changes for this document.

**Files changed:** only `docs/reviews/r31-b4-equipped.md`. No code/content edits, dependencies, installs, commits, pushes or merges; no PROGRESS update because no merge occurred.

**Tests run and result:** **NOT RUN — read-only task; no experiments or match-simulating tests.** Saved cloud gate summaries are evidence, not locally executed tests. Only static Git/whitespace inspection is applicable.

**Known limits:** summary medians are shard-specific and use only 37/64 selected cohorts; no new pooled median/CI is claimed. Weekly CSV cannot decompose per-SKU freight, pantry provenance, retry flows, COGS, delivery backlog or RNG call history. Excluded seed-1 timing examples are labeled and not substituted into the included gate. No proposed content value, null floor or revised acceptance rule has been experimentally validated.

**Requests to other owners:** harness owner: identity/jitter controls, genuinely realized exposure counters, cohort-aware weekly paired diagnostics and seed-block inference, retaining the original global arm. Engine/model owner: scope any player-only pantry counterfactual and keyed-RNG/trace seam explicitly, without silent public-schema changes. Content owner: do not adopt a freight increase or cheaper TMS as a claimed B-4 solution; evaluate commercial economics only after attribution, with one declared candidate at a time. Coordinator/lead: decide global versus own-effect acceptance and any B-4 ADR; schedule cloud-only confirmation plus B-2 and applicable B-8 checks before adopting production economics. No new runs were launched by this review.
