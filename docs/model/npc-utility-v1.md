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

The offline CLI changes one bounded profile coordinate per neighbour, using `createRng(seedFor(80, 'npc-annealing', 0))`, and geometric temperature 0.1 → 0.001 over the requested fixed budget (default 200). Every energy evaluation measures seeds 1–10 and all twelve plans in every seat. The objective sums squared distances outside target bands (including the ≤25% margin guard), plus 0.01 for each pair of profiles whose median price and realised cover are both within one point/day. Workers evaluate independent seats with private parameter tables; result ordering and RNG do not depend on worker scheduling. Exact repeated θ vectors reuse their measured energy.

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

## Frozen θ (coordinator, 2026-11-28)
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
