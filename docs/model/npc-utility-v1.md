# NPC model `utility-v1` — design note (coordinator, 2026-11-27)

## Problem
Rules NPCs (`rules-v1`, `sim-core/src/npc`) almost never win on T57 content (player ~63 % share, NPC wins ≤ 2 %). They:
- set price by a fixed profile rule, never by profit;
- cap GT deliveries at 35–100 packs/day, and only for one cluster, picked at random each week;
- do not learn from their own results;
- hard-code region and category names.

## Constraints (GDD §1.2, §4.5, AGENTS.md)
- **Fair information.** An NPC sees what a player sees: its own company, stock, orders, sales and reports; `publicSignals`; public content. It never sees cohorts, `market` params, other companies' commands or the full state.
- **Deterministic and pure.** RNG only from `sim-core/rng` with the seed the caller gives; no clock.
- **Cheap.** The server decides 3 NPCs per week inside the request. Budget is about 5 ms per NPC per week; a full match is about 300 ms today.
- **Simultaneous moves.** Four companies, a stochastic market, a 12-week horizon, and actions that are numbers (price index, cover days, delivery limit, hires).

## Algorithms considered

| Approach | Fit here | Verdict |
|---|---|---|
| Minimax + alpha-beta | Built for two players, zero-sum, sequential moves and perfect information. Here moves are simultaneous, there are 4 players, the game is not zero-sum, information is hidden and the market is random. A search tree would need the opponents' hidden state, which is cheating. | No |
| MCTS / Information-Set MCTS (Cowling et al. 2012) | Handles hidden information through determinization. Each rollout is a `resolveWeek` (~25 ms), so hundreds of rollouts per decision blow the budget, and the model needs a demand oracle the NPC must not have. | Not at runtime |
| Reinforcement learning (Q-learning pricing, Calvano et al., AER 2020) | Learns pricing well, but needs huge offline training and gives an opaque policy. It is a known route to tacit collusion: interesting for research, risky for game balance. | Later research track |
| **Utility AI + online demand estimate** (Dave Mark, *Behavioral Mathematics for Game AI*) | Each week the NPC scores a small grid of candidate actions with a profit forecast built only from its own history, then picks the best. Each profile has its own weights. Explainable, cheap, fair. | **Runtime** |
| **Hill climbing / simulated annealing** (Kirkpatrick et al. 1983) | Black-box optimisation over a few profile parameters. The objective is measured with the deterministic harness on paired seeds. Runs offline; the tuned numbers are frozen. | **Offline tuning** |

## Chosen design
**Runtime (sim-core, `utility-v1`).** Each week, per NPC:
1. **Belief.** Fit own demand from own history: packs sold and price index for the weeks played, plus stock-out days. A log-linear fit gives `q(p) = q0 · (p/100)^ε`. When there are fewer than 3 distinct prices, ε falls back to a profile prior (e.g. −2). Weeks with heavy stock-out are not used for the fit, because sales were capped by stock rather than demand.
2. **Candidates.** Price index {95, 97.5, 100, 102.5, 105, 107.5, 110} × cover days {7, 10, 14, 21}: 28 candidates.
3. **Utility.** For each candidate: expected weekly contribution `q(p) · (unit margin at p) − logistics − carrying/spoilage risk`, minus a cash-safety penalty when a purchase would push cash below `safetyWeeks × fixed weekly cost`. Add a profile term: `shareWeight · q` (coverage builder), `marginWeight · unit margin` (digital optimizer), and the cost leader's preference for low price. Pick the argmax, with softmax noise at temperature `τ` from the seeded RNG so play is not predictable.
4. **Operations.**
   - Purchase to the chosen cover, with the existing cash, warehouse and MOQ checks.
   - Set the GT delivery limit for **every** partnered cluster, sized to the open orders and the warehouse staff capacity rather than a fixed 35–100.
   - Hire sales or warehouse staff only when the forecast contribution of the added capacity covers the wage within `paybackWeeks`.
   - Setup: score region × category from public content only (outlet count, public opportunity signals, rent). No hard-coded names.

**Offline (test-harness).** One parameter vector θ per profile: priors, weights, τ, `safetyWeeks`, `paybackWeeks`. Simulated annealing over θ, using a seeded RNG and paired seeds.
- Objective: hit the strength targets below while keeping the profiles different from each other.
- The tuned θ is committed as a table in `sim-core/src/npc`. Tuning never runs inside a match.

