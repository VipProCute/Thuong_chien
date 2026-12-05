# T354 — B-4 one-mechanism-off ablation smoke

## Design

`beta-ablation` reuses `beta-tech-value`'s **tech** arm without changing its policy, sampled-seat ordering, seeds or flags: `techPlayer`, price index 10000, cover 14, 52 weeks, one player plus seven fixed NPC profiles, `logit-v3`, `utility-v2`, integer price math, neutral capacity, state rules v2. Events, seasons and risks are off. Default selection remains two seeds/four seats; local CLI defaults to two threads. `--seats` and `--seat-from` use the same numeric sampling controls as `beta-tech-value`.

Every variant is cloned and runtime-validated with `ContentSchema`. Production content, contracts and engine code are unchanged. All companies see the same variant; this is a whole-market mechanism ablation, not a player-only intervention. The adaptive tech policy is identical code across arms but may buy differently when a benefit disappears.

| Arm | Only experiment-local content change | Neutral-value rationale |
| --- | --- | --- |
| `base` | None; exactly the existing `tech` arm | Paired control rerun in this experiment |
| `no-wms` | WMS passive star `effects[].value = 0` | Zero capacity bonus/process-loss reduction; preserve catalogue, prices, fees, prerequisites and shop eligibility |
| `no-tms` | TMS passive star `effects[].value = 0` | Zero transport-cost reduction; preserve catalogue, prices, fees, prerequisites and shop eligibility |
| `no-synergy` | All vendor-threshold `effects[].value = 0` | Neutral for the existing vendor ADD_BPS/remainder-reduction vectors; preserve thresholds and vendor identities |
| `no-pantry` | Every existing pantry rule's `maxWeeks = 0` | Existing v3 stock-up switch; preserve household capacity, decay, wallets and ordinary demand |
| `no-reallocation` | Every existing category substitution's `sameOutletBps = otherOutletBps = 0`; move that mass to `abandonBps` | Existing v3 content equivalent of zero immediate retry passes; preserve `deferBps`/`maxDeferralDays`, cross-use edges and initial choice |

There is no `demand_reallocation_passes_after_first` field in the current contracts. V3's sole immediate retry reads `market.categories[].substitution`; zeroing its same/other branches prevents stock-out reallocation without an engine flag. Deferred demand remains a separate next-day mechanism. All five requested mechanisms have content switches; no owner request is needed to create one.

Focused tests restore only the listed values and compare a whole-content SHA-256 with the original, also verifying each treatment hash differs, each variant validates, shared-runner content preparation preserves it, and the input was not mutated. Missing switches throw a named error rather than silently reporting a no-op as a valid ablation.

## Measurement definitions

- Each player observation is paired with `base` by **seed, sampled seat and profile shift**. Require all six arms and all 52 distinct weeks; missing/duplicate rows, missing v2 parts, unsafe money and invalid scores reject the summary.
- Score is canonical week-52 v2 `scoreBps`; require its four v2 weighted parts to sum to it. Never substitute v1 components. Profit is total 52-week ledger P&L from the canonical runner; tech upkeep is already included, acquisitions remain capitalized.
- Deltas are **arm minus base**. Report absolute score/profit levels and paired deltas (median and mean), strict-positive/negative/tie counts and Wilson 95% interval for `P(delta > 0)`. Ties remain in N. All per-seed/seat pairs are saved in `summary.json`; weekly/company traces remain in `rows.csv`.
- **Score rule:** median across pairs of `100 × |score_arm − score_base| / score_base` must be **strictly greater than 2%** for every mechanism. A zero base score gives `UNMEASURED`, never an invented denominator. This is relative percentage change, not a 200-bps absolute-score threshold.
- **Dominance rule:** each mechanism's `sum(|paired score delta|)` divided by the sum across all five mechanisms must be **≤50%**. Exactly 50% passes; zero total gap fails. This is an ablation-gap diagnostic, not an additive attribution of interacting mechanisms.
- Both rules are shown per seat and pooled `ALL`; overall statuses use `ALL`. Wilson intervals for pooled seats/shifts are descriptive because the same seeds recur. Small-sample point-estimate PASS/FAIL does not establish the full B-4 release gate.
- Output: `rows.csv`, `manifest.json`, `summary.json`, `summary.md`. Manifest retains each arm's content SHA-256, effective config, seeds/seats/policy metadata, plus source SHA-256 fingerprints (including local uncommitted experiment/policy/runner sources), Node/contracts versions and thread count.

## Local smoke

Command (one supported seat to keep local work small):

```sh
npm run experiment -w packages/test-harness -- beta-ablation --seeds 1 --seats 1
```

