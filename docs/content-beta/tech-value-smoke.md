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

## T353 — report-driven live-effect policy (2026-12-05)

This section supersedes the T346 purchase/control policy above; the historical
T346 measurements are unchanged. Public catalogue economics and the owner's
current state plus immediately preceding own match report are the only decision
inputs. Missing, stale, other-match and other-owner reports cannot justify a
purchase. No competitor report, future RNG, new engine effect or content tuning
is used.

- **WMS:** requires seven-day delivered packs to reach reconstructed warehouse
  pick capacity and overdue own GT orders backed by usable matching warehouse
  stock. Backlog is capped per SKU by available stock, excluding expired and
  future lots. Buy/upgrade only when projected incremental contribution covers
  acquisition plus marginal upkeep over the remaining productive weeks; effects
  and upgrade deltas come from the catalogue, not a hard-coded buff.
- **TMS:** eligible cost is own GT delivered packs × the published variable
  freight rate (legacy absent-rate fallback 300 VND/pack, matching the engine).
  Savings must exceed acquisition plus marginal upkeep. The meaningful-share
  threshold is therefore break-even, not an invented fixed cost-share bps:
  `freight / observed total cost > (price / weeksLeft + marginal weekly fee) /
  (observed total cost × marginal freight reduction)`. Fixed logistics, retail
  and online costs do not count as GT freight. Zero eligible deliveries never
  justify TMS.
- **HRMS:** no isolated 1-star holding. The full arm buys 1 star only for an
  affordable, positive-return 2-star warehouse-training path, includes the
  follow-up purchase/upkeep and training cost, and focuses that exact product.
  Opening HRMS2 trains one worker only while picking binds, accounting for
  training downtime and incremental skill; it never trains every role by
  default or retrains an already-skilled first eligible worker for a different
  later worker. No expert/manager prerequisites are fabricated.
- **DMS:** at most one compatible expansion, with sales left at home, enough
  picking headroom and positive expected contribution after expansion cost and
  lead time. Buying the app also has to cover its price/upkeep. Exclusives are
  skipped because own aggregate reports cannot price displaced rival sales;
  acquiring DMS3 solely to sign an unpriced exclusive is not justified.
- **ERP:** uses opening supplier-credit permissions for the same funded
  service2 orders, repairs an existing binding ERP2 purchasing budget **before**
  the orders, and sets an ERP3 floor including fixed obligations, existing
  equipped fees and two payrolls. New ERP is skipped: receivables are tied-up
  cash, not proof of incremental profit from supplier credit. Existing ERP
  permissions remain usable; extra DMS/ERP stars are not bought for unpriced
  controls. A second auto-PO at the same weekly
  review would duplicate service2's already funded inventory position, so no
  redundant replenishment automation is configured.
- **Reserve:** pending/new operating POs, due payables, fixed obligations,
  equipped fees, marginal new upkeep and two payrolls (including funded hires)
  are protected before discretionary purchases/training/expansion. Supplier
  credit does not become extra technology-spending cash. Authoritative tech
  transitions and combined command validation remain mandatory; no rerolls,
  borrowing for tech, vendor swaps or same-draft entitlement use.
- **Skipped families:** no security products for this risks-off trial; no inert
  CRM/other catalogue families just to fill slots. The isolated `tech1` arm
  remains tier-1/1-star only and cannot buy HRMS for its unavailable 2-star
  training. WMS/TMS/HRMS upgrades are benefit-gated rather than the previous
  blanket policy-level week-10 delay; authoritative shop/star gates still apply.

Expected contribution is a one-week run-rate projection, not guaranteed demand
or causal per-family ROI. Warehouse staffing is reconstructed from current own
workforce/training, not a historical staff snapshot. Freight/margin projections
use the published unmodified rate and cheapest public supplier cost; this smoke
has events/risks off, so it does not validate event-specific freight/capacity
modifiers, churn forecasts or every region/industry. The reserve prevents
tech from consuming the protected funds, not insolvency from arbitrary later
operating losses.

### T353 verification

```text
npm test -w @tc/test-harness -- test/tech-player.test.ts test/beta-tech-value.test.ts
Test Files  2 passed (2)
     Tests  66 passed (66)

npm run typecheck
exit 0 (all workspaces)

npm run typecheck -w @tc/test-harness
exit 0
```

Initial targeted runs exposed fixture problems (preloaded GT orders, missing
business applicability, unreconciled inventory ledger and skipped research
rounds), all repaired before the passing result. Typecheck initially found
optional-module/union narrowing errors in the tests; the successful all-workspace
rerun and final package check above include those corrections. No full harness,
slow suite, golden regeneration or large experiment was run.

### T353 one-seed smoke

Completed the required command at the default **two threads**, exit **0**:

```sh
npm run experiment -w packages/test-harness -- beta-tech-value --seeds 1
```

**12 matches**, seed **1**, four scheduled seats × three arms, 52 weeks each;
elapsed **2,076,450 ms** (34.6 minutes). All arms retain price index 10000 and
cover 14 days. Effective configuration is STANDARD_PVE, logit-v3 / utility-v2 /
stateRules v2 / neutral / integer, events/risks off, no profile rotation.

Artifacts: `packages/test-harness/results/beta-tech-value/{rows.csv,manifest.json}`.
Started **2026-12-05T06:11:02.953Z**, Node **v25.0.0**, contracts **0.12.10**,
base checkout **6301a2e plus the uncommitted T353 changes**. Content SHA-256
`63ccbffc19c1aa9e0c3c6af0ad6c38bc3e8665bc32d655aba8669e650915d27f`.
Source/artifact SHA-256 snapshots:

| File | SHA-256 |
|---|---|
| `src/tech-player.ts` | `5d0273bde696632edce5d5260a20fa3eeb5f0541dd212bfc67e3493e10d11b29` |
| `results/beta-tech-value/rows.csv` | `1333020b38b72e793924f8538bb2f2a65da70e64ef6e7ff361387b2d7a22eb98` |
| `results/beta-tech-value/manifest.json` | `c130f5b8f787289da5ed653cc65d0b79bea4e0257a762682b00f32ffd829f108` |

Money columns below are integer VND; deltas are treatment minus `none`.
Positive rank delta means worse. Each per-seat row is **one seed**, not a
population estimate. `ALL` is descriptive across four correlated seats.

#### Full plan: `tech` minus `none`

| Seat | Paired profit delta | Terminal cash delta | Acquisition | Fees | Strict profit wins | Wilson 95% CI | Ties | v2 score delta (bps) | Rank delta |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|
| industrial-C01 | 0 | 0 | 0 | 0 | 0/1 | [0.0000, 0.7935] | 1 | 0 | 0 |
| residential-C02 | 13962444 | -107052550 | 120000000 | 79500000 | 1/1 | [0.2065, 1.0000] | 0 | 56 | 0 |
| central_market-C03 | -316068880 | -317781600 | 60000000 | 41000000 | 0/1 | [0.0000, 0.7935] | 0 | -2689 | 0 |
| new_urban-C04 | -7048424 | -7081520 | 0 | 0 | 0/1 | [0.0000, 0.7935] | 0 | -25 | 0 |
| ALL (medians) | -3524212 | -57067035 | 30000000 | 20500000 | 1/4 | [0.0456, 0.6994] | 1 | -12.5 | 0 |