## Strength targets (PO chose "harder", 2026-11-27)
Measured on 4-company matches with events off and logit-v2. An even split would be 25 % each.
- The G2 "sensible plan" player (price 100, cover 14) wins **20–40 %**: NPCs play about as well as a decent player.
- The best plan in the G2 grid wins **≤ 60 %**: a strong player has an edge, never a sure win.
- Each NPC profile wins **15–40 %**: every profile is a real threat, and none dominates (GDD B-1 upper bound kept).
- An NPC never goes bankrupt on more than 2 % of seeds.
- Gross margin stays honest: the best plan's median net margin is still ≤ 25 % (G2.4), so NPCs must win by playing well, not by the economy getting easier.

## Compatibility
`MatchConfig.npcModel` is optional. When it is missing, matches use `rules-v1` forever, so old saves and golden hashes keep resolving the same way. Own history is kept in an engine-only `MatchState.companyHistory`, one row per company per week. Every company gets a row, but an NPC reads only its own. The owner response is a whitelist (`OwnerMatchStateSchema`), so the history never reaches the client. New matches switch to `utility-v1` only after the strength gate passes, the same way logit-v2 was switched.

## Initial parameters (T79; T80 tunes these)

`NPC_PARAMS` in `packages/sim-core/src/npc/utility-v1.ts` is the single runtime table. Utility and temperature are in VND-equivalent units; quantity forecasts are packs/week. These are starting values, not a claim that the strength gate passes.

| Parameter | Cost leader | Coverage builder | Digital optimizer |
|---|---:|---:|---:|
| `priorElasticity` ε | −2.5 | −2 | −1.5 |
| `shareWeight` (VND/pack) | 100 | 500 | 0 |
| `marginWeight` (packs-equivalent) | 0 | 0 | 300 |
| `lowPriceWeight` (VND at price 95 vs 110) | 500,000 | 0 | 0 |
| `cashPenaltyWeight` (per VND below reserve) | 2 | 2 | 3 |
| `carryingWeight` (stock cost × min(1, cover/expiry)) | 0.05 | 0.05 | 0.1 |
| `tau` τ (VND) | 400,000 | 500,000 | 250,000 |
| `safetyWeeks` | 2 | 2 | 3 |
| `paybackWeeks` | 4 | 4 | 3 |

- Fit only positive-sales rows with fewer than three stockout days. Three distinct usable prices enable ordinary least squares in log space; otherwise retain the profile prior and estimate the intercept from usable rows. Clamp fitted ε to [−8, −0.1] to avoid explosive or upward-sloping estimates from noisy short histories. With no usable rows, use own recent sales plus open orders, opening stock in week one, and a 10-pack/partner/SKU weekly floor.
- Score all 28 price × cover combinations, including feasible purchases, logistics, expiry-weighted carrying risk, staff throughput and the cash reserve penalty. Select one by numerically stable seeded softmax, rather than adding a separate argmax draw.
- Purchase reservations include due wages/payables, all outstanding POs (including later arrivals), current rent and occupied/incoming warehouse capacity. Candidate forecasts are estimates; actual PO values and capacity reservations use integer/BigInt arithmetic.
- Set a delivery limit for every partnered cluster × category SKU, bounded by its own open requests and warehouse staff capacity. The engine still enforces the shared daily staff ceiling across limits. With no current order the validator requires zero; the next weekly decision raises the limit when orders appear.
- Hiring requires the incremental weekly throughput contribution to cover the recurring weekly wage, plus cash funding for the entire `paybackWeeks` window after the safety reserve. Evaluate one hire per operational role; do not hire merely to reach a profile headcount.
- Setup uses compatible outlet counts, publicly listed supplier margins, rent and public observed competition. Exact score ties use seeded RNG; no region/category identifiers or hidden demand fields enter the utility model.

## T80 results and reproduction

**Status: implementation ready for tuning; strength gate remains skipped. No tuned θ has been frozen.** The requested `npm run tune-npc -w packages/test-harness -- --iterations 200` was submitted but the execution tool required approval, so no annealing result is claimed. The existing nine operational parameters are unchanged. Added setup parameters initially reproduce T79: `setupOutletWeight=100`, `setupMarginWeight=0/0/300`, `setupCreditWeight=0`, `setupRentWeight=1`, `setupNoise=0` (profile order as above). Do not switch the default NPC model on this evidence.

### Measurement

`npm run experiment -w packages/test-harness -- npc-strength` uses all eight open seats, paired seeds 1–50, four companies, logit-v2, and explicit empty seasons/events. The twelve G2 plans per seat reuse the G2 price/cover grid and player policy. "Best" means greatest median twelve-week ledger profit, as in G2; fixed grid order breaks exact ties. Wins compare all four companies' ledger profit and split tied wins equally. Overall rates equally weight seat × seed matches. NPC profile wins, bankruptcy and diagnostics use sensible-plan matches, not a mixture of player plans. Bankruptcy means any completed week with negative cash or outstanding wage debt, once per NPC per match.

