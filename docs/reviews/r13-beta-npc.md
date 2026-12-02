# R13 — Why Beta NPCs are weak

Date: **2026-12-02**. **Read-only diagnosis, not a balance run or gate approval.** Only this document was created.

## Evidence, scope and bottom line

The supplied Modal observation is `beta-npc-strength --seeds 2 --seats 2` at **d5abad5**, stationary 52-week `logit-v3` / `utility-v2`, one player and seven different NPC profiles. The player wins 50% with the baseline, and 100% with the in-sample selected grid plans (industrial `p110-c14`, residential `p110-c21`). NPC wins against the baseline are 0 / 25 / 0 / 0 / 0 / 0 / 25%; no profile bankruptcies were reported; all choose `new_urban-C19`; six median prices are 11000 bps and COVERAGE_BUILDER's is 10937 (`docs/tasks/R13.md:6–11`). These are supplied historical results, **not measurements made here**.

Source inspection used HEAD **2b8addb860adf5c619ff40b2971c064b265a5cc2** plus the existing dirty working tree. Read-only `git diff d5abad5` found no changes in `utility-v1.ts`, `utility-v2.ts`, NPC registry, channel/risk policy, sector policy, or the Beta content files used in the calculations below. The tech helper now forwards research context; `run-round.ts` now forwards operational validation context. Those changes do not connect the standalone NPC helpers. Harness/player work is newer than the historical run; line references describe the inspected working source, not a claim that the whole checkout reproduces d5abad5. Concurrent round work can move its line numbers.

**Findings, in order of leverage:**

1. **T87 spreading is explicitly bypassed in Beta**, so all seven optimize the same large-pack, absolute-margin setup proxy and mostly compete with each other, not the player.
2. **Beta cannot learn elasticity:** it passes at most one weekly observation into a fit requiring three distinct prices. Its inherited, shallow priors plus per-pack margin rewards often prefer the highest available price. This is not a missing default price field or a clamp forcing 110%.
3. **Actual runtime decisions are only price, manual POs, GT limits and conditional basic hiring.** Shop, channel/risk and sector policies exist but are disconnected from the registered model/round path.
4. **NPCs do not have R12's exact absorbing zero-delivery replenishment bug.** They have a positive fallback, but still forecast from constrained observations, choose the first supplier and ignore arrival timing in candidate service estimates.
5. **The reported sample is four baseline matches. Moreover, the inherited 15% minimum for each of seven profiles is impossible under this winner definition.** Fix policy/measurement before tuning; do not use an impossible target as an annealing objective.

### Read/impact map before proposing changes

Contracts reviewed first: `packages/contracts/src/engine.ts`, `commands.ts`, `sector.ts`. Runtime chain: `setupPicks` / `roundCommands` → `npc/index.ts` → `utility-v2.ts` → shared utility functions. The separate tech/channel/sector helpers are direct-import unit-test targets, not registered runtime stages. Harness consumers are `beta-common.ts`, `beta-npc-strength.ts`, `experiment-cli.ts` and the existing player in `match.ts`. Regression handoffs include `test/npc/spread-seats.test.ts`, `test/npc/utility-v1.test.ts`, `test/npc/utility-v2.test.ts`, `test/npc-tech-policy.test.ts`, `test/npc-channel-risk-policy.test.ts`, `test/npc-sector-policy.test.ts`, and the utility-dependent conformance/performance goldens. Existing fixtures and package exports are unchanged; no new export is required by this diagnosis.

## 1. Why every profile chooses new_urban-C19

### Spreading exists, but utility-v2 throws its input away

- `packages/sim-core/src/run-round.ts:10–31` counts the player's pick and each subsequent NPC pick in `taken`, then passes that map to `pickNpcSetup`.
- `packages/sim-core/src/npc/index.ts:22–24` forwards it to the selected model.
- `packages/sim-core/src/npc/utility-v1.ts:56–68` uses crowd in the score, first chooses from seats occupied by exactly one company, otherwise seats below two companies. This is T87's lonely-seat-first rule, not a strict globally-minimum-occupancy rule.
- **`packages/sim-core/src/npc/utility-v2.ts:43–44` does not accept/forward `taken`: it explicitly calls `pickUtilitySetup(..., undefined, npcParams)`.** All candidate counts become zero. `state.publicSignals` is empty at setup (`setup.ts:27`), so observed competition is also zero. The seven picks are scored independently.

This is **intentional in the current Beta implementation**, not an unnoticed argument typo: the comment says unlocked choices are private; `test/npc/utility-v2.test.ts:103–118` requires Beta to ignore secret occupancy and contrasts utility-v1's response. T87 tests use utility-v1 (`test/npc/spread-seats.test.ts:17–20,32–49`), so they do not protect Beta spreading. The requirements conflict: preserve the user’s spreading decision, but do not casually expose simultaneous hidden picks to an NPC. Coordinator approval of the public/allocator boundary is needed; silently forwarding secret picks is not a complete fairness fix. GDD §4.5 also hides choices until lock (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md:241–247`).

