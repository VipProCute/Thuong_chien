# T359 — paired risk arms (B-8 / B-9)

## Scope and compatibility

Experiment-only content copies and player policy; no engine, contract, production content, dependencies or package-root exports changed. The existing command without `--arms` retains its cards-on/off order, policy, CSV columns, final manifest/summary and console lines. It additionally creates recovery files before simulating and flushes each completed match. Existing output directories are never overwritten.

`--arms all` selects the 17 names below. `--arms name,name,...` selects a subset; `base` is always added first. All selected arms use the same seed list, duration and seats. Arms mode runs base then treatments for each seed, preserving usable paired prefixes if interrupted. `--cards off --arms ...` is rejected; use `cards-off` instead. Unknown/duplicate/empty names fail validation.

All companies choose industrial/C07, as in the existing experiment. This is an interference scenario, not whole-map or production sector-selection acceptance. Four seats represent only three NPC profiles. Keep 26/52-week and four/eight-seat results separate.

## Arms and actual treatment

| Name | Content copy change | Player policy change relative to base |
|---|---|---|
| `base` | None beyond existing `riskContent` setup | Existing service2 operating policy; no technology purchase, no insurance |
| `cards-off` | `riskSetup.settings.disruptionEnabled=false` only | None |
| `defense-1`, `defense-visible` | None; aliases for an isolated appropriate malware prevention layer | Request EDR exactly 1★ at week 1 |
| `defense-hidden` | NPC target-picker band thresholds 1000/1001, so all legal targets appear thin | Same EDR1 request |
| `security-price-half`, `security-price-one-half` | Six security families' **base acquisition prices only** ×0.5 / ×1.5; upkeep unchanged | Same EDR1 request |
| `aggression-low`, `aggression-base`, `aggression-high` | T340 `costThresholdBps`: low floors each non-null threshold at cautious **80000**, base unchanged, high caps each at aggressive **5000**; null stays null, all other knobs unchanged | Same EDR1 request |
| `hazards-off` | `riskSetup.settings.hazardsEnabled=false` only; background cyber/cards remain enabled | None |
| `dr-0`, `dr-1`, `dr-2`, `dr-3` | None | Request exactly 0/1/2/3★ Backup/DR at week 1; no unrelated technology |
| `insurance-on`, `insurance-off` | None | Enroll/cancel inventory insurance at week 1; no technology |

The aggression endpoints are **sensitivity brackets, not measured/calibrated rates**. Both numbers are copied from `decisions.md` T340: LEAN_OPERATOR/BRAND_BUILDER use 80000, COST_LEADER/SERVICE_CHAMPION use 5000. Reusing those cautious/aggressive endpoints avoids inventing missing aggression rates. Acquisition multipliers are the B-8 requested ±50%. All numeric engine effects/rates remain versioned content.

Every treatment is paired against base. To isolate visibility, acquisition price or aggression from acquiring EDR itself, compare the **same seeds** against `defense-visible` (or `defense-1`); do not mistake an arm-minus-base contrast for a pure content-knob effect. `aggression-base`, `defense-visible` and `defense-1` intentionally have the same effective setup/policy and can be omitted from resource-limited exploratory runs, but the named coverage must be reported.

**Hidden means experiment-local NPC band masking**, not a UI/API visibility feature. It does not remove defenses or weaken actual prevention/impact/recovery. The maximum possible counter-star sum is 21, well below 1000. Current public thresholds are 2/5, so an isolated 1★ layer is already thin even in the visible arm; the visibility contrast can legitimately be zero.

## Legal acquisition and noncompliance

Reuse `playerPolicy`/service2 economics. Prefix real `BUY_OFFER` commands before calculating operating purchases and reserve their actual cumulative cash. No free equipment, synthetic offers, rerolls, arbitrary grants, engine overrides or later automatic purchases. Duplicate live offers for the same product may be repriced and repurchased to reach 2★. If the exact requested build cannot be bought and equipped, send **none** of its purchase prefix rather than silently substituting a partial build. Full commands are validated against the real opening state.

