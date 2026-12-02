# Beta plan — M1 to S3, S4 and full S5

Draft: 2026-12-01. Decision owner: the user; implementation and contract approvals: coordinator.
Sources: GDD v1.3 Final §§5, 8, 12, 15; PLAN-M1; PLAN-MARKET; ENGINE-INTEGRATION; PROGRESS; contracts and their source schemas. GDD test IDs below name acceptance work, not tests already passing.

## 1. Release boundary and present state

Go-live means 52 weeks in **both PvE and PvP**, eight companies (one human + seven NPCs in PvE; humans + NPC fill in PvP), one map, 20 industries, 3–5 playable regions, S3 shop, full S4 technology/channels/risk, and sector switching. PvP is pulled forward from GDD S6; S5 alone is not permission to omit it. Twelve weeks remains a fast regression format, not the release format.
The latest dated PROGRESS entries take precedence over its older summaries: T112 is merged; T114 integer weights and T115 commitment cleanup are in flight. Freeze the baseline after those reviews and the current NPC tuning result; do not count their unmerged changes as accepted Beta work.

### Match length
| Exists | Beta needs |
|---|---|
| `MatchConfig.weeks = literal(12)`; round/state/history/plan limits and API round regex also stop at 12. | Explicit versioned 52-week config; bounds, calendar wrap, deadlines, reports and final scoring all follow the stored duration. Keep legacy 12-week replay. |
### Map and regions
| Exists | Beta needs |
|---|---|
| An Phú has two open regions, four clusters, 12 GT outlets; three other regions are closed, zero-demand placeholders. | 3–5 genuinely playable regions, with cohorts, supply, routes, rents, outlets and public facts; no counting placeholders as finished regions. |
### Industries and SKUs
| Exists | Beta needs |
|---|---|
| C01/C07/C06/C16, three SKUs each; categories have some data-driven market parameters. | All 20 GDD industries, their validated SKU/supplier/storage data, cohort budgets, seasons and local supply; no category-name branches in engine code. |
### NPCs
| Exists | Beta needs |
|---|---|
| Three profiles, `rules-v1`/`utility-v1`, public-news response and seat spreading; stronger-NPC gate still open. | Seven NPC seats, legal shop/channel/risk/switch decisions, bounded 52-week memory; same visible information and command validator as humans. |
### Tech shop
| Exists | Beta needs |
|---|---|
| No shop, bench, stars, vendors or focus; only free-feature validation. | Seeded offers, buying/selling, rerolls, focus, merges, bench/equipment and vendor rules from §5; authoritative costs and eligibility. |
### Tech families and effects
| Exists | Beta needs |
|---|---|
| DMS basic, ERP manual and HRMS manual; paid features are locked, not implemented. | S3's initial families, then all 20 families and eight vendors; real feature unlocks, effects, upkeep, caps and integration costs, not just cards/UI labels. |
### Channels
| Exists | Beta needs |
|---|---|
| GT wholesale sell-in and attributed shelf sell-out, integer stock/ledger/credit; no owned retail or online channel. | GT, private chain and online economics, sites, capacity, ownership, fulfilment, fees and reports; no second recognition of wholesale revenue. |
### Risk systems
| Exists | Beta needs |
|---|---|
| Seeded public seasons, hidden demand/supply events and warnings; no attack cards, hazards or insurance. | Separate disruption-card, hazard and insurance systems, intelligence/counters and audit trail; attack cards start at week 8. Cyber effects remain abstract game rules. |
### UI screens
| Exists | Beta needs |
|---|---|
| Five operational screens plus home/login/lobby/PvP waiting; 12-week setup/report wording. | DMS/ERP/HRMS only as operational surfaces: shop/board, channel/site controls, DWH/BI/Forecast, risk/insurance, switching and 52-week results. Responsive, accessible states and real-app acceptance. |
### PvP for 52 weeks
| Exists | Beta needs |
|---|---|
| Rooms, per-seat commands/reports, Ready/report barriers, NPC takeover/reconnect; current acceptance checks only three PvP weeks. | Full 52-week tests across human/NPC mixes, late-round reconnects, restarts, privacy, concurrent actions and card anti-teaming. No separate PvP economy. |
### Save and resume
| Exists | Beta needs |
|---|---|
| Snapshots, replay inputs, ledger, hashes, accounts/my-matches, SQLite and PostgreSQL; real Postgres suite reported green on Modal. | Persist every new subsystem atomically; version pinning and old-save replay; crash/retry/reconnect parity through week 52 and managed-Postgres restore checks. |
### Balance gates
| Exists | Beta needs |
|---|---|
| T112: G1/G3 pass, G2 is 5/6 (margin 25.21%), G4.1 is 72% outside 55–70%; NPC target not yet met. | Re-run rather than carry forward old PASS labels: 52-week G1–G4, NPC strength, GDD balance/ablation/sensitivity tests and invariant/performance gates on full content. |

### Rules that must survive task splitting
- Shop (§5): five offers, slot 1 ACTIVE; independent company pools, duplicates allowed, **no finite shared pool**. Draw tier → family → vendor. Apply the four week-banded tier tables, SOLD/no refill, one-week lock, 5M reroll/max three weekly, committed reroll persistence, 25% slot-5 focus/guaranteed fourth real miss, and once-per-family 125% direct first purchase for ACTIVE families.
- Repurchases upgrade the same vendor×family SKU at P/2P/3P (total P/3P/6P), not three-copy merging. No cross-vendor/family merge. `star3_min_round` is **10 for 52 weeks** (6 for 12); effects begin next locked week. One equipped SKU/family; atomic eight-item proposed bench; sell at floor(40% actual purchase payments). Capacity 4/6/8/10/12/15, upgrade weeks 5/10/17/26/36. Failed upkeep creates one payable and suspension, not deletion; see **S20**, beyond the task's S01–S19 list.
- Full tech: 76 vendor×family SKUs, 20 families, eight vendors, 28 thresholds; initial S3 families DMS/ERP/HRMS/WMS/TMS and Viettel3/VNPT2/MISA2. Use §5's prices/fees/effect arrays, prerequisites, applicable cost buckets and caps; no replacement made-up values. DWH retains 4/12/52 weeks; Forecast needs DWH and four weeks of history, never future RNG.
- Channels: shared household wallets, reach, picking and one reallocation pass. Owned opening needs active DMS2+ERP2+TMS2; marketplace is available with manual ERP; D2C opening needs DMS1+CRM1. Downgrade preserves signed sites, debt, orders and previously opened channels. Use §15's site/fee/settlement data; missing COD/freight details are to measure. C06/C14/C15 online disabled; immediate-use online reach zero.
- Distinguish demand events, random cyber incidents, attack cards and natural hazards. Random cyber total baseline is 15 bps/week, exposure-conditioned, not per-threat. Cards: open week 8, 70% base success, one per attacker/three rounds, ≤10% opening cash, target shield/refunds and 25% affected-week volume cap. Hazard/claim tests include max 15% flooded stock loss, insurance 0.3% weekly average inventory, 80% lost cost paid after 14 days; never insure lost revenue.
- Full Beta also owes the previously deferred market backlog: same-pool substitution/deferral, durable pantry, outlet/product choice and clone invariance (M03/M04/M09), seven NPC profiles, sector obligations and canonical final scoring. A longer M1 loop alone does not satisfy these.