Completed **2026-12-05**, exit **0**, in **550,258 ms (9m 10.258s)**, below the 40-minute deadline. Seed **1**, seat **industrial-C01**, 52 weeks × six arms = **6 matches / 2,496 weekly company rows**. CLI thread cap **2**; one job per content arm runs sequentially. Snapshot: `9c4a01f` plus task worktree changes; contracts `0.12.11`, Node `v25.0.0`. Artifacts are in ignored `packages/test-harness/results/beta-ablation/`; manifest fingerprints identify the executed sources/content. The local Node version differs from the root package's requested `26.14.0`, so cloud confirmation should use the pinned runtime.

With one pair, median equals mean for every score/profit value and delta below. The score column is canonical v2 bps (100 bps = one displayed point); relative change and gap share are percentages.

| Arm | v2 score, median = mean bps | 52-week profit, median = mean VND | Paired score delta, median = mean bps | Paired profit delta, median = mean VND | Absolute score change % | Share of summed absolute gap % | >2% rule | ≤50% rule |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `base` | 13458 | 917300792 | 0 | 0 | 0 | 0 | CONTROL | CONTROL |
| `no-wms` | 13458 | 917300792 | 0 | 0 | 0 | 0 | FAIL | PASS |
| `no-tms` | 13458 | 917300792 | 0 | 0 | 0 | 0 | FAIL | PASS |
| `no-synergy` | 13458 | 917300792 | 0 | 0 | 0 | 0 | FAIL | PASS |
| `no-pantry` | 13455 | 916992652 | -3 | -308140 | 0.0223 | 0.0527 | FAIL | PASS |
| `no-reallocation` | 7764 | 358129632 | -5694 | -559171160 | 42.3094 | 99.9473 | PASS | FAIL |

For both score and profit, **positive deltas = 0/1** for every arm, Wilson 95% CI **[0.0000, 0.7935]**. `base`/WMS/TMS/synergy have one tie each; pantry/reallocation have zero ties and one negative each. Per-seat and pooled ALL rows are identical for this single-seat smoke. Exact counts, means, intervals and paired records are retained in `summary.json`; `summary.md` contains the full generated table.

**Smoke outcome: score rule FAIL; dominance rule FAIL.** The player ends the base match with zero owned/equipped technology, so the unchanged WMS/TMS/synergy results do not establish that those systems are generally inert; this adaptive policy/seat did not realize a terminal tech portfolio. Pantry's small effect and immediate reallocation's large effect are measured under this one content/policy/seed/seat, not a global balance verdict. No content tuning is included.

The completed simulation used the implementation before two subsequent aggregation-only review fixes (bounded row appends and NPC-preserving cohort completeness checks). These fixes leave content, policy, simulation and gate formulas unchanged; final focused tests cover both. The smoke's saved source hashes remain the executed snapshot, not a claim that the final source bytes were rerun. No 20-seed or full-harness experiment was run locally.

## Coordinator cloud command — 20 paired seeds

Run from the repository root on the coordinator's cloud worker; set `TC_THREADS` to the allocated worker cores or supply `--threads` explicitly. Use a fresh output directory for each source/content snapshot.

```sh
npm run experiment -w packages/test-harness -- beta-ablation --seeds 20 --seed-from 1 --seats 4 --seat-from 0 --threads 8 --output-dir results/beta-ablation-20seeds-seats0-3
```

This schedules **480 full 52-week matches** (20 seeds × 4 sampled seats × 6 arms). Four sampled seats do not cover the entire five-region/twenty-industry matrix; the coordinator can batch numeric `--seats`/`--seat-from` ranges for broader coverage. Compare paired arms from one invocation/snapshot, never mix outputs from different versions. The current wrapper runs content arms in sequence and uses the canonical worker pool across seed/seat jobs within each arm; a one-seed/one-seat smoke therefore runs its six matches sequentially despite the two-thread cap.

## Verification

- `npm test -w @tc/test-harness -- test/beta-ablation.test.ts`: **Test Files 1 passed (1); Tests 31 passed (31)**. Earlier test iterations exposed an incomplete seat/shift fixture and input-order rounding in the mean; both corrected. Final coverage adds a 166,400-row-per-arm mocked append regression and entirely missing PLAYER seed/seat regressions while NPC rows remain.
- `npm run typecheck`: **exit 0**, all seven workspaces checked; rerun successfully after the final aggregation fixes.
- `npm run experiment -w packages/test-harness -- beta-ablation --seeds 1 --seats 1`: **exit 0**; `B-4 >2% score rule: FAIL; no mechanism >50% of summed absolute score delta: FAIL.` Elapsed **550258 ms**.
- No dependencies, package versions, package-root exports, contracts, engine flags or production content changed. The experiment's exports are module-local imports for CLI/tests; no coordinator export wiring is required.