`purchaseStatus`, `requestedStars` and actual `achievedStars` persist in every arms-mode row. Reasons include `BOUGHT`, `UNAVAILABLE`, `UNAFFORDABLE`, `NOT_EQUIPPED`, `WEEK_GATE` and `NOT_REQUESTED`. Week-1 purchase checks are offer-contingent, not merely cash-contingent. Status remains the acquisition result; actual stars reflect later equipment, not a fabricated requested level.

**Hard contract conflict:** passive defenses cannot be bought directly, and 3★ is forbidden before week 10 in 26/52-week matches. Therefore `dr-3` records `WEEK_GATE` and does not buy. It cannot provide a compliant week-1 DR3 cohort. Requests to the coordinator: approve a legal delayed-progression treatment or a separately specified controlled fixture if exact DR3 comparison is required. No schema/engine changes were made here. Buying week 1 only counters from week 2; insurance coverage also starts next week.

Backup/DR mitigates datacenter outage, not flooded stock or storm transport loss. A passive-only DR build does not itself create vendor-app exposure. Thus this same-sector no-other-tech scenario cannot establish the benefit of DR for an app-equipped build; an approved exposure scenario is still needed for that conclusion.

## Summaries and accounting

Existing A05/N04 diagnostics remain on the cards-on/base arm. In arms mode, cards-off maps to the existing paired profile-shift calculation. Unmatched tails are not counted as paired matches; merge recomputes statistics from rows, never averages shard summaries.

### B-8

- Select the **player's canonical final top-two rank in base**, not treatment rank or weekly public share. Report paired seeds, top-two seeds, bought seeds and reasons for unsuccessful acquisition.
- Cost = actual security purchase payments plus incremental ledger `tech_fees` versus base. Full acquisition cash cost, **no liquidation credit**. No purchase-cost double counting.
- Avoided operating loss = treatment-minus-base ledger operating profit **excluding tech fees and asset purchases**. This is a paired economic outcome, including downstream demand/cash/competition effects, **not isolated incident-level causal savings**. Separately report avoided direct incident loss (stock cost + recovery fees).
- Break-even uses the mean paired net (avoided operating loss minus cost) and seed-cluster bootstrap 95% interval. Require full weeks, ≥2,000 paired seeds, at least two eligible observations for an interval, and complete acquisition compliance among eligible top-two players. Nonnegative lower bound → PASS; negative upper bound → FAIL; straddling zero/missing compliance → UNMEASURED. A valid 2,000-seed run can still have too few top-two players to decide.
- Per-profile win shares split canonical rank-one ties. Each arm/base pair reports shift in percentage points and marginal Wilson 95% bounds. With ties, interval lower uses outright wins and upper uses co-wins, enclosing split-win share without passing fractional counts to a binomial function. Shift bounds subtract arm endpoints; these are a marginal Wilson envelope, **not an independence-adjusted paired 95% difference test**. At least 2,000 final appearances per profile/arm are required for the ±10pp point gate.
- Overall B-8 cannot PASS without required defense/price/visibility/aggression coverage, the cards-off profile gate and A05 fairness. Unrepresented profiles, singleton targeting strata, missing pairs and low sample sizes stay UNMEASURED. `b8.targeting` recomputes observed/expected human targeting and scaled marginal Wilson intervals independently for base and each selected defense/aggression treatment; every selected B-8 targeting arm must be measured and unbiased for overall PASS. These conclusions remain subject to A05's rank/overlap/defense conditioning and uncertainty; band masking changes that conditioning deliberately.

### B-9

