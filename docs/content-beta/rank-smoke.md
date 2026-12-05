# T356 — B-6 weekly rank trace smoke

## Measurement

- Each `beta-npc-strength` company has one `rankTrace` JSON array, containing ranks for weeks **1–52**, on its week-52 CSV row. Earlier rows contain an empty cell; other experiments retain their existing row shape. CSV quoting preserves the JSON array as one cell.
- Weekly ranks use **the canonical v2 final scorer**, called on a finished copy of that week's resolved state with all completed scoring weeks, frozen seat-par content and original starting cash. Week 52 reuses the actual final standings. No simulation state, command, RNG stream or state hash is changed. No cumulative-profit fallback is used: missing v2 scoring inputs fail the run explicitly.
- The scorer retains insolvency ordering and its normal score/equity/cash-coverage/company-ID tie-breaks. Spearman is Pearson correlation of **average ranks**, including ties across pooled observations; it is not the untied `1 − 6Σd²/(n³−n)` shortcut.
- **B-6a:** pool all eight companies from every scheduled arm/seat/seed/profile-rotation match; correlate week-4 rank with week-52 rank. Target **0.5–0.8**. Week 13 is also reported against final rank; its reference-band label is diagnostic, not an additional acceptance gate.
- **B-6b:** a match counts once if its week-26 last-place company finishes at rank ≤2 in week 52. Target **10–25% of matches**. If supplied tied-last traces exist, any tied-last company reaching the top two counts the match once.
- Sector pivots count company appearances whose `categoryId` differs across weekly reports. The inclusive B-6b denominator is all matches; the no-pivot comparison excludes every match containing a visible pivot. A region-only move is not a sector pivot. Pre-first-report changes and switch-backs entirely within a week are not observable here.
- Both gate metrics, the week-13 diagnostic and no-pivot comparison report **95% percentile bootstrap CIs**, using **2,000 deterministic whole-seed resamples** (`seedFor(356, 'rank-bootstrap', 0)`). Every seed's seats, paired arms, companies and rotations stay together. A single seed cannot provide a seed-bootstrap CI; an undefined resample also leaves the interval unavailable rather than silently dropping it. The summary pools training and holdout matches for B-6, independently of the NPC-strength plan-selection split.
- PASS/FAIL labels compare **point estimates** with the approved bands. They are explicitly diagnostic, not an acceptance claim based on a small or correlated sample. Missing historical traces report unavailable/FAIL; partial or malformed traces fail validation.

## Local smoke

Required command (default **two threads**, **40-minute cap**):

```sh
npm run experiment -w packages/test-harness -- beta-npc-strength --seeds 1
```

This schedules **48 matches**: seed 1 × four seats × twelve price/cover arms, eight companies per match, 52 weeks. Player policy is `baseline`; NPC model is `utility-v2`. Events/seasons/risks are off. Scheduled seats are industrial-C01, residential-C02, central_market-C03 and new_urban-C04. Output location: `packages/test-harness/results/beta-npc-strength/{rows.csv,manifest.json}` (git-ignored).

Completed successfully, **exit 0**, all **48/48 matches**, elapsed **2,110,381 ms (35.2 minutes)**. The 40-minute stop was not needed. Summary output:

```text
B-6 pooled: matches=48; companies=384; seeds=1
B-6a week-4 vs final Spearman=0.5228; PASS (0.5–0.8; point estimate only)
Week-13 vs final Spearman=0.7490 (reference-band diagnostic)
B-6 pivots: switched-sector companies=0; matches with pivots=0
B-6b including pivots=0.0833; FAIL (0.1–0.25); matches=48; comebacks=4
B-6b without pivot matches=0.0833; FAIL (0.1–0.25); matches=48; comebacks=4
95% CIs: n/a (fewer than 2 seeds or undefined resamples)
```

**B-6 is not established:** the early-rank point estimate lies in the approved band, but the observed comeback share is **4/48 = 8.33%**, below 10%. Week 13 is substantially more predictive than week 4 in this smoke. There are no observed pivots, so the inclusive and no-pivot metrics are identical and do not establish sector-switch value. The 48 paired matches share one seed; treating them as 48 independent bootstrap clusters would manufacture precision. No one-seed bootstrap CI or acceptance claim is made.