## 2. Delivery rules and ownership

Sizes are estimates of active owner effort: S ≤0.5 day, M ≤1 day, L ≤2 days. No task below is a multi-week bucket. If a brief exceeds that bound, split it before assignment. Runs may finish asynchronously; failed gates consume release reserve, not a silent scope cut.
IDs T200–T294 are proposed reservations; coordinator checks collisions and writes individual briefs before dispatch. Dependencies are task IDs unless named otherwise. A milestone's closing gate blocks the next milestone's integration, but approved schema/data preparation may run ahead in disjoint paths.
`C/G` means changes contracts / changes economic golden baselines (Y or N). G=Y means add/update the new Beta baselines under review, **not** overwrite historical replay evidence. New config/content versions opt in; absent legacy flags keep their old meaning. Coordinator alone approves schema versions, shared exports and golden refreshes.

Owner shorthand (paths relative to repo root; each owner also owns its matching tests):
- `C`: `packages/contracts/src/**`, `packages/contracts/test/**`, its package version, `docs/contracts.md` (coordinator only).
- `E`: `packages/sim-core/src/`; `R`: `E/round.ts`; `V`: `E/validate.ts`; `N`: `E/npc/**`. E is a path prefix below, not a literal directory.
- `D`: `packages/content/src/` plus `docs/seed-rationale.md`; use new versioned Beta files, retain `an-phu-m1`.
- `H`: `packages/test-harness/src/` and corresponding `test/**`; `S`: `server/src/` and corresponding `server/test/**`.
- `W`: `apps/web/src/` and its tests; `U`: `packages/ui/src/`; `Design`: `docs/design/` HTML/CSS mockups.

Before the freeze, list affected callers explicitly: contracts `commands/state/content/api/plan/report/ledger/fixtures/index`; engine `setup/run-round/round/validate/events/npc/market`; content loader/public projection; server `app/routes/rooms/pvp-barrier/db/plan-worker`; web `api/types/setup/seasons/report/summary/tester`; harness `match/plan/cli/experiment-cli/invariants`, conformance and perf fixtures. New exports and test fixtures ship with their owner, not as follow-up debt.
All new commands and economic branches need tests, zod at boundaries, integer packs/VND and overflow rejection. All engine modules stay pure, use explicit RNG streams and preserve the existing market-model seam. Every UI task includes mockup fidelity, loading/empty/error/locked/hover/focus states, mobile layout and keyboard checks; its gate includes seeing it work in the real app.

## 3. Milestones and tasks

### B0 — Freeze the Beta interfaces
Goal: approved shapes, version/replay policy, exact acceptance matrix and no hidden 12-week assumptions.
Gate: schema/fixture round-trips, rejected out-of-range commands, legacy parse/replay checks; map GDD S01–S20, M00–M12, O01–O05, A01–A06, N01–N04, V01–V06 and B-1–B-10 to an owner and executable evidence. Q01–Q08 are **risk questions**, not executable test IDs; give each a mitigation, experiment or user decision. Resolve release-blocking open questions below.
| Task | Owner paths | Size | Depends on | Proof | C/G |
|---|---|---|---|---|---|
| T200 — Audit accepted baseline and test catalogue | `docs/PROGRESS.md`, new `docs/beta-gates.md` | S | T114/T115 reviews, current tuner checkpoint/result | Record red gates, versions and missing tests; no invented PASS | N/N |
| T201 — Duration, market memory, scoring and replay contracts | C `commands/state/api/plan/report/ledger/content/fixtures` | M | T200 | 12/52 bounds, pantry/choice inputs, scoring/history fields; old fixtures unchanged | Y/N |
| T202 — Shop, equipment, features and vendors contracts | C tech content/state/commands/DTOs/fixtures | M | T201 | Strict valid/invalid shop and unlock fixtures; §5 limits represented | Y/N |
| T203 — Channel and site contracts | C inventory/location/ledger/channel commands/DTOs | M | T202 | Ownership, revenue timing, fees and site fixtures parse | Y/N |
| T204 — Cards, intelligence, hazards and insurance contracts | C risk content/state/commands/DTOs | M | T203 | Hidden/public separation, timing, caps and claim fixtures | Y/N |
| T205 — Sector switching and research-data contracts | C switch state/commands/history/report/DTOs | M | T204 | Transitional inventory/debt/history fixtures; bounded visible data | Y/N |
| T206 — Approve freeze and consumer fixture pack | C `index.ts`, fixtures/tests; `docs/beta-gates.md`, ENGINE-INTEGRATION | M | T205 | All packages typecheck against approved DTOs; catalogue has no unowned release tests | Y/N |

