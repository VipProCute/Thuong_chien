# R16 — Diagnosing `utility-v3` strength

## Scope and evidence

Read-only diagnosis at **a2d23384ebab2614b4f7ff47406be4ebe19f16de**. `git diff 50b0f63 HEAD -- packages/sim-core/src/npc packages/test-harness/src/service-player.ts packages/test-harness/src/experiments packages/content/src` returned no changes: the inspected policy/content paths match the supplied Modal snapshot. No source, content, contract, permanent test, dependency, export or version is changed.

The coordinator's observation is **two seeds × two seats**, stationary 52-week, `service` player: v2 player **4/4**; v3 player **0/4**, selected grid **0/4**, LEAN **3/4**, BALANCED **1/4**, five profiles **0/4**, no bankruptcies. The selected grid is `p110-c21` for both seats (`docs/tasks/R16.md:6–9`). These are supplied results, not four matches rerun here. Targets are player **20–40%**, held-out best plan **≤60%**, each NPC **5–40%**, bankruptcy **≤2%** (`docs/content-beta/decisions.md:70`). Four baseline appearances have 25-percentage-point resolution; no positive integer outright-win count lies between 5% and 25%. With four unique canonical winners, at least three of seven profiles must have zero wins even before assigning a player win. Five zero rows are not by themselves proof that five strategies have zero population strength. These observations identify a problem to investigate, not population strength or a calibrated nerf.

**Read/impact map:** contracts `engine.ts`, `commands.ts`, `report.ts`, `state.ts`; runtime `setupPicks` → NPC registry → `utility-v3` → setup/operational/composition helpers → shared validator/resolver; composed tech/channel-risk/sector policies; profile anchors in `utility-v1.ts`/`utility-v2.ts`; harness `service-player.ts`, `match.ts`, `beta-common.ts`, `beta-npc-strength.ts`, CLI; existing v3, service-player and strength fixtures/tests. Historical R13 and T272c/H01–H02/R15 PR notes were read. Existing callers, tests, fixtures and exports need no changes for this document.

**Bottom line:** the supplied “LEAN wins” are confounded with **LEAN and BALANCED always receiving new_urban-C10**. In the measured second-seat trace, both oil firms saturate equity/profit scoring, and LEAN wins over BALANCED by **112 score bps entirely from the last-four-week map share component**. The service player is profitable, not bankrupt, but has a defective own-stockout inference and almost exclusively buys fast supply. **No tech, channels, sector switching or fitted elasticity was used.** There is also a confirmed unequal-telemetry boundary. Do not nerf shared θ before separating these effects.

## 1. What LEAN actually does differently

### Effective operational parameters, not profile names

All prices below are legal candidates, **not observed medians**. Except BRAND, the grid is **9500, 9750, 10000, 10250, 10500, 10750, 11000 bps**. BRAND excludes prices below 10000. Values are expanded from `packages/sim-core/src/npc/utility-v1.ts:7–12` and `packages/sim-core/src/npc/utility-v2.ts:5–38`:

| Profile | Extra cover days | Elasticity prior | Share VND/pack | Low-price utility bonus | Carry weight | Cash penalty | Temperature VND | Safety/payback weeks |
|---|---|---:|---:|---:|---:|---:|---:|---|
| COST_LEADER | 7/10/14/21 | −1.5 | 1300 | 500,000 | 0 | 3 | 800,000 | 5/5 |
| COVERAGE_BUILDER | 7/10/14/21 | −2 | 200 | 500,000 | 0 | 3 | 1,100,000 | 4/8 |
| DIGITAL_OPTIMIZER | 7/10/14/21 | −1 | 0 | 1,000,000 | .05 | 5 | 250,000 | 3/5 |
| **LEAN_OPERATOR** | **7 only** | **−1.5** | **0** | **1,000,000** | **.05** | **5** | **250,000** | **3/8** |
| SERVICE_CHAMPION | 14/21 | −2 | 200 | 1,000,000 | 0 | 3 | 250,000 | 4/5 |
| BRAND_BUILDER | 10/14 | −1 | 1300 | 1,000,000 | .05 | 5 | 250,000 | 5/5 |
| BALANCED | 10/14 | −2 | 1300 | 1,000,000 | 0 | 3 | 800,000 | 4/5 |

