# R12 — Red Beta balance diagnostic (B5)

Date: 2026-12-02. **Result: diagnostic blocked at setup; historical G2 remains red.** No balance fix or release approval is claimed.

## Evidence and the one-run limit

- Requested run: `an-phu-beta`, seed **1**, player **industrial-C01**, **52 weeks**, **1 PLAYER + seven NPC profiles**, default arm **p100-c14**, `logit-v3`, `utility-v2`, neutral capacity, integer prices, state rules v2; events, seasons and risks off. This follows `packages/test-harness/src/experiments/beta-common.ts:70–72,147–175`, not the four-company `runMatch` helper.
- Checkout: HEAD **2b8addb860adf5c619ff40b2971c064b265a5cc2**, with pre-existing working changes, including sim-core and beta-common. This is **not** a reproduction of the accepted snapshot at **d5abad5**. Concurrent engine work was left untouched.
- Ran **once**: `npm test -w packages/test-harness -- test/tmp-r12-balance.test.ts`. The temporary test used the experiment's setup, `playerPolicy`, `roundCommands` and `weeklyRows`. A pass-through market seam observer was prepared to count industrial C01 sales/lost packs and stockout outlets without changing model results or consuming RNG.
- **Observed failure:** `ZodError`, `code: unrecognized_keys`, `keys: ["id"]`, `path: [0]`, `Unrecognized key: "id"`; stack: `startMatch`, `packages/sim-core/src/setup.ts:48`, called from temporary test line 42. Test body failed in **247 ms**, process duration **5.10 s**. **Zero weeks resolved.** The brief explicitly says to note a sim-core crash and move on; there was no patch, workaround, second seed or second attempt.
- Therefore **which individual W6–52 weeks fail, their stock/cash/PO traces, and the quantitative split of causes are unmeasured**. No invented weekly series is substituted. The table below preserves the supplied historical evidence only.

| Supplied d5abad5 Modal result, 2 seeds | Default annual profit VND | W4–52 fill | Maximum plan median margin | Every W6–52 median positive | Bankruptcies |
|---|---:|---:|---:|---|---|
| industrial-C01 | 39,188,448 | 33.18% | 10.84% | false | 0/2 |
| residential-C02 | 269,409,000 | 58.88% | 18.94% | false | 0/2 |

Source: `docs/tasks/R12.md:6–14`. The industrial seat misses the 60% fill floor by **26.82 percentage points**; residential misses it by **1.12 points**. Both margins satisfy the ≤25% ceiling; the annual-profit and bankruptcy figures do not establish weekly profitability or adequate service. A `false` weekly flag establishes at least one non-positive across-seed weekly median, **not its date**. Two-seed medians do not identify seed 1's losing weeks. The supplied browser observation of week-1 GT stockouts is separate evidence, not a trace from this failed run.

### Intended weekly measurements (not produced)

The temporary test was prepared to print, for each W1–52: demand packs, all-seller sold packs, all-seller fill, own GT sold packs, experiment fill, warehouse packs, attributed GT shelf packs, report stock-days, open PO count/quantity, cash, ledger weekly profit, distinct stockout outlets, delivered packs, requested packs and new PO packs. Additional SKU/PO/expense detail and daily W1–2 observations were prepared. **All values are unavailable**, since setup failed before the first policy or resolution.

Definitions matter when the owner reruns:

- Market demand here = **sales + final LOST packs** in the industrial C01 cluster/SKU rows, matching the report denominator (`packages/sim-core/src/round.ts:798–815,1032–1035`). It is not raw household standard-unit demand: no-buy, deferrals and mixed pack sizes make those different quantities.
- `experimentFill` is **own-shelf-sold-weighted all-seller demand served**, not the player's delivery fill (`beta-common.ts:115–135,224–233`). Print market sold/demand and player GT-order fulfillment separately.
- Warehouse stock is counted from lots once, not by summing `clusterSku.warehouseStock`, which repeats each SKU's warehouse quantity across clusters (`round.ts:1035`). GT shelf stock is outlet-owned but supplier-attributed. Report stock-days includes warehouse plus attributed shelves and is `floor(7 × stock / own sold)` (`round.ts:1043–1046`), not a forecast of warehouse availability.
- Stockout outlets should count distinct partner outlets with at least one selected SKU exhausted after daily buying, including missing shelves. Report `stockoutDays` is a cluster/SKU signal; it is not an outlet count (`round.ts:801–809`).