### Provenance

Started **2026-12-05T08:55:10.956Z**, Node **v25.0.0**, contracts **0.12.11**. Base checkout **9c4a01f plus uncommitted T356 changes**; the base Git SHA alone does not identify the measurement patch. Effective config: **STANDARD_PVE / logit-v3 / utility-v2 / stateRules v2 / neutral capacity / integer price math / events off**, fixed player seat, no profile rotation or holdout seeds. Effective content SHA-256: `d4f205d04ff01e5ac5ab90f3c4bce32c9e2ddd71a31d8f6c338a3bd23c58634c`.

SHA-256 snapshots:

| File | SHA-256 |
|---|---|
| `results/beta-npc-strength/rows.csv` | `82edfb708dc249314318a46689e15be35b02544258e72ae13f05a052a963c323` |
| `results/beta-npc-strength/manifest.json` | `31cc12a04fe31c96b229b400f0488fff06416dd8ee51ea2bc3158e888b00d7c3` |
| `src/experiments/beta-common.ts` | `0333705bf47e3895cc6d7e70a9fa2b4dd33dfa93fbee6fd69fc463af0b928f7c` |
| `src/experiments/beta-npc-strength.ts` | `ec0f22edf6184ec18254fed52841cd7f5bf066012224c5397e94c2f01a504c64` |

The normal experiment summary validates all company/week traces and their agreement with terminal standings before reporting these metrics. An additional standalone Python CSV audit was not executed because it required approval; it is not counted as verification.

## Verification

Targeted tests cover hand-calculated average ranks and tied Spearman, constant-rank undefined correlation, week-26 indexing, tied-last counting, a five-match fixture with exactly one comeback, pivot exclusion, deterministic seed bootstrap output, missing/malformed/incomplete traces, compact CSV rows, use of the actual v2 scorer, unchanged simulation rows/hashes, and serial/worker parity.

```text
npm test -w @tc/test-harness -- test/beta-npc-strength.test.ts
Test Files  1 passed (1)
     Tests  9 passed (9)

npm test -w @tc/test-harness -- test/beta-experiments.test.ts
Test Files  1 passed (1)
     Tests  15 passed (15)

npm run typecheck
exit 0 (all workspaces)

npm run typecheck -w @tc/test-harness
exit 0 (rerun after the final test additions)

git diff --check
exit 0
```

The initial targeted run also passed all eight tests present at that point; the nine-test rerun above adds an explicit passing-gate/pivot-exclusion fixture and two-week compact-row wiring checks. No failed test result is omitted. No full harness, slow suite, sweep or golden regeneration was run. Module-local test imports add `averageRanks`, `spearman`, `lastToTopTwo` and `rankSummary`; no package-root export wiring is needed.

## 200-match cloud handoff — not run locally

After the coordinator merges and publishes T356, replace `MERGED_SHA` with that revision. This is **200 matches**, not 200 seeds: **50 seeds × four seats × one frozen arm × one profile assignment**. It keeps the local smoke's baseline player, utility-v2 NPCs, fixed player seat and events/risks-off configuration while avoiding multiplying the count by twelve price/cover arms.

```sh
npm run experiment -w packages/test-harness -- beta-npc-strength --seeds 50 --seed-from 1 --seats 4 --seat-from 0 --arms p100-c14 --player baseline --npc-model utility-v2 --threads 4 --output-dir results/beta-rank-t356-200
```

Existing Kaggle launcher, from the published revision:

```sh
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t356-rank-200 --cmd "npm run experiment -w packages/test-harness -- beta-npc-strength --seeds 50 --seed-from 1 --seats 4 --seat-from 0 --arms p100-c14 --player baseline --npc-model utility-v2 --threads 4 --output-dir results/beta-rank-t356-200"
```

Retain the manifest and raw CSV alongside the summary/log, and identify the merged source revision. The four scheduled seats are not full five-region/twenty-industry coverage. Current policies do not deliberately exercise sector switching, so a larger run with zero visible pivots still does not establish pivot value. Sector-switch strategy experiments and broader acceptance evidence remain coordinator-owned. No engine, contract, content, dependency, package-version or package-root export change is requested.