- **Inventory:** LEAN's seven days are an *additional buffer*, not its entire inventory horizon. V3 targets **lead + seven-day review + cover**, hence a five-day supplier implies **19 days** for LEAN, **22/26** for BALANCED, **26/33** for SERVICE (`utility-v3.ts:93–107`). A short buffer can reduce committed cash/space, but it can also lose service; no cost-free seven-day replenishment is granted. Cash safety is a utility penalty, not a universal hard minimum (`:133–135`). POs are allocated in catalogue order, unlike T260b's demand-proportional allocation; this can starve later SKUs (`:81–118`; `packages/test-harness/src/service-player.ts:91–130`).
- **Price:** the one-step own-shelf clearing cap is common to every profile, then each evaluates contribution, share bonus, low-price bonus, carrying and liquidity (`utility-v3.ts:55–62,126–142`). V3 removed the old stand-alone absolute-pack-margin bonus; `marginWeight` and all old `setup*Weight` values do **not** enter this v3 calculation. LEAN's smaller temperature makes it more concentrated around its utility optimum; it does not mean a scripted low price or guaranteed optimum. Its −1.5 prior also changes the clearing exponent to **2/3**, versus BALANCED's **1/2**: at the same unsold fraction below one, LEAN's cap falls faster before the 9500 floor (`:59–62`). This is one-step prior-based feedback, not a learned market elasticity.
- **GT coverage:** no profile expands its 12 starting partners here. Buffer days are not geographic coverage. Every profile sets limits from opening requests and its own active warehouse headcount (`utility-v3.ts:144–148`). A zero opening request gives a zero limit until the next decision, so v3 still has a possible within-week service lag. The service player leaves limits unset/unbounded; the authoritative engine still enforces stock, picking and routes (`packages/sim-core/src/round.ts:994,1026`).
- **Staffing/cost cuts:** v3 emits **no HIRE, LAYOFF or SET_WAGE**, not even v2's conditional hiring (`utility-v3.ts:143–160` versus `utility-v1.ts:165–181`). There is no LEAN-specific wage exemption, staff-cut action or admin reduction. Natural churn can reduce all NPC payrolls; the human can legally accept the same attrition, whereas `servicePlayer` proactively replaces it (`service-player.ts:21–56`). Base churn is **100 bps/week** for all three roles (`packages/content/src/beta-operations.ts:80`); settlement carries fractional heads and charges payroll before removing leavers (`packages/sim-core/src/tech/hrms.ts:771–811`).
- **Tech:** LEAN combines an **8-week** payback evaluation with a **3-week** safety reserve. COVERAGE also gets eight weeks but reserves four; DIGITAL has the same three-week reserve but only five-week payback. Positive estimated incremental net savings and ordinary affordability/upkeep still apply (`packages/sim-core/src/npc/tech-policy.ts:45–90`). Only WMS picking and TMS transport have nonzero upstream benefit estimates (`utility-v3-compose.ts:178–212`), not every tech family.
- **Channels/sector/risk:** all use the same channel helper, differing mainly in safety reserve. Fresh Beta online openings fail closed on unresolved cost fields; owned-store prerequisites are not bought through the current WMS/TMS-only estimator (`packages/content/src/beta-channels.ts:17–20,27,40–50`; `packages/sim-core/src/npc/channel-risk-policy.ts:76–90`). Sector receives **zero candidates** (`utility-v3-compose.ts:164–173`). Risks are removed in this experiment. These capabilities must not be used as an unsupported explanation for LEAN's wins.

### Which v3 change can explain the jump?

**Seat placement is a separate, high-leverage confounder.** V2 ignored occupancy; v3 prioritizes a seat with exactly **one** company, then seats below two, and scores public attainable contribution (`utility-v2.ts:43–44`; `utility-v3-setup.ts:33–49`). The new setup score has **no profile argument or profile weights**. The harness always enumerates profiles in schema order: COST, COVERAGE, DIGITAL, SERVICE, BRAND, LEAN, BALANCED (`packages/contracts/src/state.ts:21`; `beta-common.ts:16,195–197`). Thus the first NPC joins the player's seat, and the remaining profiles receive successive paired opportunities. Repeating seeds does not randomize profile-to-seat assignment when public scores have a unique maximum. A dominant LEAN row is not automatically evidence that its parameters dominate on equivalent seats.

A **setup-only fixture, zero weeks resolved**, confirmed that swapping LEAN and COVERAGE profile labels while retaining company IDs/order leaves every setup pick byte-equal. Seed 1 / industrial-C01 produced:

| Assigned pair | Seat | Public setup contribution proxy VND |
|---|---|---:|
| PLAYER + COST | industrial-C01 | 22,924,000 |
| COVERAGE + DIGITAL | industrial-C11 | 72,604,666.67 |
| SERVICE + BRAND | new_urban-C11 | 60,312,888.89 |
| **LEAN + BALANCED** | **new_urban-C10** | **52,721,333.33** |

These are **setup proxies, not weekly realized profits**. The supplied 3/4 LEAN + 1/4 BALANCED wins are therefore consistent with all four wins belonging to the oil-sector pair, not seven profiles competing for identical opportunities. The bounded second-seat runtime trace below checks that placement there too. Changing only LEAN's setup rent/margin weights cannot move its seat: v3 never reads those weights.

