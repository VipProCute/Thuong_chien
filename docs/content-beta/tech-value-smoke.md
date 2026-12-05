# T346 — useful-technology two-seed smoke

## Trial definition

Three arms use identical seeds **1, 2**, four scheduled player seats, seven NPCs,
52 resolved weeks and price index **10000 / cover 14 days**:

- `none`: unchanged `service2Player`.
- `tech`: `techPlayer`, using service2's pricing/replenishment/staffing algorithm,
  funded DMS/ERP/HRMS purchases and applicable tier-1 passives, with upgrades
  allowed from week 10.
- `tech1`: the same player restricted to **tier-1 families at 1 star**. No ERP,
  upgrades, vendor swaps or upgrade focus. This isolates tier-1 portfolio
  payback rather than inferring it from the full plan's mixed investment.

The runner records these choices in `playerPolicies`, enables final canonical
v2 telemetry for every arm and retains existing policies/defaults for other
Beta experiments. No engine, contracts, content economics, package versions or
legacy fixtures were changed.

## Measured results

Completed command (exit **0**, **24 matches**, **443020 ms**):

```sh
npm run experiment -w packages/test-harness -- beta-tech-value --seeds 2 --output-dir results/beta-tech-value/t346
```

Artifacts: `packages/test-harness/results/beta-tech-value/t346/{rows.csv,manifest.json}`.
Started **2026-12-05T03:17:00.230Z**, Node **v25.0.0**, contracts **0.12.8**,
base checkout **e0d5bb2 plus the uncommitted T346 changes**. The manifest's base
Git SHA alone does not identify the dirty policy. Registered baseline content
SHA-256: `4ca00f209395ddd78943137ce5a5394b5d5819c4c43b55c036870aca3dcbc8e7`.
Effective config: **logit-v3 / utility-v2 / stateRules v2 / neutral / integer**,
STANDARD_PVE, events/risks off, no profile rotation. The preset's `events:on`
is overridden by the effective config's `events:off`.