### B1 — 52-week loop on today's four categories
Goal: prove duration, persistence and eight-seat PvP before adding systems or industries.
Gate: deterministic 52-week PvE/PvP replay and ledger/stock conservation; M00/M01/M03/M04/M09/M11/M12 and the GT portion of M02; boundary tests at weeks 12/13/51/52 and calendar rollover. This is an engineering baseline, not a claim that full Beta balance passes. Future channel/pivot tests close in B3/B4.
| Task | Owner paths | Size | Depends on | Proof | C/G |
|---|---|---|---|---|---|
| T207 — Duration-aware setup, resolution and bounded history | E `setup/run-round/round/events`, NPC history append tests | L | T206 | 12 stays replayable; 52 terminates once; calendar wraps and histories stay bounded | N/Y |
| T208 — Harness duration/content support and replay evidence | H `match/plan/cli/plan-cli/experiment-cli/invariants`, conformance/perf fixtures | L | T271 | 52-week manifests/CSV, all-company ledger, resume hash parity; no hardcoded M1 content | N/Y |
| T209 — Server 52-week routes and transaction boundaries | S `routes/matches/rounds/rooms`, `app.ts` defaults | M | T271 | Weeks 13/52, deadline/idempotency, immutable final report and no week 53 | N/N |
| T210 — Duration-aware setup, HUD, report and tester | W `api/types/setup/report/tester`, U shell, Design | L | T209 | 52-week season strip/results; no stale 12-week text or report truncation | N/N |
| T211 — Full-length PvP barriers and reconnect tests | S `pvp-barrier/rooms`, `test/pvp-*`; W PvP tests | L | T209,T210 | Human/NPC mixes finish 52 weeks; takeover/rejoin and per-seat report privacy | N/N |
| T212 — Crash/retry and save/resume compatibility | S `db.ts`, persistence/Postgres tests | M | T208,T209 | Restart mid-match vs uninterrupted hashes; old save loads; rollback has no duplicate ledger | N/N |
| T269 — Outlet/product choice and substitution | E `market/**`, model tests; ENGINE-INTEGRATION | L | T206 | M01/M03/M09: finite shared wallets, distance/brand inputs where specified, clone invariance | N/Y |
| T270 — Pantry and future-demand conservation | E `market/**`, carry tests | L | T269 | M04: durable stockpiling versus fresh expiry, future-demand debit, bounded carry | N/Y |
| T293 — Canonical final scoring module | E new `scoring.ts`, score fixtures | L | T206 | 45/30/15/10, last-four-week share, liquidation value, resilience/insolvency/tie rules | N/Y |
| T271 — Wire complete market and final scoring | R; E `run-round`, exports | L | T207,T270,T293 | M11 denominator and scorer integration; common server/harness ranked result/replay | N/Y |
| T272 — Seven distinct NPC profiles | N profile data/policies, fairness tests | M | T206 | GDD three-to-seven expansion, not seven repeated seats; shared validator and public-only inputs | N/Y |
| T213 — Four-category long-run baseline | H new 52-week smoke/sweep cases, `docs/beta-gates.md` | M | T208,T211,T212,T271,T272 | 1,000 seeded 52-week runs, zero invariant failures; timings/memory recorded | N/N |

### B2 — S3 technology auto-battler
Goal: a complete shop-to-operations loop with S3's initial families, not a disconnected shop mockup.
Gate: S01–S16/S18/S20, M02/M06/M08 owned-store fixture at 2★, S3 vendor reachability and B-2/B-3/B-4 shop trials. Attack A01–A06 belongs to B3, not this shop gate. Q01/Q03–Q06 get UX/star/ROI evidence; the B0 matrix assigns individual cases.
| Task | Owner paths | Size | Depends on | Proof | C/G |
|---|---|---|---|---|---|
| T214 — Initial family/vendor/shop seed data | D new `beta-tech-s3.ts`, rationale | M | B1,T202 | Validated S3 subset with sourced values; unresolved prices/effects marked to measure | N/Y |
| T215 — Seeded offers, focus, lock and rerolls | E new `tech/shop.ts`, RNG tests | L | T214 | Independent duplicate-allowed pools, tier/family/vendor draws; S09–S12/S14 | N/Y |
| T216 — Bench, merges, sale and star timing | E new `tech/inventory.ts` | M | T214 | Merge conservation, overflow/space checks, sale accounting, `star3_min_round` boundaries | N/Y |
| T217 — Equip slots, vendor bonuses and integration costs | E new `tech/equipment.ts` | M | T216 | Legal slots, duplicate/non-stacking rules and vendor thresholds | N/Y |
| T273 — Capacity upgrades and maintenance lifecycle | E new `tech/capacity.ts`, `tech/maintenance.ts` | M | T217 | S15/S20: paid timed slot upgrades; one arrears payable, suspension/reactivation; free survival | N/Y |
| T218 — Initial family effects and feature unlocks | E new `tech/effects.ts`, V | L | T217,T273 | S3 feature subset, WMS/TMS, downgrade-safe policies and final-lock rights; S04–S08/S16 | N/Y |
| T219 — Validate shop commands and reserved cash | V, tech command tests | M | T215,T218 | Multiple buys/rerolls cannot double-spend; invalid actions rejected before economics | N/Y |
| T220 — Wire tech lifecycle into shared round | R, E `setup/run-round`, exports | M | T219 | Defined order of merge/equip/effects/upkeep; server/harness hash parity | N/Y |
| T221 — Safe shop/board projection and persistence | S `routes/matches/rounds`, projection tests | M | T220 | Atomic purchases; own board visible; no hidden pool/seed/NPC draft leak | N/N |
| T222 — Shop, focus, purchase and reroll UI | W new shop panel/API commands, U styles, Design | L | T221 | Usable during PREPARE; locked/budget/space/error states; keyboard/mobile acceptance | N/N |
| T223 — Bench, stars, equipment and vendor UI | W new board panel, U styles, Design | L | T221; serial after T222 on shared UI files | Merge/equip/sell feedback and actual unlocked DMS/ERP/HRMS controls | N/N |
| T224 — NPC legal shop and equipment policy | N new tech policy | M | T220,T272 | Same offers/information, legal spending; all profiles buy/equip without special economics | N/Y |
| T225 — S3 replay and tech gate pack | H tech experiments/tests, `docs/beta-gates.md` | M | T222,T223,T224 | S01–S16/S18/S20, M02/M06/M08 fixture, 1,000 shop sequences; 10,000 paired matches | N/N |