**Supply and one-step price feedback are real operational improvements.** V2 picked the first offer and counted all stock/pending/new POs immediately. V3 considers every offer, simulates arrivals to find the first gap, picks the cheapest timely offer or fastest feasible rescue, protects bridge stock and scores seven days of actual forecast availability (`utility-v1.ts:109–111,128–145`; `utility-v3.ts:84–129`). For C01-01 the public economy/balanced/fast terms are **2688/2800/2912 VND**, **4/2/1 days**, MOQ **100/50/25** (`packages/content/src/beta-industries-01-10.ts:19,57–65`). This is legal procurement, not an NPC subsidy.

**“Learning” needs qualification.** The DWH-aware branch is implemented, but fresh portfolios are empty and the composer values only WMS/TMS; missing benefit estimates are zero, so the normal policy does not buy DWH (`packages/sim-core/src/tech/lifecycle.ts:118–123`; `tech-policy.ts:56–66,123–152`; `utility-v3-compose.ts:201–212`). Without active DWH, `visibleV3History` returns only the previous week; a fitted elasticity requires **three distinct prices** (`utility-v3.ts:13–30`; `utility-v1.ts:29–40`). V3 can nevertheless react to one-week sell-through, unsold shelves and censored/zero sales. Do not attribute that response to fitted three-price learning. Even with DWH, the joined price observations retain only 12 weeks (`packages/sim-core/src/round.ts:1331–1336`).

### Fairness: ordinary decisions versus the setup exception

The composer whitelists public content, filters own records, strips hidden online origins and uses the **same cumulative human validator**, with a 50-command ceiling and additional cash replay. It reserves rent, payroll/AP/PO obligations, due loans, tech purchases/upkeep and channel costs. Unsupported spenders fail closed (`utility-v3-compose.ts:28–30,45–117,145–161`). Resolution charges normal tech, channel, wage and rent postings; reservation itself is not payment (`packages/sim-core/src/round.ts:475–481,598–610,1290–1310`). No NPC-only free goods, free staffing, fee exemption or bypass was identified. Hidden-input poison tests exist but were read, not rerun (`packages/sim-core/test/npc-utility-v3.test.ts:234–257`).

**Setup is not literally the same client-visible information.** `setupPicks` counts human choices before NPC choices (`packages/sim-core/src/run-round.ts:10–32`). This is explicitly accepted by the T87 ruling—NPCs may see the human's SETUP seat for spreading—and reapproved by T272c (`docs/tasks/T87-npc-spread-seats.md:26`; `docs/tasks/T272c.md:7`). Human clients do not receive the equivalent aggregate unlocked picks (`server/src/app.ts:146–148,265–271`; `server/src/rooms.ts:21–22`). Call it an **approved allocator exception**, not proof of strict same-information symmetry or an unauthorized exploit. GDD §4.5 otherwise requires the same information and post-lock disclosure (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:239–247`). Any generalization of that exception needs coordinator approval.

## 2. Why `servicePlayer` loses: measurement and policy comparison

The strength summary uses **canonical final rank**, not the profit maximum (`packages/test-harness/src/experiments/beta-npc-strength.ts:5–10,22–38`). The scorer weights **equity/profit/map-wide share/resilience = 45/30/15/10**, clamps each component to 0–200, places insolvent firms last and breaks score ties by equity, cash coverage, then company ID (`packages/sim-core/src/scoring.ts:7,33–35,65–125`). Targets are **1B equity / 500M cumulative profit / 1250 bps map share** (`docs/content-beta/decisions.md:48`). Profit selection and winning are different objectives.

The “best plan” is selected by **median player profit on training seeds**; with no `--holdout-from`, its reported wins are in-sample, not the held-out ≤60% gate (`beta-npc-strength.ts:13–20,35–50,62–70`). The CLI's two-seed/two-seat run executes **12 grid arms × four = 48 matches**, but each profile win row uses only **four baseline `p100-c14` matches** (`beta-common.ts:368–369`; `beta-npc-strength.ts:36,53–57`). Do not treat all 48 outcomes or 19,968 company-weeks as independent baseline win trials.

`servicePlayer` is stronger than the old delivery-feedback player, but remains a **fixed-price, GT-only replenisher**, not an adaptive full-Beta competitor:

- Price is set in week 1 only; `p100-c14` stays at 100%, while v3 can reset price weekly (`beta-common.ts:90–112`). The grid adds four fixed prices and three buffers, not an adaptive price policy.
- It extrapolates shelf sales by `7 / max(1, 7 − stockoutDays)` and falls back after a zero week (`service-player.ts:63–70`). It does not retain multi-week beliefs or use open GT requests as a lost-service floor.
- Its supplier “timely” check treats **all pending quantity as present**, regardless of ETA, unlike v3's scheduled arrivals (`service-player.ts:78–82` versus `utility-v3.ts:85–113`). A late PO can suppress a bridge order.
- It proactively maintains starting staff, shares constrained space/cash across SKUs and reserves two payroll weeks (`service-player.ts:12–56,91–130`). Those are sensible service choices but not necessarily the score-maximizing staffing/stock mix in every sector.
- It buys no tech in these grid arms and neither expands outlets/channels nor switches sectors. Both sides start with **500M cash, ~17.4M equal-cost inventory and 24,000 warehouse units**; v3 does not receive a larger initial warehouse (`packages/content/src/an-phu-beta.ts:240–241`; `docs/content-beta/decisions.md:57,72`).

The supplied 0/4 does **not** distinguish “unbeatable v3” from an inadequate player strategy, uneven seats or an uncalibrated score/economy. Numeric revenue/margin/cash/stockout attribution requires the bounded trace below, not invented reconstructions of the coordinator's missing CSV. The human and NPC stockout statistics are also materially different, as detailed next.

### Confirmed same-information defect: own exhaustion telemetry

This is separate from the approved setup exception. V3 consumes `companyHistory.stockoutDays`, a company-wide **union of days on which any offered own shelf exhausted**, even when rivals met all demand (`packages/sim-core/src/round.ts:1213–1216,1333–1336`). Human `WeeklyReport.clusterSku.stockoutDays` counts days with **market `result.unmet`** on that cluster/SKU (`:1173–1181,1433–1436`). Those counts are neither the same event nor enough to reconstruct a union without the day identities. A human can have unmet demand while their own shelf still holds stock, or exhaust a shelf while a rival meets the demand.

`companyHistory` is expressly **engine-only** (`packages/contracts/src/state.ts:214–215`). The owner DTO exposes no equivalent field (`packages/contracts/src/api.ts:59–79`; `server/src/app.ts:160–190`); research rows contain sales/financials but no own-exhaustion days (`packages/contracts/src/sector.ts:169–184`). Moreover, `researchOwnerProjection` still returns **window 0 without DWH**, despite the contract allowing a free one-week window (`server/src/tech.ts:73–83`). Ordinary weekly reports do provide previous-week sales, so that server gap alone does not mean humans have no sales history.

The inaccessible statistic controls the **three-day** usable-observation filter, the clearing-price branch and the recovery floor (`utility-v1.ts:30`; `utility-v3.ts:59–60,77–78`). It therefore affects ordinary **no-DWH** behavior, not just advanced learning. **Strict same-information parity fails here.** V2 already used the same previous-week statistic for its estimator (`utility-v1.ts:114–117`), so the existence of this field alone is **not a new-v3 explanation**; v3 adds further uses of it. This is an implementation information advantage, not demonstrated rival spying, free resources, malicious intent or proof of the reported 75% LEAN share. Its competitive effect must be measured rather than assumed.

### Bounded runtime evidence: seed 2, residential-C02, `service p100-c14`

One normal eight-company 52-week v3 match, identical stationary setup/arm construction to `runBetaJob` (`beta-common.ts:188–204`), with no policy/content modifications. This is **one observation**, not a strength estimate. The oil pair again received new_urban-C10. Residential-C02's setup proxy was **−5.899M VND**, yet the player made positive realized annual profit: this underscores that the public setup score is a rough opportunity heuristic, not a calibrated weekly-profit forecast. Financial amounts below are **million VND**, annual margin = sum(profit)/sum(revenue), not mean weekly margin.

| Profile | Seat | Rank | Revenue M | Profit M | Net margin | W52 cash M | Final score bps | Own exhausted days / 364 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| PLAYER | residential-C02 | 4 | 6203.408 | 730.925 | 11.78% | 1068.209 | 11610 | 320 |
| COST | residential-C02 | 3 | 5595.035 | 989.452 | 17.68% | 1348.105 | 14277 | 190 |
| COVERAGE | industrial-C11 | 8 | 3457.481 | 275.774 | 7.98% | 625.982 | 6776 | 82 |
| DIGITAL | industrial-C11 | 7 | 3477.236 | 281.598 | 8.10% | 577.181 | 6838 | 77 |
| SERVICE | new_urban-C11 | 6 | 3762.056 | 405.438 | 10.78% | 591.936 | 8160 | 135 |
| BRAND | new_urban-C11 | 5 | 3575.305 | 439.582 | 12.29% | 870.235 | 8473 | 119 |
| **LEAN** | **new_urban-C10** | **1** | **10159.914** | **2150.135** | **21.16%** | **2210.748** | **16680** | **190** |
| BALANCED | new_urban-C10 | 2 | 7997.574 | 1676.794 | 20.97% | 1728.640 | 16568 | 238 |