| Seat | Tech spend (acquisition + fees) | Paid back | Median elapsed payback | Censored | No purchase |
|---|---:|---:|---|---:|---:|
| industrial-C01 | 0 | 0/1 | n/a | 1 | 1 |
| residential-C02 | 199500000 | 0/1 | n/a | 1 | 0 |
| central_market-C03 | 101000000 | 0/1 | n/a | 1 | 0 |
| new_urban-C04 | 0 | 0/1 | n/a | 1 | 1 |
| ALL | median 50500000; total 300500000 | 0/4 | n/a | 4 | 2 |

#### Isolated tier-1 trial: `tech1` minus `none`

| Seat | Paired profit delta | Terminal cash delta | Acquisition / fees | Strict profit wins | Wilson 95% CI | Ties | v2 score delta (bps) | Rank delta |
|---|---:|---:|---|---:|---|---:|---:|---:|
| industrial-C01 | 0 | 0 | 0 / 0 | 0/1 | [0.0000, 0.7935] | 1 | 0 | 0 |
| residential-C02 | 0 | 0 | 0 / 0 | 0/1 | [0.0000, 0.7935] | 1 | 0 | 0 |
| central_market-C03 | 0 | 0 | 0 / 0 | 0/1 | [0.0000, 0.7935] | 1 | 0 | 0 |
| new_urban-C04 | -7048424 | -7081520 | 0 / 0 | 0/1 | [0.0000, 0.7935] | 0 | -25 | 0 |
| ALL (medians) | 0 | 0 | 0 / 0 | 0/4 | [0.0000, 0.4899] | 3 | 0 | 0 |

All four `tech1` runs made **no purchases**, spent zero on technology, and
remain censored: **0/4 paid back, median n/a**. They provide no evidence about
tier-1 purchased-tech payback. Full-plan acquisitions occur in only two seats;
aggregate rows do not identify the purchased families or isolate their causal
ROI. Negative new-urban deltas occur in both treatment arms despite zero tech
spend: the treatment also protects fixed operating reserves before service2
orders, unlike `none`, so that divergence must not be attributed to technology
fees or a passive effect.

**B-2 is not established:** full-plan strict profit wins are **1/4 (25%)**,
with no observed whole-plan payback; tier-1 usefulness/payback is unmeasured
because its arm never bought. This one-seed diagnostic does not establish the
55–70% win-share or <=6-week tier-1 payback gates. No economics were tuned to
force a passing result, and this task did not integrate T352 engine work.
A larger paired confirmation and family-level telemetry belong to
the coordinator, not another local sweep here.

An earlier attempt was deliberately stopped before completion to remove the
speculative ERP-acquisition proxy; it is not counted as a successful smoke.

### T353 owner handoff

No new exports or dependency changes are needed. Runner owner: update
`packages/test-harness/src/experiments/beta-common.ts`'s manifest measurement
text, which still describes tier-1 passives and upgrades only from week 10; the
T353 policy now considers WMS/TMS and useful HRMS2 upgrades under authoritative
shop gates. This task owns neither that runner file nor the engine/content.

## T348 — content-only active-app cost candidate

### Trial and cost diagnosis

T348 reruns the exact required command, once before and once after the content adjustment:

```sh
npm run experiment -w packages/test-harness -- beta-tech-value --seeds 2
```

Both stages use seeds **1,2**, the same four scheduled seats, three arms (`none`, `tech`, `tech1`), seven NPCs and **52 weeks**: **24 matches per stage**. The policy and summary are unchanged from T346. Effective configuration remains STANDARD_PVE, **logit-v3 / utility-v2 / stateRules v2 / neutral / integer**, index **10000**, cover **14 days**, no profile rotation, events/seasons/risks off. These are paired total-P&L comparisons, not canonical-score gate wins. Payback and censoring use the definitions above, with no second subtraction of fees or exclusion of never-paid observations.

The before uses **T345-adopted current content**, not the older T346 content: full-plan median profit delta is **−348,453,320 VND**, acquisition **421,875,000**, fees **238,300,000**, spend **662,050,000**, wins **0/8**; tier-1 values still match T346. `ALL` medians are over eight paired observations, not averages/sums of seat medians or independent seeds. Median spend need not equal median acquisition plus median fees when their orderings differ.

#### Per-family cost / usable-return table

Money is **M VND**; weekly vectors are 1★/2★/3★. These are catalogued costs, **not an attribution of aggregate paired P&L to individual families**. The full 20-family audit, with the unpurchased families' exact prices/fees, is in [tech-catalog.md](tech-catalog.md#cost--return-audit).

| Bought family | Base P before → after | Weekly fees before → after | Used return / KPI boundary |
|---|---:|---|---|
| DMS | 15 → 3 | 0.4/0.8/1.6 → 0.04/0.08/0.16 | 1★ funded expansion/sales assignments; 3★ exclusives. Reach/throughput and stock-outs, possibly adverse; no price-realisation command or automatic freight/wage saving. |
| ERP (full only) | 25 → 5 | 0.6/1.2/2.4 → 0.06/0.12/0.24 | Supplier credit/cash floor/credit limits: liquidity, not procurement margin, freight or supplier speed. |
| HRMS | 15 → 3 | 0.4/0.8/1.6 → 0.04/0.08/0.16 | 2★ training changes labour capacity after cost/downtime. 1★ home hiring has no established incremental return over ordinary no-tech hiring. |
| CRM | 15 → 15 | 0.3/0.6/1.2 → unchanged | **No live retention consumer**. Bought despite applicability not proving consumption; price/effects left unchanged, not made free. |
| WMS/TMS (not bought) | 20 / 20, unchanged | each 0.5/1/2, unchanged | Live pick/freight consumers could help if equipped; current policy excludes tier-2 passives. WMS process-loss base is zero; neither reduces normal expiry. |
| Other families (not bought) | unchanged | unchanged | Information not read, no infrastructure purchases/exposure, or risks off. No family ROI claimed. |

No direct expiry-spoilage saving or policy-driven price premium is established here. BetaRow has only aggregate P&L/revenue/fill/spend, so numerical family labour/stock-out/spoilage/freight returns require additional owner telemetry or controlled ablations, not invented allocations.

The candidate changes only ACTIVE P÷5 and weekly fees÷10. All passive effects/economics, T345 tier-3/4 prices/fees/availability and every shop/gate/cap/vendor/product rule remain unchanged. S3 explicitly retains its original family rows. **Effect tuning stops at CRM's missing consumer**; fixed ACTIVE permissions cannot be turned into passive multipliers within the existing schema. This is a partial cost candidate, not a claim to solve the missing benefits.

### Before measurement

Exit **0**, **24 matches**, **594847 ms**. Profit/cash/acquisition/fees/spend are **integer VND**. Payback is elapsed weeks. No ties and no no-purchase observations in either treatment.