### B3 — S4: full technology, channels and risk
Goal: all 20 families/eight vendors, GT/private chain/online, DWH/BI/Forecast, disruption cards from week 8, hazards and insurance.
Gate: S01–S19, O01–O05, A01–A06, N01–N04, V01–V06 and relevant M tests for implemented systems; B/Q trials for dominance, information value, risk and channel arbitrage. Cards and natural events are separate RNG streams and separate visibility rules.
| Task | Owner paths | Size | Depends on | Proof | C/G |
|---|---|---|---|---|---|
| T226 — Full family/vendor catalogue and effect validation | D new `beta-tech-s4.ts`, rationale | L | B2 | Exactly 20 families/eight vendors; every star level has validated sourced effects/upkeep | N/Y |
| T227 — DMS 1★ feature set | E new `tech/dms.ts`, family-local validator/tests | L | T226 | SKU price, region expansion, sales assignment, discount; scopes/commitments | N/Y |
| T274 — DMS 2★ feature set | E `tech/dms.ts`, tests | L | T227 | Regional price, promotion, segment, marketing and credit policy; legal wallets | N/Y |
| T275 — DMS 3★ feature set | E `tech/dms.ts`, tests | L | T274 | Segment prices, rival rules, exclusives, auto-price/expand; downgrade fallback | N/Y |
| T228 — ERP 1★ feature set | E new `tech/erp.ts`, family-local validator/ledger tests | L | T226 | Multi-supplier, credit, loans and cost view; balanced obligations/interest | N/Y |
| T276 — ERP 2★ feature set | E `tech/erp.ts`, tests | L | T228 | Long contracts, budgets, asset buying, source mix and margin view | N/Y |
| T277 — ERP 3★ feature set | E `tech/erp.ts`, tests | L | T276 | Auto-PO, investment/refinance/cash floor/auto-budget; debts survive downgrade | N/Y |
| T229 — HRMS 1★ feature set | E new `tech/hrms.ts`, family-local validator/tests | L | T226 | Role hire, wage, transfer and productivity; activation timing/capacity | N/Y |
| T278 — HRMS 2★ feature set | E `tech/hrms.ts`, tests | L | T229 | Experts, KPI, training, managers and retention; costs and prerequisites | N/Y |
| T279 — HRMS 3★ feature set | E `tech/hrms.ts`, tests | L | T278 | Executives, auto-hire, budgets, auto-allocation, delegation; no unrequested automation | N/Y |
| T280 — Supply and workload passive effects | E new `tech/supply.ts`, tests | L | T226 | WMS/TMS/SCM/RPA exact arrays, eligible loss/freight/admin bases, capacity caps | N/Y |
| T281 — Customer, infrastructure and integration effects | E new `tech/platform.ts`, tests | L | T226 | CRM/Camera/Cloud/iPaaS, real exposure/history/cost buckets; no instant Cloud slots | N/Y |
| T282 — Cyber defenses and effect caps | E new `risk/defenses.ts`, tests | L | T226 | Anti-DDoS/WAF/EDR/Backup/NGFW/SOC; S17, prevention versus impact | N/Y |
| T292 — Full vendor thresholds and eligible scopes | E `tech/equipment.ts`, new `tech/vendors.ts`, tests | L | T226,T280,T281,T282 | All 28 thresholds, highest replaces lower; V01–V06, reachability/cost buckets/caps | N/Y |
| T283 — Random cyber incidents | E new `risk/cyber.ts`, tests | L | T282 | Total 15-bps exposure-gated hazard, quiet first three, four-round spacing, approved loss cap | N/Y |
| T230 — DWH history and BI views | E new `tech/data.ts`, tests | L | T226 | 4/12/52-week own history and honest diagnoses; unequip does not delete ledger | N/Y |
| T285 — Forecast and data prerequisites | E `tech/data.ts`, tests | L | T230 | Four-week history + DWH; seeded non-oracle forecast, exact error reductions/prerequisites | N/Y |
| T284 — ROI and effect attribution | E new `tech/roi.ts`, H trace fixtures | M | T280,T281,T282 | Eligible base/saving/fee/acquisition cost, rolling payback or N/A; S19 inputs | N/Y |
| T231 — GT/private-chain inventory and sales module | E new `channels/retail.ts`, inventory/ledger helpers | L | T203,T217; S3 fixture first | Company-owned shelf stock; own-store COGS/revenue; GT attribution unchanged | N/Y |
| T232 — Online demand, fulfilment and fees module | E new `channels/online.ts`, market seam if approved | L | T231 | Capacity/budget/stock conservation, fees/returns, channel substitution and no double sale | N/Y |
| T233 — Sites, rents and store opening economics | E new `channels/sites.ts`, V site cases | L | T229,T231 | Valid site/region, opening costs, capacity, rent and activation timing | N/Y |
| T234 — Disruption cards and target eligibility | E new `risk/cards.ts` | L | T204,B2 | Week 7/8 boundary, costs/chances/effects/caps, deterministic outcomes | N/Y |
| T235 — Intelligence, counters, cooldowns and anti-teaming | E new `risk/intelligence.ts`, V risk cases | M | T233,T234 | Legal visible targets, stack/target limits, counter windows and audit evidence | N/Y |
| T236 — Natural hazards, losses and recovery | E new `risk/hazards.ts`, inventory/ledger helpers | L | T231 (shared helpers),T204 | Seeded scoped damage/stock loss/recovery; no real cyber/network actions | N/Y |
| T237 — Insurance policies and claims | E new `risk/insurance.ts`, V insurance cases | M | T235,T236 | Premium/coverage/deductible/cap, eligible loss, no duplicate payout or insurance-profit loop | N/Y |
| T238 — Channel/site/supplier seed data | D new `beta-channels.ts`, rationale | M | T226,T203 | Valid GT/private/online sites, fees and capacities; missing economics to measure | N/Y |
| T239 — Cards/hazards/insurance seed data | D new `beta-risk.ts`, rationale | M | T238,T204 | GDD card/hazard catalogue, targeting and insurance data validate | N/Y |
| T240 — Integrate full effects and channels | R, V dispatch only, E `tech/effects.ts`, exports | L | T275,T277,T279,T280,T281,T282,T284,T285,T292,T232,T233,T238 | Daily order, final entitlements, upkeep, attribution and channel ledger/report parity | N/Y |
| T241 — Integrate risk and claims | R, V risk dispatch, E exports | M | T240,T237,T239,T283 | Cyber/event/card/hazard order pinned; frozen report and replay parity across losses/claims | N/Y |
| T242 — S4 owner DTOs and atomic persistence | S `routes/matches/rounds`, DB/projection tests | L | T241 | Save/reload all new state; private intelligence/history not leaked; every command revalidated | N/N |
| T243 — DMS 1★ and channel controls UI | W DMS, area-local CSS/API/mockup | L | T242 | SKU price/assignment/discount, region expansion, channel allocations; real states/mobile | N/N |
| T286 — DMS 2★ controls UI | W DMS, area-local CSS/API/mockup | L | T243 | Regional prices, segments, promotion/marketing and credit policies | N/N |
| T287 — DMS 3★ controls UI | W DMS, area-local CSS/API/mockup | L | T286 | Segment prices, rival/exclusive/auto rules; policy disable/fallback feedback | N/N |
| T244 — ERP 1★ and channel accounting UI | W ERP, area-local CSS/API/mockup | L | T242 | Supplier/credit/loan/cost view, stock/fees/cash versus recognized revenue | N/N |
| T288 — ERP 2★ sites and planning UI | W ERP, area-local CSS/API/mockup | L | T244 | Site/assets, long contracts, budget/source mix and margins | N/N |
| T289 — ERP 3★ controls UI | W ERP, area-local CSS/API/mockup | L | T288 | Auto-PO, investment/refinance/cash floor/budget policies, safe downgrade | N/N |
| T245 — HRMS 1★ controls UI | W HRMS, area-local CSS/API/mockup | M | T242 | Wage, transfers, productivity and roles; actual unlocks | N/N |
| T290 — HRMS 2★ controls UI | W HRMS, area-local CSS/API/mockup | M | T245 | Specialist/training/KPI/manager/retention tools, cost/activation feedback | N/N |
| T291 — HRMS 3★ controls UI | W HRMS, area-local CSS/API/mockup | M | T290 | Executive/auto-hire/budgets/auto-allocation/delegation, opt-in policies | N/N |
| T294 — DWH, BI, Forecast and ROI panels | W new data panels, area-local CSS/API/mockup | L | T242 | Honest history/forecast/prerequisite/confidence/ROI displays, no data oracle | N/N |
| T246 — Risk, intelligence, counter and insurance UI | W new risk panels, area-local CSS/API/mockup | L | T242,T294 | Target/availability/counter/claim states, no leaked future events | N/N |
| T247 — NPC S4 channel, risk and data policies | N new channel/risk policies, `utility-v1.ts` | L | T241,T224 | Same public inputs/limits; seven NPC seats stay legal under adverse seeds | N/Y |
| T248 — Close S4 catalogue and exploit gates | H S4 experiments/tests, `docs/beta-gates.md` | L | T287,T289,T291,T294,T246,T247 | Every S4 test has evidence; channel/claim arbitrage, cap, ablation and resume cases | N/N |

