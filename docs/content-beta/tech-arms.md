# T360 — technology policy, scoring and accounting arms

## Status and ownership boundary

**Implementation + synthetic verification, not measured B-3/B-7 acceptance.** No
experiment, sweep, plan, NPC tuning, full harness or remote job was run for T360.
No production content, contracts, engine, versions or legacy goldens changed.

The runnable policy comparisons are `tech` (no rerolls), `reroll-one` and
`reroll-max`, paired by seed and scheduled player seat. The default selection
stays `none,tech,tech1`; `none` is service2 and `tech1` retains its isolated
1-star/tier-1 policy. All matches use the existing 52-week Beta preset, eight
companies, index 10000, cover 14, no profile rotation, events/seasons/risks off.

**Two requested content-copy contrasts are blocked, not approximated:**

- `gate-off`: `TechRulesSchema.star3MinWeek` permits only 6/10, and
  `TechMatchStateSchema` separately rejects early 3-star products/offers. Merely
  widening the content type would not authorize an early purchase.
- `focus-15`: `TechRulesSchema.focusChanceBps` permits only 2500; the shop and
  effect transitions parse that schema themselves. A copied catalogue with
  1500 is still invalid.

Both names are recognized, but selecting either fails **before any simulation**
with `UNMEASURED ... requires coordinator-approved contract/engine experiment
seam`. There are no unsafe casts, schema monkey patches, shifted shop weeks,
changed match durations, focus thinning, or copied/reimplemented shop RNG.
Those would change more than the claimed treatment or bypass validation.
Consequently B-3 overall cannot PASS here; any observed failure takes priority,
otherwise the blocked contrasts leave it UNMEASURED. The release boundary is
week **10**, not a new 52-week median target. The legacy 12-week boundary of six
remains an owner request, not a result from these 52-week matches.

## Entry points