## Findings ranked by impact

### 1. P1 — The balance runner cannot currently reach week 1 (confirmed runtime blocker)

**Cause.** A seat has `{ id, regionId, categoryId }` (`beta-common.ts:15`). `runBetaExperiment` passes that whole seat to `setupPicks` at line **164**. `setupPicks` spreads it into `{ companyId, ...pick }` (`packages/sim-core/src/run-round.ts:10–22`). `startMatch` parses a strict pick schema that permits region/category/company only (`packages/sim-core/src/setup.ts:10–11,45–48`), so the diagnostic label `id` reaches a boundary where it is illegal. The temporary test followed the same call path and produced that exact error. TypeScript's structural typing accepts this variable even though runtime validation rejects the extra key.

**Concrete fix / owner.** **H / T260, coordinator integration:** in `packages/test-harness/src/experiments/beta-common.ts:164`, pass only `{ regionId: seat.regionId, categoryId: seat.categoryId }`. Keep the strict sim-core schema; do not weaken validation merely to accept harness metadata. Add a focused seat-to-pick regression at the harness owner. The concurrent sim-core owner need not change engine economics for this fix.

**Cheapest Modal confirmation.** One seed, one seat, **one p100-c14 arm**, initially setup-only to prove strict acceptance, then that same configured match through W52 with the measurements above. Do not run the 12-arm CLI grid just to check setup. This is new work for the coordinator, not a run performed by R12.

### 2. P1 — Default ordering learns from constrained deliveries, and can permanently stop ordering (confirmed mechanism; contribution unmeasured)

**Policy, not content.** `packages/test-harness/src/match.ts:59–90` is the policy used through `beta-common.ts:99`. For each SKU, it targets `ceil(previous delivered / 7 × coverDays)` and subtracts warehouse stock and pending POs. It does **not** target household demand, unmet demand, GT backlog, supplier lead-time exposure or a safety stock. At cover 14, last-week deliveries of 100 packs imply a 200-pack target even if demand was 1,000. This can ratchet supply down after a supply-constrained week.

The explicit zero-delivery case is worse: after an existing report, `lastWeekDelivered = 0` gives target **0**, regardless of the SKU's positive starting-inventory setting. With no stock and no POs, it issues no new PO. The runner only advertises SKUs with warehouse stock or a PO within three days (`round.ts:850–859`). Thus the no-stock/no-PO/zero-delivery state can perpetuate itself. This is a demonstrable policy failure mode, **not evidence that seed 1 entered it in a particular week**.

**Late replenishment.** The first matching supplier wins (`match.ts:80–81`), while content enumerates **economy, balanced, fast**, in that order (`packages/content/src/beta-industries-01-10.ts:57–67`). For C01:

| SKU | Economy cost VND / MOQ / lead days | Balanced cost / MOQ / lead | Fast cost / MOQ / lead |
|---|---|---|---|
| C01-01 | 2,688 / 100 / 4 | 2,800 / 50 / 2 | 2,912 / 25 / 1 |
| C01-02 | 5,376 / 60 / 4 | 5,600 / 30 / 2 | 5,824 / 15 / 1 |
| C01-03 | 14,784 / 40 / 5 | 15,400 / 20 / 3 | 16,016 / 10 / 2 |