### The setup score rewards the largest absolute pack margin, not attainable business profit

`utility-v1.ts:47–60` computes:

```text
margin = maximum over every SKU and supplier of (wholesale − supplier cost − logistics)
score = compatibleOutlets × (max(0, margin) + shareWeight) × setupOutletWeight
          / (1 + observedShare + crowd)
        + setupMarginWeight × margin + setupCreditWeight × outletCredit
        − setupRentWeight × regionalRent + uniform setup noise
```

Compatibility here is `outlet.storage === category.storage`, **not** the newer storage-capability flags. That understates cold/fresh alternatives in Beta; the new-region outlets have `storage: ambient` but explicit chilled/frozen/fresh capabilities (`packages/content/src/beta-regions.ts:88–104`). The score never uses category buying pattern/region-fit, household eligibility, pack footprint, likely volume or running wages. It does not read hidden cohorts, which is correct; the omission to repair is a useful **public** opportunity estimate, not access to hidden demand.

Arithmetic from content:

- C19-02 has wholesale **324,000**, cheap cost **233,280**, footprint **18**, expiry **730 days** (`packages/content/src/beta-industries-11-20.ts:67–72,201–204`). Logistics is **100/pack** (`an-phu-m1.ts:654`, inherited at `an-phu-beta.ts:241`). Its setup margin is **324,000 − 233,280 − 100 = 90,620 VND/pack**.
- This is larger than the next conspicuous large-pack alternative, C12-03: **224,000 − 161,280 − 100 = 62,620** (`beta-industries-11-20.ts:28–30,96–99`). The C01–C10 goods/supplier construction is at `beta-industries-01-10.ts:18–48,57–65`; its maximum margins are also below C19-02's. The setup proxy picks a maximum, not a demand-weighted basket.
- New Urban has **12 ambient-labelled outlets**, credit **320M each**, rent **2.8M/week**, hence **3.84B** summed outlet credit (`beta-regions.ts:31–42,88–104`). At empty setup, COST_LEADER's deterministic score is **12 × (90,620 + 1,300) × 300 + 400 × 90,620 + 0.02 × 3.84B − 0.4 × 2.8M = 442.840M**, plus noise in **[−1.5M, +1.5M)**. COVERAGE_BUILDER is **381.516M ±0.5M**; DIGITAL_OPTIMIZER is **462.354M ±1M**, from `utility-v1.ts:7–12`.
- In the same region, C19's 28,000 extra maximum pack margin over C12 adds **112M / 106.4M / 131.6M** to those three scores, respectively: `28,000 × (12 × 300 + setupMarginWeight)`. That dwarfs setup noise. Four extra profiles reuse/recombine these anchors (`utility-v2.ts:5–19`). They do not have independently learned Beta setup models.
- Central Market has the same 12-outlet/credit construction but **5.8M** rent. New Urban's deterministic advantage is just **3M × setupRentWeight = 1.2M or 2.1M**. COST_LEADER, and LEAN_OPERATOR with its inherited noise/rent mix, can therefore sometimes choose Central Market instead. **The four supplied matches do not prove New Urban is chosen on every seed.** The much larger C19-vs-other-industry advantage explains the common industry more strongly than it proves an unconditional common region.

### Is that a bad seat?

**Not intrinsically an invalid or obviously unprofitable seat; it is a bad seven-way allocation justified by an incomplete proxy.** New Urban has 24,800 households, high public purchasing power and low public local-supply rank (`beta-regions.ts:31–42`). But C19 has a narrow eligible audience. The following is offline diagnostic content arithmetic, **not information the NPC should be granted**:

`an-phu-beta.ts:25,51,74–80` gives New Urban eligible fractions **8% / 12% / 20%** for small diapers / large diapers / wipes, frequencies **0.5 / 0.35 / 0.5 packs per eligible household/week**. Raw weekly opportunity is therefore:

| SKU | Arithmetic | Packs/week before choice and constraints |
|---|---|---:|
| C19-01 | 24,800 × 0.08 × 0.5 | 992 |
| C19-02 | 24,800 × 0.12 × 0.35 | 1,041.6 |
| C19-03 | 24,800 × 0.20 × 0.5 | 2,480 |
| Total | sum | 4,513.6 |

These cohort-total expectations are encoded as milli-standard-units, not a promise of actual purchases or of deliveries to one company. Seven NPCs sharing this seat have only **4,513.6 / 7 ≈ 644.8 raw packs/company/week** at an equal split, before local supply, no-buy, price effects, wallets and stockouts; the actual split need not be equal. The setup score gives every NPC the same unshared opportunity proxy instead. Each starts with 12 partners; they are the **same** regional outlets, not 84 independent shops (`setup.ts:57–58`).