“Own exhausted days” is the engine history union discussed above, **not** the human report's market-unmet-day count. No firm had a zero-sell-out week; all final insolvency flags were false and W52 payables were zero. NPC fill is unavailable through `weeklyRows` because only player reports exist; do not invent NPC fill rates or compare the company's exhaustion union directly to GT fill.

**Actual price/behavior trace:**

| Profile | Weeks at each price index (bps) | Accepted POs |
|---|---|---:|
| PLAYER | 10000 ×52 | 102 |
| COST | 9500 ×18; 10500 ×1; 10750 ×1; 11000 ×32 | 80 |
| COVERAGE | 9500 ×38; 10750 ×4; 11000 ×10 | 99 |
| DIGITAL | 9500 ×40; 11000 ×12 | 111 |
| SERVICE | 9500 ×30; 10250 ×1; 11000 ×21 | 98 |
| BRAND | 10000 ×32; 10750 ×1; 11000 ×19 | 107 |
| **LEAN** | **9500 ×20; 11000 ×32** | **121** |
| BALANCED | 9500 ×14; 10750 ×5; 11000 ×33 | 106 |

Every NPC issued 52 price commands, 312 GT-limit commands and three `SET_CHANNEL_MIX` commands; **no tech purchase, reroll, channel/site opening, risk, sector or staffing command** was accepted. All ended with empty tech portfolios. The only mix changes remained GT; there was no extra-channel revenue strategy. Maximum usable entitled distinct prices was **one** for every NPC. This rules out tech/channel/sector expansion and fitted elasticity as explanations **for this observed win**.

#### What decides LEAN versus BALANCED?

- Same seat, same **460.8M annual wages**, **145.6M rent**, zero hiring/tech fees. Both started 2 sales + 2 warehouse + 1 admin; sampled W13/W26/W39 headcounts stayed there; W52 all NPCs had 1 + 1 + 1 after ordinary churn. The player replaced two heads, paying **468M wages + 3.6M hiring**. The entire annual wage/hiring difference versus LEAN is **10.8M**, only **0.76%** of their **1419.210M** profit gap. LEAN's higher rent versus the player adds **54.6M** cost, not a subsidy.
- LEAN sold **219,523 GT packs** versus BALANCED **201,590**: **8.90%** more packs but **27.04%** more revenue and **28.23%** more profit, with almost equal net margin. Price history/SKU mix/service timing matter, not simply “LEAN charges 110% while others discount”: BALANCED had **33** weeks at 110% versus LEAN's **32**.
- LEAN's extra seven-day buffer is shorter, but it did **not** leave fewer unsold shelves on average: **8283.46** own shelf packs versus BALANCED **5547.42**. At W52 warehouse packs were **5183** versus **10,462**. Do not confuse warehouse safety stock, outlet stock and inventory-value return.
- LEAN's PO commitments were **2987.928M economy / 1128.488M balanced / 3496.526M fast**, versus BALANCED **3211.344M / 695.363M / 1986.153M**. It buys both cheap and rescue supply; this is not a free first-offer discount. PO spend includes unsold/pending stock and is **not** COGS.
- Crucially, LEAN equity **2667.462M** and BALANCED **2194.121M** both exceed the **2B equity score cap**; profit **2150.135M / 1676.794M** both exceed the **1B profit cap**. Both receive weighted equity **9000**, profit **6000**, resilience **1500**. Their entire score difference is last-four-week share: **150 vs 57 bps** of the whole map → weighted **180 vs 68**, hence **16680 − 16568 = 112 bps**. No tie-break was used. LEAN's much larger profit is real but does **not** itself decide their final order once capped. A fourth-quarter service/share fluctuation can reverse these saturated firms.

This supports **legal supply/price/service execution within a structurally privileged seat**, not a demonstrated universal LEAN strategy advantage. Isolating the contribution of cover, prior, temperature or supplier timing requires paired ablations not permitted by this local diagnostic budget.

#### What specifically is weak in the harness player?

The player sold **759,043 packs**, earned **730.925M profit**, ended with **1068.209M cash**, and W4–52 sell-out-weighted **market GT fill was 89.13%**. It was not bankrupt, permanently out of stock or simply losing money. The fill statistic is **all-seller demand served**, not proof that the player's own service is 89.13% (`beta-common.ts:125–144`). It outranked all four C11 NPCs, but lost to its same-seat COST rival as well as the oil pair.