These are arithmetic from the goods rows and supplier transform (`beta-industries-01-10.ts:19–21,61–65`), not observed purchase decisions. Manual POs are placed on the week's first day and ETA is **placed day + lead time** (`round.ts:90–101,267`), so a week-1 economy PO arrives on day **5/5/6**. The cover target does not separately protect the period until that arrival and the next weekly decision.

**Cash limits.** The policy reserves **two payrolls**, subtracts open PO values and caps each order by cash and warehouse capacity (`match.ts:63–85`). Current starting payroll is 9M/week, hence an **18M reserve** against 500M opening cash; there is no evidence that opening cash itself is the first constraint. Later cash limitation is possible but **unmeasured**, as are its frequency and unpaid wages. It would be wrong to infer a cash shortage merely from low profit or from 0/2 bankruptcies. `an-phu-beta` has no loan/credit offers (`packages/content/src/an-phu-beta.ts:252`; `docs/content-beta/decisions.md:49`).

**Concrete fix / owner.** **H / T260:** replace the constrained-delivery-only target in `match.ts:75–85` with a nonzero, explicitly seeded initial estimate and a retained demand/service estimate that can recover after a zero week; include lead time plus weekly review interval in the inventory-position target. Use recorded unmet/order signals where available, without using private NPC information. Choose the cheapest offer that can arrive before projected stockout, rather than always array element one. Preserve the present policy as a named comparison arm; changing it is not itself a content balance pass. Add small zero-delivery recovery and supplier-ETA tests. Final reserve/cap behavior must still prevent unaffordable orders.

**Cheapest Modal confirmation.** After finding 1 is fixed, **seed 1 × industrial-C01 × two 52-week arms**, old and proposed policy, same price/content/NPC setup. Compare recovery, SKU stockout days, weekly PO ETAs, unfilled orders, profit and minimum cash. Isolate lead-time-aware supplier choice as a later arm if the first policy change helps. No new cover/price grid is needed for this causal test.

### 3. P1 — Beta demand was expanded without increasing the default warehouse or picking workforce (content capacity risk, not a proven engine bug)

**Numbers.** Industrial households/cohorts are **4×** M1: **4,600 → 18,400**, and opening partners **6 → 12** (`packages/content/src/an-phu-m1.ts:17,657`; `packages/content/src/beta-regions.ts:8–14,108–109,125`). Beta retains a **12,000 capacity-unit warehouse**, **two warehouse staff**, and **1,250 packs/staff/day**: max **2,500 packs/day = 17,500/week** before stock, shared credit or routes (`an-phu-beta.ts:236–241`; `an-phu-m1.ts:637–661`; `round.ts:566–569,633–641`). Two sales staff × eight outlets/day = **16 visits/day**, more than the 12 opening partners: the unchanged sales visit count alone is not a proof of startup starvation. The free DMS pool follows the same headcount × daily-capacity calculation (`packages/sim-core/src/tech/dms.ts:531–534`).

Industrial C01's content opportunity basket is **3 small bottles + 1 large bottle + 1/3 six-pack per household/week**, i.e. **8 standard units** (`an-phu-beta.ts:32–34`; `beta-industries-01-10.ts:19–21`). At 18,400 households that is **147,200 standard units/week before choice/pantry/modifiers**, encoded as cohort-total milli-units (`an-phu-beta.ts:74–80,105–112`). It is not 147,200 packs, nor an obligation for the player alone: other suppliers, finite local supply and no-buy compete in the same market (`an-phu-beta.ts:149–179`).

The 52-week model does **not** multiply weekly demand by 52: `packages/sim-core/src/market/models/choice.ts:27–51` divides each cohort-total weekly milli-unit figure by **7 × 1,000**, with modifier scaling and carry; it does not multiply it by cohort count a second time on this path. The relevant change versus M1 is the Beta population/content/choice model, not duration normalization. No duration-scaling bug has been demonstrated.