Base wages are **2×2M + 2×1.6M + 1×1.8M = 9M/week**, plus New Urban rent **2.8M**, or **11.8M/week** before other costs (`an-phu-m1.ts:637–661`; `an-phu-beta.ts:236–241`; `setup.ts:25`). High unit margins can still cover those costs, so crowding alone is not proof of inevitable losses. It does mean all NPCs contest one niche while the historical player gets an uncontested *company* seat in C01/C02 (local supply still competes). No runtime trace here quantifies how much of the win gap is caused by setup versus price or service.

## 2. Why prices sit at 110%

### Exact decision path

1. `utility-v2.ts:30–38` allows all seven profiles to choose 11000; BRAND_BUILDER merely excludes prices below 10000. Other differences primarily constrain cover: LEAN_OPERATOR 7, SERVICE_CHAMPION 14/21, BRAND_BUILDER and BALANCED 10/14, anchors 7/10/14/21.
2. `utility-v2.ts:45–46` calls `decideUtilityCommands` with `profilePolicy`. That causes **`utility-v1.ts:114–117` to discard all history except the immediately previous week**.
3. `estimateDemand` retains positive-sales rows with fewer than three stockout days; fitting requires **at least three distinct prices** (`utility-v1.ts:29–40`). With at most one row, the fit branch is unreachable. With one usable row `(p_last, sold)`, **q0 = sold / p_last^epsilon**, so forecast **q(p) = sold × (p/p_last)^epsilon**. With no usable row, it uses the positive fallback discussed below.
4. The priors are **−1.5 COST_LEADER/LEAN_OPERATOR; −2 COVERAGE_BUILDER/SERVICE_CHAMPION/BALANCED; −1 DIGITAL_OPTIMIZER/BRAND_BUILDER** (`utility-v1.ts:7–12`; `utility-v2.ts:5–19`). The clamp **[−8, −0.1]** limits elasticity, not price, and does not push these priors to 110%.
5. `utility-v1.ts:118–151` scores each price/cover with contribution, share reward, a per-pack-margin reward, low-price preference, carrying cost and a soft cash-reserve penalty. `utility-v1.ts:153–158` samples seeded softmax weights `exp((U − Umax)/tau)`, then emits `SET_PRICE_INDEX`. The command schema permits **9500–11000** (`packages/contracts/src/commands.ts:17,29`); this is a candidate ceiling, not an instruction to price at the ceiling.

### Arithmetic: shallow priors make high prices attractive even before the margin bonus

Ignoring capacity, rounding, share rewards and purchases for this derivative only, forecast contribution is:

```text
C(p) = q0 × p^epsilon × (W × p − c),  p = price index / 10,000
c = supplier cost + per-pack logistics
dC/dp has sign ((epsilon + 1) × W × p − epsilon × c).
```

For C19-02, **W = 324,000, c = 233,380**. With epsilon **−2**, the unconstrained optimum is **2c/W ≈ 1.4406**, outside the 0.95–1.10 grid. With epsilon **−1.5**, it is **3c/W ≈ 2.1609**. With epsilon **−1**, contribution is strictly increasing across the grid. Thus **all three anchor priors already favor 110% in this simplified C19 example**. This does not require an absent Beta input to become numeric zero.

A concrete counterfactual, **not an observed week**: suppose C19-02's forecast at price 100% is 100 packs and epsilon is −2. At 110%, forecast is **100 / 1.1² ≈ 82.64 packs**. Contribution changes from **100 × 90,620 = 9,062,000** to **(100 / 1.21) × 123,020 ≈ 10,166,942 VND**, gaining about **1.105M**. COVERAGE_BUILDER's low-price bonus forgone from 100 to 110 is only **500,000 × 1000/1500 ≈ 333,333**. Its additional margin reward gains **200 × (123,020 − 90,620) = 6.48M**, independent of that hypothetical 100-pack scale. Actual scoring aggregates the full basket and constraints, but the direction and scale of the bias are visible.

`marginWeight × weightedMargin / soldPacks` (`utility-v1.ts:149`) rewards **VND per pack**, not return on invested capital or warehouse footprint. Expensive packs make parameters trained on M1 categories especially non-portable. Six profiles showing a median at the ceiling is consistent with this mechanism; it does **not** prove every candidate draw, week or profile always selects 110%. COVERAGE_BUILDER has the largest anchor temperature **1.1M** versus COST_LEADER **0.8M** and DIGITAL_OPTIMIZER **0.25M**; broader cover choice, liquidity and stochastic softmax can also affect the price distribution. No claim that temperature alone explains its precise reported 10937 is possible without the traces.

### What Beta input is missing?

**Missing usable learning/opportunity inputs, not a missing field default that forces the price.** The fit cannot see a price-diverse, legitimately entitled history window, and the forecast does not model the observed competition/supplier allocation response. It intentionally avoids hidden `content.cohorts`/`content.market`; tests enforce this (`test/npc/utility-v2.test.ts:77–105,123–131`). C19 consumer sensitivity is **80000** and supplier allocation beta defaults to **25000** in the actual market (`an-phu-beta.ts:103,113,150–160`; consumer weighting at `market/models/choice.ts:223–231`; supplier allocation at `market/reorder.ts:99–101`). Neither is the NPC's learned elasticity, and simply copying hidden market coefficients would violate fair information. Nor does a price-weight coefficient equal total realized demand elasticity under finite stock/no-buy/competition.