The strongest observed harness defect is **mistaking market unmet days for days its own shelves were unavailable**:

- W39 both C02-01 rows reported **stockoutDays = 7**, while ending own shelves held **7215 + 8655 = 15,870 packs**, warehouse **8785**, and sales were **7092 + 6294 = 13,386**. The next decision's formula estimates **7 × 13,386 = 93,702 packs/week** for those rows, despite the report not saying that own shelves were unavailable all seven days. The engine's own exhaustion statistic is unavailable to this player arm. An end-week positive shelf alone cannot exclude an earlier shortage; the point is that **market-unmet counts do not justify the extrapolation**.
- Annual PO commitments were **4792.593M fast / 61.128M economy / 1.500M balanced**: **98.71%** of committed procurement VND went to the two-day fast supplier. Same-seat COST used **983.600M fast / 2102.688M economy / 970.500M balanced**, only **24.25%** fast by spend. Different quantities/SKU mixes mean this is not a clean price-only savings estimate, but it demonstrates a costly behavior difference. C02 fast costs are **8.33% above economy** for every SKU (`beta-industries-01-10.ts:22–24,63–65`).
- Player COGS were **4832.055M**, logistics **77.828M**, wages **468M**, rent **91M**, hiring **3.6M**; same-seat COST's corresponding amounts were **3986.438M / 67.345M / 460.8M / 91M / 0**. The player had **608.373M more revenue**, yet **258.527M less profit**. It is a revenue/service-oriented policy, not a margin/score-competent comparator.
- Player final equity/profit/share/resilience weighted parts were **5617 / 4385 / 108 / 1500**, versus LEAN **9000 / 6000 / 180 / 1500**. Of the **5070-bps** gap, **3383** comes from equity, **1615** profit, **72** share and **0** resilience. Thus the player-to-LEAN loss is principally financial scale; the LEAN-to-BALANCED winner is principally *capped-score endgame share*. These are different explanations.

**Answer:** this sample exposes a genuine harness inference/procurement weakness and fixed-seat opportunity confounding, not evidence that v3 is unbeatable. V3 also has a real information-parity defect. The C10 pair's concentration still warrants versioned allocation/economy checks after correcting the player; a stronger harness is not a guaranteed 20–40% result and cannot make inherently unequal industry opportunities equal by itself.

## 3. Smallest corrective sequence and Modal proof

Do **not** weaken the consumer model, subsidize the player, restore arrival-blind NPC POs, lower the legal price ceiling or mutate historical v1/v2 parameters to manufacture a target hit. T261's old anchors were trained on **12-week pre-T114/T115 logit-v2**, not this 52-week eight-company environment (`docs/tasks/T261.md:5–9`). Setup weights and `marginWeight` are now inert in v3: changing them is not a strength fix.

**Recommendation:** the smallest first **player-strength** fix is H's demand-estimator block in `service-player.ts:63–70`: stop treating market unmet days as own unavailable days. Test a labelled corrected player before nerfing NPC θ; preserve the old arm for the paired control. Separately repair the information boundary and test a **versioned setup-slot permutation** for profile concentration. No single permitted observation proves that one change will satisfy all three win-share targets; the allocation change targets profile concentration, while the player arm tests the 0% human result. The precise numeric effect remains to measure.

0. **Fairness repair before balance approval — coordinator/contracts + E/server + N:** expose one clearly defined **free previous-week own-exhaustion summary** equally to humans and NPCs, or make v3 consume an already exposed statistic with identical semantics. Preferred: retain the useful own-exhaustion statistic and project it, rather than deliberately degrade supply estimation. Files: `packages/contracts/src/report.ts` (new optional owner-only field, coordinator-approved), `packages/sim-core/src/round.ts` (populate it), `server/src/tech.ts` (honor the already-approved free one-week research window), and the corresponding owner/report tests. No retroactive change to old report/history semantics. Add a fairness regression using the **actual owner DTO/report**, including “own shelf empty but rival meets demand” and the inverse; a poisoned-hidden-fields fixture alone does not establish equal information. H may use a minimal test-only projection of the proposed field to evaluate this repair, explicitly labelled hypothetical, not as an existing public field.
1. **Recommended smallest strength intervention: a versioned allocation-order change, not a LEAN θ nerf.** N/E/coordinator should test a seeded, profile-neutral permutation of the seven NPC allocation slots before `setupPicks` fills them (`packages/sim-core/src/run-round.ts:24–30`, with new-version/model gating approved by the coordinator). Preserve the lonely-first rule, public score, all company identities and per-company RNG streams. That removes an enum-order entitlement to the same profitable industry without making procurement deliberately incompetent. If one seat remains the winner, symmetric assignment would distribute its wins around **1/7 ≈14.3% per NPC** when the player never wins—an **illustrative symmetry calculation, not a measured outcome**, and still a failure of the player target. Existing saved v3 matches must retain their original allocation order.

   **H can test this first without engine changes** in `packages/test-harness/src/experiments/beta-common.ts`/`beta-npc-strength.ts`: counterbalance profile assignment across the seven setup slots, retain stable IDs/streams and pair the same schedule between treatments. Report profile × assigned seat × opponent, score components, revenue/profit/margin, cash, payroll, supplier spend and service telemetry. The setup-only fixture proves the confounding mechanism; a rotated 52-week result is still required before attributing the full win gap to it.