| Arm / seat | Median paired profit delta | Median terminal cash delta | Median acquisition | Median fees | Median tech spend | Strict profit wins | Paid back | Median payback | Censored |
|---|---:|---:|---:|---:|---:|---|---|---|---:|
| tech / industrial-C01 | -136546070 | -462361070 | 421875000 | 262550000 | 684425000 | 0/2 | 0/2 | n/a | 2 |
| tech / residential-C02 | -286890397 | -614371275 | 421875000 | 262550000 | 684425000 | 0/2 | 0/2 | n/a | 2 |
| tech / central_market-C03 | -494391740 | -788899100 | 421875000 | 262550000 | 684425000 | 0/2 | 0/2 | n/a | 2 |
| tech / new_urban-C04 | -394844826 | -555795200 | 421875000 | 229150000 | 651025000 | 0/2 | 0/2 | n/a | 2 |
| tech / ALL | -348453320 | -574366810 | 421875000 | 238300000 | 662050000 | 0/8 | 0/8 | n/a | 8 |
| tech1 / industrial-C01 | 74412930 | 42345850 | 46875000 | 55650000 | 102525000 | 2/2 | 2/2 | 26.5 | 0 |
| tech1 / residential-C02 | -86428122 | -111010250 | 46875000 | 55650000 | 102525000 | 0/2 | 0/2 | n/a | 2 |
| tech1 / central_market-C03 | -157885180 | -189591500 | 46875000 | 55650000 | 102525000 | 0/2 | 0/2 | n/a | 2 |
| tech1 / new_urban-C04 | -226293323 | -217417270 | 46875000 | 53100000 | 99975000 | 0/2 | 0/2 | n/a | 2 |
| tech1 / ALL | -86428122 | -111833150 | 46875000 | 55650000 | 100800000 | 2/8 | 2/8 | n/a | 6 |

Before Wilson 95% intervals per seat: **0/2 → [0.0000,0.6576]**, industrial tech1 **2/2 → [0.3424,1.0000]**. Descriptive pooled intervals: full **0/8 [0.0000,0.3244]**, tier-1 **2/8 [0.0715,0.5907]**. All seat and pooled intervals are wide with only two independent seeds.

### After measurement and before → after comparison

Exit **0**, **24 matches**, **449628 ms**. Same integer-VND columns and definitions as the before table. Again zero profit ties and zero no-purchase observations.

| Arm / seat | Median paired profit delta | Median terminal cash delta | Median acquisition | Median fees | Median tech spend | Strict profit wins | Paid back | Median payback | Censored |
|---|---:|---:|---:|---:|---:|---|---|---|---:|
| tech / industrial-C01 | 37005780 | -23309220 | 156375000 | 63110000 | 219485000 | 2/2 | 0/2 | n/a | 2 |
| tech / residential-C02 | -86995042 | -149443400 | 156375000 | 63110000 | 219485000 | 0/2 | 0/2 | n/a | 2 |
| tech / central_market-C03 | -294951740 | -323959100 | 156375000 | 63110000 | 219485000 | 0/2 | 0/2 | n/a | 2 |
| tech / new_urban-C04 | -119573102 | -15793300 | 156375000 | 59690000 | 216065000 | 0/2 | 2/2 | 9.5 | 0 |
| tech / ALL | -103722717 | -100116790 | 156375000 | 60500000 | 216875000 | 2/8 | 2/8 | n/a | 6 |
| tech1 / industrial-C01 | 111132930 | 104565850 | 21375000 | 18930000 | 40305000 | 2/2 | 2/2 | 15.5 | 0 |
| tech1 / residential-C02 | -49708122 | -48790250 | 21375000 | 18930000 | 40305000 | 0/2 | 0/2 | n/a | 2 |
| tech1 / central_market-C03 | -121165180 | -127371500 | 21375000 | 18930000 | 40305000 | 0/2 | 0/2 | n/a | 2 |
| tech1 / new_urban-C04 | -172700152 | -140892060 | 21375000 | 16980000 | 38355000 | 0/2 | 0/2 | n/a | 2 |
| tech1 / ALL | -49708122 | -49613150 | 21375000 | 18930000 | 40080000 | 2/8 | 2/8 | n/a | 6 |

After Wilson 95% intervals: industrial in both arms **2/2 [0.3424,1.0000]**; every other seat in both arms **0/2 [0.0000,0.6576]**. Each arm's descriptive pooled **2/8 [0.0715,0.5907]** remains very uncertain. The four seats sharing a seed are not four independent seeds.

| Diagnostic / ALL | Before | After |
|---|---:|---:|
| Full-plan strict paired profit wins | 0/8 (0%) | 2/8 (25%) |
| Full-plan median paired profit delta (VND) | -348453320 | -103722717 |
| Full-plan median tech spend (VND) | 662050000 | 216875000 |
| Full-plan median v2 score delta (bps) | -1417.5 | -377.5 |
| Tier-1 strict paired profit wins | 2/8 (25%) | 2/8 (25%) |
| Tier-1 median paired profit delta (VND) | -86428122 | -49708122 |
| Tier-1 median tech spend (VND) | 100800000 | 40080000 |
| Tier-1 median v2 score delta (bps) | -464.5 | -240 |
| Tier-1 full-cohort median payback | n/a (6/8 censored) | n/a (6/8 censored) |
| Industrial-only tier-1 median payback (elapsed weeks) | 26.5 | 15.5 |

**B-2 remains unmet; stop further content-only effect tuning.** Full-plan wins improve to **25%**, still below **55–70%**; no-tech still wins **75%**, not the intended 30–45%. Six of eight tier-1 paybacks remain censored, so there is no observed full-cohort median supporting ≤6 weeks. Even the industrial-only successful median is **15.5**, not ≤6. Reducing costs materially narrows losses but cannot establish value for inert CRM or an unused HRMS1 permission.

Full-plan `new_urban` records first-crossing payback at median **9.5** despite negative final paired profit: the existing definition retains the first crossing and later fees/upgrades/operating divergence can reverse it. Conversely industrial's positive paired P&L does not cover all capitalized full-plan acquisition, so its whole-plan payback remains censored. Neither is a per-family ROI claim. No second tuning iteration or wider local sweep was run to fit these eight observations.

### Provenance

- Before: checkout **9a6ad9d**, Node **v25.0.0**, contracts **0.12.10**, started **2026-12-05T04:55:14.225Z**; effective content SHA-256 **63ccbffc19c1aa9e0c3c6af0ad6c38bc3e8665bc32d655aba8669e650915d27f**. Archived artifacts: `packages/test-harness/results/beta-tech-value/t348-before/{rows.csv,manifest.json}`. Raw rows SHA-256 **6fda4670471aa98960f797a0087731dd7eda9ca818c9701aa59f80b818a13f07**. Source `beta-tech.ts` SHA-256 **62e0af39626d635d7905843aa7a0ee868134b0e78fa3d78444f7159e452a55a6**. Only tests/docs were being edited while the before ran; the content/policies stayed unchanged until it completed and was archived.
- After: same base checkout **9a6ad9d** plus the T348 dirty content change; Node **v25.0.0**, contracts **0.12.10**, started **2026-12-05T05:05:54.192Z**; effective content SHA-256 **c888b455efe8b4d2e952fdb8ec4afeb584dad04d2cdf9ca49df85dddb2fb73c2**. Archived artifacts: `packages/test-harness/results/beta-tech-value/t348-after/{rows.csv,manifest.json}`. Raw rows SHA-256 **7cb2a21086334c2aeb1e9429770094caaf207d71069bc0d49227babe8b10c6b4**. Generated results are git-ignored; tables and hashes above retain the evidence in owned documentation.
- Final audit noticed an unrelated edit in `packages/test-harness/src/experiment-cli.ts` capping default local threads at two. T348 did not make or modify it. No runtime-speed comparison is claimed; the explicit Kaggle `--threads 4` below avoids dependence on that default.
- Candidate `beta-tech.ts` SHA-256 **2f7180f8d3d37aca39bf87ede6bd58985daca2e1a06dc55c19cea379181dccdf**. Policy/summary source hashes remain exactly the T346 snapshots above (`tech-player.ts`, `service2-player.ts`, `beta-common.ts`, `beta-tech-value.ts`). Dirty source is not identified by the manifest's base Git SHA alone.

### Verification and requests

Required checks ran before and after the code change. No failed test or golden regeneration is hidden:

```text
npm test -w @tc/content
before: Test Files 15 passed (15); Tests 228 passed (228)
after:  Test Files 15 passed (15); Tests 233 passed (233)

npm test -w @tc/test-harness -- test/tech-player.test.ts test/beta-tech-value.test.ts
before and after: Test Files 2 passed (2); Tests 50 passed (50)

npm run typecheck
before and after: exit 0 (all workspaces)
```

The five new content assertions pin each ACTIVE price/fee/direct-purchase value, unchanged feature lists, positive unchanged low-tier passive economics/all passive coefficients and historical S3 rows. Existing T345 tests still pin the exact high-tier economics and availability schedule. `git diff --check` is also run for the final patch. No full harness, sweep, slow suite, engine suite or conformance/golden suite was run; **no golden-test failure was observed in these required tests, not a golden-suite PASS**. Beta golden reconciliation remains coordinator-owned; no hash arrays were edited.

Requests / stop boundary:

1. **Coordinator / engine owner:** establish the eligible repeat-customer base and connect CRM retention to an actual bounded demand/order consumer under the market-model seam, or keep CRM out of a benefit-claiming trial until that exists. Applicability alone is not benefit. Any needed engine/contract work is outside T348; do not add invented loss/workload buckets to justify prices.
2. **Policy owner:** measure existing useful unlocks rather than unconditional upgrades/inert CRM; include applicable WMS/TMS where positive pick/freight bases exist, and use paid controls where they can add value. HRMS1 needs an incremental-use case beyond ordinary home hiring. This is policy design, **not a measurement bug** authorized for T348, so `tech-player.ts` is untouched. Family-specific causal ROI needs ablations/telemetry; aggregate rows cannot supply it.
3. **Coordinator:** review/adopt or reject this partial cost candidate, preserve pinned historical content for saves, regenerate only intentionally affected Beta goldens, and run broader paired/held-out confirmation after the benefit blockers are resolved. No new exports/dependencies/version wiring is requested.

### Kaggle handoff — not executed

After coordinator review/commit/push, replace `MERGED_SHA` with the published candidate revision. Kaggle cannot see this dirty worktree. Keep identical seeds **1–20**, four seats, all three arms and effective policy/model/flags. For a paired baseline comparison, run the unchanged source commit too:

```sh
python scripts/kaggle/run_kaggle.py push --ref 9a6ad9d4ec091107cbdb364b7897e52b435ddcf0 --label t348-before --cmd "npm run experiment -w packages/test-harness -- beta-tech-value --seeds 20 --threads 4"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t348-value --cmd "npm run experiment -w packages/test-harness -- beta-tech-value --seeds 20 --threads 4"
```

Report per-seat uncertainty and complete-cohort tier-1 payback/censoring, not a median of successful runs alone; pooled seats are correlated. These commands are a confirmation handoff, not permission to call B-2 or the full 5-region/20-industry matrix green.

### T348 resume — price-dependent regression fixtures (2026-12-05)

The coordinator's resume note expands ownership to the listed sim-core and harness regression tests. No additional content, policy, engine or contract change is made in this pass; the before/after measurements above remain the retained first-pass evidence, not newly executed experiments.

- Current-Beta tests derive crafted DMS offers, upgrade payments, direct-purchase cost, upkeep reserves, arrears and resale accounting from their fixture content. Cash-reservation tests still check exact acceptance/rejection boundaries in both command orders; duplicate-offer and ledger assertions remain exact.
- `tech-equipment.test.ts` pins `betaTechBaseline` for its original S3 cost examples. The ERP cash-floor test also explicitly pins the original catalogue: its scenario requires two 5M rerolls to fit while a DMS purchase cannot, which no longer holds with current Beta's cheaper DMS. The remaining ERP tests continue using current Beta.
- Historical S3 upkeep and all legacy M1 pins remain unchanged. Only the two current-Beta replay pins named in the resume note are refreshed from actual failing test output; no harness conformance/golden arrays are regenerated.

Pins copied from the first two-worker sim-core run (not generated with snapshot-update mode):

| Beta pin | Previous | Observed replacement |
|---|---|---|
| `risk-hazard-scope`, seed 11 / W5 | `6817520d` | `4e755cd6` |
| `scoring-v2-replay`, Beta seed 316 / W1–12 | `7df06242,39291895,7a9a0f69,068cff85,0f7fd439,fae65117,b23a27aa,e2324e86,5ba96c20,68e334a1,b6ae28dc,eda75a15` | `16ff5594,0667284e,d562aed7,39d2844c,cd126f1e,8304e2c8,97863c94,c8d5b3f7,518b5582,312d9c49,2bc50038,b773fb49` |

The scoring snapshot's final ranking and entire M1 entry are unchanged. Artifact verification in this resume also reproduces both raw-row hashes and the candidate `beta-tech.ts` hash recorded above.

Checks executed in this resume:

```text
npm test -w @tc/content
Test Files  15 passed (15)
     Tests  233 passed (233)

npm test -w @tc/test-harness -- --maxWorkers=2 test/beta-tech-timing.test.ts test/channel-player.test.ts test/tech-player.test.ts test/beta-tech-value.test.ts
Test Files  4 passed (4)
     Tests  69 passed (69)

npm run typecheck
exit 0 (all workspaces; rerun after the pin updates)
```

The first full `npm test -w @tc/sim-core -- --maxWorkers=2` ran while the fixture edits were in progress: `Test Files 5 failed | 101 passed | 1 skipped (107); Tests 7 failed | 2393 passed | 3 skipped | 3 todo (2406)`. Its remaining stale T317/T321 assertions were already loaded before their edits; its two authorized Beta pin failures supply the copied values above. It also exposes an additional out-of-ownership `beta-perf.test.ts:32` pin: expected W1 `0601563c`, received `04170b66`. The elapsed-time assertion passed (weeks 5338 ms and 4363 ms); this is a hash mismatch, **not a performance timeout**. The W2 assertion was not reached. Leave both performance-test pins to the coordinator rather than silently expanding the two-pin authorization.

Final full-suite rerun after all fixture/pin edits (exit **1**, 492.73 s):

```text
npm test -w @tc/sim-core -- --maxWorkers=2
Test Files  2 failed | 104 passed | 1 skipped (107)
     Tests  2 failed | 2398 passed | 3 skipped | 3 todo (2406)
```

Every owned regression file passes, including both refreshed Beta pins and the unchanged M1 scoring snapshot. Remaining failures are outside the resume's owner list:

1. `beta-perf.test.ts:32`: again expected `0601563c`, received `04170b66`; weeks **5841 ms / 4150 ms** satisfy the 12-second time budget. W2 is still not reached. **Coordinator request:** reconcile this additional current-Beta pin and run through the W2 assertion; no performance/golden test assertion was changed here.
2. `perf.test.ts:35`: logit-v2 12-week elapsed **5281.6595 ms** exceeded **4000 ms** during the two-worker suite. No threshold or golden was changed. The isolated retry after the suite finished exits **0**:

```text
npm test -w @tc/sim-core -- --maxWorkers=2 test/perf.test.ts
Test Files  1 passed (1)
     Tests  12 passed (12)
```

Thus the full suite is **not green**; the performance case passes in isolation, while the extra Beta hash mismatch remains unresolved and coordinator-owned. `git diff --check` passes. No new exports, dependencies or runtime changes are requested by the regression repair.

## T364 — no-purchase parity and first-star value audit (2026-12-08)

### Evidence and the new_urban anomaly