**Concrete fix / owner.** **D / T262:** calibrate the coupled fields in `packages/content/src/beta-regions.ts` (`cohorts[].count` / regional household assumptions) and `an-phu-beta.ts` (`roles[].dailyCapacity`, `startingWarehouseCapacityUnits`, demand and local-supply construction), with a rationale. First measure daily warehouse utilization and available-stock-but-unshipped orders; increase picking capacity only if it binds after fixing policy. Do not blindly lower household demand or add category-name engine branches. Preserve the GDD's five-person/12k opening baseline unless the coordinator explicitly approves a versioned content alternative. **E / round owner:** retain capacity enforcement; supply a trace of stock, requested/shipped quantities and limiter if the harness seam cannot observe the cause.

**Cheapest Modal confirmation.** **One seed × one seat × two p100-c14 matches**: fixed policy with current content vs just one measured bottleneck relaxed. End at W12 if this is solely a throughput diagnosis, then run W52 for persistence before claiming a Beta improvement. Do not change warehouse space, headcount, wages and demand simultaneously; otherwise the cause is not identified.

### 4. P2 — A nominally stocked company opens GT with only one trial pack per SKU/outlet (confirmed startup behavior)

`startMatch` puts opening inventory in the **warehouse**, not on GT shelves (`setup.ts:62–67`). It queues orders for delivery on day **1**, but caps each at `TRIAL_PACKS = 1` (`setup.ts:96–102`; `packages/sim-core/src/market/reorder.ts:12`). For a lone C01 supplier to 12 compatible outlets this is **at most 36 packs** in its opening GT orders, often less after sharing/credit/stock. It is not 14 days of consumer cover.

Day-1 orders are delivered **before** consumer buying (`round.ts:537–558,667–694,798`). Thus a claim that the engine always leaves GT completely unstocked for all of W1 is unsupported: it attempts day-1 stock. The much smaller trial stock can nevertheless sell out immediately; subsequent orders use **realized sales**, default to one pack when there are none, and arrive no earlier than the next day (`reorder.ts:79–97`; `round.ts:865–876`). More warehouse stock alone need not fix that cold start. Low end-of-day stock also does not prove there were zero deliveries during the day.

Current opening inventory follows an equal **cost-value** target, **17,401,263 VND**, not equal packs (`docs/content-beta/decisions.md:57`; `an-phu-beta.ts:204–223`), so any proposal must preserve that fairness decision. The browser observation predates or differs from this dirty checkout; no day-by-day corroboration was obtained here.

**Concrete fix / owner.** **E / setup + market owners**, with coordinator replay approval: add a Beta-opt-in initial demand/GT ordering estimate and use it for a bounded opening batch and zero-history reorder, constrained by real warehouse stock, shelf space, credit and staff. Keep old saves/trial behavior unchanged when the new field is absent. **D / T262** supplies a documented opening-cover value, to measure rather than invent. **H / T260** records day-1 delivered, pre/post-sale shelf stock and fulfilled demand so the browser symptom can be distinguished from a reporting-only issue.

**Cheapest Modal confirmation.** One industrial-C01 seed with paired current/proposed startup behavior for **W1–2**; inspect all 14 daily snapshots and equal opening asset value. If the shortage disappears, extend only that pair through W12 to check that replenishment has not merely been postponed. Full W52 balance acceptance is separate.

### 5. P2 — Fixed expenses make limited throughput costly; negative unit economics is not established

Current base payroll is **2×2M sales + 2×1.6M warehouse + 1×1.8M admin = 9M/week**. Industrial rent is **2.1M/week**; fixed payroll plus warehouse rent is therefore **11.1M/week, 577.2M over 52 weeks**, versus M1's **5.55M/week**. Residential fixed cost is **10.75M/week**. Sources: `an-phu-m1.ts:19,37,637–661`; `an-phu-beta.ts:236–241`; `beta-regions.ts:8–14`. Actual base wages are stored by `setup.ts:25`; the ordinary settlement charges workforce wages plus regional rent (`round.ts:919–926`). These are current-content arithmetic, not a recovered d5abad5 ledger.