Source/artifact SHA-256 snapshots (the successful rerun's policy and summary):

| File | SHA-256 |
|---|---|
| `t346/rows.csv` | `4ba705a36f8732015f767fcbe35bd2a031ff01935dd702ecf5fc09a0224229c4` |
| `src/tech-player.ts` | `1bac2744fb9a76b508da715b0400ab5f538caa79d97be9f105143aa64d1a8554` |
| `src/service2-player.ts` | `02207451efb5348d8c930e5122f9d488ac56e334c8aea2e6c4474699361d19c5` |
| `src/experiments/beta-common.ts` | `16e3d14c325360af21d778e47de62b0eb979dbe7ffbdbf41f19f2f0e97971974` |
| `src/experiments/beta-tech-value.ts` | `97b3e8657dce26a3baf3b86649376bc2f8189d014780f0ff8742451e56c44a65` |

Both attempts' raw `rows.csv` hashes match exactly: the correction changed
summary validation, not the simulated outcomes.

### Full plan: `tech` minus `none`

Money columns are VND; score deltas are bps. Rank delta > 0 is worse.

| Seat | Median paired profit delta | Median terminal cash delta | Strict profit wins | Wilson 95% CI | Ties | Median v2 score delta | Median rank delta |
|---|---:|---:|---:|---|---:|---:|---:|
| industrial-C01 | -180144020 | -505959020 | 0/2 | [0.0000, 0.6576] | 0 | -1801 | 0.5 |
| residential-C02 | -304892247 | -632278875 | 0/2 | [0.0000, 0.6576] | 0 | -1132 | 3.5 |
| central_market-C03 | -618220340 | -916129500 | 0/2 | [0.0000, 0.6576] | 0 | -5238 | 2 |
| new_urban-C04 | -395470204 | -559783410 | 0/2 | [0.0000, 0.6576] | 0 | -1420 | 0.5 |
| ALL | -354144221 | -593089150 | 0/8 | [0.0000, 0.3244] | 0 | -1528 | 1.5 |

| Seat | Median acquisition | Median fees | Median tech spend | Total tech spend | Whole-plan paid back | Median elapsed weeks | Censored |
|---|---:|---:|---:|---:|---:|---:|---:|
| industrial-C01 | 421875000 | 280050000 | 701925000 | 1403850000 | 0/2 | n/a | 2 |
| residential-C02 | 421875000 | 280050000 | 701925000 | 1403850000 | 0/2 | n/a | 2 |
| central_market-C03 | 421875000 | 280050000 | 701925000 | 1403850000 | 0/2 | n/a | 2 |
| new_urban-C04 | 421875000 | 237800000 | 659675000 | 1319350000 | 0/2 | n/a | 2 |
| ALL | 421875000 | 271500000 | 695250000 | 5530900000 | 0/8 | n/a | 8 |

### Isolated tier-1 trial: `tech1` minus `none`

| Seat | Median paired profit delta | Median terminal cash delta | Strict profit wins | Wilson 95% CI | Ties | Median v2 score delta | Median rank delta |
|---|---:|---:|---:|---|---:|---:|---:|
| industrial-C01 | 74412930 | 42345850 | 2/2 | [0.3424, 1.0000] | 0 | 762 | 0 |
| residential-C02 | -86428122 | -111010250 | 0/2 | [0.0000, 0.6576] | 0 | -323 | 0.5 |
| central_market-C03 | -157885180 | -189591500 | 0/2 | [0.0000, 0.6576] | 0 | -1342 | 0 |
| new_urban-C04 | -226293323 | -217417270 | 0/2 | [0.0000, 0.6576] | 0 | -818 | 0.5 |
| ALL | -86428122 | -111833150 | 2/8 | [0.0715, 0.5907] | 0 | -464.5 | 0 |

| Seat | Median acquisition | Median fees | Median tech spend | Total tech spend | Tier-1 paid back | Median elapsed weeks | Censored |
|---|---:|---:|---:|---:|---:|---:|---:|
| industrial-C01 | 46875000 | 55650000 | 102525000 | 205050000 | 2/2 | 26.5 | 0 |
| residential-C02 | 46875000 | 55650000 | 102525000 | 205050000 | 0/2 | n/a | 2 |
| central_market-C03 | 46875000 | 55650000 | 102525000 | 205050000 | 0/2 | n/a | 2 |
| new_urban-C04 | 46875000 | 53100000 | 99975000 | 199950000 | 0/2 | n/a | 2 |
| ALL | 46875000 | 55650000 | 100800000 | 815100000 | 2/8 | n/a | 6 |

There were **zero no-purchase observations** in either treatment. `ALL` medians
are over the eight paired observations, not averages of the four seat medians.
The summary also prints deltas for all four v2 weighted parts.

**B-2 is not met by this smoke.** Full-plan strict profit wins are **0/8**;
tier-1 wins are **2/8 (25%)**, solely industrial-C01. The observed industrial
tier-1 median payback is **26.5 elapsed weeks**, above six; the overall median
is unavailable with six of eight censored. Buying and using technology is
now measurable, but more purchases/upgrades do not establish economic value.
Do not tune prices/effects or claim the 55–70% / <=6-week gates from this
small sample. The contrast flags upgrade/upkeep burden and seat-dependent
control value for coordinator investigation, not a causal diagnosis.

The initial exact command without `--output-dir` also completed all 24 matches
and saved raw rows/manifest, but its summary exited **1** because the partial
implementation incorrectly limited scores to 10000 bps. The contract permits
20000. The successful rerun above uses the contract's score validator, with a
regression assertion for scores above 10000; the failed wrapper is not counted
as exit 0.

## Policy and reserve

- Reserves due payables, fixed operating obligations, due loans and equipped
  fees before service2's operating orders. Technology uses only surplus after
  those orders, pending orders and two payrolls, including funded hires.
- Uses authoritative shop/direct commands, actual acquisition prices and
  marginal upkeep; respects slots/gates and never rerolls or borrows to buy
  technology. Applicable passives come from visible offers. With risks off,
  security products are not bought for nonexistent defense returns.
- Uses opening entitlements, never permissions purchased in the same draft.
  DMS assigns sales and funds one compatible cross-region expansion while
  leaving sales at home; DMS3 can sign an exclusive. HRMS uses region-scoped
  role hiring and trains eligible staff at 2 stars or above. ERP sets funded
  credit limits and replaces the same service2 supplier/quantity with an
  accepted supplier-credit PO; ERP3 sets a two-payroll cash floor. Credit
  proceeds are not counted as additional technology-spending funds.
- Validates optional controls against the combined command list. The reserve
  protects discretionary tech spending; it is not a guarantee of solvency
  under arbitrary future operating losses.

New package export (already wired):
`techPlayer(state, content, previous?, coverDays = 14, config?, tier1Only = false)`.
No additional export wiring is needed.

## Measurement interpretation

Profit wins are **strict paired total 52-week P&L delta > 0**. Ties stay in the
denominator. Pairs match seed, seat and profile shift. Wilson 95% intervals are
reported per seat and pooled; **ALL is descriptive**, since four seats sharing
a seed are not four independent seeds.

Payback is the first week cumulative paired P&L since the first purchase covers
all actual capitalized tech acquisition paid so far. Acquisition week is
elapsed 0; next week elapsed 1. Fees are already in P&L and are never deducted
again. First crossing is retained even if later profit/investment reverses it.
No-purchase and never-paid observations remain in the cohort, right-censored
at week 52. The arithmetic cohort median is `n/a` when either required middle
order statistic is censored; it is not the median of successful runs alone.

`tech` reports **whole-plan** payback, including tier-2 ERP and upgrades.
`tech1` reports **isolated tier-1 portfolio** payback directly, not causal ROI
of each individual family. Total tech spend is acquisition plus recurring
fees, not another deduction from reported profit. Score/weighted-part/rank
deltas are treatment minus `none`; negative rank delta is better. Missing v2
telemetry is unavailable, never zero or substituted v1 components.

## Verification

```text
npm test -w @tc/test-harness -- test/tech-player.test.ts test/beta-tech-value.test.ts test/beta-experiments.test.ts
Test Files  3 passed (3)
     Tests  65 passed (65)

npm run typecheck
exit 0 (all workspaces)
```

The required tests passed again after the score-bound correction. The initial
11-file shared-caller regression batch returned `Test Files 4 failed | 7 passed
(11); Tests 5 failed | 90 passed (95)`: all five failures were test-timeout
errors while experiments/tests competed for resources (price service2,
thread rotation, seat-par report adapter/CLI validation, coverage weekly).
Serial retries after the smoke finished:

```text
npm test -w @tc/test-harness -- test/beta-h08.test.ts
Test Files  1 passed (1)
     Tests  6 passed (6)

npm test -w @tc/test-harness -- test/beta-threads.test.ts
Test Files  1 passed (1)
     Tests  18 passed (18)

npm test -w @tc/test-harness -- test/seat-par.test.ts
Test Files  1 passed (1)
     Tests  8 passed (8)
```

The coverage-only retry **still failed**, without the smoke competing:

```text
npm test -w @tc/test-harness -- test/beta-coverage.test.ts
Test Files  1 failed (1)
     Tests  1 failed | 7 passed (8)

FAIL test/beta-coverage.test.ts:93
ERROR beta-coverage-weekly seed=1 week=1..2: --weekly writes two pinned seats and reconciles weekly money with annual totals
Error: Test timed out in 120000ms.
```

This is unresolved; no claim is made that the timeout is pre-existing or that
the coverage CLI regression passed. The seven other files in the initial
batch passed (H04, H05, NPC strength, risk, tech timing, service-player Beta and
staffing), and the three retries above passed. Thus all selected regression
checks except coverage's weekly CLI adapter have successful executions.
No full-harness, slow suite or golden regeneration is claimed.

## Known limits and coordinator handoff

Two seeds and four seats are diagnostic only, not the complete 5-region /
20-industry matrix or a B-2 acceptance claim. Events/seasons/hazards/cyber are
off; security tech value is unmeasured. The policy uses a small sensible set of
existing controls, not every feature or an optimized-policy search. The
baseline registered technology catalogue is used, not the high-tier T342
candidate. No requested useful control was found to require a new command.

Coordinator/coverage-owner request: investigate the persistent 120-second
weekly coverage CLI-adapter test timeout before treating shared-runner
regression verification as entirely green. No engine/contract/content change
is requested to force the B-2 result; review the policy/economics using this
negative evidence and the larger confirmation stage instead.

After the coordinator merges and publishes the changes, replace `MERGED_SHA`
with that revision. Kaggle clones the published revision, not the dirty local
worktree. Handoff only; not executed here:

```sh
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t346-value --cmd "npm run experiment -w packages/test-harness -- beta-tech-value --seeds 20 --threads 4"
```

Keep all three arms, identical seeds and seats; report uncertainty per seat
and distinguish tier-1 portfolio payback from whole-plan payback. Twenty seeds
are a confirmation-stage handoff, not automatic full Beta acceptance.