The prior table was trained on **12-week logit-v2 before T114/T115**, not this 52-week Beta engine (`docs/model/npc-utility-v1.md:255–292`; `docs/tasks/T261.md:5–9`). Fix the unreachable learning path and public opportunity inputs first, then let **T261** tune prior/weights/temperature on training seeds. Do not lower the legal ceiling or weaken consumer price response merely to make NPC diagnostics look diverse.

## 3. What NPCs actually do in Beta

`roundCommands` calls only `decideNpcCommands` and validates the resulting draft (`run-round.ts:35–42`); the registry dispatches utility-v2 (`npc/index.ts:11–14,27–29`). Its full output path is `utility-v1.ts:158–184`:

| Capability | Actual registered behavior | Implemented but disconnected / missing |
|---|---|---|
| Pricing | One global `SET_PRICE_INDEX` chosen weekly. | No SKU/use-group, regional or online price strategy. |
| Replenishment | Manual `PLACE_PO`; own lots, pending POs, recent sell-out and open GT requests; integer MOQ/cash/space limits. | No ERP auto-replenishment configuration; no lead-time-aware supplier choice or daily service forecast. |
| GT service | Delivery limits for every partnered cluster × category SKU, capped by current open requests and warehouse staff capacity. | No DMS expansion, assignment, discount, contract or cross-region strategy; no proactive limit based on orders not yet present. |
| Staffing | At most one warehouse hire and one sales hire per week, only if estimated incremental throughput contribution covers recurring wage and cash covers the payback reserve. | No admin/expert/manager/executive hiring, layoffs, wage/KPI/retention/training policy, transfer or HRMS automation. |
| Technology | **No shop commands emitted.** | `decideNpcTechCommands` is a real tested planner, not an empty stub, but has no runtime caller. |
| Owned/online channels | **No opens, prices or channel-mix commands emitted; remains GT.** | `decideChannelRiskCommands` can propose these, but has no runtime caller. |
| Risk/data | No insurance, cards or data-tech acquisitions through the registered policy. News adjustment exists only when events are on. | Standalone risk helper needs legal-target/validator access and explicit measured card tuning; the R13 stationary arm removes risks anyway. |
| Sector/region switching | **No switching or alternative evaluation.** | `decideNpcSectorCommands` is standalone and needs comparable public contribution/cost facts; region expansion is also absent from utility output. |

Source search found the three standalone function names only at their definitions inside `packages/sim-core/src`, with no callers in `server/src`; package `src/index.ts:6` exports the ordinary NPC entry points, not those helpers. Direct tests importing helper modules do not prove runtime registration. Tech/channel state being initialized (`setup.ts:29–41`) does not make an NPC use it.

### Replenishment: no exact zero trap, but still a weak supply model

**R12's precise failure does not carry over.** `utility-v1.ts:103–117` uses, per SKU:

```text
baseline = max(own recent retail packs sold + open GT request packs,
               opening warehouse packs in week 1,
               partnerOutletCount × 10)
```

With 12 partners and three SKUs, a zero-sales/no-orders/no-stock week gives **120 packs/SKU, 360 total** as fallback. Zero-sales history is excluded by `estimateDemand`, so it cannot turn that fallback into a zero q0. Even at 110% and epsilon −2, forecast is **360 / 1.21 ≈ 297.5 packs/week**. With cash/space and a legal supplier, `ceil(q × cover/7) − stock − pending` generates a positive target and MOQ-bounded POs (`utility-v1.ts:128–139`). This is unlike the old player's target of zero from zero deliveries (`docs/reviews/r12-beta-balance.md:41–59`). It is not a guarantee of recovery when cash, capacity or MOQ prevents purchasing.

Remaining weaknesses:

- A **usable positive but heavily supply-constrained** previous-week row can still anchor q0 too low; the 120-pack floor applies to baseline/fallback, not a minimum applied to every fitted q0. Stockout filtering does not estimate lost demand. Censoring is based on days when existing own shelves exhaust (`round.ts:843–846`), not a complete count of all absent offers.
- Per-SKU allocation uses the baseline, but total demand uses only one week's belief. Sold/open quantities are constrained by service, competition and availability; they are not unconstrained demand.
- First matching supplier/offer wins (`utility-v1.ts:109–111`). For C19 this is **cheap, five-day lead**, not balanced three-day or fast two-day (`beta-industries-11-20.ts:201–214`). The candidate assumes `supplied = min(q, stock + pending + newQty)` without ETA scheduling (`utility-v1.ts:141`). A pending future PO is counted as available; cover does not separately protect the lead time plus weekly review interval.
- Current obligations are deducted through `availableCash` (`validate.ts:213–223`), then rent and later POs are reserved (`utility-v1.ts:94–99`). Profile safety reserve is a **soft utility penalty** for purchasing (`:150`), not a universal hard prohibition on spending below it. Do not interpret 0% observed bankruptcy as proof that these reserves are calibrated.
- GT limits use **opening requests only** (`utility-v1.ts:159–162`). If a cluster/SKU has no opening requests, its limit is zero that week; requests generated during the week can wait until the next decision. That creates a service lag, not the same permanent zero-PO state. Opening GT uses one trial pack/SKU/outlet (`setup.ts:97–102`); stocked warehouse and stocked shelves are different things.

