# Market dynamics plan — price response, seasons, random events

Asked by the lead on 2026-11-27. Goal: the wholesale price a player sets must change sales and revenue, and demand must move with the calendar (year-end vs. start of year) and with seeded random events (weather, epidemic, downturn…).
Second goal (same day): market behaviour must be a **swappable model** so the algorithm can be replaced later and the game can serve as a research tool. Rules and steps for that: `docs/ENGINE-INTEGRATION.md`.
Status (2026-11-28, end of session 4): **Days 1–4 done; gates G1, G2 and G3 pass.**

| Gate | Result | Evidence |
|---|---|---|
| G1 price response | PASS | `price-response --seeds 8`: v2-base packs fall at every step, arc elasticity −2.85 (T78 content) |
| G2 balance | PASS 6/6 | `g2-balance` 50 seeds (T78): capacity ≥ 1.87×, fill 63–89%, positive W6–12 in all 8 seats, max margin 24.98%, optima at 100/105 in every seat, NPC wins ≤ 1.75% |
| G3 demand drivers | PASS 6/6 | `g3-events` 50 seeds (T61): determinism, events-off = G2 hashes, every demand-side event moves sell-out the stated way on ≥ 90% of firing seeds, clamp, quiet weeks 1–3, no future news |
| G4 information has value | FAIL (G4.1, above band); PASS (G4.2) | T65d recheck after T82, 50 paired seeds × 12 weeks, events on, logit-v2, industrial/C07, neutral outlet capacity: WARNING fraction 0.25: 39 wins / 10 ties / 1 loss, 78%; softening the WARNING fraction to 0.125 gave the same 39 / 10 / 1 and was reverted (measured on a tree that also had T112 in progress; re-measure after T112) (target 55–70%, ties in denominator); stopped after the permitted single softening. A concurrent T112 planner correction landed between runs, so they are not a controlled comparison; recheck after integration. Final rule keeps 14-day safety cover, adds at most 7 UP days capped by public weeksLeft×7 minus supplier lead, weights WARNING buffers by 0.125 (zero countdown means unconfirmed), and sets confirmed UP/DOWN prices to 105/95% for active EVENT or SEASON with ≥3 weeks left, cancelling conflicting directions and resetting on expiry or disqualification, without schedule access; ignore remains price 100%, cover 14. Median profit: baseline reads-news 172,247,400; softened 171,915,200; ignore 161,194,200 VND. Softened median W12 share: reads-news 58.21%, ignore 57.53%. G4.2 passes both runs; median paired W12 share folds: β×0.8 1.0374×, β×1.2 1.0564×, demand×0.8 1.2165×, demand×1.2 1.0616× (all ≤2×). T65c before T82: 36 / 10 / 4, 72% for both season thresholds ≥2 and ≥3 weeks; original T65: 12 / 22 / 16, 24%. Evidence: `packages/test-harness/results/g4-information/rows.csv` + `manifest.json` (softened run). |

Done: T52–T57, T58 (shipped as contracts **0.7.0**: 0.5.0 and 0.6.0 went to T77 markup/β and T79 NPC history), T59, T60, T61, T62, T63, T64; extra: T77 (outlet markup + per-category β in content), T78 (G2.5), T79/T80 (NPC `utility-v1` + simulated-annealing tuner), T81 (one `runRound` for server and harness), T83 (new server matches play with events on). Remaining: T65 research pack (G4), T66 per-category constants (markup table fallback still in `reorder.ts`).

Scope note: `docs/PLAN-M1.md` lists hazards as LATER. This plan pulls the **demand side** of GDD §8.1 / §8.4 and the seasonal factor of GDD §4.2 step 1 forward as slice "M1.5". Tech shop, own stores, online channel, new categories stay LATER.

## 1. What was measured (why the order below)
Industrial · C07 · player cover 14 days · 8 paired seeds · 12 weeks · only the player's price index changes. Medians, player only. Scratch scripts, not in the repo yet (T52 adds them).