2. **Smallest immediate player fix — H, `packages/test-harness/src/service-player.ts:63–70` plus labelled arm wiring in `beta-common.ts`/`beta-npc-strength.ts`:** replace the unjustified `shelfSold × 7 / availableDays` extrapolation with an owner-observable demand/recovery estimate, e.g. own SKU sell-out plus outstanding own GT requests, retaining the zero-week opening fallback and constrained SKU allocation. This mirrors an already implemented v3 public/owner floor; it does not grant the hidden exhaustion-day statistic. Add a small fixture with **seven market-unmet days and positive own ending shelves**, another with a genuine own zero-stock week, and an affordable cheap-versus-fast case. Compare this **one change first at the same fixed price/cover**; otherwise a simultaneous price change conceals the cause. Preserve historical `service` semantics under a separate arm. Next, only if still necessary, fix ETA-aware bridge stock and add weekly adaptive pricing in separate paired arms. The grid already tried p110-c21 and lost, so merely raising the default fixed price is not a demonstrated complete fix. This changes harness trajectories, not engine replay.
3. **Only then, N/T261 and coordinator:** if paired, seat-balanced outcomes still show LEAN dominance against the competent player, tune **v3-scoped** active θ (cover bounds, low-price/share incentives, carrying, temperature, safety/payback) on training seeds. No numeric θ change is calibrated by four matches. Changes to shared `NPC_PARAMS`/`BETA_NPC_PARAMS` also affect historical models; a versioned v3 parameter/config/content seam needs coordinator approval. A new policy/model or version must preserve old saved-match replay (`docs/tasks/BETA-COMMON.md:6`). Do not silently rewrite `utility-v3` for existing saves either.

### Cheap confirmation plan — recommendations, no Modal job launched

Use a small H-owned frozen-arm runner: the current CLI always builds/validates the **full 12-arm grid**, so passing `--seeds 2 --seats 2` is not four matches (`beta-npc-strength.ts:14,65–66`; `beta-common.ts:368–369`). Do not advertise nonexistent `--arms` or profile-rotation flags.

- **First contrast:** two fixed seeds × the two historical seats × **two frozen arms** (old `service p100-c14`, corrected-demand `p100-c14`) = **8 matches**, no reselection. Keep the **original setup-slot assignment identical** in both arms to reproduce the observation and isolate the estimator change. Hold engine/content/NPC θ fixed. Expect less spurious sevenfold forecasting/fast-supplier dependence if the diagnosis is right; reject the candidate if genuine own stockouts, profit, obligations or score regress. No numeric win-rate gain is promised. Four appearances per arm are not target acceptance.
- **Seat confounding check:** two seeds × two seats × **seven cyclic profile-slot assignments** × one frozen player = **28 matches**. Every profile receives every setup slot once per seed/seat. Compare with the existing unrotated evidence; then run a paired θ treatment only if justified. This is a schedule, not a parameter sweep.
- **Held-out direction check:** freeze the player/θ and the supplied challenger mapping `industrial-C01 → p110-c21`, `residential-C02 → p110-c21` *before* using new seeds. For example **10 disjoint seeds × two seats × two frozen arms = 40 matches** per NPC treatment. Keep training/holdout lists explicit and assignment schedules paired. With only 20 baseline observations per treatment, report intervals and per-seat figures; do not stamp the 5% floor or ≤2% bankruptcy gate green. More/all-seat acceptance remains T263/coordinator work.

The quoted **~8 minutes on eight cores** is for **2 × 2 × 12 = 48 matches**, not a two-arm runner. At that throughput, 8/28/40 matches extrapolate to **~1.3/4.7/6.7 minutes**; tiny jobs can be slower because worker waves/startup do not scale linearly. Two NPC versions double match counts. Rates in `scripts/modal/tune_npc.py:24–26,85–91` imply eight cores + 8 GiB cost **$0.4424/hour**, so eight minutes is **~$0.059** in function CPU/memory; the three stages estimate **~$0.010/$0.034/$0.049** before startup/build/other charges. A full existing 48-match grid remains ~8 min/~$0.059 per version; adding an equally large holdout doubles it. Set a hard budget and preserve archive SHA/content hash/policy/assignment/seed manifests; Modal ships `git archive TC_REF`, not this dirty worktree (`scripts/modal/tune_npc.py:28–35`).