The diagnostic cover is **realised warehouse plus incoming packs / last week's packs sold × 7**, with a one-pack denominator floor for no-sales weeks. It is not the NPC's unexposed chosen candidate label. Median price is in percentage-index points; cover is in days. Setup shares are per profile across sensible-plan matches. The CLI's ordinary CSV/manifest format is unchanged; the summary replays the sensible and selected-best matches to obtain NPC ledger/state diagnostics which ordinary experiment rows intentionally omit.

### Before (50-seed untuned baseline, 2026-11-28)

Command: `npm run experiment -w packages/test-harness -- npc-strength`, paired seeds 1–50, 400 sensible matches. Completed with process exit 0; **3 checks PASS, 6 FAIL**, not an accepted strength gate. Generated CSV/manifest are in `packages/test-harness/results/npc-strength/`. This measured the content snapshot loaded at process start, not subsequent concurrent T78 edits.

- Sensible player wins **95.75%** (FAIL, target 20–40%); selected best plans win **96.25%** (FAIL, ≤60%).
- NPC wins: cost leader **1.75%**, coverage builder **2.50%**, digital optimizer **0%** (all FAIL, target 15–40%).
- All profiles choose **residential-C07 in 100%** of these matches; bankruptcy is **0%** for each (PASS).
- Maximum plan median net margin **27.45%** (FAIL, ≤25%). Energy **0.50849596**.
- Median price / realised cover: cost leader **105.00 / 9.71**, coverage builder **105.00 / 9.37**, digital optimizer **110.00 / 8.51**. Cost leader and coverage builder also incur the indistinctness penalty.

| Player seat | Sensible win rate | Best win rate | Best price/cover | Median twelve-week profit VND |
|---|---:|---:|---:|---:|
| industrial-C01 | 100% | 100% | 105/21 | 74,798,850 |
| industrial-C07 | 100% | 100% | 110/21 | 228,382,500 |
| industrial-C06 | 94% | 100% | 110/21 | 29,943,700 |
| industrial-C16 | 100% | 100% | 100/21 | 44,304,500 |
| residential-C01 | 100% | 100% | 105/21 | 81,904,400 |
| residential-C07 | 72% | 70% | 100/21 | 8,875,500 |
| residential-C06 | 100% | 100% | 110/21 | 76,435,500 |
| residential-C16 | 100% | 100% | 105/21 | 98,788,350 |

The earlier one-seed smoke check also completed: sensible 87.50%, best 100%, energy 0.43185436. It is not used to claim any strength target passed.

### Annealing and after

The offline CLI changes one bounded profile coordinate per neighbour and uses geometric temperature 0.1 → 0.001 over the requested fixed budget (default 200). Every energy evaluation measures seeds 1–N (default 10) and all twelve plans in every seat. The objective sums squared distances outside target bands (including the ≤25% margin guard), plus 0.01 for each pair of profiles whose median price and realised cover are both within one point/day. Since T127, iteration i draws from `createRng(seedFor(80, 'npc-annealing', i))`: **this intentionally changes the proposal/acceptance sequence from the old single RNG stream**, but makes interruption/resumption deterministic without serialising RNG internals. Workers evaluate independent seat × plan jobs with private parameter tables; fixed seat/grid/seed ordering makes results independent of scheduling. Exact repeated θ vectors reuse their measured energy.

| Coordinate | Bounds | Neighbour step |
|---|---:|---:|
| priorElasticity | −8…−0.1 | 0.5 |
| shareWeight | 0…3,000 | 300 |
| marginWeight | 0…2,000 | 200 |
| lowPriceWeight | 0…5,000,000 | 500,000 |
| cashPenaltyWeight | 0…8 | 1 |
| carryingWeight | 0…0.5 | 0.05 |
| tau | 10,000…2,000,000 | 200,000 |
| safetyWeeks | 0…6 | 1 |
| paybackWeeks | 1…8 | 1 |
| setupOutletWeight | 0…2,000 | 200 |
| setupMarginWeight | 0…2,000 | 200 |
| setupCreditWeight | 0…0.1 | 0.01 |
| setupRentWeight | 0…3 | 0.3 |
| setupNoise | 0…10,000,000 | 1,000,000 |