| Content variant | 95% | 100% | 105% | 110% | Reading |
|---|---:|---:|---:|---:|---|
| Base — packs sold | 56,288 | 63,432 | 60,095 | 56,184 | No price effect; shelves empty every week |
| Base — 12-week profit | −141M | −123M | −102M | −82M | Raising price is free money |
| Outlet credit + shelf ×5 — packs sold | 106,632 | 106,632 | 106,632 | 106,632 | A second, company-side ceiling binds (not identified; warehouse 12,000 units is the suspect) |
| Households ÷20 (supply > demand, 3–5k packs left on shelves) — packs sold | 23,828 | 22,891 | 23,196 | 23,372 | **Still no price effect with spare stock** |
| Households ÷20 — player share | 52% | 49% | 49% | 49% | |

Two separate problems:
1. **Supply ceiling.** Demand (118,800 C07 units/week in the industrial region) is several times what 6 outlets can take in (credit 134M/week, 6,200 shelf packs) — everything delivered sells.
2. **No price response even with enough stock.** Causes read from the code, not yet isolated one by one:
   - no outside option: no local supply, no "do not buy" (`market/README.md`), so category volume is fixed;
   - weights are normalised to the best offer (`market/allocation.ts:41-45`), so the price *level* has no effect, only the ratio between offers;
   - shelf lots carried into a new week are repriced to the SKU reference (`round.ts:83-86`);
   - an outlet splits its order between suppliers with β = 1 (`market/reorder.ts:66`), far weaker than the consumer β 1.8–2.5;
   - market memory (deferred demand, wallets, remainders) is dropped every week (`round.ts:100`).

So the content rebalance that `docs/PROGRESS.md` lists as D3 step 1 must come **after** the engine reacts to price; otherwise the numbers are tuned against a model where price does nothing.

## 2. Gates
| Gate | Passes when (paired seeds, An Phú, default plan unless noted) |
|---|---|
| **G1 price response** | Units sold fall at every step 95 → 100 → 105 → 110%; arc elasticity 95→110 between −3.5 and −0.7; a single seller facing only local supply also loses units when it raises price; 1,000-seed sweep still 0 invariant violations |
| **G2 balance** | Channel capacity ≥ 1.2 × reachable demand in every open region × category; player fill rate 60–90%; a sensible plan has a positive median weekly profit from about week 6; best plan ≤ ~25% net margin; the profit-maximising price index lies strictly inside 95–110%; no NPC profile wins > 40% (GDD §12.5 B-1) |
| **G3 demand drivers** | Same seed ⇒ same calendar and events; events off ⇒ results identical to G2; each event moves sell-out of its target category in the stated direction on ≥ 90% of seeds; combined modifier stays inside its clamp; no event in weeks 1–3; client state never contains a future event |
| **G4 information has value** | A scripted player that reads warnings beats the same player ignoring them on 55–70% of paired seeds; GDD §12.5 B-5 (β, demand ±20% does not move share more than 2×) |

## 3. Design (smallest version that reaches the gates)

### 3.0 Model seam first
The seam is built **before** the price fix, so the fix is the first model written against it and the old behaviour stays as a baseline to compare with.
- `MarketModel = { id, sellOutDay, outletReorderDay, claims }`; a registry in `sim-core/src/market/models/`; `resolveWeek` picks the model named in `MatchConfig.marketModel` (default `logit-v1`, so old saves replay unchanged). Server and web do not change.
- Today's code becomes `logit-v1`. The fix in 3.1 is `logit-v2`: **one implementation with options, v1 = options off** — no copied file, and switching a mechanism off for an ablation (GDD §12.5 B-4) is free.
- Split of duties: the runner owns stock, ledger, credit, local supply and the event modifiers; the model owns buyer choice, stock-out behaviour, outlet ordering and its own memory. Seasons and events therefore work with any model.
- One conformance suite in the harness runs on every registered model.
- The default model changes to `logit-v2` only when G1 passes; the lead records it in `docs/PROGRESS.md`.

### 3.1 Price response
- **Anchored utility + no-buy.** Offer weight = `exp(−β·ln(shelf price / SKU reference))` without normalising to the best offer; a constant no-buy weight per category from content. All sellers raising price now loses volume.
- **Local supply.** Content declares per cluster × category: price (bps of reference shelf price) and daily capacity. The runner adds it each day as shelves of a `local` pseudo-seller: no lots, no ledger, counted in the share denominator (GDD §4.2 "Thị phần"). Capacity is finite, so it also caps how much a stock-out sends to rivals.
- **Memory.** A shelf lot keeps its shelf price; market carry lives in `MatchState`.
- **Outlet side.** Supplier split β moves to content and is calibrated in the rebalance.
- **Report.** Adds demand-served rate per cluster × SKU so "70% share" is not read as "70% of the market served".
- Not now: two-tier outlet-then-product choice with distance and brand (GDD §4.2), pantry stock. Stays LATER; `market/README.md` keeps the list.

