# R23 — Week-4 rank noise and the missing midgame comeback

## Scope and conclusion

Read-only review at **dd2eb5826f9f50706bf1a3a64cd0034a09018ecb**. Only this document is changed. No experiment, match simulation, test, cloud job, code/content/schema edit, commit or push was performed.

**Observed, not reproduced:** the task supplies Actions `npcs-a9052e8`: week-4/final Spearman **0.15–0.17 per shard**, week-13/final **0.59–0.62**, and **0/112** week-26-last → final-top-two comebacks (`docs/tasks/R23-rank-dynamics.md:5–8`). The status handoff additionally records **zero bankruptcies** for that run (`docs/PROGRESS.md:82`). Its raw CSV/manifest was not available in this worktree; the estimates below are formula sensitivities and explicitly hypothetical examples, **not a measured component decomposition of those 112 matches**.

**Answer:** week 4 is a short, opening-stock/shelf-filling contest scored with an annual-profit benchmark and full-history seat share. Early profit differences have limited score leverage, cash resilience is likely tied at its cap, and v2 capital is mostly another profit signal—not the large equity/tech-liquidation component of v1. Short-lived sell-out/share differences and seat-par/startup mismatch can therefore determine early ordering. By midgame, persistent policy/seat performance has accumulated in **both profit and historical seat share**. A last-place company needs a sustained, substantial second-half advantage, but the policies have no functioning sector-pivot path and the scenario removes external market shocks. These explain the coexistence of low early predictiveness and few late reversals; neither metric establishes the other.

**Confidence boundary:** the code establishes the mechanisms and their sensitivities. It does **not** establish which component had the greatest empirical variance in weeks 1–4, which companies were last in the archived matches, their actual deficits, or a numeric causal share of the 0/112 result. In particular, **insolvency is not the explanation for a run reporting zero bankruptcies**.

### Read / impact map

Contracts first: `packages/contracts/src/content.ts:14–25`, `state.ts:173–197`, `report.ts:27–50`; then the named GDD sections, rank smoke and R19. Traced strength diagnostics → `beta-common` weekly scorer → `scoring.ts` → round scoring/accounting, setup/opening inventory, service2 and v3 operational/composed policies. Reviewed the existing cloud/experiment interfaces and v2 scoring fixtures (`packages/sim-core/test/scoring-v2.test.ts`). No caller, test, fixture or export needs changing for this document-only task. Future implementation owners must cover canonical final scoring **and** weekly rank traces, retained v1 transparency fields, UI/contract versioning if semantics change, and existing scoring/replay/strength fixtures.

Source drift matters: comparison with `a9052e8` found the scorer, strength rank wiring, v3 operational policy and Beta assembler unchanged; the **seat-par table has changed** to four-seed means and the composer has validation-cache changes. Current par arithmetic is not a replay of the archive. The current table still measures the older **bffa69b** policy, before T379 (`packages/content/src/beta-seat-par.ts:1–2`; `docs/PROGRESS.md:81–85`).

## Findings table

Effect sizes are weighted score **bps** unless stated otherwise. L1–L3 are the only proposed levers; details and cloud confirmations follow.