Read-only cloud artifacts: `I:/AnhTu/Side_Project/_tc_colab_out/tc-tv8/results/beta-tech-value/{rows.csv,manifest.json}` and `tc-tv8/run.log`. The manifest records revision **e131fbe**, contracts **0.12.11**, Node **v26.14.0**, start **2026-12-08T02:22:25.818Z**, elapsed **1,917,327 ms**, seeds **1–8**, four seats × three arms × 52 weeks (**96 matches**), content SHA-256 `d4f205d04ff01e5ac5ab90f3c4bce32c9e2ddd71a31d8f6c338a3bd23c58634c`. **Correction to the task brief:** both `effectiveConfig.npcModel` and top-level `npcModel` say **utility-v2**, not utility-v3. The current `BETA_PRESET` also uses utility-v2. Do not relabel these observations or silently change the model for a paired rerun. Events/risks/seasons are off, index 10000, cover 14, seven NPCs, no rotation.

The retained log reports:

| Seat | tech median profit Δ VND | Strict wins | tech no purchase | tech1 no purchase |
|---|---:|---:|---:|---:|
| industrial-C01 | 0 | 0/8 (8 ties) | 8/8 | 8/8 |
| residential-C02 | 45,764,530 | 7/8 | 0/8 | 8/8 |
| central_market-C03 | −85,495,848 | 3/8 | 0/8 | 8/8 |
| new_urban-C04 | −17,181,829 | 0/8 | 8/8 | 8/8 |
| ALL (descriptive, correlated seats) | 0 | 10/32 (31.25%) | 16/32 | 32/32 |

`tech1` ties in 24/32 and has the same negative new_urban median despite spending zero. No-purchase runs stay censored; the tier-1 payback median is **n/a**, not zero or evidence of bad purchased-tech payback. These are historical, **pre-fix** results, not a new experiment.

**Proven policy bug, not an engine/RNG/fee diagnosis:** `techPlayer` previously subtracted `riskFixedReserve + due payables + equipped fees` from the company cash passed into `service2Player`. `none` passes actual cash. `service2Player` then reserves its own two payrolls and pending POs and allocates cash-bound replenishment. Thus tech changed operating quantities without acquiring anything. `riskFixedReserve` includes **4,400,000 VND weekly new_urban rent** even in the risks-off experiment (`sim-core/src/validate.ts:40–51`). Checking seed 1, W1–2 rows match; in W3 all eight seeds show none revenue **296,212,000**, profit **26,028,520**, cash **248,230,500**, versus both unpurchased treatments revenue **290,912,000**, profit **25,292,920**, cash **252,794,900**. W3 differences are already **−5,300,000 revenue / −735,600 profit / +4,564,400 cash**, with zero acquisition, fees, owned and equipped tech. This is consistent with changed cash allocation, not a hidden tech fee. Rows alone cannot identify the exact PO/SKU commands or allocate the entire annual delta.

**Fix:** always generate base operating commands from the same state/cash as service2. Keep fixed obligations, due payables, existing/marginal upkeep, pending/new POs, funded hires and two payrolls in the **discretionary-tech** affordability calculation. Do not fix the comparison by changing the control. Existing paid permissions can still alter operations intentionally; equal commands are required for the no-purchase/no-paid-control/no-reroll case with the same valid previous report. The policy still protects discretionary purchases; it does not add solvency guarantees to service2's baseline operating plan. Report-evidence validation remains unchanged.

Regression: a cash-bound new_urban fixture with rent and 5M due payables, no valued technology, valid own report, both `tech` and `tech1`. Before the fix, service2 ordered **2100/40/12 packs** but tech ordered **1780/30/9** for C04-01/02/03; both parity assertions failed. After the fix both command arrays exactly match service2. A separate profitable-WMS fixture verifies operating POs are not reduced to fund tech: the purchase is declined when the unchanged orders leave insufficient protected surplus. Existing purchase/funding/fee/control tests remain green.

### What the gain check actually measures

**Family tier ≠ star level.** `tech1` requires family `tier === 1`, first-copy `targetStars === 1`, and never repurchases/upgrades/focuses/rerolls. WMS, TMS and ERP remain **tier 2 at 1★**. Among tier-1 families, only DMS reaches the gain calculation: HRMS1 is deliberately excluded without its 2★ training path, CRM is excluded by the family whitelist, and Anti-DDoS/WAF are excluded in this risks-off trial. Reducing the price of an excluded family cannot make it buyable by this policy.

For preparation week `w`, **W = 52 − w** productive weeks. The strict comparison is `gain > actual offer price (or 1.25P ACTIVE direct price) + marginal weekly fee × W + futureCost`, followed by authoritative offer/prerequisite/slot/gate checks and protected-surplus validation. This is a remaining-match projected-return check, **not a six-week payback constraint**. An unavailable passive offer cannot be purchased directly; the policy's fallback price is not an actual passive purchase route.

- **WMS:** only when previous delivered packs reach reconstructed weekly pick capacity and overdue own GT backlog has usable matching stock. `gain = min(floor(weeklyPick × deltaPick / (10000 + existingPickBonus)), stockBackedBacklog) × floor(positiveGTContribution / delivered) × W`. Contribution uses GT revenue less cheapest public supplier procurement and baseline variable freight. Receiving-loss savings are omitted, despite T352's now-live 0.5% receipt-loss base and WMS1's 15% reduction. No ordinary expiry saving is implied.
- **TMS:** `gain = floor(delivered × logisticsPerPackVnd × deltaTransportBps / 10000) × W`. Current content rate is **100 VND/pack** (300 is only the absent-field fallback). 1★ therefore saves **8 VND/delivered pack**, not 8% of all logistics or all operating costs. Counting only freight is the correct scope; variable paperwork/rent/wages do not belong in this base.
- **DMS:** let `E = floor(delivered × newOutletCount / currentPartnerCount)` and `M` be the above contribution/pack. Gain is `E × M × max(0, W − ceil(expansionLeadDays/7)) − expansionCost`, only if compatible targets, at least one home sales worker, assigned sales coverage and spare pick capacity pass. Terms come from target-region rent, target outlet count, sales capacity **8 outlets/worker**, lead **7 days**. The policy takes the cheapest eligible expansion and does not value paid pricing/marketing. No aggregate CSV field identifies which capacity/storage/staffing test failed in a particular week.
- **HRMS (full only):** values one eligible warehouse worker's incremental trained throughput over remaining weeks after training lead/downtime, less downtime contribution and **800,000 VND training cost**. Training is seven days / +1000 bps; the code floors extra capacity per day before multiplying by seven. Buying 1★ also includes the future **2P** upgrade and the 2★−1★ fee difference over W. Home hiring already works without paid HRMS; a passive HRMS1 efficiency buff would violate its fixed feature contract.
- **ERP:** never newly acquired; large receivables are tied-up cash, not observable incremental financed sales. Existing paid credit/budget/floor controls remain usable.

### All-family first-star hurdles

Amounts are **M VND**. P and f are current shop first-copy price and weekly fee. `P + 50f` is an arithmetic **W2 screen**, common to all four seats, not a claim that an offer was present or that an excluded family's gain was calculated. ACTIVE direct purchase substitutes 1.25P. Effects remain the current content values; no proposed prices/effects appear in this table.