### B4 — Twenty industries, regions and sector switching
Goal: expand data only after S4 works, then prove changing sectors does not erase obligations.
Gate: M/O/N regressions on every open region × industry, sector-transition tests, S inventory/accounting/technology cases, B/Q sensitivity and abuse tests. All 20 industries and at least three complete regions are required.
| Task | Owner paths | Size | Depends on | Proof | C/G |
|---|---|---|---|---|---|
| T249 — Remove remaining per-category engine constants | E `market/**`, N, exports; ENGINE-INTEGRATION | M | B3 | Same four-category behaviour with explicit data; new category requires no engine edit | N/Y |
| T250 — Industry/SKU/supplier data C01–C10 | D new `beta-industries-01-10.ts`, rationale | L | T249 | GDD §15 names/pack units, storage/expiry/MOQ and coherent supplier references | N/Y |
| T251 — Industry/SKU/supplier data C11–C20 | D new `beta-industries-11-20.ts`, rationale | L | T250 (rationale shared) | Same validation; unknown economic values labelled to measure, not fabricated GDD values | N/Y |
| T252 — Playable region geometry, outlets and public facts | D new `beta-regions.ts`, rationale | L | T251 | 3–5 populated regions; IDs/coordinates/capacity/household totals and site references validate | N/Y |
| T253 — Region/industry markets, seasons and Beta loader | D new `an-phu-beta.ts`, `index/public`, rationale | L | T252 | Complete cohorts/local supply/calendar, all 20 industries reachable; old content retained | N/Y |
| T254 — Full-map/industry setup and public facts | W setup, U map, Design | M | T253 | Scroll/filter/select 20 industries, all open regions; no hidden demand exposed | N/N |
| T255 — Sector transition module and validation | E new `sector.ts`, V | L | B3,T249 | Eligibility/time/cost and treatment of old stock, POs, debt, sites, staff and tech per GDD | N/Y |
| T256 — Integrate switching into shared round | R, E `run-round`, exports | M | T255,T253 | Transition boundary replay; no debt/stock duplication, cancel/refund exploit or wrong-sector commands | N/Y |
| T257 — Switch workflow and report UI | W switch dialog/DMS/ERP/report, Design | M | T256,T254 | Clear costs/downtime/retained obligations; server rejects stale or invalid confirmation | N/N |
| T258 — NPC sector/region decisions | N switch policy, `utility-v1.ts` | M | T256,T247 | Public-information-only choices; no perpetual switching or illegal tech/channel actions | N/Y |
| T259 — Full-content coverage and persistence | H matrix cases; S Beta save/owner-projection tests | M | T257,T258 | Every region × industry exercised through 52 weeks; save/restart during transition | N/N |

### B5 — Balance, acceptance and release
Goal: replace assumptions with measured game balance, close every release test and deploy only an approved candidate.
Gate: full GDD catalogue plus 52-week G1–G4/NPC gates, zero invariant failures, load/security/accessibility and managed-Postgres restore acceptance. A red economic/security/replay gate blocks release.
| Task | Owner paths | Size | Depends on | Proof | C/G |
|---|---|---|---|---|---|
| T260 — Full Beta experiment modules and manifests | H `experiments/beta-*`, experiment tests | L | T253,T256 (prepare); B4 before acceptance runs | Paired 52-week arms, per-seat/channel/industry rows, held-out seeds, B/Q catalogue coverage | N/N |
| T261 — Tune NPC policy on training seeds | H tuner/checkpoints, N parameters only | M | T260 | Finish/resume Modal run; freeze policy; no held-out seed selection | N/Y |
| T295 — Economy flow graph (Machinations-style sources, pools, sinks) | H new `economy-flow.ts`, CLI, tests; `docs/beta-gates.md` | M | T260a | Per-company weekly money and pack flows from ledger postings as a directed graph (sources → pools → sinks) plus a static content graph; flags money-printing loops, unbounded pools, dead sinks and flows outside expected bands; Mermaid/HTML output, read before every T262 change | N/N |
| T262 — Tune full-content economy | D Beta files/rationale only | L | T261, T295, passing G1 | G2 then G3; costs/effects/risks measured, changes explainable; no engine/category hacks | N/Y |
| T263 — Held-out G4/NPC and GDD balance acceptance | H experiment reports, `docs/beta-gates.md` | L | T262 | All gates independently repeated on frozen content/policy; no best-plan cherry-picking | N/N |
| T264 — Full suites, replay, invariants and performance | H conformance/perf; E perf tests; gate evidence | L | T263 | Catalogue S/M/A/B/Q closure, 1,000-seed sweeps, memory/timing and cross-runtime hashes | N/N |
| T265 — PvP load, privacy/security and crash acceptance | S load/PvP/Postgres tests; W PvP e2e tests | L | T263 | 52-week concurrent rooms, adversarial retries/targets, restart/restore and all human-seat mixes | N/N |
| T266 — Full real-app and new-player acceptance | W acceptance/a11y tests; `docs/ACCEPTANCE.md`, TEACHING | L | T263 | O/V/N UI cases and 52-week PvE/PvP playtests; every defect gets a small owned brief | N/N |
| T267 — Release/runbook and managed-Postgres rehearsal | `render.yaml`, server deploy config, README/runbook | M | T264,T265,T266 | Staging migration/backup/restore, mail/login/origins/proxy, rollback and monitoring verified | N/N |
| T268 — Release sign-off | `docs/beta-gates.md`, PROGRESS, release notes | S | T267, all release gates green | User approval of candidate, rights and remaining limits; no push/deploy without authorization | N/N |

## 4. Parallel lanes and merge order