Setup score = compatible outlets × (nonnegative public supplier margin + shareWeight) × setupOutletWeight / (1 + public observed share) + setupMarginWeight × supplier margin + setupCreditWeight × compatible outlet credit − setupRentWeight × rent + uniform seeded noise in [−setupNoise/2, setupNoise/2). No hidden content or named-seat preferences are used. Boundary proposals reflect inward, then clamp to bounds; weeks stay integer.

**After:** pending permission to execute the annealer. Its final evaluation reloads An Phú source content and prints its SHA256 before checking seeds 1–50, so concurrent T78 changes are not silently measured against a stale import. After that run, freeze the printed best θ into `NPC_PARAMS`, rerun the standalone 50-seed experiment, and enable the seeds 1–20 gate only if all targets pass. An untuned baseline does not prove θ cannot reach the targets; no out-of-scope engine change is justified yet.

### Verification

- `npm test -w packages/test-harness`: `Tests  12 failed | 222 passed | 22 skipped (256)`. The new NPC tests passed, including bounded deterministic annealing, native-worker/serial/CSV-summary parity, setup fairness and weight response, tied wins, payroll bankruptcy and CLI validation. Strength remains intentionally skipped. Failures were ten pinned-hash assertions and two plan timing checks; no out-of-scope fixtures were rewritten.
- `npm test -w packages/sim-core`: latest run `Tests  3 failed | 501 passed (504)`. T79 fairness passed; failures were the two tuned-content/default-equivalence tests and the 1.5-second match timing assertion (1.636 seconds). Other work added tests during this shared-worktree session.
- Both package typechecks passed on final recheck. An intervening harness typecheck caught a transient concurrent out-of-scope `sim-core/src/validate.ts:61` error (`supply` possibly undefined); it was absent on repeat without a T80 edit there. Full annealing execution remains blocked by tool permission, not by a claimed successful run.

## Frozen θ, round 1 (coordinator, 2026-11-28; superseded by T261)
Run: `npm run tune-npc -w packages/test-harness -- --iterations 200`, stopped at iteration 90 because the best energy stayed at 0.032 from iteration 40 (seeds 1–10, T57 content). That θ is now in `NPC_PARAMS`; the news parameters are the T62 defaults.

Check on 50 seeds with T78 content (`npm run experiment -w packages/test-harness -- npc-strength`, about 93 min, energy 0.158):

| Measure | Untuned (T80) | Frozen θ | Target |
|---|---|---|---|
| Sensible player 100/14 wins | 95.75 % | **72.25 %** | 20–40 % |
| Best G2-grid plan wins | 96.25 % | **77.25 %** | ≤ 60 % |
| Cost leader / coverage builder / digital optimizer wins | 1.75 / 2.50 / 0 % | **10.25 / 4.25 / 13.25 %** | 15–40 % each |
| NPC bankruptcy | 0 % | 0 % | ≤ 2 % |

Per seat, the sensible player wins 46 % (residential C07, where most NPCs sit) to 96 % (industrial C07). NPCs pick C07 seats: the cost leader picks residential C07 64 % of the time, the coverage builder always picks residential C07, and the digital optimizer picks industrial C07 44 % of the time.

**Gate not met.** The NPCs are much stronger than `rules-v1`, but not yet "harder" as the PO asked. The energy rises from 0.032 on 10 seeds to 0.158 on 50 seeds, which suggests the tuning overfits the 10 seeds it ran on.

Next steps, in order:
1. Tune on 20–30 seeds with more iterations, run overnight.
2. Give the coverage builder setup noise, so the three NPCs do not crowd one seat.
3. Let NPCs use the public `regionFit` labels from T38b in `pickSetup`.
4. Revisit the 25 % margin cap, which the stronger NPCs push to 25.7 %.

The strength gate test stays `it.skip`.

### After T87 seat spreading (2026-11-30)

Command: `npm run experiment -w packages/test-harness -- npc-strength --seeds 30`, paired seeds 1–30, 240 sensible-plan seat matches. Completed with exit 0. Events-off content SHA256: `a74845115547498c0515a237f44554b6f5040c2920d1e2b3f04c0539b984b5b6`. Energy: **0.03973958**.

| Measure | Frozen θ, before T87 (50 seeds) | After T87 (30 seeds) | Target |
|---|---:|---:|---|
| Sensible player wins | 72.25% | **56.67%** | 20–40% |
| Best G2-grid plan wins | 77.25% | **61.25%** | ≤60% |
| Cost leader wins | 10.25% | **9.17%** | 15–40% |
| Coverage builder wins | 4.25% | **28.33%** | 15–40% |
| Digital optimizer wins | 13.25% | **5.83%** | 15–40% |
| NPC bankruptcy (each profile) | 0% | **0%** | ≤2% |
| Maximum median net margin | 25.7% | **21.60%** | ≤25% |