| Family (tier) | P | f | P + 50f | 1★ return / policy treatment |
|---|---:|---:|---:|---|
| DMS (1) | 3 | .04 | 5 (direct 5.75) | Expansion gain above; only candidate in tech1. |
| HRMS (1) | 3 | .04 | 5 (direct 5.75) | Full only: add **8** follow-up cost at W2 (6 upgrade + 2 marginal fees); training cost/downtime are already inside gain. |
| ERP (2) | 5 | .06 | 8 (direct 9.25) | Excluded new purchase; no profit proxy for liquidity. |
| WMS (2) | 20 | .50 | 45 | Full only: pick +5%; ignores receiving-loss −15%. |
| TMS (2) | 20 | .50 | 45 | Full only: variable GT freight −8%. |
| CRM (1) | 15 | .30 | 30 | Excluded even from tech1; **live** repeat retention 90%→92% is not valued. |
| Camera AI (2) | 20 | .30 | 35 | Excluded; **live** weekly warehouse-theft loss −20% not valued. |
| SCM (3) | 20 | .35 | 37.5 | Excluded; supplier-delay risk −10%, no positive delay-risk base in round scheduling. |
| DWH (3) | 20 | .35 | 37.5 | Excluded; four-week history not used by this policy. |
| BI (2) | 25 | .50 | 50 | Excluded; diagnosis level 1 not used. |
| AI Forecast (4) | 25 | .50 | 50 | Excluded; residual error −10%, DWH/four-history-week prerequisites, no forecast-using policy. |
| RPA (3) | 20 | .30 | 35 | Excluded; **live** variable paperwork workload −10%, not wages. |
| Cloud (2) | 25 | .50 | 50 | Excluded; eligible infrastructure −5%, no positive recurring infrastructure base; buyer makes no IT-capacity purchases. |
| iPaaS (3) | 20 | .30 | 35 | Excluded; latency −10%, two paid ACTIVE apps required, no positive latency base. |
| Anti-DDoS (1) | 10 | .15 | 17.5 | Excluded; incident impact −40%, risks off/no D2C policy. |
| WAF (1) | 10 | .15 | 17.5 | Excluded; web-incident risk −35%, risks off/no D2C policy. |
| EDR (2) | 20 | .20 | 30 | Excluded; malware risk −30%, risks off. |
| Backup/DR (2) | 20 | .20 | 30 | Excluded; data loss −30%, no valued incident exposure here. |
| NGFW (2) | 20 | .20 | 30 | Excluded; network risk −20%, risks off. |
| SOC/SIEM (3) | 20 | .20 | 30 | Excluded; cyber recovery −20%, risks off. |

**Per-seat identifiability, not fabricated gains:**

| Seat | tech1 evaluated family | What these rows establish | Exact per-week WMS/TMS/HRMS/DMS gain vs cost |
|---|---|---|---|
| industrial-C01 | DMS only | Neither treatment acquires tech; paired profit ties. | Unavailable from aggregate rows. |
| residential-C02 | DMS only | tech buys; tech1 does not. This does not identify the purchased family. | Unavailable from aggregate rows. |
| central_market-C03 | DMS only | tech buys; tech1 does not. This does not identify the purchased family. | Unavailable from aggregate rows. |
| new_urban-C04 | DMS only | Neither treatment acquires tech; pre-fix reserve changes operations. | Unavailable from aggregate rows. |

`BetaRow.gtPacksSold` is **shelf-sale history**, not the policy's `previous.clusterSku[].delivered`. The export lacks that report, stock-backed overdue backlog, effective/training workforce, chosen expansion eligibility, actual offers, receipt-loss base, repeat allocations and charged-order counts. Revenue minus profit gives aggregate costs but cannot recover those missing bases. Even delivered freight cannot be reconstructed exactly from consumer shelf sales. Therefore an exact numerical family-by-family/per-week gain audit **cannot honestly be computed from this CSV** without new cloud telemetry/state checkpoints. Excluded families have **no evaluated gain**, not a measured zero return.

Some useful quantitative hurdles can nevertheless be computed from content, applying identically to all four seats:

- TMS1 requires **>62,500 delivered packs/week just to cover its 500k fee**. At W2 its full screen needs **>112,500/week** (45M / 50 / 8); an optimistic six-productive-week return needs about **479,167/week**, before acquisition-week fees. Two baseline warehouse workers handle **17,500/week**, saving only **140,000/week** at saturation, below upkeep. This establishes a real TMS1 hurdle at baseline staffing, but it cannot explain tech1 (which excludes TMS) or price the actual full-plan path.
- At that same baseline saturated capacity, WMS1 adds at most **875 packs/week** before backlog limits. W2 needs at least **1029 VND contribution/extra pack**; an optimistic six-week return needs **4381 VND/pack**, before acquisition-week fees, backlog/stock/demand changes and rounding. Nonbinding picking yields zero modeled gain even if the live receiving-loss reduction could help.
- CRM1's live increment is **2pp**, capped by repeat eligibility, fulfilled incremental packs and capacity. At W2 a simple stable-margin gross screen requires repeat-allocated packs × incremental contribution/pack **>30M VND/week** (600k/.02). A six-week screen requires **140M/week**, ignoring startup fees and fulfillment constraints. The export has neither eligible repeat allocation nor incremental contribution; the policy never evaluates this screen.
- WMS receiving savings have an approximate unrounded ceiling of **0.075% of received book cost** (0.5% × 15%). Camera AI1 similarly saves approximately **0.04% of eligible warehouse book value/week** (0.2% × 20%), before whole-pack rounding. RPA1 saves **500 VND/charged order** before vendor stacks: **>600 orders/week** to exceed upkeep alone, **>1400/week** at the W2 purchase screen. No such eligible bases are recorded by seat.

These are diagnostic arithmetic, **not new balance numbers or proposed effects**. T352 supersedes the historical T348 claims that CRM, receipt loss, theft and paperwork have no consumers. The remaining issue is the buyer's omitted valuations/observations. Existing vendor discounts/stacks can also change fees and marginal returns; the current policy uses gross catalogue upkeep and does not value prospective synergies.

### Decision, scope and follow-up

**No content candidate adopted:** the condition in task step 3 is not established. Zero tier-1 purchases mainly measures a narrow/exclusionary policy, not a failed gain-vs-price comparison for every first star. Do not make CRM free, inflate effects the policy never reads, promote WMS/TMS to tier 1, or promise universal six-week returns. Preserve T345/T348 prices, fees, tiers, effects, feature lists, availability and historical S3/M1 content. There are **no changed content values**, no content-test change, no content version/hash change, no engine/schema change and no new export/dependency.

Callers/fixtures audited: `techPlayer` is routed by `beta-common.ts::playerPolicy`, direct T360 runner reroll arms, and `beta-experiments.test.ts`; `tech-player.test.ts` exercises gain/funding/permissions/rerolls. Existing T360 edits were already present and are retained. Summary tests remain unchanged. No fixture/golden arrays were edited. **Policy-runner Beta golden outputs may change** because operating commands change; content hashes and historical engine replay fixtures should not change from this patch. Coordinator owns any intentionally affected golden regeneration.

Requests: coordinator/policy owner should authorize a separately measured buyer revision that values observable T352 CRM/WMS/Camera/RPA benefits, or approve the intended tier-1 cohort semantics. Runner owner should capture family, offer/direct price, prerequisites/eligibility, delivered/backlog/pick/margin, gain, marginal fee, W, follow-up cost, protected surplus and rejection reason before each decision; report per-seat acceptance/skips and selected family, not inferred family ROI from aggregate P&L. Diagnose DMS's cheapest-candidate/storage/sales/headroom gates from those traces before reducing its already discounted price. Then measure candidate economics on paired/disjoint seeds targeting **55–70%**, not 100%, with censored full-cohort payback **≤6 weeks**. T364 does not claim B-2, B-3, B-7, S19 or Q06 closure.