- Coordinator serializes C changes T201–T206, accepts each task, owns package-lock/version/export hunks and records status after merges. No worker installs dependencies, commits or pushes.
- **R is always serial:** T207 → T271 → T220 → T240 → T241 → T256. A task owning R must finish/merge before another starts. DMS/ERP/HRMS family-local validators can run in parallel; only T240 wires their shared V dispatch. Site/risk V edits and common inventory/ledger helpers follow their serial edges above.
- After frozen DTOs, server routes, web panels, new pure engine modules and new content files can be prepared independently. Consumers integrate only after their engine dependency passes. No second worker touches `app.ts`, `src/index.ts`, shared styles or a common test fixture concurrently.
- Example disjoint pairs: T208 harness / T209 server; T215 shop / T216 tech inventory; T226 content / T231 channels / T234 cards; T230 data effects / T236 hazards (after helper ownership clears); T254 web setup / T255 sector module; T264 harness/perf / T265 server / T266 web/docs.
- Shared D rationale/loader and W shared styles/design/API command exports are serialized as shown. New-file workers request shared-file integration through coordinator, rather than claiming a whole package in parallel. Review/golden refresh happens after each economic integration, not only at B5.

## 5. Balance and Modal evidence

Heavy work runs on Modal, never competing with local interactive tests. Existing invocation:
`python -m modal run --detach scripts/modal/tune_npc.py --label beta-g2 --cmd "npm run experiment -w packages/test-harness -- beta-g2-balance --seeds 50" --cores 16 --budget-usd 1`
`beta-*` modules are **planned in T260, not available today**. They declare 52 weeks and select versioned Beta content; B1 smoke uses M1 content explicitly. Current experiment CLI exposes seed/output selection, not a working 52-week Beta mode.
Modal ships `git archive $TC_REF`, not local edits: coordinator supplies an accepted snapshot/ref and records SHA outside the archive if git metadata is absent. Keep manifests, CSV, logs and resumable tuner checkpoints on `tc-tune-npc`. Labels isolate logs, **not experiment result directories**: give concurrent runs distinct `--output-dir` values; only one tuner writes its checkpoint. Respect monthly 30 USD credit and ≤25 USD/run; runtime/CPU cost is **to measure**, not an assumed unlimited budget.
Use **8 paired seeds for smoke, 50 held-out paired seeds for G1–G4/NPC diagnosis**, not as substitutes for the GDD's larger gates. Existing tuner starts with 25 training seeds/300 iterations; freeze policy before held-out evaluation. Run **1,000 shop sequences**, **1,000-seed invariant/replay sweeps**, **B-1's 2,000 matches**, **A05's 2,000 matches at both 1+3 and 1+7**, **N04's 2,000 seeds at 26/52 weeks**, and **10,000 paired strategy matches** for S3. Beta scales toward **100,000 headless matches if resources permit**; at least the completed 10k stage and any unrun target must be reported. Record confidence intervals and actual sample counts; baseline cyber events are too rare for per-threat conclusions from 50 seeds. Costs/runtime and whether the 30 USD credit supports those stages are **to measure**; ask for a budget/schedule decision, never quietly call a small smoke run the full gate.

| Gate/experiment | 52-week and full-content restatement |
|---|---|
| G1 / `beta-price-response` | Retain price steps 95/100/105/110%, strictly falling packs, elasticity −3.5 to −0.7, lone-seller/local-supply check. Run every open region × industry, first without tech/events, then channel/tech ablations. 1,000-seed invariant sweep still zero failures. |
| G2 / `beta-g2-balance` | Events/cards/hazards off for economic baseline; fixed declared tech/channel arms. Capacity ≥1.2× reachable demand, fill 60–90%, positive median weekly profit from week 6 **through 52**, best-plan net margin ≤~25%, optimum strictly inside 95–110%, profile win share ≤40%. Report every region/industry/seat and upkeep/cash/stock tail, not just aggregate profit. Re-run after each content/policy change. |
| G3 / `beta-g3-events` | Events off reproduces G2 hashes; same seed repeats calendar/events, correct target direction on ≥90% of firing seeds, clamped effects, no event weeks 1–3 and no future-event leaks. Cover full-year rollover and all industries; sparse events need forced fixtures plus firing-seed counts, not a false PASS with zero firings. |
| G4 / `beta-g4-information` | Public-warning reader vs otherwise identical ignore strategy wins on 55–70% of paired seeds, ties in denominator; compare total 52-week profit and final share. B-5 β/demand ±20% share movement ≤2×. Test DWH/BI/Forecast separately; do not grant oracle access or tune warning strength to rescue the gate. |
| NPC / `beta-npc-strength` | Preserve approved targets: sensible player wins 20–40%, best plan ≤60%, each NPC profile 15–40%, NPC bankruptcy ≤2%. Measure W52 outcome with fixed tie/ranking rules, seven NPC seats and every playable region/industry; also compare profile wins per appearance so duplicated profiles are not mistaken for stronger policies. |
| Tech/risk/channel/switch / `beta-tech`, `beta-risk`, `beta-switch` | Run B-1–B-10 with the sample requirements above: availability/star timing, stacking/vendor/focus/reroll economics, ablations, channel/insurance arbitrage, card/counter fairness and switching exploits. Q01–Q08 get evidence/decisions, not fictional test results. Unknown criteria are **to measure** and need approval before green. |
| Research/performance | Record per-week/seat/channel/industry economics, W52 ranking, loss/claim attribution, carry/PO/debt growth, p50/p95 resolution time and peak memory. Preserve model versions/flags, content/policy SHA, seed lists and events/risk state in manifests; never compare unpaired versions. |

Acceptance matrix detail (GDD thresholds are proposed balance targets, not measured results):
- **B-1/B-2:** profile dominance ≤40% (B-1 originally four-player; also report eight-seat adaptation); tech beats no-tech 55–70%, tier-1 median payback ≤6 weeks. **B-3:** max versus one reroll/week wins <60%; focused/unfocused S19 timing median/p90; 52-week 3★ gate week 10, not a fabricated timing target.
- **B-4/B-5:** each removed mechanism moves score >2%, none explains >half the total difference; ±20% β/λ/prices plus demand sensitivity, share change ≤2×. **B-6:** week-4/final rank correlation 0.5–0.8; midgame-last finishes top-two in 10–25% of matches; define 52-week midgame before running.
- **B-7:** compare 45/30/15/10 vs 60/15/15/10 scoring and tech asset/expense treatment without reversing B-2. **B-8:** 26-week top-two correct 1★ defense break-even, profile shift ≤10pp, no human-seat targeting bias; also run the protected 52-week release format.
- **B-9/B-10:** insured no-tech score within 5% of DR build, no one-event bankruptcy; suitable-category online profitability and small-order losses, no online-over-GT dominance at every seed. **A05/N04:** targeting confidence intervals; expected 1–1.5 hazards/26 weeks and 2–3/52, first-three-week protection and four-round major-event spacing, not just successful forced examples.
- **Q01/Q05:** after a 10-minute tutorial, 80% of novices make ≥2 decisions/30s; after three matches median 3–5 decisions, unfinished-command timeout <10%, typical round ≤3 app switches, p95 interaction <150ms on a declared device. Use 3–5 internal playtesters initially, then systematic novices. **Q02:** 52-week fatigue/play duration; no 26-week replacement. **Q03/Q04/Q06/Q07:** star timing, vendor reachability, net ROI and defense value. **Q08:** naming/rights decision.