- Compare each `dr-1/2/3` build with **insured no-tech** `insurance-on`, on the same seeds. Gap = `100 × (DR canonical scoreBps − insured-no-tech scoreBps) / DR scoreBps`; positive means insurance is worse. Zero/missing DR score is unavailable, never zero gap.
- Report paired/compliant seeds, mean gap and seed bootstrap 95% interval. Require ≥2,000 full paired seeds with requested week-1 stars actually bought/equipped and the insurance control enabled/covered every week from week 2. Lapsed insurance is treatment noncompliance, not an insured comparison. Upper bound ≤5% → PASS; lower bound >5% → FAIL; otherwise UNMEASURED. Noncompliant seeds are counted, not silently presented as successful treatments. `dr-0`, hazards-off and insurance-off retain raw paired rows/profile summaries for control contrasts.
- Each arms-mode row includes direct risk costs, lost packs, week-opening cash, authoritative insolvency state/transitions, actual insurance premiums/payouts and new claims. `maxSingleHazardLossPctOfWeekOpeningCash` is the maximum **gross direct cost** (lost stock cost + recovery fee) divided by positive week-opening cash, ×100. Zero-cash denominators are counted as missing. This is **not incident-time cash drawdown**: stock loss is an inventory write-down, not a cash charge, and the engine exposes no event-time cash snapshot. Insurance recoveries are separately recorded, not retroactively netted against a loss before payment.
- `hazardCoincidentInsolvencyTransitions` means coincidence, **not causation**. `bankruptciesCausedByOneHazard=null` and `singleHazardSolvencyStatus=UNMEASURED`: neither existing output nor hazards-off system ablation proves that one particular hazard alone caused a later insolvency. Overall B-9 propagates a measured score FAIL, but cannot PASS causal safety on these traces. The coordinator needs separately approved event-isolated counterfactual replay/forced-extreme evidence; do not relabel no observed coincidence as proof of no causal bankruptcy.

No experimental balance outcomes are claimed by T359. Fixture tests exercise summary rules, not gate acceptance.

## Recovery and merging killed shards

Before any match, the CLI writes `recovery.json` (version, duration, seats, executed weeks, ordered arms, effective base content SHA256, git commit and contracts version), and exclusively creates `rows.partial.jsonl`. After **each complete match**, it appends one JSON array containing all company-week rows and calls `fsyncSync` before starting another match. Final `rows.csv`, `manifest.json` and `summary.json` are still produced normally on success. A crash throws with seed/week; it never publishes a false completed summary.

Download **both** recovery files even if final files are missing. A completed newline is the record boundary. Merge ignores/reports an unterminated final record (a kill during append), but rejects malformed terminated records, invalid rows, missing company-weeks, conflicting duplicates, or incompatible metadata. Identical duplicate arm/seed records are counted once. Mixed duration/seat/content/commit/arm-list datasets must be summarized separately. No rows from the interrupted unfinished match are promoted to a complete match.

```bash
npm run experiment -w @tc/test-harness -- beta-risk --summarize /kaggle/working/risk-s0 /kaggle/working/risk-s1 /kaggle/working/risk-s2 /kaggle/working/risk-s3
```

`--summarize` prints combined JSON, including B-8/B-9 in arms mode, recovered match count and ignored truncated tails. It accepts repeated `--summarize dir` as well as trailing directories, reads only files and does **not** simulate. It cannot be combined with run options. It does not overwrite source or final files. If every record was interrupted/empty, it errors instead of reporting PASS. Like the existing experiment, merge retains rows in memory; do not assume a full 17-arm acceptance matrix fits Kaggle memory. Use a sufficiently sized offline summarization machine for large accumulated datasets (or request a separate streaming-aggregation task).

## Kaggle: four independent shards, under-eight-hour planning budget

**Cloud only. Do not run these on the user's PC.** Prepare the same source snapshot, existing dependencies and content version in all four Kaggle sessions. One Node process per shard; disjoint seed ranges; no background parallel matches competing for a core. Copy/download each shard's recovery files before the session expires.

At the supplied estimate **one 52-week eight-seat match ≈6 core-minutes**, `--arms all` costs 17 matches/seed. Three seeds/shard → 51 matches → **306 core-minutes ≈5.1 hours serial per shard**, leaving ≈2.9 hours under an 8-hour target for variability, startup and summaries. Four shards yield **12 distinct paired seeds / 204 matches**, not 2,000 seeds and not acceptance. This is a sizing estimate, **not a measured runtime guarantee**; planner work and treatments can change timings. Stop before eight hours if measured throughput is worse; completed data remain recoverable. Do not reuse the previous 500-seed/shard size.

Run one command in each of four separate sessions:

```bash
npm run experiment -w @tc/test-harness -- beta-risk --arms all --seeds 3 --seed-from 1 --weeks 52 --seats 8 --output-dir /kaggle/working/risk-s0
npm run experiment -w @tc/test-harness -- beta-risk --arms all --seeds 3 --seed-from 4 --weeks 52 --seats 8 --output-dir /kaggle/working/risk-s1
npm run experiment -w @tc/test-harness -- beta-risk --arms all --seeds 3 --seed-from 7 --weeks 52 --seats 8 --output-dir /kaggle/working/risk-s2
npm run experiment -w @tc/test-harness -- beta-risk --arms all --seeds 3 --seed-from 10 --weeks 52 --seats 8 --output-dir /kaggle/working/risk-s3
```

For subsequent waves, advance all four seed ranges by 12 and use new output directories. The reference 26-week/eight-seat and four-seat formats need their own directories/manifests; retain the conservative three-seed sizing until measured timings justify more. A full 2,000-seed ×17-arm 52-week/eight-seat matrix estimates **3,400 core-hours**, before overhead: request coordinator budget approval rather than implying four eight-hour sessions can close it. Recompute pooled CIs using `--summarize` after collecting compatible waves; never average confidence intervals or percentages.

## Verification / handoff

Focused tests cover every named content delta, exact legal EDR1/DR2 purchase prefixes, offer/cash/week-gate failures, insurance/no-tech controls, on-match flush ordering before a later failure, merge round-trip, truncation, duplicate/conflict/incompatible inputs and summary PASS/FAIL/UNMEASURED fixtures. Legacy `beta-risk.test.ts` remains the default-policy/output regression suite. Only the allowed focused tests and root `npm run typecheck` are used locally; no experiment/sweep/plan/tune-npc runs.

No new package-root exports requested. Experiment-local helpers are exported directly from the owned file for focused tests only.

## T359b — purchasable delayed treatments (supersedes week-1-only rules above)

### Acquisition policy

All EDR treatment arms and `dr-1/2/3` now pursue their exact named star level from **week 1 through week 13 inclusive**. They buy a matching legal live offer immediately, then use **at most one paid whole-shop reroll per week** if another required offer is missing and cash permits. No search continues after completion or the deadline. `base`, `dr-0`, cards/hazards controls and insurance arms do not reroll or acquire technology. Insurance enrollment/cancellation remains week 1.

Every named defense/DR family is PASSIVE; current contracts permit direct purchase only for first-lifetime ACTIVE families. Therefore these arms cannot use direct purchase. No synthetic offers, grants, price overrides, extra rerolls or engine/schema changes are introduced. Purchases and rerolls run through `applyTechCommand`, their cumulative cash is reserved before service2 operations, and the full command list is validated on the real opening state.

DR can now progress legally: buy an available vendor product (prefer current same-product duplicates over singleton vendors), keep that same product for subsequent repurchases, and retain intermediate stars across weeks. Duplicate offers may upgrade it in the same week. A 3★ repurchase waits until **week 10**, rather than disqualifying the seed in week 1. Intermediate levels are not presented as an exact DR2/DR3 treatment. `purchaseWeek` is empty until the exact requested build is bought and equipped, then records that completion week in subsequent rows. Equipment changes still take effect the following week.

`purchaseStatus` records each week's acquisition result until completion/deadline. `UNAVAILABLE` in week 1 alone no longer excludes a seed; later offers can complete treatment. Unsuccessful seeds retain their last in-deadline reason (`UNAVAILABLE`, `UNAFFORDABLE`, `NOT_EQUIPPED`, `WEEK_GATE`), and `achievedStars` continues to show the actual build. Calling the policy after week 13 on an incomplete build returns `DEADLINE` without buying/rerolling; the experiment preserves the last actual attempt's reason. Each week's `defensePurchaseVnd` records only new security purchase payments, including delayed/staged payments, never the portfolio's cumulative acquisition total again.

### Paired summaries and evidence