Sensible / best player win rate and cost leader and digital optimizer win rates still miss their targets; coverage builder, bankruptcy, and margin pass. T87 changed utility-v1 setup so an NPC first joins a company that is alone in its seat, and does not put a third company in any seat while a seat with fewer than two companies is open. The measured setup shares show the cost leader spread evenly across all eight seats (12.5% each); the coverage builder and digital optimizer chose residential-C07 in 87.5% of their sensible-plan matches and industrial-C07 in 12.5%. The experiment output does not report, per match, whether the player's seat has an NPC rival: its CSV rows omit company region/category, and the summary only aggregates each NPC profile's setup-seat shares, so that count is unavailable without changing the experiment.

| Player seat | Sensible win rate | Best win rate | Best price/cover | Median twelve-week profit VND |
|---|---:|---:|---:|---:|
| industrial-C01 | 10.00% | 20.00% | 95/14 | 21,371,650 |
| industrial-C07 | 93.33% | 100.00% | 100/21 | 144,721,350 |
| industrial-C06 | 30.00% | 33.33% | 110/14 | 28,091,200 |
| industrial-C16 | 23.33% | 23.33% | 100/21 | 11,855,350 |
| residential-C01 | 60.00% | 60.00% | 100/14 | 47,052,950 |
| residential-C07 | 70.00% | 80.00% | 95/21 | 67,444,700 |
| residential-C06 | 90.00% | 93.33% | 110/14 | 74,698,950 |
| residential-C16 | 76.67% | 80.00% | 100/21 | 51,618,100 |

### T111 round 2 (2026-11-30–2026-12-01; blocked, not re-frozen)

`tune-npc` now accepts `--seeds N`, validated as a positive safe integer, with the existing default of 10. The option controls training evaluations and their reported seed range; the tuner's final verification remains fixed at 50 seeds. The annealing algorithm, objective, worker protocol, `rules-v1`, and harness defaults are unchanged.

Started `npm run tune-npc -w packages/test-harness -- --iterations 300 --seeds 25`. Training events-off content SHA256: `ecb1516c1313099d7b838a4b80824f4ff7911c060dd7f9d44af413336fc574f6`. This differs from the T102/T87 measurement above because this worktree includes concurrent T82 opening-order/content changes; before/after comparisons must identify the content snapshot as well as the seed count. The initial 25-seed evaluation completed with `iteration=0/300 seeds=1..25 bestEnergy=0.04505000`. This is the starting θ, not a completed annealing result. No final tuning energy or round-2 50-seed result is available yet. `NPC_PARAMS` still contains the previous frozen θ, and the strength gate stays skipped. Do not treat this section as acceptance evidence until the run and verification below finish.

| Measure | T87 reference (30 seeds; earlier content) | Round-2 baseline (25 seeds; hash above) | Target |
|---|---:|---:|---|
| Sensible player wins | 56.67% | 58.00% | 20–40% |
| Best G2-grid plan wins | 61.25% | 62.50% | ≤60% |
| Cost leader wins | 9.17% | 10.50% | 15–40% |
| Coverage builder wins | 28.33% | 26.50% | 15–40% |
| Digital optimizer wins | 5.83% | 5.00% | 15–40% |
| NPC bankruptcy (each profile) | 0% | 0% | ≤2% |
| Maximum median net margin | 21.60% | 21.65% | ≤25% |

The baseline median prices / realised covers are 105 / 3.72, 105 / 6.07, and 110 / 6.99 days for cost leader, coverage builder, and digital optimizer respectively. Setup shares remain 12.5% in every seat for the cost leader, and 87.5% residential-C07 / 12.5% industrial-C07 for the other two profiles. The setup code puts the cost leader into the player's lonely seat first, regardless of its opportunity score, so it faces direct competition across all eight seats. The digital optimizer typically joins the coverage builder in C07 but charges a higher median price (110 versus 105); its 5% win rate is consistent with that disadvantage, although this aggregate baseline does not isolate causality. Existing price, reserve, carrying and setup weights already control these decisions. These diagnostics do not establish that one new parameter would fix the weak profiles, so none is justified on the baseline alone.

Execution limit: the active background invocation has a 7,200-second tool ceiling. A separate detached launch was not permitted (its output redirection required approval), so no second run was started. The complete 300-iteration run may require a coordinator-managed, durable offline process; a tool timeout must not be recorded as completed tuning.