Gates run in order G1 → G2 → G3 → G4/NPC, retaining events-off G2 even when live defaults enable events. Full-risk stress and PvP fairness are additional gates, not excuses to relax baseline conservation. Old 12-week timings and PASS results are regression evidence only. These are game-model experiments, not calibrated claims about real markets.

## 6. Risks, cuts and decisions

- Highest risks: missing economic seed values; all-family interactions; 52-week PO/debt/memory growth; save/version compatibility; PvP targeting/teaming; serial R/validator bottlenecks; Modal budget; actual new-player learning time. Mitigate with early B1 runs, versioned data, pure subsystem tests, held-out seeds and an honest release reserve.
GDD §12.4 cut order, in order; user decision overrides conflicting cuts:
| Order | GDD cut | Full-Beta disposition |
|---|---|---|
| 1 | C21 and complete mobile experience | C21 remains LATER. Defer enhanced mobile polish only with approval; accessible responsive core controls remain required. |
| 2 | 52-week web, retain headless | **Forbidden:** 52-week playable web and PvP 52 weeks are protected. |
| 3 | Natural disasters, retain datacenter outage | Conflicts with full S4 hazards/insurance: new user decision required, not an automatic cut. |
| 4 | D2C, retain marketplace | Conflicts with full S4 channels: new user decision required. |
| 5 | Five vendors outside Viettel/VNPT/MISA | Conflicts with eight-vendor release: new user decision required. |
| 6 | Owned retail chain | Conflicts with full S4 private chain: new user decision required. |
| 7 | Sixteen industries outside four trial ones | Conflicts with 20-industry release: new user decision required. |
First defer C21, non-core polish and post-Beta shared-pool research. After that, move the date/staffing or obtain an explicit revised scope; do not label a cut internal candidate full Beta. Never cut determinism, double-entry/invariants, validation/security, §12.3 real-week acceptance, the 12-week regression loop or weekly reports.
- **Open question — release/calendar:** approve the March target and staffing below. Does the older 2026-12-15–31 testing-only window still apply? That is 15 working days; if retained, move build slots and consume reserve rather than coding during the freeze.
- **Open question — regions/seed data:** choose which 3–5 regions ship and approve economics absent from §15 (to measure), including channels/sites, remaining SKUs, tech upkeep and risk/insurance values.
- **Open question — acceptance:** approve the risk-to-evidence mapping, long-run G2/G4/NPC interpretation, 52-week midgame and approved bankruptcy definition, scoring target calibration and unspecified engine/load SLOs (to measure). Keep G4's old profit/final-share comparison but also report canonical scored winners; no hidden metric switch.
- **Open question — risk contracts:** settle the alternative random-cyber direct-loss cap including zero cash/negative equity; Anti-DDoS impact versus generic success-prevention wording; Data-lock EDR prevention plus Backup impact despite YAML's single counter. Also settle defense-band thresholds, NPC aggression/trust penalty, COD/refusal, generator/elevation and Cloud-recovery values (to measure), and focus pity while temporarily star-gated.
- **Open question — staffing:** allocate owners for all cumulative commercial ACTIVE features already required by full S4, including loans/refinancing, assets, marketing/exclusives and specialist/auto-staff tools. They are included, not just the existing nine commands. If capacity is insufficient, split/re-estimate rather than silently omit them.
- **Open question — compatibility:** retain existing 12-week saves through their pinned engine/content versions, or authorize an explicit migration/end-of-life policy? Optional fields alone cannot guarantee historical replay after changed economic algorithms.
- **Open question — vendor rights:** confirm the public fictional-name mapping. GDD Q20 requires fictional public names until written permission/legal advice; text-only real names are not release clearance. Provider/payment/deploy credentials and public deployment also need user authorization.

## 7. Calendar: six working days per week

Estimate starts Wednesday 2026-12-02; Sundays off, Mon–Sat working, holidays not removed (holiday availability is an open scheduling assumption). Assumes coordinator, up to four independent pure-engine owners, three disjoint UI owners, and server/content/harness lanes when needed; these are capacity assumptions, not staffed commitments. Smaller teams take longer. L tasks occupy two slots; shared-file acceptance is serial, and failed gates require re-estimation.
**Arithmetic:** the initial 35–50-day estimate ends **2027-01-11 to 2027-01-28**, not March. It is not supported by the complete feature/test breakdown: deferred market behaviour, all commercial ACTIVE features and their UI add real work. Revised proposal: **70 build/integration days + 10 balance/acceptance/release days + 10 explicit contingency days = 90 working days**, target **2027-03-16**. This is an estimate, not a GDD duration. Reserve covers owned S/M/L repair briefs or the old testing freeze if reaffirmed; preserving all 15 freeze days may move the date. Modal completion times/costs remain to measure. If reserve is unused, advance only with user approval; no invented features.