- **B-8:** retain the canonical final top-two **base** player selection. Identify acquisition using the actual completion week, not row order or week-1 status. Compare paired operating profit and direct incident loss from that week through match end, inclusive. Cost includes **all** actual security acquisition payments and incremental tech fees versus base through match end, including unsuccessful search/reroll costs before completion. Thus the search is not free and purchases are not double counted. Per-seed observations expose `purchaseWeek`, `remainingWeeks`, cost, avoided loss and net. No post-purchase benefit is backfilled into earlier weeks.
- **B-9:** pair each exact DR build with `insurance-on` on the same seed and check control coverage from the actual completion week onward (week-1 enrollment covers week 2). Report per-seed purchase/completion week and remaining weeks alongside the canonical final-score gap. The final score is a cumulative, nonadditive endpoint: this is a **delayed-treatment endpoint comparison**, not a fabricated sum of weekly scores, a post-purchase-only causal score, or a week-1 DR comparison. Earlier intermediate DR levels and insurance history can affect that endpoint.
- Never-purchased, deadline-missed and otherwise noncompliant pairs remain excluded from economic/score observations and explicitly counted. `purchases` lists paired seeds and completion weeks; `notPurchased` retains acquisition reasons; `excludedSeeds`/`compliantSeeds` describe the analysis cohort. B-8's existing `purchasedSeeds` remains scoped to eligible top-two players; its `purchases` list and evidence line cover all paired players. Existing 2,000-seed/full-duration/complete-compliance confidence gates remain; fixture tests or newly populated estimates do not establish acceptance.
- Arms-mode summaries add **`evidenceAvailableToday`**: per-arm paired seeds bought / paired seeds, raw hazard incident count, maximum single-hazard gross direct loss as a percentage of positive week-opening cash, and hazard-coincident insolvency transitions. The CLI prints the same line. Counts span selected arm rows, not independent hazard trials, and coincidence is not causation. Causal single-event solvency remains UNMEASURED.
- Recovery accepts/preserves the new optional experiment-local `purchaseWeek` field and can still read old rows: absent purchase-week metadata is inferred only from a row that actually says `BOUGHT` with the exact equipped stars. Historical week-1 `UNAVAILABLE` rows are never retroactively reclassified as purchases. Keep old/new source snapshots separate under existing shard metadata compatibility rules.

**Evidence available today (supplied historical Colab recovery, main `2743275`, not rerun here):** `defense-1` bought **0/16** seeds and DR compliant seeds were **0** under the old policy; maximum observed single-hazard loss was **2.09%** of week-opening cash, with **0** hazard-coincident insolvency transitions. These are historical raw observations, not new-policy results or proof of causal safety. Fresh compatible cloud runs are needed to measure the delayed-acquisition cohorts.

### T359b verification / limits

Focused fixtures cover first later offer acquisition, completion stopping further search, one paid reroll/cash reservation, inclusive week-13 deadline, progressive same-product DR3 with the week-10 gate, delayed payment/week recording and recovery round-trip, actual-week B-8 windows (including pre-completion search costs), B-9 coverage windows, excluded deadline misses, and delayed DR3 summary eligibility. The prescribed commands are:

```bash
cd packages/test-harness && npx vitest run test/beta-risk.test.ts test/beta-risk-arms.test.ts --maxWorkers=1
npm run typecheck -w @tc/test-harness
```

Verification result: `Test Files 2 passed (2)`; `Tests 36 passed (36)`. Package typecheck completed successfully (`tsc -p . --noEmit`, exit 0).

No experiment/sweep/plan/tune-npc runs, dependency installs, engine/contract edits or balance-result claims. Existing scenario/exposure, conditional-targeting, uncertainty and single-hazard-causation limits above still apply. The week-13 deadline and one-reroll pursuit policy are explicit experimental assumptions, not calibrated balance rules.

## Exploration 2026-12-10 (Kaggle `tc-riskx-c748073`, coordinator)

`beta-risk --arms defense-1,dr-1,insurance-on` (+ base), seeds 1–48 in 4 shards × 12, 52 weeks × 8 seats, utility-v3 NPCs, cards on; 192 matches, merged with `--summarize s0..s3`. c748073 predates T372, which only prunes final online orders (no economic change).