| Cause | Evidence (file:line) | Effect-size estimate / interpretation | Lever | Confirm-with |
|---|---|---|---|---|
| **Early seat share has high leverage over a short, immature history.** V2 averages occupancy-adjusted own-seat sell-out over every trading week; it does not use the GDD's last-four-week map share for ranking. | `packages/sim-core/src/scoring.ts:59–89,136–164`; `packages/test-harness/src/experiments/beta-common.ts:232–243` | In a two-company seat, a **10 percentage-point** own-share change moves the share part **400 bps**. At week 4 with a 500M normalization scale, **10M** additional profit moves profit + capital only about **130 bps**. This makes share a strong early mover, not proof it has the highest observed variance. | **L2**, with explicit PO approval; L1 addresses benchmark mismatch, not share noise directly. | C1 baseline: inspect W1–4 scorer parts, sell-out/share and rank flips; final-row component means alone cannot attribute week-4 variance. C2 for the candidate. |
| **Annual par is prorated linearly, but setup/supplier/shelf ramp-up is not.** The starting-cash floor in the differential scale suppresses early financial sensitivity. | `scoring.ts:44–50,60–84`; `packages/content/src/an-phu-beta.ts:214–229,244–256`; `packages/sim-core/src/setup.ts:117–129,149–162` | At W4, 100M extra **annual** par lowers the profit component by about **77 bps** while the scale is 500M; capital adds roughly another **23 bps** reduction. An initial 10M realized expense costs about **130 bps** across the financial parts. A PO/stock purchase is not automatically that expense. | **L1 [content]** | C1 with pinned old/new frozen par and unchanged simulation policies; compare rank changes by seat and training/holdout seed, not merely overall wins. |
| **Resilience is commonly a capped tie, not an opening skill separator.** Debt-free service is neutral, not maximum. | `scoring.ts:129–149`; `round.ts:1589–1594`; `an-phu-beta.ts:244` | With no due debt and cash ≥ **2 × trailing mandatory opex**, resilience is **1.5 × 1500 = 2250 bps**. 500M opening cash makes this plausible. Below that threshold a liquidity shock matters; actual cap-hit counts are unavailable. | Diagnostic for all L1–L3; do not invent a resilience cap change. | C1: count cash-coverage/debt-service cap hits at W1/4/13/26/52. |
| **40% tech liquidation is not a 45%-weight equity hit under v2.** Cash/inventory/receivables also must not be confused with expenses. | `scoring.ts:75–89,120–128,162–169`; `round.ts:44,1547–1550,1597–1599`; `beta-common.ts:98–118` | Holding profit/benefit/fees fixed, buying 50M of tech lowers liquidation equity by 30M. In the W4, 500M-scale EVA component this actually **raises** the capital part by only about **0.35 bps**, because a lower equity balance reduces the capital charge. Fees/search losses and liquidity are separate, real effects. | No tech-valuation lever proposed; protect **B-2/B-7** when assessing L2. | C3 built-in B-7 weight/accounting contrasts; C1 purchase/fee/cash diagnostics. Do not import R19's v1 equity decomposition as today's v2 explanation. |
| **Profit and seat share both preserve first-half disadvantage.** Capital mostly reinforces profit rather than providing an independent comeback axis. | `scoring.ts:60–89,128`; `beta-common.ts:85–88`; `packages/sim-core/src/npc/utility-v3.ts:97–116,128–143,203–219` | In a same-par, solvent, uncapped 500M example, a 100M W26 profit deficit requires **3.85M/week extra** for 26 weeks just to erase the financial gap. A remaining 1000-bps share/resilience disadvantage raises that to **6.84M/week extra**. A 30% first-half share needs **70% second-half share** merely to tie the paired rival's full-year share. | L2 reduces the share-memory hurdle; L3 can create a real profit improvement. | C1 records the actual last-place/cutoff deficits; C2 tests L2; C4 tests L3. |
| **Frozen par can preserve a seat bias after policy fixes.** It is not live rival-profit normalization and does not reset losses on a switch. | `scoring.ts:61–76`; `beta-seat-par.ts:1–2`; `docs/PROGRESS.md:82–85` | 100M of annual profit error is roughly **1000 profit bps** at a 500M scale, or about **500** at a 1B scale, before capital. More seeds reduce calibration noise but do not correct a different policy regime. | **L1 [content]** | Existing `seat-par --occupancy 1,2,3` at the intended policy revision, then C1 with the resulting frozen table. |
| **No deliberate pivot/recovery opportunity is exercised.** NPC sector candidates are empty; even a supplied switch would hit unsupported-spender reservation. Service2 has no switch command. | `packages/sim-core/src/npc/utility-v3-compose.ts:109–111,212–221`; `npc/sector-policy.ts:67–94`; `packages/test-harness/src/service2-player.ts:19–58,139–142`; `docs/content-beta/rank-smoke.md:92` | **Zero proposed NPC pivots through this path**, not evidence that all legal pivots are unprofitable. Near/far fees are **12M/24M** with **1/2 weeks** preparation, before refit/liquidation/opportunity costs (`an-phu-beta.ts:271–276`). | **L3 [engine / NPC integration]** | C4: published pivot-capable policy versus control; existing strength pivot counts and inclusive/no-pivot B-6. No existing force-pivot flag. |
| **Sticky insolvency is an absolute rank barrier in general, but not this run's cause.** | `round.ts:1600–1604`; `scoring.ts:166–181`; `docs/PROGRESS.md:82` | Once marked insolvent, a company stays below every solvent company regardless of score. With at least two solvent finishers it cannot reach top two. Supplied run: **zero bankruptcies**. | None; retain insolvency rules and monitor safety for all candidates. | Existing `bankrupt` telemetry and profile bankruptcy summary; do not weaken insolvency to manufacture B-6 passes. |