### 3.2 Demand drivers: one modifier layer
One pure function per day returns, per cohort × category, three integers in bps: **demand**, **budget (envelope)**, **price sensitivity**; plus supply-side values for the runner (supplier cost, lead time, delivery capacity, logistics cost). `sellOutDay` gets them through one new optional seam field; with no modifiers it behaves exactly as today.

Sources, multiplied then clamped (start with 50%–200% per metric, GDD §8.1 "ceiling"):
- **Season calendar** — deterministic, public from SETUP. A match gets a start week of the year (seed picks one of the scenario starts declared in content; tester can force it), so a 12-week match is "before Tết", "hot season", etc.
- **Random events** — one seeded schedule per match from its own RNG stream (`seedFor(seed, 'events', 0)`), computed by a pure function, never stored in client-visible state. GDD rules: about one notable event per 3–5 weeks, none in weeks 1–3, 1–3 weeks long, tied to region and category, warning one week ahead that is right about 70% of the time, all companies in the area hit alike, NPCs read the same public news.

Event and season definitions are **data** in `packages/content` (id, name, scope, phases, effects), each with a row in `docs/seed-rationale.md`. Stockpiling is modelled as an event shape (surge → dip), not a pantry. `// shortcut` until the pantry of GDD §4.2 step 5 exists.

### 3.3 First content set (all numbers are game assumptions to tune at G3)
| Kind | Driver | First effects |
|---|---|---|
| Season | Year-end bonus + Tết run-up, then post-Tết dip | Budget up; C01, C07, C16 demand up before; all down 2–3 weeks after |
| Season | Hot season | C01 up, C06 up |
| Season | Pay week (industrial) | Budget up in pay week, down the week before |
| Event | Heat wave | C01 up sharply, 1–2 weeks, one region |
| Event | Cold, rainy spell | C01 down, C07 up |
| Event | Epidemic wave | C16 and C07 up (hygiene, eating at home, stockpiling), budget down, sales staff capacity down |
| Event | Downturn / factory cuts orders | Industrial budget down, price sensitivity up |
| Event | Factory overtime | Industrial C07 and C01 up |
| Event | Food-safety scare | One category down 2 weeks |
| Event | Storm warning → storm | Stockpile surge, then delivery capacity down and budget dip (GDD §8.4) |
| Event | Supplier price rise / late supplier / fuel price | Unit cost up, lead time up, logistics cost up |
| Later | Viral trend on one SKU, local rival promo (local supply price down), power cut (chilled spoilage), wage pressure | After G4 |

Warm clothes and pharmacy need new categories; that needs the per-category constants now hardcoded in sim-core (stock-out splits, outlet markup, NPC category picks) moved to content — task T66, after G4.