| Gate | Cohort | Result | 95 % CI |
|---|---|---|---|
| B-8 break-even, `defense-1` | 45/48 seeds bought, all top-two | mean cost **50.3M**, avoided loss **3.9M** (direct 3.7M) | net **−52.5M … −40.4M** |
| B-8 profile shift, `defense-1` | 48 | PLAYER wins 48 → 42 (−12.5 pp), BRAND_BUILDER 0 → 2 | −24.7 … +1.6 pp |
| B-9 `dr-1` vs `insurance-on` | 43/48 compliant | gap **−5.07 %** (insured no-tech scores higher than DR-1) | −5.86 … −4.38 % |

NPCs play ~40 cards per match (≈ 26 succeed). Raw hazards 4,284; max single-hazard loss 2.0 % of week-opening cash; 0 hazard-coincident insolvencies.

**CTO ruling (sample size):** the ≥ 2,000-seed floor above is replaced, for B-8 break-even and B-9, by a decision rule: at least 40 compliant paired seeds and a 95 % seed-bootstrap CI that lies wholly on one side of the threshold. A CI that straddles the threshold adds seeds in waves of 48 until it does not (or 480 seeds, then UNMEASURED). A05 targeting fairness and the profile-shift band keep their own counts. T375 applies it in `summarizeRisk` (B-8 break-even, B-9 score gaps). Re-summarized riskx: B-8 FAIL; B-9 dr-1 PASS, overall UNMEASURED until dr-2/dr-3 run.

**Reading:** B-8 **FAIL** — 1★ defense costs ~13× what it saves; cards hurt too little for prevention to pay. B-9 **PASS for DR-1** (upper bound −4.4 % ≤ 5 %), and DR-1 is not worth buying either. Both say the same thing: risk losses are too small relative to security/DR prices. Next: arms `security-price-half`, `aggression-high` on the same 48 seeds to see which knob reaches break-even, then a content change (card damage or security price) with T295 economy-flow before/after.

## Exploration 2026-12-10 wave 2 (Kaggle `tc-riskw2-0fbbb87`, coordinator)

Same 48 seeds, 52 weeks × 8 seats; arms `defense-1`, `security-price-half`, `aggression-high` (+ base). Summarized with T375 (≥ 40 compliant seeds).

| Arm | Compliant | Mean cost | Mean avoided loss | Net 95 % CI | B-8 |
|---|---|---|---|---|---|
| `defense-1` | 45/48 | 50.3M | 3.9M | −52.5M … −40.4M | FAIL |
| `security-price-half` | 45/48 | 40.3M | 3.9M | −42.5M … −30.5M | FAIL |
| `aggression-high` | 45/48 | 50.3M | −15.6M | −73.1M … −58.7M | FAIL |

**Reading:** halving the security base price only removes 10M of the 50M cost (half the 20M purchase); the other ~30M is weekly tech fees, which the knob does not touch. Raising NPC aggression makes the defended player lose *more* than its undefended pair; a negative avoided loss points at targeting moving onto the buyer or at noise, so it does not help break-even. Knobs (2) and (3) of GDD §7 fail. The GDD target is a **26-week** match, while waves 1–2 ran 52 weeks. Next: wave 3 `tc-riskw3-c104e8a` = knob (1) `defense-visible` vs `defense-hidden`, with `defense-1` and `security-price-half` at 26 weeks. If that still fails, the remaining D10 lever is card impact ("tác động", PO-approved as a default to tune by B-8).

## B-8 tuning grid, reroll 5M (Colab, 47fc22d, coordinator 2026-12-10)

26 weeks × 8 seats × 48 seeds, base vs `defense-1`, T377 match-wide scales (`--card-fee-x`, `--security-cost-bps`) so base and treatment share content.

| Card fee | Security cost | Compliant | Mean cost | Mean avoided | Net 95 % CI | B-8 |
|---|---|---|---|---|---|---|
| ×4 | 50 % | 42/48 | 32.6M | 9.1M | −30.9 … −16.2M | FAIL |
| ×8 | 50 % | 32/48 | 34.5M | 11.0M | −34.0 … −13.7M | UNMEASURED (< 40 compliant) |
| ×4 | 25 % | 42/48 | 26.5M | 9.1M | −24.9 … −10.1M | FAIL |
| ×2 | 25 % | 45/48 | 26.8M | 6.0M | −26.8 … −14.9M | FAIL |
| ×8 | 25 % | 32/48 | 28.4M | 11.0M | −28.0 … −7.7M | UNMEASURED (< 40 compliant) |
| ×1 | 25 % | 45/48 | 26.8M | 3.2M | −29.1 … −18.2M | FAIL |