The owned module has a direct source entry with the same `.js` → `.ts` resolver
as the shared CLI. From repository root (handoff commands, **not run locally**):

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 5 --seed-from 1 --seats 4 --output-dir packages/test-harness/results/tech-arms/s1
node packages/test-harness/src/experiments/beta-tech-value.ts --summarize packages/test-harness/results/tech-arms/s1 packages/test-harness/results/tech-arms/s2 --output-dir packages/test-harness/results/tech-arms/merged
```

`--summarize <dir>...` accepts several positional directories or repeated
`--summarize`; it cannot be combined with simulation selectors. It only reads
checkpoints and runs the pure scorer. No new match is simulated.

The existing `npm run experiment ... beta-tech-value` default still uses the
unchanged shared runner. That runner does **not** implement the new reroll arms
or per-match persistence, and its CLI rejects `--arms` for this experiment.
Do not send selected reroll arms through `runBetaExperiment`: its `player:'tech'`
would silently run the no-reroll policy. Use the direct entry above until the
coordinator adds the scoped dispatch described under Requests. Default arm
IDs, policies and numeric legacy summary columns remain unchanged; the old
summary now explicitly labels B-3/B-7 UNMEASURED without the necessary inputs.

The dedicated runner is deliberately **serial**, even if `TC_THREADS` is set.
It resolves the existing engine entry points, does not add a second worker
pool, and flushes a finished match before starting the next. There is no
`--threads` flag; independent Kaggle shards provide process isolation.

## Policy isolation and telemetry

`techPlayer(..., tier1Only = false, rerollPolicy = 'none')` adds optional
`'none' | 'one' | 'max'`. Omitting it is the original policy. The technology
buy/focus pass is unchanged and runs once initially, then after each paid
refresh. `'one'` means at most one affordable refresh per week; `'max'` means
up to the catalogue's three, including weeks with no useful upgrade. This is
an intentionally maximal search-spend policy, not an optimal reroll policy.

Affordability uses the existing discretionary surplus, **not gross cash**:
operating POs, pending orders, fixed obligations, due payables, equipped fees,
marginal purchase upkeep, funded hires and two payrolls remain protected.
Every reroll/purchase uses `applyTechCommand` and combined command validation;
it does not buy free offers or invent new purchases. Offers after reroll may
change purchases and subsequent operating outcomes. The same reserve,
benefit tests, focus selection and opening entitlements apply to every policy.
The isolated `tech1` arm cannot opt into rerolls.

Each company/week includes existing Beta rows plus maximum owned stars,
actual reroll count and actual reroll fee spend. Counts and fees come from the
current week's reroll **ledger entries**: the post-lock shop has already
advanced/reset `rerollsUsed` except at the horizon. Spend totals count
acquisition + recorded fees; rerolls are already inside those fees, not
subtracted twice. First 3-star week is acquisition/ownership, not a claim that
its effects were used that same week.

## Exact re-scoring, no extra simulations

Every checkpoint stores all companies' weekly rows, the finished state, raw
52-week scoring inputs, frozen seat pars/targets/starting cash, and the
canonical final rankings. It also stores the selected arm set, content hash,
policy/runner source hashes, fixed preset, Node version, Git revision and
contracts version. Hash identity excludes shard seed ranges and start time,
so identical-source shards can merge; selected arm sets must still match.

The six paper comparisons are the cross-product of:

- weights `50/20/15/15`, `45/30/15/10`, `60/15/15/10`;
- accounting `asset`, `expense`.

**Weight order is explicitly v2:** profit-vs-par / own-seat share / capital
(EVA) / resilience. This is a sensitivity comparison on today's approved v2
component definitions, not the old v1 equity/profit/map-share/resilience
composite, even though 45/30/15/10 is also the historical v1 weight vector.
No alternative is adopted or registered as production content.

For asset accounting, `scoreFinalMatch` reconstructs the exact raw v2
components; each alternative weighted part uses integer multiplication and
flooring before summation. Never divide already-rounded weighted telemetry
back into components. Sorting preserves insolvency, score, equity, exact
uncapped cash coverage and company-ID tie breaks. On **every** checkpoint,
default asset 50/20/15/15 must reproduce the **entire canonical ranking array**
byte-for-byte, including raw components, weighted parts and tie-break reasons.
A mismatch aborts rather than reporting a plausible-looking score.

Expense accounting is a **paper reclassification of the same cash trajectory**:

1. Set scoring technology investment to zero, removing its 40% liquidation
   contribution to terminal equity.
2. Subtract actual purchase/upgrade payments from each acquisition week's
   profit and operating cash flow (previously excluded as investing flows).
3. Leave cash, inventory, receivables, debt service, mandatory recurring opex,
   upkeep/rerolls, seat sales, realised insolvency and all commands unchanged.
   Recompute profit-vs-par, capital, resilience and rankings with the scorer.

This measures scoring/accounting sensitivity, not a behavioural re-simulation
of taxes, borrowing or purchasing under an expense-based policy. Frozen pars
are held fixed so accounting is the only paper perturbation; recalibrating
pars would be a different experiment. Checkpoint validation requires summed
acquisition payments to equal terminal carried technology investment for each
company and rejects negative/disposal rows. **Tech disposal/resale is not
supported** by this acquisition-only trial; if a future NPC policy sells,
extend the stored cash-flow/disposal telemetry before using expense results.

## Summaries and partial-data semantics

- Timing: full-cohort arithmetic median and nearest-rank p90 of first 3-star
  week, censored count, median/p90 total and reroll spend, and spend through
  first 3-star (unobserved first-star spend stays censored). The median is n/a
  if either middle observation is censored; p90 is n/a when its order
  statistic is censored. Never use the median of successful buyers alone.
- Each policy reports strict paired annual P&L wins against `tech`.
  B-3 maximal-versus-one uses strict annual paired P&L improvement, ties stay
  in N, and exactly **60% fails** the `<60%` diagnostic.
- B-7 reports paired tech-vs-none score wins **and** P&L wins for every
  accounting/weight variant. The reference sign is
  `sign(asset P&L win share - 0.5)`, matching the existing B-2 profit diagnostic.
  PASS means both shares preserve that nonzero sign; reversal or loss to a
  neutral sign fails. A reference share of exactly 50%, no pairs, or missing
  required inputs is UNMEASURED. This is not a claim that the reference
  satisfies B-2's separate 55–70%/tier-1-payback acceptance gate.
- Wilson 95% intervals, n/N and ties are printed for paired observations per
  sampled seat and descriptive pooled ALL. Seats sharing a seed are not
  independent seeds. PASS/FAIL are point-estimate diagnostics, not confidence
  bounds or full Beta gate closure.
- Each finished match is validated, written to a unique `.partial`, fsynced,
  closed, then renamed to `<match-key-sha256>.match.json` **before the next
  match starts**. A kill loses the current unfinished match, not earlier
  finished matches. Flush + rename is not a guarantee against physical disk
  failure or Kaggle discarding an entire unexported notebook.
- Merge ignores `.partial` files, rejects corrupt published checkpoints,
  incompatible identities/arm sets, missing/duplicate company-weeks, money
  overflow and mismatched canonical scores. Identical overlapping matches
  deduplicate (start-time metadata may differ); conflicting duplicates fail.
  There is no Cartesian seat × seed coverage assumption across shards.
- Unpaired **finished** matches stay in timing/spend tables. Only complete
  same-seat/same-seed arm pairs enter paired comparisons, so a cut does not
  fabricate missing controls. Paired conclusions refer only to that complete
  subset, not the entire interrupted schedule. An interrupted/censored sample
  is not an unbiased replacement for the planned complete run.
- `rows.csv` and `summary.md` are derived exports, not recovery sources. Copy
  the `.match.json` files too. Legacy aggregate CSVs cannot reconstruct raw
  components or first-star weeks and are not accepted as re-score checkpoints.
  There is no automatic skip/resume of already completed simulations; merge
  independently completed shards or reschedule missing jobs.

## Kaggle handoff — four shards, not executed

After coordinator review/commit/push, replace `MERGED_SHA` below. Kaggle cannot
see the dirty worktree. Four shards use seeds **1–5 / 6–10 / 11–15 / 16–20**,
the same four scheduled seats and all five runnable arms: **100 matches per
shard**, **400 total**. At the task's 2–3 core-minutes per 52-week match, each
serial shard is approximately **200–300 core-minutes (3h20–5h)**, with no
simulation cost for the six re-score variants. These are budget estimates,
not measured throughput. Linux `timeout` stops each command at **7h**, plus
at most 30 seconds to kill, leaving margin below eight hours for setup/output
export and well before Kaggle's 12-hour discard boundary. Already flushed
match checkpoints remain available on a timeout; summarize them after fetch.
Run the four notebooks in batches if the account's concurrency limit requires
it. Do not run these commands on the user's PC.

```sh
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t360-s1 --cmd "timeout --signal=TERM --kill-after=30s 7h node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 5 --seed-from 1 --seats 4 --output-dir packages/test-harness/results/tech-arms/s1"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t360-s2 --cmd "timeout --signal=TERM --kill-after=30s 7h node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 5 --seed-from 6 --seats 4 --output-dir packages/test-harness/results/tech-arms/s2"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t360-s3 --cmd "timeout --signal=TERM --kill-after=30s 7h node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 5 --seed-from 11 --seats 4 --output-dir packages/test-harness/results/tech-arms/s3"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t360-s4 --cmd "timeout --signal=TERM --kill-after=30s 7h node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 5 --seed-from 16 --seats 4 --output-dir packages/test-harness/results/tech-arms/s4"
```

Fetch each notebook with `run_kaggle.py fetch --ref MERGED_SHA --label t360-sN
--out <new-empty-directory>`. Keep downloaded outputs isolated and treat them
as untrusted data. Run the merge from the trusted repository, passing the
actual extracted checkpoint directories (not from inside downloaded folders):

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --summarize /path/to/s1 /path/to/s2 /path/to/s3 /path/to/s4 --output-dir packages/test-harness/results/tech-arms/merged
```