### Staffing: present, but ordinary Beta setup gives sales hiring no reason to trigger

`utility-v1.ts:165–182` compares predicted before/after throughput and reserves `safetyWeeks × fixed + paybackWeeks × wage`. Initial sales capacity is **2 × 8 = 16 outlets/day**, above **12 partners**; this policy never expands partners or opens staff-consuming stores. Adding sales staff therefore changes neither forecast served fraction nor contribution: **incremental contribution = 0 < 2M wage**, so ordinary autonomous Beta NPCs do not hire sales staff. This statement concerns this fixed-partner autonomous path, not an externally modified/takeover company.

Warehouse hiring is reachable in code only when forecast weekly throughput exceeds existing capacity (**2 × 1,250 × 7 = 17,500 packs**) and incremental margin/cash tests pass. It is not a fixed profile headcount purchase. The selected C19 niche's raw total opportunity is only ~4,514 packs/week even before seven-way sharing, so hiring is not an obvious fix for these NPCs; a measured command trace is needed to claim later hire counts. No W1 warehouse hire is expected from the existing calculation either: opening C19 packs are at most **17,401,263 / 19,440 < 896**, so summing `max(stock, 120)` across three SKUs is below **1,256**; even the strongest low-price prior multiplier gives less than **1,256 / 0.95² < 1,392**, well below 17,500. The equal-value opening target is documented at `docs/content-beta/decisions.md:57`; 19,440 is C19's cheapest pack cost.

### Why merely wiring a helper is insufficient

- **Tech:** `npc/tech-policy.ts:29–32,43–49,86–90` requires owner-visible gross weekly benefit estimates; missing estimates are zero. It assesses next-week activation, fees, payback and affordability through the same lifecycle. It can buy/direct-buy, equip/swap, pay arrears and reroll (`:94–174`), but no upstream estimator currently supplies these facts to the registered NPC. Connecting it with an empty estimate list will normally buy nothing. Buying DWH/Forecast also needs legitimate business/research context, not free access to old companyHistory.
- **Channels/risk:** `npc/channel-risk-policy.ts:42–71,82–123` validates each *cumulative* base-plus-additions draft. It can open legal sites/channels and uses an explicitly shortcut **equal split** across GT/owned/marketplace/D2C (`:114–120`): e.g. four usable channels get 2500 bps each, not a measured return optimum. Tech gates and staff still apply. Insurance and cards are conditional (`:125–165`); missing `cardTuning` explicitly prevents attacks (`:135–139`). In this historical risk-off experiment, risk inactivity is expected, not a cause to repair by turning hazards on.
- **Switching:** `npc/sector-policy.ts:62–94` explicitly says upstream comparable estimates are needed before integration. It compares incremental contribution after downtime, foregone contribution, investment and liquidation loss, with cash/storage/cooldown checks. Passing empty candidates means no pivot. GDD §4.5 requires comparing stay/region/channel/segment/sector alternatives, not only having a tested standalone switch evaluator (`GDD:247`).

A real player can use legal shop purchases to unlock channels, price eligible online goods, expand/allocate DMS, improve staffing with HRMS, and pivot when an alternative pays back. The historical **harness baseline and grid player do none of those either**: this result is not a human-versus-fully-digital-NPC comparison. Absence of advanced policies limits full-Beta competitiveness but is not, by itself, an isolated explanation for losing to this GT-only player. ERP loans/supplier credit are unavailable in this content to both sides (`an-phu-beta.ts:252`; `decisions.md:49`), so not taking loans is not an NPC-specific omission.

## 4. Is measurement fair, and what should Modal run next?

### Profit, ties, ranks and profile populations

`packages/test-harness/src/experiments/beta-npc-strength.ts:13–35` sums 52 weekly ledger profits per participant, awards **1/k** for a k-way tie at the maximum, and averages profile wins **only on the baseline player arm**. This is a coherent **profit-leader** metric, not cash, revenue or retail share. The expense-account selection is at `beta-common.ts:111–119`. Canonical `finalRank` is recorded separately (`beta-common.ts:146`) but not used in this strength summary. GDD final score is weighted equity/profit/map-wide share/resilience with insolvency priority and deterministic tie-breaks (`GDD:736–740`); decisions retain 45/30/15/10 (`decisions.md:32,48`). Report both profit wins and canonical W52 rank/score wins; do not silently redefine either historical metric.