Max single-hazard loss 1.91 % of week-opening cash and 0 hazard-coincident insolvencies in every cell. **Reading:** card damage moves avoided loss (×1 3.2M → ×2 6.0M → ×4 9.1M → ×8 11.0M) but the cost floor is ~20M of **shop rerolls** (5M each until EDR is offered; week rows show 1–4 rerolls before purchase), so security price and fee cuts cannot reach break-even. Next grid (T380 `--reroll-cost-vnd 175000`, the t367 candidate) on Actions at 3aa227d: labels `g2-r175-*`.

## B-8 grid 2, reroll 175k (GitHub Actions, 3aa227d, coordinator 2026-12-10)

Same design (26 w × 8 seats × 48 seeds, base vs `defense-1`, match-wide scales) with `--reroll-cost-vnd 175000` (the t367 candidate).

| Card fee | Security cost | Compliant | Mean cost | Mean avoided | Net 95 % CI | B-8 | Player base wins |
|---|---|---|---|---|---|---|---|
| ×1 | 100 % | 45/48 | 25.0M | 3.2M | −23.0 … −20.3M | FAIL | 46/48 |
| ×4 | 100 % | 42/48 | 25.0M | 9.1M | −20.1 … −11.1M | FAIL | 39/48 |
| ×4 | 50 % | 42/48 | 12.9M | 9.1M | −8.0 … +1.1M | straddles 0 | 39/48 |
| ×2 | 50 % | 45/48 | 12.9M | 6.0M | −9.2 … −4.0M | FAIL | 46/48 |
| ×4 | 25 % | 42/48 | 6.8M | 9.1M | −1.9 … +7.1M | straddles 0 | 39/48 |
| ×2 | 25 % | 45/48 | 6.8M | 6.0M | −3.1 … +2.1M | straddles 0 | 46/48 |

Max single-hazard loss ≤ 1.88 % of week-opening cash, 0 hazard-coincident insolvencies. **Reading:** with cheap rerolls the cost is purchase + fees, and at 25 % security price 1★ defense breaks even. **Candidate:** reroll 175k, security 25 %, card recovery fee ×2 (break-even point estimate −0.5M); ×4 also breaks even but lowers the player's base wins 46 → 39 of 48, a risk for the 10 pp profile-shift band. Confirmation wave (seeds 49–144, arms `defense-1,cards-off`) on Actions: `g3-r175-f2-c2500`, `g3-r175-f4-c2500`.

## Grid 4 and adoption

Kaggle `tc-b8-*-4f0c5b6`, 26 weeks × 8 seats × 48 seeds, compared base, `defense-1` and `cards-off`; all cells use a 175k consultant fee.

| Card recovery fee | Security acquisition and upkeep | 1★ defense cost | Avoided loss | Net 95% CI | Max profile shift | Verdict |
|---|---|---|---|---|---|---|
| ×2 | 12.5% | 3.8M | 4.8M | −1.1 … +3.2M | 6.2 pp | straddles |
| ×2 | 10% | 3.2M | 4.8M | −0.5 … +3.8M | 6.2 pp | straddles |
| ×3 | 12.5% | 3.8M | 7.3M | +0.5 … +6.8M | 4.2 pp | PASS; adopted |
| ×3 | 17.5% | 5.0M | 7.3M | −0.7 … +5.6M | 4.2 pp | straddles |

T388 adopts the ×3 / 12.5% / 175k cell in default Beta and the T367 candidate: security prices and each star's weekly fee are scaled from the previously adopted catalogue, disruption recovery fees are tripled, and card purchase costs are unchanged. The historical baseline and S3 rules remain available. Earlier ×4 shifted PLAYER −19.8 pp, outside the 10 pp band. Targeting was 90 player hits versus 90 expected; maximum single-hazard loss was 1.83% of week-opening cash, with zero observed insolvencies. The sample and scenario limits above still apply; these observations do not prove single-event causal safety.