Validation in the previous attempt: harness typecheck passed; direct CLI checks rejected `--seeds 0`, `--seeds 1.5`, `--seeds 9007199254740992`, and `--seeds -1` with exit 1. Initial verification overlapped the eight-seat tuner and other suites: `npx vitest run test/npc` inside sim-core reported `Tests  1 failed | 316 passed (317)` (30-second NPC validation timeout); `npm test -w server` reported `Tests  5 failed | 188 passed | 4 skipped (197)` (timeouts plus cleanup errors). These are failed runs, not passing verification; rerun without competing heavy jobs before acceptance. The full `npm test -w packages/test-harness` run was killed at its 600-second background limit without a final summary; partial output included ten conformance/golden assertions as well as timing failures. No goldens were edited. An extra NPC-filter run launched from the repository root was also killed at 600 seconds; it is not a substitute for the package-local run reported above.

#### Resume verification (2026-11-30)

Restarted the exact 300-iteration / 25-seed command against the same training content hash above; this is a fresh run, not a continuation of the old annealing state. Its baseline reproduced `iteration=0/300 seeds=1..25 bestEnergy=0.04505000` and the round-2 baseline table above. The T82 owner subsequently confirmed that this snapshot includes an **unaccepted** residential-C06 local-supply price trial (`priceBps=9000`); their 50-seed G2 CLI subsequently finished 5/6 (maximum margin 24.99%, residential-C06 optimum 110). On 2026-12-01 the owner announced the next unaccepted trial: only `res_market_square` / `res_central_avenue` C06 local-supply `priceBps` changes to 9300, followed by another G2 run. Training holds the loaded snapshot constant, but final source reload / standalone verification may therefore measure different content. Record both hashes and re-evaluate on accepted T82 content before claiming a like-for-like improvement. Rechecked the four invalid seed arguments above: all exited 1 as expected (the negative argument is rejected by `parseArgs`). Current `npm run typecheck -w packages/test-harness` exits 1 on unrelated auth WIP in `server/src/app.ts`: missing `AuthConfirmSchema` export (line 12), incompatible `"LIMIT"` comparison (line 297), and `string | false` arguments (lines 341 and 346). Workspace package links point into this worktree. No auth files or contracts were changed by T111.

Required `npm test -w server` completed with exit 1: `Test Files  10 failed | 15 passed (25)`; `Tests  23 failed | 169 passed | 4 skipped (196)`; `Duration  161.26s`. Failures include auth request responses of 500 instead of 204, browser-bound consumption expectations, changed confirmation-link expectations and production URL/origin fixtures, plus timing/cleanup failures while tuning was active. This is not a passing server verification and does not establish that the timeouts are functional regressions.

Required `npx vitest run test/npc` inside `packages/sim-core` also completed with exit 1: `Test Files  1 failed | 3 passed (4)`; `Tests  1 failed | 316 passed (317)`; `Duration  49.67s`. The failure is the existing 30-second An Phú command-validation test (50 seeds × 3 weeks), run while tuning was active. Utility-v1's measured median decision time was 0.756 ms; the passing tests do not make the overall run a pass. Recheck the timeout without competing heavy work before acceptance. The new run produced no final tuning energy or standalone 50-seed result, so θ remains unchanged.

#### Final execution status (2026-12-01)

The exact `--iterations 300 --seeds 25` invocation was **killed at the maximum 7,200-second background tool limit**. Its last printed checkpoint was `iteration=0/300 seeds=1..25 bestEnergy=0.04505000`; this is the baseline energy, **not a final tuning result**. No iteration-10 checkpoint or `Best theta` / `Best energy` completion line was printed, so the number of later completed proposals cannot be inferred. The same maximum-limited run was not restarted. No new parameter was added, no θ was frozen, and no standalone 50-seed experiment was run; these acceptance steps remain incomplete. Completing the 300-iteration budget requires a durable execution arrangement beyond this tool ceiling, on an identified content snapshot, followed by the requested standalone experiment on accepted T82 content. `rules-v1`, harness defaults and all golden hashes are untouched by T111; the strength gate remains skipped.

After this tuner's workers stopped, required verification was rerun sequentially:

- `npx vitest run test/npc` inside `packages/sim-core`: `Test Files  4 passed (4)`; `Tests  317 passed (317)`; `Duration  13.80s`. Median utility-v1 decision time: 0.716 ms.
- `npm test -w server`: `Test Files  25 passed (25)`; `Tests  193 passed | 4 skipped (197)`; `Duration  30.43s`.
- `npm run typecheck -w packages/test-harness`: exit 0. The earlier auth-WIP errors were resolved by concurrent owner work, not by T111.
- `npm test -w packages/test-harness`: exit 0; `Test Files  15 passed (15)`; `Tests  304 passed | 20 skipped (324)`; `Duration  456.38s`. This used the concurrently updated T117 default suite, which excludes `*.slow.test.ts`; the separate slow suite was not run by T111.