### Verification

Only focused tests/typechecking ran; no simulation experiment, sweep, plan, NPC tuning, full harness, cloud job or golden regeneration.

```text
Before fix, with the two new parity assertions:
npx vitest run packages/test-harness/test/tech-player.test.ts
Test Files  1 failed (1)
     Tests  2 failed | 35 passed (37)

After fix (before adding the operating-priority case):
Test Files  1 passed (1)
     Tests  37 passed (37)

Final focused caller suite, single worker and the package's normal 60s timeout:
npx vitest run packages/test-harness/test/tech-player.test.ts packages/test-harness/test/beta-tech-value.test.ts packages/test-harness/test/beta-tech-value-arms.test.ts packages/test-harness/test/beta-experiments.test.ts --config packages/test-harness/vitest.config.ts --maxWorkers=1
Test Files  4 passed (4)
     Tests  94 passed (94)

npm run typecheck
exit 0 (all workspaces)
```

The first four-file root-config invocation failed **2/94**: the newly added operating-priority fixture left 6.9M more surplus than intended (fixed its cash setup, not production logic), and `beta-experiments` CLI validation exceeded the root default **5s** timeout. The final command uses the harness's existing **60s** configuration and one worker; neither production test timeouts nor assertions were weakened. No content tests were required for unchanged content; no content-suite PASS is claimed.

### Exact cloud handoff — not executed

After coordinator review/merge/push, substitute the **published full** revision for `MERGED_SHA`. All commands run from cloud repository root with the pinned Node version and installed lockfile. Keep utility-v2 for comparison with the supplied manifest. The shared CLI does not accept `--npc-model` for this experiment; any future utility-v3 comparison requires owner-approved runner/config support and a separately labeled paired baseline.

Default three-arm B-2 rerun (96 matches, seeds 1–8; valid on Kaggle/Colab/Modal):

```sh
npm run experiment -w packages/test-harness -- beta-tech-value --seeds 8 --threads 4 --output-dir results/beta-tech-value/t364
```

Kaggle submission through the existing helper:

```sh
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t364-value --cmd "npm run experiment -w packages/test-harness -- beta-tech-value --seeds 8 --threads 4 --output-dir results/beta-tech-value/t364"
```

T360 direct **`--arms`** CLI, four shards, **40 matches/shard** (two seeds × four seats × five arms), serial per process. At the task's 2–3 core-minutes/match estimate this is 80–120 minutes/shard, an estimate, not a runtime guarantee. Do not send these flags through the shared CLI; do not include unsupported `gate-off`/`focus-15` arms or a direct `--threads` flag.

```sh
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t364-arms-s1 --cmd "node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 1 --seats 4 --output-dir packages/test-harness/results/tech-arms/t364-s1"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t364-arms-s2 --cmd "node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 3 --seats 4 --output-dir packages/test-harness/results/tech-arms/t364-s2"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t364-arms-s3 --cmd "node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 5 --seats 4 --output-dir packages/test-harness/results/tech-arms/t364-s3"
python scripts/kaggle/run_kaggle.py push --ref MERGED_SHA --label t364-arms-s4 --cmd "node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 7 --seats 4 --output-dir packages/test-harness/results/tech-arms/t364-s4"
```

The same quoted `node ... --arms ...` payloads can run in an already provisioned Colab/Modal checkout. Collect each shard's **`.match.json` checkpoints**, not just CSVs, into the matching directories on one cloud VM; verify identical revision/content/source hashes. Merge/re-score without simulation:

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --summarize packages/test-harness/results/tech-arms/t364-s1 packages/test-harness/results/tech-arms/t364-s2 packages/test-harness/results/tech-arms/t364-s3 packages/test-harness/results/tech-arms/t364-s4 --output-dir packages/test-harness/results/tech-arms/t364-merged
```

The shared rerun supplies the existing B-2 table/payback report; T360's checkpoint summary supplies B-3/B-7 diagnostics and must not be mislabeled as a new per-family six-week payback report. Preserve every no-purchase/censored run, per-seat uncertainty and acquisition/upkeep accounting. For an attribution comparison use the archived e131fbe rows as **pre-fix policy**, not as a content-price control. No acceptance claim follows from eight seeds alone.

## T367 — value live consumers, optional decisions and a cloud-only candidate (2026-12-08)

### Scope and evidence

T367 extends the corrected T364 operating policy; it does not retune service2 purchasing, change the engine, or replace registered content. The supplied `tc-tv8` eight-seed CSV is historical **utility-v2 / pre-fix policy** data (96 matches); the task's **16-seed × four-seat × five-arm Modal** result is a separate 320-match measurement. Neither is a utility-v3 corrected-policy baseline. These aggregates establish poor historical outcomes/operating scale, not family causal gains. No local balance simulation, sweep, tuning or cloud launch was performed for T367.

The exact five-family candidate's old→new prices/fees, illustrative suitable activity bases, rationale, unchanged rules and blocked reroll seam are in the **T367 candidate record** in `decisions.md`. Values are **game assumptions, to measure**. The intended targets remain 55–70% paired profit wins, suitable 1★ own-gain payback ≤6 weeks, and a focused first 3★ around W20–35. None is measured by a fixture or accepted by this patch.

### Policy and observation boundary

- **CRM:** own prior-week cluster/SKU rows with shelf sales and deliveries proxy repeat business. Estimate unretained packs from the current retention rate, apply only the positive next-star retention delta, cap at 95%, and cap additional deliveries by prior-week picking headroom after delivered packs and stock-backed backlog. Multiply by positive own contribution/pack and productive remaining weeks. CRM1 is allowed in tech1 because CRM is family tier 1. CRM3 from the current 90% base adds no retention over CRM2; the policy does not buy it for fictitious gain.
- **WMS:** preserve incremental picking contribution when picking actually binds; add process-loss savings on recent surviving own warehouse receipt lots even when picking does not bind. Receiving base is integer pack loss × receipt unit cost; compose current/next reductions and caps.
- **Camera AI:** value theft reduction on usable own warehouse book stock (including cost remainder), at the configured weekly theft base. This is not retail value and does not inspect future theft/FEFO choices.
- **RPA:** estimate activity from recent surviving receipt-lot count plus positive delivered cluster/SKU scopes. Apply marginal workload reduction to configured admin minutes, convert to variable admin VND, and apply existing admin-cost reductions/caps. Never count fixed staff wages as refundable savings.
- **Comparison:** reductions compose multiplicatively, including opening eligible vendor effects; each upgrade compares the current draft star with the next star, rather than counting the whole next-star gain again. Remaining fees are marginal to already equipped upkeep. All purchases/focus/rerolls still use authoritative transitions and combined command validation. Opening app entitlements remain frozen until next week. Existing T364 service2 operating quantities/cash priority are preserved.
- **Limits:** the report does not expose actual allocated repeat orders, all receiving events or exact charged admin orders. Remnant lots can miss consumed receipts; delivered scopes can combine/split orders. These proxies are not guaranteed lower bounds. Warehouse theft is rounded by packs in the engine, while this run-rate estimate uses book value. Retention demand, stock, future staffing and events can change. Missing/stale/foreign reports supply no purchase gain. Estimated remaining-match surplus is not realized ROI or an enforced six-week payback gate.

### Optional decision rows

The **owned direct source runner** now accepts:

- `--decisions`: append `techDecisionCount` and JSON `techDecisions` to weekly CSV rows and preserve them in `.match.json` checkpoints. Player technology rows contain family decisions; controls/NPCs contain `0`/`[]`.
- `--npc-model utility-v2|utility-v3`: pass the selected model into the authoritative match config. Absent means the existing utility-v2 preset, not an implicit baseline migration.
- `--catalogue current|t367`: absent/current preserves the registered experiment catalogue. `t367` explicitly injects the validated, nonregistered `betaTechT367` candidate.

Each family entry has `familyId`, `targetStars`, `refreshIndex`, `weeksLeft`, `estimatedGainVnd`, `priceVnd`, `remainingFeesVnd`, `futureCostVnd`, `totalCostVnd`, `surplusVnd`, `decision`, `reason`, and optional authoritative `detail`. Price is the actual available offer if present; otherwise it is a catalogue/direct-price quote, **not** a permission to buy an absent passive offer. Fees are next-star minus current-star weekly upkeep × productive remaining weeks. `surplusVnd` is protected discretionary cash **before** that decision; `futureCostVnd` retains the existing HRMS follow-up path where relevant. BUY/BOUGHT means an accepted purchase command, not forecast success. Reasons distinguish `NO_REPORT`, `NO_LIVE_GAIN`, `TIER1_ONLY`, `ALREADY_OWNED`, `MAX_STARS`, `UNVALUED_UPGRADE`, `HORIZON`, `NOT_PROFITABLE`, `NO_OFFER`, `PATH_UNFUNDED`, and `BLOCKED`.

Decision capture does not affect commands or mutate inputs. Flag off adds no properties/columns; the focused test pins identical CSV bytes **for identical legacy-shaped rows**, not unchanged economic outcomes after policy fixes. Decision money and JSON are runtime-validated; checkpoint count must match the array length. Source/content hashes plus explicit model/telemetry participate in checkpoint identity, preventing incompatible shard merges. Do not merge current/candidate or v2/v3 cohorts.

The direct checkpoint summary now reuses the existing B-2 summary for each seat's complete `none`/`tech`/`tech1` seed cohorts, retaining no-purchase and right-censored observations. This is **paired portfolio payback**: cumulative paired P&L improvement minus cumulative acquisition (fees already in P&L), not measured per-family own-gain attribution. Incomplete arms remain in the T360 timing/spend diagnostics without invented pair members. Collect per-seat and pooled descriptive results, first-3★ censored timing, spend, rerolls and decision reasons; eight seeds cannot close Q06 or the full gate.

### Focused verification only

Final focused harness command (one worker, no match simulation):

```text
npx vitest run packages/test-harness/test/tech-player.test.ts packages/test-harness/test/beta-tech-value.test.ts packages/test-harness/test/beta-tech-value-arms.test.ts packages/test-harness/test/beta-experiments.test.ts --config packages/test-harness/vitest.config.ts --maxWorkers=1
Test Files  4 passed (4)
     Tests  103 passed (103)