**The requested target population must be corrected before acceptance.** In these matches each of seven profiles appears exactly once. Split ties ensure:

```text
player win share + sum(seven NPC profile win shares) = 100%.
7 × 15% = 105%, before allocating any player wins.
If player wins 20–40%, mean NPC share can only be (60–80%)/7 = 8.57–11.43%.
```

Consequently the old **15–40% per profile minimum is mathematically impossible in a simultaneous seven-NPC population**. It came from the four-company experiment (`docs/model/npc-utility-v1.md:41–46`). `docs/beta-gates.md:36,109` requires both a balanced four-player experiment and an eight-seat adaptation; current `beta-common.ts:208` already identifies the seven-profile bounds as “to measure.” T263/coordinator must approve feasible eight-player bands or measure the old bands in a separately balanced four-company schedule rotating profiles. No new numeric floor is approved by R13. Player 50% and frozen-candidate 100% still warrant investigation, independently of this impossible floor.

### Four baseline matches, not thousands of independent weeks

The grid is **4 prices × 3 covers = 12 arms** (`beta-common.ts:245–246`). The supplied run therefore contains **2 seeds × 2 seats × 12 = 48 simulated matches**, but:

- baseline player and each NPC profile have only **2 × 2 = 4 appearances** in the strength table;
- selected-best win rate also uses only four already-simulated matches;
- 52 weeks × eight companies × 48 matches produces **19,968 weekly company rows**, not 19,968 independent win trials;
- seats and arms sharing a seed are paired/correlated; there are only **two distinct seed values**.

The supplied percentages are **2/4 baseline player win-equivalents, 1/4 COVERAGE_BUILDER and 1/4 BALANCED**. Fractional ties mean these need not be outright-win counts. Zero bankruptcies is **0/4 per profile**; even an optimistic independent-binomial one-sided 95% upper bound is **1 − 0.05^(1/4) ≈ 52.7%**, nowhere near proof of ≤2%. Current bankruptcy telemetry is canonical insolvency, not the older cash-negative/wage-debt definition (`beta-common.ts:134–142`; `beta-npc-strength.ts:18–20,33–35`). Include unpaid mandatory obligations separately. Price is a median of per-appearance 52-week medians, not necessarily one pooled weekly median.

`beta-npc-strength.ts:5–11,27–28,37` selects the per-seat grid arm by **greatest median player profit on the same seeds** and then reports wins on those seeds. This is **in-sample adaptive selection**, not a held-out best-plan success estimate; it does not even maximize win rate directly. Freeze the seat-specific choice before evaluating new seeds. Four selected-arm wins do not establish a 100% population win probability.

The historical player still uses `playerCommands` and its R12 delivery-feedback problem. Current support for `servicePlayer` does not automatically update NPC strength: `priceCoverArms()` omits `player`, `beta-common.ts:103–104` falls through to the old policy, and `experiment-cli.ts:24–38` restricts `--player service` to `beta-balance`. Decisions now require competent-player **balance** measurement (`decisions.md:66–68`); H should add explicitly labelled legacy-versus-service NPC comparisons, not relabel the historical baseline. Repairing the player may make NPC-relative strength worse, so a fair baseline is not a promised NPC improvement.

### Cheapest useful sequence — recommendations only, no job launched

1. **Prerequisites without a balance sweep:** H must fix/confirm R12's strict setup-pick metadata projection (`r12-beta-balance.md:33–39`), expose the staged arm selection below, and log proposed/accepted/rejected NPC commands and own demand/capacity reasons. Freeze accepted engine/content/policy/player versions. One seed × one seat × one baseline through W52 confirms completion, **not strength**. If testing a single proposed policy fix, pair old/new at identical seed/seat/player: **two matches**, or **four** for the two historical seats. Inspect setup and weekly decisions; do not run twelve arms to test an argument-forwarding fix.
2. **Limited held-out strength diagnostic:** predeclare **50 seed values disjoint from all training/selection**, the two historical seats, competent baseline policy, and the fixed historical challenger mapping (industrial 110/14, residential 110/21). Run **50 × 2 × 2 arms = 200 matches**, not a new grid. This gives **100 baseline appearances per profile**, 100 challenger observations and 50 seed clusters. Use paired seed-cluster intervals for changes; show per-seat results, ties, insolvency/obligations and canonical ranks. These challengers are frozen historical candidates, **not proven optima on the new engine**. If the baseline is changed to service, use the same named service ordering for baseline and challenger, retaining a separately labelled legacy comparison where needed.
3. **Be explicit about precision:** even 100 independent Bernoulli trials have worst-case approximate 95% half-width **1.96 × sqrt(0.25/100) = 9.8 percentage points**; seed clustering can widen it. With 0/100 independent bankruptcies, the one-sided bound is **2.95%**, so this diagnostic cannot certify ≤2%. At least **149 independent zero-failure trials** are needed for that elementary bound to fall below 2%; clustered multi-seat appearances are not automatically independent trials. A point estimate close to a gate boundary requires more evidence, not a rounded PASS.
4. **Acceptance is a separate, larger budget:** B-1 still requires **2,000 matches**, four-player interpretation plus declared eight-seat adaptation, and the NPC row requires every playable region/industry (`beta-gates.md:36,109,120–124`). Let **S** be the frozen list of eligible seats respecting storage; do not assume all 100 region×industry pairs are eligible. A balanced baseline covering all seats needs at least **S × ceil(2000/S)** matches; adding one frozen challenger per seat roughly doubles that. For illustration **only if S=100**, 20 seeds × 100 seats × baseline = 2,000, or 4,000 with challenger; just 20 seed clusters may still be too imprecise. A two-seat/50-seed diagnostic is not full-Beta PASS and cannot replace the four-player case without approval.