## Verification, limits and final report

### Tests actually run

All commands ran from the assigned worktree. Temporary fixtures set `TC_THREADS=2` with `vi.stubEnv`; their resolver loops were serial, normal 52-week eight-company matches, not the experiment runner/CLI.

1. **Q2 budget:** seed 1 / industrial-C01 / service p100-c14, one 52-week match. `npm test -w @tc/test-harness -- test/tmp-r16-trace.test.ts` → **`Test Files  1 passed (1)`; `Tests  1 passed (1)`**, **344.93s** total, **336.18s** test body. Assertion: eight final rankings. The captured passing-test output contained **no diagnostic console rows**, so this report claims **no financial/command measurements from that run**. Its passing completion is not a replay/invariant or strength proof.
2. **Q1 budget:** seed 2 / residential-C02 / same arm, one 52-week match, fixture changed to record diagnostics in a comment in its own allowed temporary test file. Same command → **`Test Files  1 passed (1)`; `Tests  1 passed (1)`**, **371.37s** total, **366.53s** test body. This is the numerical trace preserved above. No third match or local counterfactual was run; **Q3 match budget unused**. Both full matches were under ten minutes.
3. **Setup-only fixture:** `npm test -w @tc/test-harness -- test/tmp-r16-setup.test.ts` → **`Test Files  1 passed (1)`; `Tests  1 passed (1)`**, **4.70s**, zero weeks resolved. Assertion: swapping profile labels leaves setup picks identical. Setup values were recorded in that temporary fixture and transcribed above.
4. `npm run typecheck -w @tc/test-harness` ran twice, including both completed fixture implementations: **`tsc -p . --noEmit` — exit 0** both times.

`git diff --no-index --check /dev/null docs/reviews/r16-npc-v3-strength.md` completed without whitespace diagnostics. Final path status confirmed both temporary test files were deleted after their measured evidence was transcribed. Only this review is delivered; the pre-existing untracked task brief `docs/tasks/R16.md` is untouched. No experiment CLI, sweep, tuner, full suite, dependency install, commit, push or Modal launch ran. No exports need wiring.

### Known limits

- Only one usable full numerical trace; the first completed match lost console diagnostics. No reconstruction of the supplied four-match CSV/manifest, no local v2 contrast, no full replay/invariant check, and no causal ablation of individual v3 changes. The setup-label fixture establishes **allocation independence from θ**, not the winning effect of a rotated full match.
- No fitted learning/tech/channel expansion was observed in the numerical trace. This is not a claim that those policies can never activate in other content or takeover states. Sector currently has no candidates in normal composition.
- Own-exhaustion telemetry is available for offline diagnosis but not equally exposed to human clients. It is **not** player-visible information the strengthened harness may quietly use. Market GT fill includes rivals/local supply and is not an NPC own-fill comparison.
- No fix was applied or calibrated. The proposed corrected-demand estimate may underforecast genuinely censored demand; validate recovery/service and cash/space/obligations as well as profit. No target PASS, new numeric θ, content calibration or bankruptcy bound is justified by this sample.

### Final report

**Task:** R16 read-only diagnosis of utility-v3/LEAN strength, same-information compliance, service-player losses and the cheapest corrective confirmation.

**Files changed:** `docs/reviews/r16-npc-v3-strength.md` only. Temporary diagnostic tests removed.

**Tests run and result:** three targeted Vitest invocations, each **`Test Files  1 passed (1)`; `Tests  1 passed (1)`**; harness typecheck twice, **exit 0**. Two bounded 52-week matches, each under ten minutes; one zero-week setup test. No full suite or experiment/tuning run.

**Known limits:** one captured numerical match plus supplied coordinator results and static tracing; no causal effect size or calibrated fix; first-match telemetry unavailable; unequal stockout semantics; fixed-sector/profile-order confounding; small sample and no acceptance claim.

**Requests to other owners:** **H** first compare a labelled corrected-demand player, then frozen-arm/counterbalanced setup diagnostics; **N/E/coordinator** test a versioned profile-neutral setup order instead of a shared-θ nerf; **contracts/E/server** project equivalent own exhaustion telemetry and honor the free previous-week research view; **T261** tune only v3-scoped active parameters after those checks, **T263/coordinator** own held-out/all-seat acceptance, version/replay decisions and Modal spend. **D/T262** investigate cross-industry scale only if the competent-player, assignment-balanced evidence still requires it; no oil/category special case or blanket content nerf is justified here. **New exports required: none.**