This 20-seed/four-seat diagnostic is not full five-region/twenty-industry
acceptance. Do not expand the run to gate-off/focus-15 until the approved
experiment seam exists and is tested. Do not change content economics to
force any gate to pass.

## Verification

Focused tests use synthetic finished scoring states, real authoritative shop
transitions for the policy fixtures, and temporary checkpoint directories.
The direct `--summarize` entry is executed on synthetic shards, without
simulating matches. No 52-week match or experiment command is executed.

```text
npm test -w @tc/test-harness -- test/tech-player.test.ts test/beta-tech-value.test.ts test/beta-tech-value-arms.test.ts
Test Files  3 passed (3)
     Tests  76 passed (76)

npm run typecheck -w @tc/test-harness
exit 0
```

The first test run returned `Test Files 1 failed | 2 passed (3); Tests 1 failed |
74 passed (75)`: the initial synthetic B-7 fixture incorrectly expected a
reversal even though its six variants retained the sign. It was corrected to
check preservation, with a separate high-acquisition-cost fixture proving a
real reversal. An initial typecheck found optional draft/union-narrowing
errors; these were fixed before the passing package typecheck. No golden
regeneration or unrun full-suite PASS is claimed.

## Requests / export wiring

1. **Contracts + engine owners/coordinator:** approve a backward-compatible,
   experiment-only configuration seam for focus 1500 and removal of the 3-star
   week gate. Shop input parsing, ownership/match validation, inventory
   transitions and effect validation all need to agree. Missing fields must
   preserve existing 2500/week-10 and historical week-six behaviour. Do not
   weaken production schemas or alter old content versions to run this trial.