| Day | Date | Planned critical work / parallel lane |
|---|---|---|
| 1 | 2026-12-02 | B0: T200 baseline audit; T201 duration contracts |
| 2 | 2026-12-03 | T202 tech contracts |
| 3 | 2026-12-04 | T203 channel contracts |
| 4 | 2026-12-05 | T204 risk contracts |
| 5 | 2026-12-07 | T205 switching/research contracts |
| 6 | 2026-12-08 | T206 freeze, fixture pack and gate matrix |
| 7 | 2026-12-09 | B1: T207 duration/T269 choice first slots; T272 seven profiles |
| 8 | 2026-12-10 | T207/T269 second slots; T293 scorer first slot |
| 9 | 2026-12-11 | T270 pantry first slot; T293 scorer second slot |
| 10 | 2026-12-12 | T270 second slot |
| 11 | 2026-12-14 | T271 market/scoring integration first slot |
| 12 | 2026-12-15 | T271 second slot |
| 13 | 2026-12-16 | T208 harness first slot; T209 server |
| 14 | 2026-12-17 | T208 second slot; T210 web first slot; T212 persistence |
| 15 | 2026-12-18 | T210 second slot; T211 PvP first slot |
| 16 | 2026-12-19 | T211 second slot |
| 17 | 2026-12-21 | T213 1,000-seed long-run baseline |
| 18 | 2026-12-22 | B1 evidence review and integration buffer |
| 19 | 2026-12-23 | B2: T214 initial tech data |
| 20 | 2026-12-24 | T215 shop first slot; T216 inventory |
| 21 | 2026-12-25 | T215 second slot; T217 equipment |
| 22 | 2026-12-26 | T273 capacity/upkeep |
| 23 | 2026-12-28 | T218 initial effects and T231 retail fixture first slots |
| 24 | 2026-12-29 | T218/T231 second slots |
| 25 | 2026-12-30 | T219 sequential command validation |
| 26 | 2026-12-31 | T220 tech R integration |
| 27 | 2027-01-01 | T221 projection/persistence; T224 NPC shop |
| 28 | 2027-01-02 | T222 shop UI first slot; T223 board-only mockup/component first slot |
| 29 | 2027-01-04 | T222 second slot; shared UI files released |
| 30 | 2027-01-05 | T223 board/shared UI integration second slot |
| 31 | 2027-01-06 | T225 S3 gate: shop sequences and paired-match evidence |
| 32 | 2027-01-07 | B3: T226 full tech catalogue first slot |
| 33 | 2027-01-08 | T226 second slot |
| 34 | 2027-01-09 | T227 DMS1/T228 ERP1/T229 HRMS1/T230 data first slots |
| 35 | 2027-01-11 | T227/T228/T229/T230 second slots |
| 36 | 2027-01-12 | T274 DMS2/T276 ERP2/T278 HRMS2/T285 Forecast first slots; T238 content |
| 37 | 2027-01-13 | T274/T276/T278/T285 second slots; T239 risk content |
| 38 | 2027-01-14 | T275 DMS3/T277 ERP3/T279 HRMS3/T280 supply first slots |
| 39 | 2027-01-15 | T275/T277/T279/T280 second slots |
| 40 | 2027-01-16 | T281 platform/T282 defenses/T232 online/T233 sites first slots |
| 41 | 2027-01-18 | T281/T282/T232/T233 second slots |
| 42 | 2027-01-19 | T283 cyber/T292 vendors/T234 cards first slots |
| 43 | 2027-01-20 | T283/T292/T234 second slots |
| 44 | 2027-01-21 | T235 intelligence; T236 hazards first slot; T284 ROI |
| 45 | 2027-01-22 | T236 second slot; T237 insurance preparation |
| 46 | 2027-01-23 | T237 insurance V integration; T240 first slot owns R/effects only |
| 47 | 2027-01-25 | T240 second slot: shared V dispatch after T237 releases it |
| 48 | 2027-01-26 | T241 cyber/cards/hazards/claims R integration |
| 49 | 2027-01-27 | T242 server/T247 NPC first slots |
| 50 | 2027-01-28 | T242/T247 second slots; revise remaining estimate from evidence |
| 51 | 2027-01-29 | T243 DMS1/T244 ERP1/T294 data UI first slots; T245 HRMS1 |
| 52 | 2027-01-30 | T243/T244/T294 second slots; T290 HRMS2 |
| 53 | 2027-02-01 | T286 DMS2/T288 ERP2 UI first slots; T291 HRMS3; risk UI preparation |
| 54 | 2027-02-02 | T286/T288 second slots; T246 risk UI first slot |
| 55 | 2027-02-03 | T287 DMS3/T289 ERP3 UI first slots; T246 second slot |
| 56 | 2027-02-04 | T287/T289 second slots; freeze S4 operational UI |
| 57 | 2027-02-05 | T248 S4 exploit/catalogue gate first slot |
| 58 | 2027-02-06 | T248 second slot; B3 acceptance |
| 59 | 2027-02-08 | B4: T249 category constants/data-only seam |
| 60 | 2027-02-09 | T250 first ten industries/T255 sector module first slots |
| 61 | 2027-02-10 | T250/T255 second slots |
| 62 | 2027-02-11 | T251 remaining industries first slot |
| 63 | 2027-02-12 | T251 second slot |
| 64 | 2027-02-13 | T252 playable regions first slot |
| 65 | 2027-02-15 | T252 second slot |
| 66 | 2027-02-16 | T253 cohorts/calendar/loader first slot |
| 67 | 2027-02-17 | T253 second slot |
| 68 | 2027-02-18 | T254 setup UI; T256 switch R integration |
| 69 | 2027-02-19 | T257 switch UI; T258 NPC; T260 experiment modules first slot |
| 70 | 2027-02-20 | T259 full-content coverage; T260 second slot; B4 acceptance |
| 71 | 2027-02-22 | B5: T261 NPC training launch/resume/freeze; finish before held-out runs |
| 72 | 2027-02-23 | T262 content tuning first slot; G1 then G2 |
| 73 | 2027-02-24 | T262 second slot; G3 and frozen policy/content |
| 74 | 2027-02-25 | T263 held-out G4/NPC/B gates first slot |
| 75 | 2027-02-26 | T263 second slot; review Monte Carlo sample/cost evidence |
| 76 | 2027-02-27 | T264 suites/perf/T265 PvP-security/T266 novice app acceptance first slots |
| 77 | 2027-03-01 | T264/T265/T266 second slots |
| 78 | 2027-03-02 | T267 managed-Postgres staging, backup/restore and rollback rehearsal |
| 79 | 2027-03-03 | Contingency: replay/ledger/overflow repair briefs |
| 80 | 2027-03-04 | Contingency: repair verification, full invariant sweep |
| 81 | 2027-03-05 | Contingency: channel/risk/switch exploit repairs |
| 82 | 2027-03-06 | Contingency: channel/claim/sector reruns |
| 83 | 2027-03-08 | Contingency: PvP targeting/privacy/reconnect repairs |
| 84 | 2027-03-09 | Contingency: 52-week load and restore rerun |
| 85 | 2027-03-10 | Contingency: fresh-player PvE/PvP and UI/a11y repair verification |
| 86 | 2027-03-11 | Contingency: paired G1–G4/NPC/B and larger-run evidence closure |
| 87 | 2027-03-12 | Contingency: final performance, memory and Postgres verification |
| 88 | 2027-03-13 | Contingency: rights/operations checks, candidate evidence freeze |
| 89 | 2027-03-15 | T268 user go/no-go, release notes and approved remaining limits |
| 90 | 2027-03-16 | Authorized release window with smoke/restore checks, or explicit no-go |

Total: **90 working days**, including 10 explicit contingency days; no Sunday work assumed. Day 50 is a checkpoint, not release acceptance. Monte Carlo runtime or gate failures beyond the allowances move the date; never remove 52 weeks, PvP 52 weeks, conservation, validation or security to keep it.