**Tooling/cost implications:** the current NPC CLI always runs the 12-arm grid and its summary validates expected arms (`beta-common.ts:227–233`; `beta-npc-strength.ts:5`). It has no frozen-plan map, four-player selector or NPC service-player option. The 200-match diagnostic requires an H-owned small staged runner/summary; **`--seeds 50 --seats 2` today costs 1,200 matches**, six times as many, still using the old player. Defaults start seed values at 1 (`beta-common.ts:42–46,70–71`), overlapping the prior 1…25 training range; increasing seed count alone is not holding out seeds. Record explicit disjoint ranges/lists and never select a better plan on the holdout.

The Beta run loop is serial (`beta-common.ts:164–181`); allocating many Modal cores does not make it the parallel legacy tuner. Use a right-sized pilot or explicit deterministic seed/seat shards, unique output directories and merged complete observations. The Modal wrapper ships **`git archive TC_REF`**, not the dirty worktree, and records the archive SHA (`scripts/modal/tune_npc.py:24–35,81–91`). Preserve that SHA with content/policy hashes even if in-container git revision is unavailable. CSV/manifest writing follows full experiment completion (`experiment-cli.ts:48–64`), so bounded shards avoid losing an entire long diagnostic. Use pilot elapsed time for cost projection; no measured dollar/runtime quote is claimed here. Do not launch the 2,000-match stage just because a small pilot completes.

## 5. Ranked fixes, ownership and golden/replay impact

These are **requests**, not modifications made by R13. Algorithm repairs precede parameter tuning. All runtime changes must be opt-in/versioned: `BETA-COMMON.md:6` requires old saves to replay byte-identically, not just convenient re-pinning. Even changing setup affects deterministic replay from the original setup inputs. A new model id needs contracts/coordinator approval; do not silently mutate the historical meaning of utility-v2 or the shared legacy functions.