These passing reruns supersede the failed acceptance attempts above, but do not substitute for completed annealing or 50-seed strength verification.

### T127 — parallel evaluations and durable resume (2026-12-01)

Start a new fixed-budget run from the repository/worktree root:

```sh
npm run tune-npc -w packages/test-harness -- --iterations 300 --seeds 25
```

The evaluator queues all 96 seat × plan jobs over `max(1, availableParallelism() - 1)` workers (15 on the 16-thread machine). `TC_THREADS` overrides that count with a positive safe integer, just as for experiments. Each job measures all seeds in their original order; reduction restores the original seat and grid order, including tie-breaking. Content is sent/validated once per worker/content snapshot, θ and the seed range once per evaluation, and jobs carry only seat/price/cover. `eventsOff` is applied once per snapshot in each worker. `runMatch` retains its own boundary validation. NPC state/cover diagnostics are collected only for 100/14: other plans' diagnostics never contributed to the objective. No seed, plan, week, model, or measurement is dropped. `measureSeat` remains the serial reference.

After the initial evaluation and **every completed iteration**, `packages/test-harness/results/tune-npc/checkpoint.json` stores the iteration, current θ/energy, best θ/energy, full energy cache, total iteration budget, seed count, and SHA-256 of the parsed events-off training content. Writes use a sibling temporary file followed by rename; an interrupted proposal is recomputed from the last completed checkpoint. Infinite energy from a zero-revenue plan is stored as the explicit JSON string `"Infinity"` and restored as a number, never silently converted to `null`. Stop with Ctrl+C or shut down between sittings, then run:

```sh
npm run tune-npc -w packages/test-harness -- --iterations 300 --seeds 25 --resume
```

Use the **same total budget**, not the number of remaining iterations. A four-iteration run interrupted after iteration two resumes with `--iterations 4`, not `--iterations 2`. Different iterations, seeds, or training-content hash, and malformed/inconsistent checkpoint data, fail with `ERROR tune-npc:` before evaluations begin. Starting without `--resume` starts fresh and replaces the checkpoint after its initial evaluation; preserve a wanted checkpoint before starting another run. Resumption does not depend on the current `NPC_PARAMS` defaults: saved current/best θ and cached energies are restored. Iteration-local RNG and the original total-budget temperature schedule make a split run identical to an uninterrupted run. Keep engine code unchanged between sittings: the checkpoint fingerprints training content, not sim-core source. The final source reload and 50-seed strength report still run after training (and when resuming an already completed training budget); they are separate from training checkpoints.

Initial loaded timing (25 seeds, original eight-seat workers): **1,610.279 seconds/evaluation**, with **95.27% whole-machine CPU busy**, during confirmed concurrent T112 gate experiments and harness validation. Training events-off content SHA256: `a74845115547498c0515a237f44554b6f5040c2920d1e2b3f04c0539b984b5b6`; energy **0.0194**. Linear projection for 300 proposals plus the initial evaluation is **134.64 hours under that load**, excluding final verification and cache savings. This is not a clean performance baseline or a speedup claim; a quiet old/new timing pair is still pending coordination with T112. The ≤8-hour target is a measured throughput goal, not permission to reduce the seed/plan budget or skip engine validation. No new θ is frozen by this tooling task; the strength gate remains skipped.

**On Modal (coordinator, 2026-12-01).** `scripts/modal/tune_npc.py` ships `git archive` of a ref (never the working tree) to Modal CPUs and keeps the checkpoint and log on the volume `tc-tune-npc`; the timeout is derived from a dollar cap (Function CPU 0.0473 USD/core/h, memory 0.008 USD/GiB/h). Quiet measurements: old 8-seat evaluator on 8 cores, 2 seeds: 27 s/evaluation; T127 evaluator on 32 cores / 64 threads, 25 seeds: 95 s (first, with worker start), then 75 s and 68 s. With 96 jobs, 64 threads run two waves; 48 cores / 96 threads should run one wave (~35 s/evaluation), i.e. ~3 hours and ~8 USD for 300 iterations × 25 seeds.

## Frozen θ, round 2 (T261, 2026-12-01)