Logistics remains **100 VND/delivered pack**, not the runner's 300-VND fallback (`an-phu-m1.ts:654`; `an-phu-beta.ts:241`; `round.ts:28–29`). At default wholesale prices with economy supply, C01 contribution after that per-pack cost is **1,212 / 2,524 / 7,116 VND** for SKUs 01/02/03. Hence, absent other costs, 11.1M fixed expense requires **9,159 small bottles**, **4,398 large bottles**, or **1,560 six-packs** delivered weekly if selling only that SKU. These are illustrative single-SKU break-even calculations, **not forecasts of the actual mix**. Larger packs also consume 2/4 warehouse capacity units.

All three unit contributions are positive. The default player buys no technology, opens no private/online channel and takes no loan (`beta-common.ts:82–103`; `match.ts:59–91`), so paid tech/channel fees or loan interest cannot simply be assumed to explain its poor result. Payroll/rent continue in low-delivery weeks, and GT profit is recognized on **delivery**, not retail sell-out; timing alone can make profit lumpy (`round.ts:690–694`; GDD §4.4, `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:232–237`). Cash collection lags another 7–14 days. No weekly ledger was obtained to establish which of timing, mix, low volume or expiry caused the historical losing weeks.

**Concrete fix / owner.** **D / T262:** after repairing the player and measuring utilization, tune `an-phu-beta.ts` role wages and/or `beta-regions.ts` regional rents only if a reasonably supplied no-tech baseline still cannot cover them. Document a margin/volume break-even check before altering supplier costs or prices; retain G1 price response and the ≤25% margin guard. No proposed numeric wage/rent cut is claimed calibrated by this blocked diagnostic.

**Cheapest Modal confirmation.** One seed/seat pair at W52, fixed policy and only the proposed cost field changed; compare ledger contribution, fixed expenses, worst loss window and minimum cash. Then the coordinator repeats G1 → G2 on frozen content; a cheaper wage bill alone does not establish balanced demand or NPC strength.

### 6. P2 — Separate season-aware viability from the inherited weekly-profit flag; do not explain this red run away with seasons

**Seasons are absent in this experiment.** `experimentContent` explicitly clears `seasons`, `events`, `scenarioStarts` and removes risk (`beta-common.ts:70–72`). `matchConfig(..., events: 'off')` sets no calendar start (`match.ts:49–56`); `modifiersFor` returns immediately unless events are on (`packages/sim-core/src/events/index.ts:95–98`). Therefore **low season cannot explain d5abad5's beta-balance weekly flag under this configuration**. For that stationary isolation arm the flag remains useful, although a positive-profit baseline must first be a competent replenisher and weekly delivery timing must be understood.

**It is not a fair sole acceptance target for live seasonal W6–52.** The gate currently demands every one of **47** default-arm across-seed weekly medians be >0 (`packages/test-harness/src/experiments/beta-balance.ts:9–20`), extending the old W6–12 G2 definition (`docs/seed-rationale.md:108–113`; `docs/beta-gates.md:33`). GDD §4.2 explicitly includes Tết increase, peak and recovery (`GDD:207`); the live Beta C01/C02 content intentionally has **85% demand in calendar W4–6**, **115% in W14–30**, and **115% in W47–3** (`beta-industries-01-10.ts:95–110`). These are **calendar**, not necessarily match weeks. The GDD defines profit after actual expenses, not a guarantee of positive P&L every week; §12.5 permits lead-approved threshold revisions after evidence (`GDD:1140–1142`). `decisions.md:8,33` preserves 52-week release scope, with 12 weeks only a test format; line **59** separately defers group-specific tea/gift calendars, not every category-level season.

**Concrete threshold proposal / owner.** **Coordinator / T263** approves the distinction in an ADR/decisions entry and `docs/beta-gates.md`; **H / T260** updates the experiment and manifest only after approval:

1. Keep **stationary G2** (seasons/events/risks off): report all 47 weekly medians, investigate every non-positive one, retain the current fill **60–90%** and max-plan median net-margin **≤25%** checks. Do not relabel the present failure PASS. Match startup/replenishment and GT delivery lumpiness must be diagnosed before deciding whether to replace its strict weekly check.
2. Add **seasonal full-year viability**, frozen paired calendar starts/policy, seasons on but stochastic events/cards/hazards off: require **median 52-week cumulative net profit >0 per eligible region/industry seat**, with all P&L expenses; retain the **≤25% annual median margin ceiling**. Report service fill by calendar season as well as annually, with missing/zero-sales coverage exposed rather than dropped. Keep the 60–90% annual diagnostic band provisionally, not as an already validated seasonal bound.
3. Require **no unpaid mandatory obligations/insolvency in the small confirmation pairs**, and separately report the full-sample bankruptcy rate against the existing **≤2%** project target (`docs/beta-gates.md:36`), pending coordinator approval for its precise Beta population. Report minimum cash, longest consecutive losing run, seasonal contribution versus mandatory cost and worst rolling **4-week** net loss; do not invent calibrated maximum-loss or season-specific fill floors from one seed. The four-week window already has project precedent (`decisions.md:23`; GDD §8.3 resilience).
4. Remove **"every W6–52 median >0" as a hard PASS condition only from the seasonal arm**, retaining it as a diagnostic series. Losses in a low season are allowed only with solvent obligations and positive full-year viability, not as a blanket excuse for supply failures. Risk-on resilience and all-seat/held-out acceptance remain separate Beta gates.

**Cheapest Modal confirmation.** After stationary supply is understood, one **seed × industrial-C01 × two 52-week arms**, same competent policy, stationary vs seasons-only at a declared calendar start. Keep `events: 'on'` and the calendar for season evaluation but use `events: []` and remove risk; merely flipping the CLI's current off flag cannot retain seasons, because `experimentContent` deletes them. Show calendar-aligned losses and whole-year profit/cash; do not call this pair a population median or full Beta PASS. Scale to all eligible seats and held-out seeds only after the coordinator approves definitions.

## Recommended handoff order and limits

1. H fixes the seat projection without weakening runtime validation. Coordinator authorizes the replacement single-seed default-arm trace on Modal; no 12-arm sweep yet.
2. Use that trace to classify **actual failed weeks**: empty inventory/late ETA vs available stock with blocked shipment vs stocked shelves with weak demand; reconcile each week's revenue, COGS, fixed expense and cash collection. Preserve the old player for paired causality.
3. Fix demonstrably failing policy before tuning wages, population, lead times or picking capacity. Recheck the day-1 browser symptom with daily delivery and end-of-day shelf observations.
4. T262 tunes one justified content dimension at a time; T263 approves stationary versus seasonal thresholds, then runs the accepted G1 → G2 → G3 → G4/NPC sequence. The grid's small two-seat diagnostic and the 12-week An Phú regression do not prove the full 20-industry/five-region/52-week Beta.

No source, contracts, content, permanent test, dependency, package version, PROGRESS or other owner's files were changed. No Modal job, full suite, build, install, commit or push was run. The temporary diagnostic was removed after checking it. **New exports required: none.**

## Verification

- `npm test -w packages/test-harness -- test/tmp-r12-balance.test.ts` — **failed before W1**. Vitest: `Test Files  1 failed (1)`; `Tests  1 failed (1)`; `Duration  5.10s`. Exact Zod failure and stack described above. The intended 52-week measurement is incomplete, not a passed diagnostic or a completed economy experiment.
- `npm run typecheck -w packages/test-harness` — **exit 0**, output: `> tsc -p . --noEmit` (no diagnostics). This included the temporary test; static success does not validate strict runtime pick shapes.