npm test -w @tc/content
Test Files  16 passed (16)
     Tests  250 passed (250)

npm run typecheck
exit 0 (all workspaces)

git diff --check
exit 0
```

Fixtures cover each new live benefit and its zero-base counterpart, CRM cap/tier-1 eligibility, observed-report ownership, telemetry command parity/input purity, blocked purchase detail, CSV off/on serialization, checkpoint validation, CLI model/catalogue validation, B-2 complete/incomplete cohorts, candidate validation/isolation, exact economics and illustrative six-week arithmetic. The existing focused checkpoint test invokes only `--summarize` on synthetic finished states; it does not simulate matches. No experiment simulation CLI, full harness/golden suite, golden update, install, commit or push was run. Existing legacy arrays remain untouched. Coordinator must regenerate intentionally affected **Beta policy/content goldens on cloud**, not historical M1/S3 pins.

### Exact cloud handoff — not executed

Run only after coordinator review and publication, in an installed cloud checkout at the **same published full revision** with the project's pinned Node version. The direct runner is **serial**; it has no `--threads`. The shared npm experiment CLI currently rejects the new tech flags and remains outside T367 ownership. Therefore the following are working direct-entry spellings of the requested `beta-tech-value --seeds 8 --npc-model utility-v3 --decisions`, not an assertion that shared CLI dispatch already works.

Corrected-policy **current-content** utility-v3 diagnostic (eight seeds × four seats × three default arms = 96 matches):

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --seeds 8 --npc-model utility-v3 --decisions --output-dir packages/test-harness/results/beta-tech-value/t367-current
```

Explicit candidate, otherwise paired identical seed/seat/model/policy options (96 matches):

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --seeds 8 --npc-model utility-v3 --decisions --catalogue t367 --output-dir packages/test-harness/results/beta-tech-value/t367-candidate
```

T360 five runnable arms, candidate (160 matches; no `gate-off`/`focus-15`):

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 8 --npc-model utility-v3 --decisions --catalogue t367 --output-dir packages/test-harness/results/tech-arms/t367
```

For bounded cloud jobs, run these **instead of** the monolithic five-arm command, in separate provisioned processes/jobs on the same published source. Four disjoint shards, two seeds × four seats × five arms = **40 matches each**, serial per process; budget 80–120 core-minutes/shard from the task's historical 2–3-minute estimate, not a runtime guarantee:

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 1 --seats 4 --npc-model utility-v3 --decisions --catalogue t367 --output-dir packages/test-harness/results/tech-arms/t367-s1
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 3 --seats 4 --npc-model utility-v3 --decisions --catalogue t367 --output-dir packages/test-harness/results/tech-arms/t367-s2
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 5 --seats 4 --npc-model utility-v3 --decisions --catalogue t367 --output-dir packages/test-harness/results/tech-arms/t367-s3
node packages/test-harness/src/experiments/beta-tech-value.ts --arms none,tech,tech1,reroll-one,reroll-max --seeds 2 --seed-from 7 --seats 4 --npc-model utility-v3 --decisions --catalogue t367 --output-dir packages/test-harness/results/tech-arms/t367-s4
```

Collect every `.match.json` (finished state, weekly raw scoring inputs, canonical ranking, CSV rows, effective content/source provenance), not only CSVs. Copy the four shard directories into matching paths on one cloud VM. Verify identical content/source/options/revision; do not mix candidates. Then merge/re-score without simulation:

```sh
node packages/test-harness/src/experiments/beta-tech-value.ts --summarize packages/test-harness/results/tech-arms/t367-s1 packages/test-harness/results/tech-arms/t367-s2 packages/test-harness/results/tech-arms/t367-s3 packages/test-harness/results/tech-arms/t367-s4 --output-dir packages/test-harness/results/tech-arms/t367-merged
```

The current-content run is the corrected-policy price control, not archived pre-T364 utility-v2 rows. For a v2 attribution comparison, repeat a separately labeled cohort with `--npc-model utility-v2`; never pool it with utility-v3. Keep all no-purchase/no-3★ observations, uncertainty and fees/acquisition accounting. Investigate too-early 3★ as well as never/late cases. Before adoption, use held-out seeds and owner-approved exact activity telemetry/ablations for the per-family six-week target.

**Blocked/outside ownership:** smaller rerolls (current literal 5M), changed release gates/focus odds, shared CLI dispatch, exact family-event attribution, held-out/full Q06 coverage and cloud golden refresh. The candidate deliberately does not fake refunds or alter authoritative charges. B-2/B-3/B-7/S19/Q03/Q06 are not accepted by this implementation or these unit tests.