## 4. Tasks (in order; everything touching `sim-core/src/round.ts` is strictly one at a time)
| Day | Task | Owner paths | Done when |
|---|---|---|---|
| 1 | **T52** experiment runner + `price-response` experiment + G1 test | `packages/test-harness/src/experiment*.ts`, `src/experiments/price-response.ts`, `test/price-response.test.ts`, `package.json` (script), `.gitignore` (`results/`) | `npm run experiment -- price-response` reproduces the §1 table and writes `rows.csv` + `manifest.json`; names the second supply ceiling; G1 test exists, skipped with a reason until T56 |
| 1 | **T53** contracts 0.4.0 (coordinator) | `packages/contracts`, `docs/contracts.md` | `MatchConfig.marketModel` (default `logit-v1`), `InventoryLot.shelfPriceVnd` (nullable), `MatchState.marketCarry` (default `{}`), content `localSupply` (default `[]`) + per-category `noBuyWeightBps` and `supplierBetaBps` (defaults = today's behaviour), report `demandServedBps`; old states and content still parse |
| 1 | **T54** model seam + conformance suite | `packages/sim-core/src/market/**`, `src/round.ts` (model lookup only), `src/index.ts`; `packages/test-harness` (`runMatch({ model })`, conformance tests) | `logit-v1` registered; state hashes for seeds 1–20 identical to before the change; conformance suite green; `docs/ENGINE-INTEGRATION.md` status updated |
| 1 | **T55** runner: shelf price on lots, carry across weeks, local supply as shelves and in the share denominator, demand-served rate | `packages/sim-core/src/round.ts`, tests, harness invariants | Hash change expected and recorded; with no `localSupply` in content only the two memory fixes change results; 1,000-seed sweep 0 violations |
| 2 | **T56** model `logit-v2`: anchored weights, no-buy, supplier β from content; provisional local-supply numbers in content | `packages/sim-core/src/market/**`, its tests; `packages/content` (those fields only) | **G1**; then the lead switches the default model |
| 2 | (PROGRESS step) plan simulator speed | as listed there | Needed before T57: the rebalance runs it hundreds of times |
| 2 | **T57** content rebalance on `logit-v2` | `packages/content`, `docs/seed-rationale.md` | **G2**, before/after `npm run plan` output recorded |
| 3 | **T58** contracts 0.5.0 (coordinator) | `packages/contracts` | `startWeekOfYear`, content `seasons` + `events` + effect schema, seam field `modifiers`, report `marketNews`, alert kind `MARKET_EVENT`, `PlanRequest` flags (events on/off/forced, start week) |
| 3 | **T59** events module | `packages/sim-core/src/events/**` (new), tests | Pure schedule + `modifiersFor(day)`; tests for determinism, frequency over 1,000 seeds, clamp, quiet first 3 weeks |
| 3 | **T60** model + runner wiring | `market/**` (both models read `modifiers`), then `round.ts` | Demand, budget, sensitivity applied; supply-side effects applied; news in report; conformance suite covers modifiers |
| 3 | **T61** An Phú calendar + first event set | `packages/content`, `docs/seed-rationale.md` | **G3** |
| 4 | **T62** NPCs read public news and season | `packages/sim-core/src/npc/**` | Cover days follow confirmed demand changes; purity/fairness test still passes |
| 4 | **T63** server public projection | `server` | Season + active events + warnings exposed; test proves no future event leaks |
| 4 | **T64** web: season strip on SETUP, news + warning on DMS/report, tester-panel flags | `apps/web`, `packages/ui` (Ponytail lite) | Seen working in the real app |
| 5 | **T65** research pack: G4 experiments, per-day market trace in the experiment output, model description | `packages/test-harness/src/experiments/`, `docs/model/logit-v2.md`, `docs/ENGINE-INTEGRATION.md` | **G4**; every parameter listed with its source or "assumption" |
| later | **T66** per-category constants to content | `contracts`, `content`, `sim-core` | A new category is data only |
| later | Two-tier choice (outlet, then product; distance, brand) as a third model; NPC policies as plug-ins; harness against a foreign `ResolveWeek` | — | Each is a model or a harness task; none needs a runner rewrite once T54 is in |

Days are an order, not a promise. PROGRESS steps for finishing M1 (T38 public content fields, week-1 pending orders, the 12-week browser play-through) do not depend on this plan; T38 shares the content file with T56, T57 and T61, so run it between them, not alongside.

## 5. Decisions taken as defaults (lead can change)
1. Demand-side events come first; supply-side effects ride in the same layer but only three of them ship in T61.
2. The match start week is picked by the seed from the scenario starts in content and shown at SETUP.
3. Local supply is sized at G2 to hold roughly a third of category sales when every company prices at reference.
4. Events are public news with imperfect warnings; there is no hidden forecast for the player (GDD §4.2).
5. `logit-v1` is kept as the comparison baseline, not as a supported game mode; delete it once a calibrated model exists.
6. Models are TypeScript, added by reviewed PR. No runtime loading of foreign code, no Python bridge.

## 6. Risks
- The second supply ceiling in §1 is not identified; T52 must name it before T57 starts.
- Two contract bumps in one week (0.3 → 0.4 → 0.5): keep each bump to the fields listed.
- The seam adds one indirection before any behaviour changes. Guard: T54 must leave the v1 state hashes untouched.
- Events add variance: balance gates (G2) are always judged with events off, event gates (G3, G4) with paired seeds.
- No real sales data: every season and event number is an assumption until calibrated (GDD §4.10).