| Rank | Classification and concrete field/file | Owner / required proof | Golden impact if adopted |
|---|---|---|---|
| 0 | **Measurement blocker:** reconcile seven simultaneous profiles with 15% minimum; distinguish profit leader from canonical winner; freeze held-out plans/seeds and competent player. `beta-npc-strength.ts` summary, `beta-common.ts` arms/manifest, CLI; `docs/beta-gates.md`. | **H/T260 + coordinator/T263**. Tests for split ties, sum-to-one, appearance denominator, frozen plan selection, seed exclusion, old/service labels. Do not change a target without approval. | Reporting/threshold changes alone: **no engine golden changes**. Changing a harness strategy changes that experiment's trajectories, not historical engine behavior. |
| 1 | **Setup policy/requirements conflict:** restore approved spreading in the Beta path at `utility-v2.ts:43–44`, with an approved public aggregate/placement boundary, not access to secret human picks. | **N/T272/T258 + coordinator**, shared orchestration **E** if required. Reach registry, server/harness setup and tests; retain secret-input privacy and add Beta multi-seat occupancy regression. | **Yes**, new-policy setup and downstream Beta hashes; legacy replay unchanged through versioning. Current Beta ignore-occupancy assertions must be deliberately superseded, not left contradictory. |
| 2 | **Unreachable learning branch:** one-row `visibleHistory` at `utility-v1.ts:115–117` cannot satisfy `estimateDemand`'s ≥3-price condition at `:37`. | **N + research/tech owner**. Use legitimately entitled DWH history or an explicitly approved bounded belief representation; test both sufficient-price learning and no-DWH privacy. Do not just expose all 12 stored rows. | **Yes** for new opt-in learning policy; no legacy changes. |
| 3 | **Missing runtime composition:** wire `tech-policy.ts`, `channel-risk-policy.ts`, `sector-policy.ts` through a versioned registered decision path with shared cash/command reservations. Supply owner-visible tech ROI and comparable stay/channel/sector estimates. | **N/T224/T247/T258**, **E/T240/T241/T256** integration, coordinator exports/versions. Add a small registered-path fixture proving profitable legal buy/equip/channel/pivot actually reaches the combined validator; cover cash contention and 50-command limit, not only direct helper tests. | **Yes**, new-policy Beta trajectories; helpers/exports with no new invocation have no effect. Risk-only changes do not explain a risk-off baseline. |
| 4 | **Supply policy:** replace first-offer selection / arrival-blind `supplied` at `utility-v1.ts:109–111,128–145`; retain a recovery/service estimate after constrained weeks and account for lead time + review interval. | **N**; **H/T260** trace support. Small zero-sale, censored-positive-sale, late-PO and fast-vs-cheap fixtures with MOQ/cash/space conservation. GT limit lag must be tested with requests generated midweek. | **Yes** for new-policy PO/delivery sequences. No category-name engine branches or weakened validators. |
| 5 | **Setup model defect:** maximum absolute pack margin and literal storage equality at `utility-v1.ts:49–59` ignore footprint, audience and capability. Use measured public attainable-contribution/fit information and the approved capability rule. | **N + D/T262** public facts; **contracts/coordinator** if boundary fields are needed. Paired setup tests with pack-size-equivalent alternatives, cold-capable outlets and identical hidden cohorts. Keep full economy calibration separate. | **Yes** for new-policy picks; new content facts alone may change serialized content/hash, so version and record them. |
| 6 | **Parameter tuning, not a wiring fix:** Beta priors, `marginWeight`, `shareWeight`, `lowPriceWeight`, `tau`, safety/payback/cover and setup weight/noise scales. `NPC_PARAMS` anchors and `BETA_NPC_PARAMS`/`profilePolicy`. | **T261** training-seed tuning after ranks 0–5 stabilize, **T263** independent holdout. Existing T261 brief owns values/golden freeze, not hidden policy redesign. Measure all seven effective parameter objects; derived profiles copy anchor values at module initialization. Preserve historical parameter semantics via the coordinator's versioned policy plan. | **Yes**, utility-dependent hashes under the new freeze. **Never** re-pin rules-v1/legacy arrays to hide a replay regression. |
| 7 | **Content calibration, only after competent policies:** audience/price/cost/capacity and public opportunity fields, not arbitrary NPC subsidies; loans only if justified for both humans/NPCs. `packages/content/src/beta-*`, `an-phu-beta.ts`. | **D/T262**, coordinator approval. Follow R12 order: policy → throughput → opening stock → fixed costs, with a written arithmetic rationale and G1 recheck. No numeric content change is calibrated by these four matches. | **Yes** for newly versioned content; old saved content must remain reproducible. |

The cheapest high-value first check is **setup allocation**, followed by exposing the unreachable history branch and registered-policy command coverage in small fixtures. Do not spend another full price/cover sweep trying to tune around disconnected capabilities or an impossible profile floor. Do not conflate successful deterministic re-pinning with successful balance acceptance.

## Verification and known limits

- **Tests run: none. Summary: not run — documentation-only, read-only task.** No package source, test or fixture was changed; package tests/typechecks were not run against another worker's engine work. R13 explicitly forbids matches and experiments. No Modal job, tuning, full/slow suite, dependency install, commit or push was run.
- `git diff --no-index --check /dev/null docs/reviews/r13-beta-npc.md` completed with no whitespace diagnostics; path-scoped status shows only this new report for the owned path. This is a static document check, not a package test.
- Static source tracing, direct content arithmetic and read-only git comparisons support the mechanisms above. Existing test assertions were **read, not executed**. No generated weekly sales, PO/hire counts, rejected-command totals or causal effect sizes are claimed.
- R12's failed setup and diagnosis are companion evidence, not a new R13 reproduction. No raw d5abad5 CSV/manifest was recomputed. The dirty checkout and historical snapshot are not interchangeable.
- Exact future profile bands, public setup occupancy semantics, legitimate history/ROI estimates and full-budget precision remain coordinator/owner decisions. Nothing here marks NPC strength, B-1 or full Beta green.

## Final report / requests

**Task:** R13 read-only Beta NPC weakness diagnosis, answering setup, ceiling pricing, actual capabilities, measurement and ranked fixes.

**Files changed:** new `docs/reviews/r13-beta-npc.md` only.

**Tests run and result:** **Not run (read-only documentation task; matches/experiments prohibited).** No passing test summary is claimed.

**Known limits:** static diagnosis plus supplied four-match historical evidence; no new runtime traces or calibrated fix effect; concurrent source work; eight-seat target adaptation unresolved.

**Requests to other owners:** coordinator/T263 approve feasible target population and privacy-preserving spreading semantics; N/E repair/version setup, learning and runtime composition; H/T260 provide competent-player/frozen-plan held-out diagnostics and command traces; T261 tune only after policy stabilization on training seeds; D/T262 tune content only after those policy fixes. Coordinator owns any exports/schema/version changes and Modal expenditure. **New exports required by R13: none.**