The coordinator's Modal run completed **300 iterations × 25 training seeds**, with best training energy **0.0001**. Training events-off content SHA256: `a74845115547498c0515a237f44554b6f5040c2920d1e2b3f04c0539b984b5b6`. The final source reload reported content SHA256 prefix `8747d607…`; the task supplies only this prefix, not the full final digest. These results supersede the incomplete local T111 attempts and round-1 freeze above.

The following three profiles are frozen in `NPC_PARAMS`. `utility-v1` uses them directly; `utility-v2` reuses them and derives its four additional profiles from the same anchors without changing its policy code.

| Parameter | Cost leader | Coverage builder | Digital optimizer |
|---|---:|---:|---:|
| `priorElasticity` | −1.5 | −2 | −1 |
| `shareWeight` | 1,300 | 200 | 0 |
| `marginWeight` | 400 | 200 | 300 |
| `lowPriceWeight` | 500,000 | 500,000 | 1,000,000 |
| `cashPenaltyWeight` | 3 | 3 | 5 |
| `carryingWeight` | 0 | 0 | 0.05 |
| `tau` | 800,000 | 1,100,000 | 250,000 |
| `safetyWeeks` | 5 | 4 | 3 |
| `paybackWeeks` | 5 | 8 | 5 |
| `setupOutletWeight` | 300 | 300 | 300 |
| `setupMarginWeight` | 400 | 200 | 1,100 |
| `setupCreditWeight` | 0.02 | 0.01 | 0.01 |
| `setupRentWeight` | 0.4 | 0.7 | 0.7 |
| `setupNoise` | 3,000,000 | 1,000,000 | 2,000,000 |
| `newsTrust` | 0.35 | 0.2 | 0.15 |
| `warningCoverDays` | 1 | 2 | 0 |

### Coordinator-reported 50-seed check on the training engine

| Measure | Round-2 frozen θ | Target | Result |
|---|---:|---:|---|
| Sensible player wins | 25.5% | 20–40% | PASS |
| Best G2-grid plan wins | 37.5% | ≤60% | PASS |
| Cost leader wins | 18.5% | 15–40% | PASS |
| Coverage builder wins | 36.75% | 15–40% | PASS |
| Digital optimizer wins | 19.25% | 15–40% | PASS |
| NPC bankruptcy | 0% | ≤2% | PASS |
| Maximum plan median net margin | 22.6% | ≤25% | PASS |

**Not current-engine acceptance evidence.** Training and the reported check used the **12-week logit-v2 engine before T114 integer price math and T115 state rules**. They do not establish strength on today's engine, accepted content, or the 52-week logit-v3/utility-v2 Beta preset. The coordinator must re-measure `npc-strength`, G2 and G4 on Modal. Keep the strength gate skipped until that independent verification passes; no tuning or gate experiment was rerun locally for T261. Re-pinning utility-NPC replay hashes records the new policy's deterministic outputs, not a new balance result. Rules-v1/legacy golden arrays must remain unchanged.

### T261 local verification

- Sim-core, `npx vitest run --no-file-parallelism test/npc test/perf.test.ts`: `Tests  2 failed | 366 passed (368)`. The re-pinned utility-v1 52-week performance golden passes. Both failures are the DIGITAL_OPTIMIZER warning-purchase assertion at `test/npc/news.test.ts:92` (rules-v1 and utility-v1): it requires strictly more purchased packs even though the supplied round-2 `warningCoverDays` is zero. Those non-golden assertions are outside T261's edit scope and remain unchanged; the required run is **not a pass**.
- Sim-core, `npx vitest run --no-file-parallelism test/per-seat-round.test.ts test/company-history.test.ts test/events-wiring.test.ts test/per-company-reports.test.ts`: `Tests  79 passed (79)`. Only the utility-v1 two-week array was re-pinned; rules-v1 and legacy replay arrays pass unchanged.
- Harness, `npx vitest run test/conformance.test.ts -t 'ERROR (beta-golden|tech-golden)'`: `Tests  6 passed | 306 skipped (312)`; `Duration  415.05s`. All six re-pinned 52-week utility-v2 arrays pass, including the an-phu-beta tech lifecycle matches.
- Harness, final `npx vitest run test/conformance.test.ts`: `Test Files  1 passed (1)`; `Tests  272 passed | 40 skipped (312)`; `Duration  669.03s`. The earlier stopped conformance attempts produced no completed summary and are not acceptance evidence.
- `npm run typecheck -w packages/sim-core` and `npm run typecheck -w packages/test-harness`: both exit 0 on final recheck. An initial sim-core typecheck failed in unrelated `test/channels-sites.test.ts:117–118`; concurrent owner changes resolved those errors, not T261.