2. **Shared CLI owner/coordinator:** route `beta-tech-value` invocations that
   include `--arms` or `--summarize` to this module's `runCli`, before the generic
   parser rejects them, as for `beta-ablation`. Retain the old no-flag dispatch
   if unchanged default output paths/worker behaviour are required. The direct
   source entry works without this wiring. A future shared runner hook must
   pass the reroll policy and checkpoint each completed worker job, not merely
   allow the arm names.
3. New owned-module exports: `techArms`, `TechArm`, `scoringArms`,
   `accountingArms`, `armContent`, `TechCheckpoint`, `rescoreMatch`,
   `validateCheckpoint`, `writeCheckpoint`, `mergeCheckpoints`,
   `summarizeCheckpoints`, `runTechValueExperiment`, `parseCli`, `runCli`.
   Existing `createExperiment` accepts optional `arms`; `techPlayer` has the
   optional final reroll parameter; `TechRerollPolicySchema` and
   `TechRerollPolicy` are exported by its owned module. No package-barrel export
   is required by the direct entry; coordinator owns any desired public wiring.
4. **Coordinator:** approve the clearly stated v2 weight order and B-7 sign
   diagnostic before interpreting these comparisons as the final B-7 decision;
   run/fetch the remote shards and review missing pairs/uncertainty. B-3
   gate/focus comparisons and both gates' population outcomes remain unmeasured.

## T394 — CRM price adoption (B-2 and B-7)

GitHub Actions T392 bot, 52 weeks, utility-v3, tech versus no tech:

| Catalogue | Tech beats none | Note |
|---|---|---|
| Current (CRM 15M / 300k·600k·1.2M) | 32/64 = 50% (2 runs) | Below the 55–70% band |
| t367-crm (only CRM = T367 row) | 19/32 = 59% | In band; score-weight vectors never flip it (asset accounting, PO D20) |
| Full t367 (5 families) | 12/16 = 75% | Above the band |

B-7 sensitivity: asset accounting yields 19/32 under all three weight vectors;
expense accounting yields 15/32 and is not the approved configuration. These
are sampled results, not full population acceptance.