## 1. What the weekly rank actually measures

### Approved Beta v2 is not the original GDD composite

GDD §8.3 specifies **45 equity / 30 cumulative profit / 15 last-four-week whole-map share / 10 resilience**, fixed positive scenario targets and clamp 0..2; B-7 also compares **60/15/15/10** (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:738–740,1151–1152`). A subsequent PO ruling explicitly supersedes §8.3 for Beta with **50 profit-vs-par / 20 seat share / 15 EVA / 15 resilience** (`docs/content-beta/decisions.md:110–113`). Both implementations still exist (`scoring.ts:7–8`).

Strength copies each resolved state as FINISHED and calls the **actual v2 scorer on all completed weeks**, without changing simulation state/RNG. At week 52 it reuses the actual final result (`beta-common.ts:232–243`). B-6a pools all eight companies over scheduled matches; B-6b selects index 25 (week 26), then tests index 51 ≤2. This is not a profit-only ranking or an indexing error (`beta-npc-strength.ts:41–46,75–107`). Canonical ranks are unique ordinal positions after insolvency/score/equity/coverage/ID tie-breaks, so tiny score gaps can still produce large rank changes (`scoring.ts:166–181`).

For readable arithmetic, omit integer truncation and write:

- `t` = completed weeks; `S` = original starting cash (**500M**).
- `P_t` = cumulative recognized net profit.
- `B_t = Σ annual seat-par_w / 52`; `M_t = max(abs(B_t), S)`.
- `c = 0.10`; `E_t` = liquidation equity; `h = c × t/52`.
- `EVA_t = P_t − (S + max(E_t,0))/2 × h`.
- `parEVA_t = B_t − (S + B_t/2) × h`; `N_t = max(abs(parEVA_t), S)`.
- `F_t = clamp(1 + (P_t − B_t)/M_t, 0, 2)`.
- `K_t = clamp(1 + (EVA_t − parEVA_t)/N_t, 0, 2)`.
- `Q_t = clamp(mean_w(n_w × ownSellOut_w / seatSellOut_w), 0, 2)`, omitting zero-trade seat weeks. Par occupancy is capped at three; share uses actual occupancy.
- `R_t = 0.5 × clamp(cash / recentMandatoryOpex, 0, 2) + 0.5 × clamp(recentOperatingCF / recentDebtService, 0, 2)`, with each zero-denominator ratio neutral at 1.

Then `score_t ≈ 5000 F_t + 2000 Q_t + 1500 K_t + 1500 R_t` (`scoring.ts:39–50,59–94,117–149`). The financial scales do **not** shrink to four weeks of starting capital. Par does prorate, so this is not an accidental use of full-year par against four weeks of profit; the mismatch is the **linear benchmark versus nonlinear business ramp-up**.

Also, v2 can award nonzero normalized profit points to an actual loss if that loss beats a negative par. The v1 statement “negative profit scores zero” must not be transplanted to the differential v2 component (`scoring.ts:44–50`; existing fixture examples: `packages/sim-core/test/scoring-v2.test.ts:84–102`).

### Weeks 1–4: strong share sensitivity, weak financial evidence

For an early 500M financial scale, 10M extra net profit gives `5000 × 10/500 = 100` profit bps and approximately `1500 × 10/500 = 30` capital bps. In contrast, paired-seat share rising 50% →60% gives `2000 × 2 × 0.10 = 400` share bps. Under identical par and capped resilience, a **3.25 percentage-point** share difference is already roughly equivalent to 10M profit. Different seat pars add systematic offsets: the archived one-seed table has occupancy-two industrial-C11 **495.305M** versus new_urban-C10 **965.704M** (`docs/content-beta/seat-par-bffa69b.csv:93,147`). Their W4 prorated benchmark difference alone is **36.18M**, about **362 profit bps**, before capital and actual profit. These are examples of sensitivity, not claims about the archived last-place seats.

Opening stock is an asset grant, not a cash-funded setup expense: setup retains cash and credits inventory/equity; its basket value is approximately equalized across categories (`setup.ts:117–129`; `an-phu-beta.ts:214–229`). Sell-in can recognize revenue/COGS while consumer sell-out/share and cash collection occur on different days. Initial outlet orders depend on 14-day target cover, available opening packs, shelf space and shared credit (`an-phu-beta.ts:251–252`; `setup.ts:149–190,196–215`). Supplier lead times, first replenishment and the policies' opening-stock fallback affect early availability (`utility-v3.ts:85–104`; `service2-player.ts:61–92`). Thus early procurement cash outflow is not automatically low profit/equity; inventory and receivables remain assets. Expiry, freight, payroll, hire/search fees and other recognized expenses are genuine early hits.

The 40% tech liquidation haircut likewise belongs in the equity calculation but **equity is not v2's 45%-weight component**. Holding everything else fixed, spending `X` on capitalized tech reduces liquidation equity by `0.6X`; its direct EVA effect is **positive** `0.3X × c × t/52` because the capital charge falls. For `X=50M`, W4 gives about 115,385 VND extra EVA, only **0.35 capital bps** at scale 500M. The real negative effects can be fees/search expenses, cash/coverage and displaced replenishment, offset by realized operational benefits. Service2 p100-c14 itself does not buy tech; only treatment arms add a purchase (`beta-common.ts:98–118`).

Resilience often contributes the same 2250 bps to solvent debt-free companies with abundant opening cash. For illustration, 44M trailing mandatory opex requires 88M cash to saturate coverage; 500M opening cash is well above it. This is a conditional cap calculation, not a measured opex/cash trace. More unused cash above the threshold cannot improve that component.

**Why predictiveness improves by week 13:** one opening week is 25% of W4's trading history but about 7.7% of W13's. Replenishment, price and channel decisions have had time to establish persistent profit/share differences. At W52, the first four weeks are only 7.7% of equal-weight trading history. The weekly scorer is consistent, but its inputs are not equally informative at different horizons. This explains a plausible path to the supplied correlations; proving that share rather than par/profit dominated requires the missing weekly component data. Existing CSV v2 part fields are populated from `report.finalResult` only, hence **final-only**, even though `rankTrace` covers all 52 weeks (`beta-common.ts:154,172–177,232–243`).

## 2. Why the week-26 last company struggles to recover

### Memory, policies and saturation—not a hard profit lock

1. **Profit is cumulative:** no previous loss is forgiven. The capital part also uses cumulative profit, with an equity capital charge. Retained earnings can fund future activity, but the scorer does not automatically pay interest on cash or positively reward an equity snowball under v2. Calling this simply “45% capital compounding” is wrong for the active scorer (`scoring.ts:75–89,128`).
2. **Share is cumulative too:** if all 52 weeks trade, `Q_52 = (Q_first26 + Q_last26)/2` before the final clamp. In a fixed pair, 30% share in the first half requires 70% in the second half merely to finish with 50% full-year share. Even 100% second-half share yields only 65% full-year share, or a 2600-bps share part. A late operational repair cannot instantly replace the first-half share record.
3. **Par normalization changes the hurdle, not history:** each historical week's seat/occupancy supplies its own frozen par. A pivot to a stronger seat raises future expected profit too; new revenue does not all become extra performance versus par. Across seats, a raw VND profit deficit is not a normalized score deficit (`scoring.ts:61–76`).
4. **Caps are conditional, not a universal lock:** financial components hit their top at `P_t ≥ B_t + M_t` and `EVA_t ≥ parEVA_t + N_t`; below the lower thresholds they score zero. Beyond a cap extra performance cannot change that part. This can actually help a pursuer against a saturated leader, but can also make additional earnings irrelevant to a remaining share deficit. Paired-seat share reaches its upper cap only at 100% share; debt-free resilience caps at 1.5, not 2. No archive cap-hit rate is established.
5. **The scenario/policies lack a large recovery intervention:** ordinary strength removes seasons/events/scenario starts/risk (`beta-common.ts:85–88`). V3's choices remain heavily history-dependent, including the hard shelf-clearing price cap in this revision (`utility-v3.ts:105–116`). Sector candidates are empty, and service2 stays in its seat. A persistently weak price/cover execution is not instructed to discover a new business at week 27. The run therefore tests stationary-policy spontaneous reversals, **not the value of a competent sector switch**. R19's old fresh losses are historical motivation, not evidence that today's last companies are insolvent C15 firms (`docs/reviews/r19-c15-trap-and-seat-score.md:41–58`; current repaired forecast: `utility-v3.ts:33–50,139–178`).

### How much extra profit is needed in weeks 27–52?

Use the **forecast final top-two cutoff**, not necessarily the current winner. For an eight-company match, the candidate must finish ahead of at least six rivals; evaluate the hurdle against the relevant eventual second-highest rival score. Rank position alone does not give the required VND.

A transparent local approximation assumes fixed, **same par** for candidate and cutoff rival, both solvent, uncapped financial parts, and incremental retained profit changing equity one-for-one. At W52 an extra VND contributes `0.95 VND` to EVA. For annual par `B`, define:

`A = 5000 / max(abs(B), S) + 1425 / max(abs(0.95B − 0.10S), S)` score bps per VND.

Let `d = rival P_26 − candidate P_26`; `G` = the rival's **remaining final** share/resilience score advantage after the proposed recovery. If the candidate earns an average `δ` more per week in weeks 27–52, then:

`δ > (d + G/A) / 26`.

This is a score-threshold estimate, not guaranteed sales capacity; allow a strict margin for integer rounding/tie-breaks. For `S=B=500M`, `A = 12.85 bps per M VND`:

| W26 profit deficit | Remaining final share/resilience disadvantage | Extra second-half profit needed in total | Extra profit **per week above the cutoff rival** |
|---:|---:|---:|---:|
| 100M | 0 bps | >100M | **>3.85M/week** |
| 100M | 500 bps | >138.91M | **>5.34M/week** |
| 100M | 1000 bps | >177.82M | **>6.84M/week** |
| 100M | 2000 bps | >255.64M | **>9.83M/week** |
| 250M | 1000 bps | >327.82M | **>12.61M/week** |

If that rival continues earning 10M/week, the 100M-deficit/500-bps example requires **more than 15.34M/week absolute profit** for the last company, not merely 5.34M. At par around 1B, the marginal financial reward is only about **6.58 bps/M**, making a 1000-bps nonfinancial deficit worth about **152M** extra profit instead of 78M.

For **different pars**, do not use the same-par table. Under the same simplifying equity assumptions, an individual final score is approximately `6500 + A_i(P_i,52 − B_i) + 2000Q_i,52 + 1500R_i,52`. Therefore:

`required P_i,52 > B_i + (cutoffScore − 6500 − 2000Q_i,52 − 1500R_i,52) / A_i`.

Subtract actual `P_i,26` and divide by 26 to obtain the needed second-half weekly profit. For switches, liquidation losses, opening inventory, tech and non-retained-equity changes, use the full EVA formula instead; for saturated parts solve it piecewise. No formula-derived single number can be assigned to the actual 112 matches without their deficits, seats, caps and cutoff scores.

## 3. At most three levers, smallest first

### L1 — [content] Re-measure and freeze seat par for the intended repaired policy revision

Use the existing occupancy-one/two/three par experiment after the intended T379/T382 policy decision, with multiple independent seeds. Do not merely lower the last company's par or tune par to force a comeback. Four-seed averaging of **pre-T379** profits does not repair a post-T379 expectation mismatch. Preserve prior content versions/hashes for replay.

- **B-6a expected effect:** remove seat-specific benchmark offsets that can mis-rank startup performance; direction/magnitude of the correlation change is unproven. It does not eliminate initial sell-out noise or establish a nonlinear ramp benchmark.
- **B-6b expected effect:** reduce a spurious cross-seat financial hurdle; may help if last place is a calibration artifact. It cannot erase genuine accumulated losses or create a recovery policy, and may expose rather than reduce lock-in.
- **B-1/B-7/B-2 risk:** changing par changes normalized financial slopes and which profile/seat wins. Freeze before holdout evaluation; check per-profile/seat wins and B-2 sign across the existing weight/accounting contrasts. Do not change starting cash or inactive v1 scenario targets as a substitute: `scoringTargets`' equity/profit/share targets do not drive the active v2 financial/share parts (`scoring.ts:146–164`).
- **Confirm:** C1 plus `seat-par` below. This is recalibration within the existing approved v2 ruling, not a new scoring formula.

### L2 — [scoring, **PO/GDD change required**] Make v2 seat share trailing-four-week rather than full-history

Change **only the seat-share observation window**, retaining the current financial history, 0..2 clamp and insolvency/tie-breaks. This is a proposed versioned v2 change—not a silent application of the original GDD. The original GDD's recency applies to **whole-map** share and its **45/30/15/10** components, whereas the approved v2 ruling uses own-seat share and 50/20/15/15. Ask the PO to approve/document the revised v2 semantics before implementation. No free new weight vector is proposed.

- **B-6a expected effect:** the W4 share input itself is unchanged (four completed weeks either way). Final rank becomes less dependent on those opening shares; correlation could remain low or fall. This lever **does not claim to fix early noise**. Judge it jointly with L1, not by assuming every B-6 metric improves monotonically.
- **B-6b expected effect:** a genuine late improvement can replace the earlier share deficit. In a paired seat, a 10-point late-share improvement earns **400 bps** with a four-week window; if restricted to just W49–52 under the current full-year window it earns only about **31 bps**. It removes the 30%→70% half-year averaging hurdle but not cumulative profit/EVA debt.
- **B-1/B-7/B-2 risk:** endgame price dumps/share sniping, stronger short-term stock/RNG effects, and changed rewards for tech that improves late service. Require B-7's allowed weight/accounting comparisons and no reversal of B-2; reject a comeback increase purchased by unprofitable endgame dumping. The built-in B-7 numeric vectors are applied to **v2 part order**, not the original GDD's equity/profit/share/resilience order. They are not proof of a faithful v1-GDD comparison.
- **Confirm:** C2 at an approved candidate revision, plus C3. No current strength CLI flag changes the share window or weights. If PO declines changing v2, retain it and report the B-6 failure; switching to rolling profit, forgiving losses or uncapping components is **not** an authorized workaround.

### L3 — [engine / NPC integration] Exercise an affordable, informed sector-recovery policy

Connect comparable **public/owner-observable** target contribution, refit/storage/liquidation quotes to the existing sector policy and add authoritative sector-transition reservation to the v3 composer. Both gaps matter: filling `candidates` alone still fails the composer's unsupported-spender branch. Start with a controlled midgame opportunity comparison; do not grant a rank-based cash subsidy, privileged rival-profit access, free switch or automatic loss reset.

- **B-6a expected effect:** no direct opening fix; a midgame-only experiment leaves W4 ranks unchanged while successful pivots can lower their final predictiveness. Keep the 0.5–0.8 band as a separate check rather than force it by preserving every early winner.
- **B-6b expected effect:** enables a real way to produce the extra weekly profit quantified above. A near switch's 12M fee alone requires >0.48M/week over 25 productive weeks to repay, before other costs; overcoming a 100M prior deficit adds >4M/week on that simplified horizon. Higher future seat par can absorb much of the raw profit lift. A pivot is not automatically a comeback.
- **B-1/B-7/B-2 risk:** profiles differ in payback/reserves, so switching may change win shares; selling stock/tech or losing useful unlocks can disadvantage tech builds. Enforce normal validation/liquidity, measure bankruptcy and compare normalized score as well as absolute P&L. Do not use hidden demand to make the bot clairvoyant.
- **Confirm:** C4. Existing sector policy validates quote affordability/payback (`npc/sector-policy.ts:70–94`), but neither the shipped composer nor the CLI supplies the required opportunity treatment today.

**Recommendation:** do L1 first; authorize a bounded L2 scoring contrast only if the PO wants less historical share lock; develop L3 to actually test the sector-switch part of B-6. None is a demonstrated fix or a promise to reach both acceptance bands.

## 4. Existing cloud confirmations — proposals only, not launched

### C1 — Baseline / refreshed-par strength and diagnostic attribution

At a published, pinned cloud checkout, use:

```sh
npm run experiment -w packages/test-harness -- beta-npc-strength --seeds 16 --seed-from 1 --seats 1 --npc-model utility-v3 --player service2 --arms p100-c14 --rotate-profiles --player-seat public-best --threads 4 --output-dir packages/test-harness/results/r23-base
```

This is **112 matches = 16 seeds × seven rotations**, not 112 independent seeds. `--seats 1` avoids duplicating public-best matches under different scheduled sample labels. To check seat sensitivity use `--player-seat fixed --seats N --seat-from K` on explicitly identified sampled seats; these flags select **opening seats**, not pivots. Supported selection/holdout flags: `packages/test-harness/src/experiment-cli.ts:30–65,96–102`; `beta-npc-strength.ts:162–175`; scheduling: `beta-common.ts:70–82,215–225`.

For L1, run existing `seat-par`, e.g. one region-major seat-list shard:

```sh
npm run experiment -w packages/test-harness -- seat-par --seeds 4 --seed-from 1 --seats 25 --seat-from 0 --occupancy 1,2,3 --threads 4 --output-dir packages/test-harness/results/r23-par-0
```

Cover the remaining eligible seats in separate shards; par's **region-major** list is not strength's industry-major list. The command measures; it does not automatically install a content table (`packages/test-harness/src/experiments/seat-par.ts:10–30,33–59,175–182`; `experiment-cli.ts:43–46,76–80`). Repeat C1 on the published refreshed-par revision with the same seeds, policies and distinct output directory. Do not combine this with unrelated operational repairs and attribute all movement to par.

Retain CSV, manifest, exact source/content hashes and per-shard logs. Pool **raw match observations** to recompute Spearman and seed-cluster CIs; do not average shard correlations. Preserve all rotations/arms for a seed together (`beta-npc-strength.ts:75–107`). Subsequent disjoint evaluation can use existing `--holdout-from 1001`, which **adds an equal-sized holdout seed set**; with `--seeds 16` that doubles matches to 224. B-6 summary pools training and holdout, so report untouched holdout diagnostics separately rather than label that pooled summary held-out acceptance.

For causal attribution, H must retain scorer inputs/parts at W1/4/13/26/52 and identify the W26-last company and forecast top-two cutoff. Request component spread and score-gap contributions, par, cash/opex/cap flags, sell-out share, cumulative profit and tech/search/fee flows. **There is no existing weekly-score-parts switch**: rank traces exist, but the standard v2 part CSV columns are final-only. Existing rows allow profit/cash/price/insolvency inspection, not full weekly rescoring from ranks alone.

### C2 — L2 versioned scoring contrast

Use exactly C1 at control/candidate published revisions; change only the approved score window and output location, preserving economic inputs/state hashes. Strength has **no `--weights`, `--scoring-targets`, `--share-window`, `--content` or `--tech-liquidation-bps` option**. Standard strength always loads Beta content and strips market events/seasons/risk (`experiment-cli.ts:59–65,87–90`; `beta-common.ts:85–88`). Score-only contrasts should be re-scored on identical retained scorer inputs when available; the ordinary rows/rank arrays are not sufficient snapshots, so H must supply the authorized capture/re-score seam. Do not claim a flag-only no-simulation comparison already exists for B-6.

### C3 — B-7/B-2 protection for every candidate

Use the **direct** tech runner, not the generic experiment dispatcher:

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --seeds 8 --seed-from 1 --seats 4 --seat-from 0 --arms none,tech,tech1 --npc-model utility-v3 --catalogue current --decisions --output-dir packages/test-harness/results/r23-b7
```

Existing options and execution: `packages/test-harness/src/experiments/beta-tech-value.ts:112–122,367–387,423–438`. Its built-in summary compares **50/20/15/15, 45/30/15/10 and 60/15/15/10**, each under asset/expense treatment (`:109–110,344–357`). These are automatic contrasts, **not flags**. Expense treatment changes scoring inputs after the match; it does not rerun purchase/cash decisions (`:172–191`). Keep the distinction between raw-profit B-2 and score-win sign under each B-7 contrast. The direct runner has final scoring checkpoints but no strength weekly B-6 trace; it protects B-2/B-7, not by itself B-6. It also does not implement the original v1-GDD components merely by selecting a matching numeric vector.

### C4 — L3 pivot contrast

Run C1 on a separately approved/published pivot-capable policy revision and its control, with the same seeds/rotations. Existing B-6 output reports `switched-sector companies`, inclusive comeback and no-pivot-match comeback (`beta-npc-strength.ts:64–80,99–107`). Keep the inclusive denominator; excluding pivot matches is descriptive, not a randomized causal control. Record switch legality, fees/losses, preparation downtime, later par, realized profit lift and survival. There is **no `--force-pivot` or `--switch-at-week` flag**. Ordinary price/cover arms, `--player-seat public-best` and profile rotation do not create that intervention.

### Actions dispatch template

The existing launcher can shard C1 without any new flag:

```sh
bash scripts/gha/sim.sh push r23-base PUBLISHED_SHA "npm run experiment -w packages/test-harness -- beta-npc-strength --seeds 4 --seed-from {from} --seats 1 --npc-model utility-v3 --player service2 --arms p100-c14 --rotate-profiles --player-seat public-best --threads 4 --output-dir packages/test-harness/results/r23-base/s{i}" 4 1 4 4
```

This schedules four shards, starts 1/5/9/13, total 16 seeds. Substitute the separately published candidate SHA/label/output path for each contrast; nothing is submitted by this report. Launcher arguments/placeholders: `scripts/gha/sim.sh:1–19`. Keep outputs under `packages/test-harness/results/`: that is the workflow's artifact upload tree, retained 14 days (`.github/workflows/sim.yml:31–61`). No acceptance inference should rely on a shard summary alone.

## Verification and handoff

- **Tests run and result:** **Not run — read-only review; no match simulations or experiments authorized.** Existing fixture/test results cited elsewhere are not new verification.
- Document whitespace check: `git diff --no-index --check -- /dev/null docs/reviews/r23-rank-dynamics.md` — **exit 0**, no whitespace errors. Working-tree status also showed concurrent changes to `docs/PROGRESS.md` and R24 documents; this task did not modify or revert them.
- **Known limits:** supplied aggregate correlations/comebacks and status bankruptcy count, not raw archive reconstruction; no measured weekly component attribution or actual comeback-cost distribution; all lever outcomes unmeasured. R19 and the old smoke are historical configurations, not matched controls for `npcs-a9052e8`. The old smoke's 0.5228 / 4-of-48 result used utility-v2/baseline/fixed seats and one seed (`docs/content-beta/rank-smoke.md:22–40`).
- **Requests to other owners:** coordinator/H retain and pool the original archive, capture weekly scorer inputs/parts and run pinned cloud contrasts; content owner refresh/version par only after the policy revision is frozen; PO approve or reject L2's explicit v2/GDD change; N/E own L3's public opportunity facts plus authoritative reservation integration; H check B-1 and B-2/B-7 jointly on disjoint seeds. No dependency, contract edit or new export is required by this document.
