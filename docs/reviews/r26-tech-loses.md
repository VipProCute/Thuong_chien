# R26 — purchases are active; expansion execution and operating disruption dominate

## Verdict and evidence boundary

Read-only review, 2026-12-11. Only this report is changed. No code/content/schema changes, dependencies, tests, simulations, experiments, checkpoint re-scores or cloud jobs were run.

**Fix the buyer before subsidising the whole catalogue.** T385 already prices sales hires, replacement hires, wages, expansion fees and delay. The new failure is that the projected expansion need not survive until execution: the bot can hire, lose picking headroom, never expand, and keep paying the unused increment. It also repeatedly substitutes a new target for the originally purchased plan. Where expansion does complete, extrapolated home deliveries are not demonstrated incremental target demand. There is a separate large HRMS-only loss: DMS is not the explanation for every losing seat.

The existing CRM discount and full T367 catalogue each deliver **5/16 = 31.25%**, versus current **4/16 = 25%**. Neither is near B-2's 55–70%. Full T367 substantially reduces charged costs but does not add wins over CRM-only. **ERP is never bought; current-catalogue TMS is never bought. Neither drives those losses.**

One correction to the brief: current does **not** literally “never” reach 3★. Its residential WMS reaches 3★ in seeds 1/2/3 at **W33/W38/W28**. The pooled median is censored, which is different from zero attainment. Full T367 has 15 third-star purchases in 12 portfolios, earliest W10; CRM-only has one, W29.

### Sources and method

Required reading: `AGENTS.md`; `packages/contracts/src/tech.ts`; GDD §5 and §12.5 B-2/B-3/B-7; `docs/reviews/r24-tech-value.md`; `docs/prs/T385-tech-player-dms-crm.md`.

Evidence roots, all under `I:/AnhTu/Side_Project/_tc_gha_out/`:

| Short name | Root | Shard-local data directory |
|---|---|---|
| current | `tv12-current-69770a4/` | `tv12-current-69770a4-{j}/tv-current/s{j}/` |
| T367 | `tv12-t367-69770a4/` | `tv12-t367-69770a4-{j}/tv-t367/s{j}/` |
| CRM-only | `tv12-t367-crm-69770a4/` | `tv12-t367-crm-69770a4-{j}/tv-t367-crm/s{j}/` |

`j=0..3` means seed `j+1`. Each directory contains `rows.csv`, `summary.md` and finished `.match.json` checkpoints; shard logs are one level above the shard's experiment directory. Checkpoint metadata inspected identifies `69770a447acec2762afe164ebc2ca5172ae66de2`. This is **not** a measurement of today's main content: T388's 175k consultant fee and 12.5% security economics postdate these runs.

- The tables below transcribe accepted `BOUGHT` decisions for **PLAYER / tech**, not NPC rows or `tech1`. Week is `52 - weeksLeft`. The summary's industrial/residential/central/new-urban tech results are at `summary.md:20/52/4/36`, respectively, in every shard. The following lines `24/56/8/40` are **tech1**, not tech.
- CSV purchase locations are reproducible without matching giant JSON lines: tech PLAYER rows begin at lines **418, 1666, 2914, 4162** for industrial/residential/central/new-urban, then advance eight lines per week. Thus, for example, industrial W2 is line 426. Each seat has a subsequent, separate tech1 block.
- Acquisition and aggregate fees are the retained per-match sums; they reconcile to purchase prices and the family allocation below. `ownedTech` and `equippedTech` are **counts**, not SKU lists (`packages/test-harness/src/experiments/beta-common.ts:163-164`).
- `estimatedGainVnd` is a **remaining-horizon gross forecast**, not a weekly observation. `surplusVnd` is protected spendable cash, not forecast profit (`packages/test-harness/src/tech-player.ts:302-310`). Do not sum repeated weekly valuations.
- Paired Δ is `Σ52(tech.profitVnd - none.profitVnd)` for the same catalogue/seed/seat. Acquisition is capitalised; recurring fees are already in profit. Expense-accounting Δ is **paired Δ minus acquisition**, never minus fees again (`packages/test-harness/src/experiments/beta-tech-value.ts:55-73,176-182`).
- Family fee allocations are **reconstructions**, not family-labelled ledger exports: `(52 - first-purchase week) × initial fee + Σ(52 - upgrade week) × fee increment`. They reconcile to each portfolio's reported fees, including the grand totals. This does not establish a general absence of fee discounts/suspension outside these portfolios.
- Read-only Python aggregation requested approval and did not execute. Tables were assembled using file reads/searches and retained summaries; no approval or programmatic schema-validation PASS is claimed.

## 1. What was bought, when, and the paired outcome

All money in this report's tables is **M VND**, where 1M = 1,000,000 integer VND. Six decimal places in profit deltas retain the integer-VND result. `WMS 1@9 → 2@12 → 3@33` means three acquisitions of the same SKU; stars replace the prior level. Other vendors are not merged into an upgrade path.

### Current catalogue — 4 wins, 12 losses, no ties

| Seed | Seat | Accepted purchase timeline | Acquisition | Fees | Acquisition + fees | Annual profit Δ vs none |
|---:|---|---|---:|---:|---:|---:|
| 1 | industrial-C01 | DMS 1@2; CRM 1@3 → 2@7 | 48.00 | 30.20 | 78.20 | −184.184340 |
| 2 | industrial-C01 | DMS 1@2; CRM 1@3 → 2@7 | 48.00 | 30.20 | 78.20 | −262.354220 |
| 3 | industrial-C01 | DMS 1@2; CRM 1@3 | 18.75 | 16.70 | 35.45 | −344.442700 |
| 4 | industrial-C01 | DMS 1@2; CRM 1@10 | 18.00 | 14.60 | 32.60 | −137.984040 |
| 1 | residential-C02 | DMS 1@2; WMS 1@9 → 2@12 → 3@33 | 123.00 | 62.50 | 185.50 | −0.363774 |
| 2 | residential-C02 | DMS 1@2; WMS 1@4 → 2@8 → 3@38 | 123.00 | 62.00 | 185.00 | +332.142822 |
| 3 | residential-C02 | DMS 1@2; WMS 1@5 → 2@9 → 3@28 | 123.75 | 71.00 | 194.75 | +112.842432 |
| 4 | residential-C02 | DMS 1@2; WMS 1@26 | 23.00 | 15.00 | 38.00 | −78.081490 |
| 1 | central_market-C03 | HRMS 1@3 → 2@7; WMS 1@9 | 29.00 | 25.26 | 54.26 | +511.816704 |
| 2 | central_market-C03 | HRMS 1@3 → 2@7; WMS 1@7 → 2@11; CRM 1@22 | 84.00 | 55.76 | 139.76 | +1001.983308 |
| 3 | central_market-C03 | HRMS 1@3 → 2@5; WMS 1@5 | 29.00 | 27.34 | 56.34 | −95.132860 |
| 4 | central_market-C03 | HRMS 1@3 → 2@7 | 9.00 | 3.76 | 12.76 | −412.128520 |
| 1 | new_urban-C04 | DMS 1@2 | 3.00 | 2.00 | 5.00 | −1225.425042 |
| 2 | new_urban-C04 | DMS 1@2 | 3.00 | 2.00 | 5.00 | −205.263118 |
| 3 | new_urban-C04 | DMS 1@2 | 3.75 | 2.00 | 5.75 | −209.252348 |
| 4 | new_urban-C04 | DMS 1@2; CRM 1@22 → 2@25 | 48.00 | 19.10 | 67.10 | −85.409636 |
| **Total** | **16 pairs** | **43 accepted purchases** | **734.25** | **439.42** | **1173.67** | **4/16 positive** |

DMS costs 3.75M direct rather than 3M shop in seed 3's three DMS seats. Every other first DMS purchase here is 3M.

### CRM-only discount — 5 wins, 11 losses, no ties

Only the CRM economics row changes, not its retention effect. This is a distinct catalogue cohort, not a player-only reimbursement.

| Seed | Seat | Accepted purchase timeline | Acquisition | Fees | Acquisition + fees | Annual profit Δ vs none |
|---:|---|---|---:|---:|---:|---:|
| 1 | industrial-C01 | DMS 1@2; CRM 1@2 → 2@4 | 7.50 | 4.94 | 12.44 | −96.954620 |
| 2 | industrial-C01 | DMS 1@2; CRM 1@3 → 2@7 | 7.50 | 4.82 | 12.32 | −236.974220 |
| 3 | industrial-C01 | DMS 1@2; CRM 1@2 → 2@4 | 8.25 | 4.94 | 13.19 | −148.176120 |
| 4 | industrial-C01 | DMS 1@2; CRM 1@2 → 2@3 | 7.50 | 4.97 | 12.47 | −218.469020 |
| 1 | residential-C02 | DMS 1@2; CRM 1@2 | 4.50 | 3.50 | 8.00 | −90.174108 |
| 2 | residential-C02 | DMS 1@2; WMS 1@4 → 2@8; CRM 1@27 | 64.50 | 48.75 | 113.25 | +321.112850 |
| 3 | residential-C02 | DMS 1@2; CRM 1@2; WMS 1@5 → 2@11 → 3@29 | 125.25 | 70.50 | 195.75 | +60.819300 |
| 4 | residential-C02 | DMS 1@2; CRM 1@2; WMS 1@26 | 24.50 | 16.50 | 41.00 | −77.993600 |
| 1 | central_market-C03 | HRMS 1@3 → 2@7; WMS 1@9 | 29.00 | 25.26 | 54.26 | +511.816704 |
| 2 | central_market-C03 | HRMS 1@3 → 2@7; WMS 1@7 → 2@11; CRM 1@16 → 2@41 | 73.50 | 48.17 | 121.67 | +1147.520808 |
| 3 | central_market-C03 | CRM 1@2 → 2@11; HRMS 1@3 → 2@5; WMS 1@5 → 2@24 | 73.50 | 44.07 | 117.57 | −139.970220 |
| 4 | central_market-C03 | CRM 1@2 → 2@40; HRMS 1@3 → 2@7; WMS 1@26 | 33.50 | 18.62 | 52.12 | −1007.509180 |
| 1 | new_urban-C04 | DMS 1@2; CRM 1@2 → 2@10 | 7.50 | 4.76 | 12.26 | −1172.831372 |
| 2 | new_urban-C04 | DMS 1@2; CRM 1@13 → 2@17 | 7.50 | 4.22 | 11.72 | −67.652022 |
| 3 | new_urban-C04 | DMS 1@2; CRM 1@2 → 2@11 | 8.25 | 4.73 | 12.98 | +4.465418 |
| 4 | new_urban-C04 | DMS 1@2; CRM 1@2 → 2@23 | 7.50 | 4.37 | 11.87 | −48.984664 |
| **Total** | **16 pairs** | **58 accepted purchases** | **489.75** | **313.12** | **802.87** | **5/16 positive** |

### Full T367 — 5 wins, 11 losses, no ties

| Seed | Seat | Accepted purchase timeline | Acquisition | Fees | Acquisition + fees | Annual profit Δ vs none |
|---:|---|---|---:|---:|---:|---:|
| 1 | industrial-C01 | DMS 1@2; CRM 1@2 → 2@4; TMS 1@5 → 2@9 → 3@10 | 10.50 | 11.90 | 22.40 | −91.801127 |
| 2 | industrial-C01 | DMS 1@2; CRM 1@3 → 2@7; TMS 1@9 → 2@13 → 3@17 | 10.50 | 10.90 | 21.40 | −227.420924 |
| 3 | industrial-C01 | DMS 1@2; CRM 1@2 → 2@4; TMS 1@31 → 2@32 | 9.75 | 6.58 | 16.33 | −145.757540 |
| 4 | industrial-C01 | DMS 1@2; CRM 1@2 → 2@3; TMS 1@12 → 2@13 → 3@15 | 10.50 | 11.09 | 21.59 | −209.227445 |
| 1 | residential-C02 | DMS 1@2; CRM 1@2; TMS 1@5 → 2@9 → 3@10; WMS 1@20 → 2@23 → 3@33 | 19.50 | 15.41 | 34.91 | −22.474019 |
| 2 | residential-C02 | DMS 1@2; WMS 1@4 → 2@8; TMS 1@9 → 2@20; CRM 1@27 | 12.00 | 10.35 | 22.35 | +373.161054 |
| 3 | residential-C02 | DMS 1@2; CRM 1@2; WMS 1@5 → 2@11 → 3@29; TMS 1@31 → 2@32 → 3@36 | 20.25 | 13.12 | 33.37 | +130.678034 |
| 4 | residential-C02 | DMS 1@2; CRM 1@2; TMS 1@12 → 2@13 → 3@15; WMS 1@26 → 2@29 | 13.50 | 12.07 | 25.57 | −29.221808 |
| 1 | central_market-C03 | HRMS 1@3 → 2@19; TMS 1@5 → 2@9 → 3@13 | 12.00 | 10.00 | 22.00 | +41.973567 |
| 2 | central_market-C03 | HRMS 1@3 → 2@7; WMS 1@7 → 2@11 → 3@13; TMS 1@9 → 2@17 → 3@20; CRM 1@16 → 2@21 | 28.50 | 19.65 | 48.15 | +900.833015 |
| 3 | central_market-C03 | CRM 1@2 → 2@13; HRMS 1@3 → 2@5; WMS 1@5 → 2@9; TMS 1@31 → 2@36 | 21.00 | 12.49 | 33.49 | −67.270016 |
| 4 | central_market-C03 | CRM 1@2 → 2@40; HRMS 1@3 → 2@7; TMS 1@12 → 2@33 → 3@37; WMS 1@26 | 18.50 | 10.48 | 28.98 | −989.501493 |
| 1 | new_urban-C04 | DMS 1@2; CRM 1@2 → 2@10; Camera AI 1@26 → 2@30 → 3@37 | 10.50 | 5.54 | 16.04 | −1164.201336 |
| 2 | new_urban-C04 | DMS 1@2; CRM 1@13 → 2@17; Camera AI 1@23 → 2@24 → 3@28 | 10.50 | 5.27 | 15.77 | −56.344672 |
| 3 | new_urban-C04 | DMS 1@2; CRM 1@2 → 2@11; Camera AI 1@33 → 2@40 → 3@46 | 11.25 | 5.16 | 16.41 | +8.931118 |
| 4 | new_urban-C04 | DMS 1@2; CRM 1@2 → 2@23; WMS 1@26; TMS 1@27 | 10.00 | 6.67 | 16.67 | −45.824112 |
| **Total** | **16 pairs** | **106 accepted purchases** | **228.75** | **166.68** | **395.43** | **5/16 positive** |

Seat wins, current / CRM-only / full T367: industrial **0/4 / 0/4 / 0/4**; residential **2/4 / 2/4 / 2/4**; central **2/4 / 2/4 / 2/4**; new-urban **0/4 / 1/4 / 1/4**. The sole extra winning cell in either discount catalogue is seed 3 new-urban. There are only four seeds, with dependent repeated seats; these are descriptive counts, not a population win-rate estimate.

## 2. Per-family costs, estimates versus realization, and verdict

In the table, each catalogue cell is `portfolios; purchases at 1★/2★/3★; acquisition + reconstructed fees`. All gain ranges are forecasts at accepted purchases, not the sum of benefits from mutually overlapping horizons.

| Family | Current: bought n / costs | CRM-only: bought n / costs | Full T367: bought n / costs | Estimated versus realized gain | Verdict and smallest fix |
|---|---|---|---|---|---|
| **DMS** | 12; 12/0/0; **38.25 + 24.00** | 12; 12/0/0; **38.25 + 24.00** | 12; 12/0/0; **38.25 + 24.00** | W2 forecast **182.260–912.528M** gross; future operating path **107.79–263.39M**. Pure DMS current new-urban loses **205.263–1225.425M** in seeds 1–3. Residential seed 1 tech1 has **zero incremental revenue/COGS**, never expands, and loses **96M**. See exact bridges below. | **Policy, confirmed execution/valuation failure.** Do not cut a 3M licence to solve 100M+ staffing and lost-sale exposure. Tie acquisition/hiring to an executable, delay-aware path; unwind abandoned *incremental* staffing with severance; calibrate target demand and actual margin. `tech-player.ts:162-195,203-219,274-293,393-407`. |
| **HRMS** | 4; 4/4/0; **36.00 + 15.12** | 4; 4/4/0; **36.00 + 15.12** | 4; 4/4/0; **36.00 + 14.64** | 1★ path forecast **48.119–50.579M**; current 2★ marginal forecast **38.355–42.963M**. Current central seed 4 owns only HRMS2 and loses **412.129M**, while central seeds 1/2 with additional tech win. Training/market feedback cannot be priced from a fixed remaining-week throughput extrapolation. | **Policy/operating-path review first**, not proof that HRMS itself is inert or always harmful. Price upgrade wait and actual displaced fulfilment; defer training if remaining warehouse capacity cannot sustain the baseline service plan. Preserve profitable central paths when checking this guard. `tech-player.ts:104-117,379-381,424-425`. |
| **WMS** | 7; 7/4/3; **480.00 + 290.50** | 7; 7/4/1; **360.00 + 241.00** | 8; 8/6/3; **58.00 + 34.00** | Current accepted forecasts **37.546–126.820M**; T367 **3.657–121.902M**. Exact isolated realized pick/loss gains are **not retained**. Current residential portfolios range **−78.081M to +332.143M**, central WMS portfolios **−95.133M to +1001.983M**; these are *portfolio* outcomes. | **Content hurdle is real; family causality unproven.** Existing **20M / 0.5,1,2M → 2M / 0.05,0.1,0.2M** is the bounded candidate, not a measured standalone fix. First correct single-week backlog/margin extrapolation. `tech-player.ts:58-76,357-360`; `beta-tech.ts:82-84,279`. |
| **CRM** | 6; 6/3/0; **180.00 + 109.80** | 15; 15/11/0; **55.50 + 33.00** | 15; 15/11/0; **55.50 + 33.54** | Current 1★ forecasts **28.505–35.410M**, 2★ **45.583–48.101M**; CRM-only 1★ **7.323–35.143M**, 2★ **5.523–52.059M**. Realized retained allocations/fulfilment by family unavailable. Discount adds one portfolio win, not proof every new CRM purchase pays. | **Modest content candidate plus proxy correction.** Prefer existing **15M / 0.3,0.6,1.2M → 1.5M / 0.03,0.06,0.12M**, effects unchanged. Value actual repeat-order scope, rounding and deliverability; CRM2 reaches the 95% cap, so CRM3 has zero retention increment. `tech-player.ts:370-378`; `beta-tech.ts:88-90,281`. |
| **TMS** | 0; **0 + 0** | 0; **0 + 0** | 13; 13/12/9; **32.00 + 58.24** | T367 accepted 1★ gross forecasts **1.519–6.580M**, 2★ **2.487–9.030M**, 3★ **4.076–11.025M**. Actual freight-saving base over all weeks is not separately exported. Industrial still loses in every seed with cheap TMS; that does not make TMS the cause. | **Current content is unsuitable at starter volume**, but not a current purchase-loss driver. Candidate **20M / 0.5,1,2M → 0.5M / 0.04,0.08,0.16M** has intelligible unit economics; isolate after policy fixes. `tech-player.ts:44-46,361-362`; `beta-tech.ts:85-87,280`. |
| **Camera AI** | 0; **0 + 0** | 0; **0 + 0** | 3; 3/3/3; **9.00 + 2.26** | T367 accepted gross forecasts: 1★ **2.252–3.544M**, 2★ **1.794–4.281M**, 3★ **1.665–5.072M**. Warehouse book value proxy is not daily actual theft loss prevented. | **Not a baseline loss driver.** Leave out of smallest patch; do not adopt **0.5M / 0.01,0.02,0.04M** merely because full T367 exists. `tech-player.ts:77-78,363-364`; `beta-tech.ts:282`. |
| **ERP** | 0; **0 + 0** | 0; **0 + 0** | 0; **0 + 0** | No bought estimate/realized paid return. New ERP has no positive-gain acquisition branch; receivables are not profit. | **No R26 price/effect change.** Keep reported `NO_LIVE_GAIN`; do not invent an ERP loss. `tech-player.ts:272,349,357-385,428-443`. |
| **RPA, SCM, DWH, BI, Forecast, Cloud, iPaaS, Anti-DDoS, WAF, EDR, Backup/DR, NGFW, SOC/SIEM** | 0; **0 + 0** | 0; **0 + 0** | 0; **0 + 0** | No accepted purchases in these tech portfolios. Rejected valuations are not spending or realized losses. Risk is off. | No blanket subsidy, new effect or security retune from this evidence. RPA also uses an order-count proxy, not measured charged admin work (`tech-player.ts:79,365-369`). |
| **Total** | **734.25 + 439.42** | **489.75 + 313.12** | **228.75 + 166.68** | Family costs reconcile to all 48 portfolio totals above. | Full T367 cuts aggregate spend **778.24M** versus current, yet adds only **one win**. Different trajectories/NPCs prevent interpreting that difference as a fixed-activity rebate. |

### Why exact realized per-family benefit is not a column of invented numbers

`beta-tech-value.ts:162-168,423-425` persists aggregate weekly rows, final state and scoring inputs, not all weekly delivery/receipt/admin event reports. The final state **does** retain cumulative ledger balances, which support the exact cost bridges below, but not counterfactual family-labelled deliveries. `gtPacksSold` is consumer **sell-through**, not company deliveries (`beta-common.ts:158`). Neither ownership nor extra sell-through can simply be multiplied by the purchase-time margin and called realized WMS/CRM gain.

DMS-only and HRMS-only portfolios permit stronger attribution to those *whole control plans*. Mixed portfolios do not identify each family's marginal causal benefit. A faithful requested “estimated vs realized” comparison therefore includes quantified whole-plan outcomes and explicitly unavailable family cash-flow attribution, rather than treating 531M forecast and −96M P&L as the same accounting quantity.

## 3. Biggest loss mechanisms: quantified bridges

### A. Confirmed abandoned DMS path: 531.200M projected gross, zero incremental sales, 96M loss

Current, seed 1, residential **tech1** is useful forensic isolation, not a substitution for the full-tech table:

- `current/s0/rows.csv:2090`: buys DMS1 W2, quotes **531.199674M gross**, **110.44M future operating costs**, **2M added wages/week**, one hire, one-week wait, 46 productive weeks, and planned new-urban expansion **4.4M**. Full-tech initially makes the same purchase at `:1674`.
- Already at full-tech W3, `rows.csv:1682`, DMS is `NO_LIVE_GAIN`: **every cross-region path fails picking headroom after home backlog**; detail ends “path not funded”. The hire has already happened.
- The tech1 terminal checkpoint `c1010f903bd65b9e260d77ae041fb3e82ec52cee0710c4973339bc554b071adf.match.json:1` has **empty sales assignments and expansions**. Its paired none checkpoint is `f9a2f88277f5c12b4f852cbdbdc57a887714fd0ba9a5a1075d7d37a6a7dd481a.match.json:1`.
- Both have exactly the same annual revenue **6772.215M**, COGS **5084.546684M**, logistics **103.7128M**, spoilage **29.146972M**, rent and ending inventory/receivables. Tech1's wages are **560M vs 468M**, hiring **5.6M vs 3.6M**, tech fees **2M vs 0**. Thus **ΔP&L = −92 −2 −2 = −96M**. Capitalised acquisition is another **3M**, making expense Δ **−99M**.

This establishes **zero incremental invoiced value**, not a reconstructed physical delivery count. The planned target expansion never opened. It was not a case of forgetting to deduct wages: the forecast included them, but predicted revenue from an unexecuted plan.

**Concrete policy fix:** at `tech-player.ts:177-195,203-219,393-407`, validate the delayed path against the operating plan when staff/licence become usable, not only the low-volume observation at purchase. Avoid paying for a path with no credible post-delay picking/supply headroom. After pre-hiring, if the executable path disappears, stop retrying indefinitely and remove only excess staffing after pricing severance and maintaining home service. `service2-player.ts:54-55` restores a *minimum* workforce; it does not shrink this excess. A free DMS licence would leave **94M** of the recorded operating loss; free licence plus fees is not the answer.

### B. Pure DMS new-urban seed 1: lost business is larger than the payroll increment

Current tech and tech1 coincide here: only DMS1, 3M acquisition + 2M fees, annual Δ **−1225.425042M**. Terminal tech checkpoint `345dcffe6e3822dec681fdc6e444a12ed64ba2134661df9fd4c773ec0e1b9e08.match.json:1`; none `9dd5f481185f278935dd1af46c1b9286fcf3c818332a3640ae8f234d02e71dcc.match.json:1`, both in current/s0.

| Cumulative account | None | Tech | Effect on Δ profit |
|---|---:|---:|---:|
| Revenue | 12046.366000 | 7178.384000 | −4867.982000 |
| COGS | 9607.657620 | 5801.400858 | +3806.256762 |
| Wages | 470.600000 | 667.600000 | −197.000000 |
| Logistics | 65.223400 | 53.294000 | +11.929400 |
| Spoilage | 80.385228 | 55.014432 | +25.370796 |
| Hiring | 3.600000 | 5.600000 | −2.000000 |
| Tech fees | 0 | 2.000000 | −2.000000 |
| **Sum; rent unchanged** | | | **−1225.425042** |

The W2 decision forecast **894.996608M** gross from **suburban**, two hires, **5M/week** extra wages, future path **263.39M**. But the terminal expansion is **central-market**, committed day **316**, completed day **323** — W46/W47 — not that early suburban plan. This is material plan drift. Do not label the original 44 productive weeks as observed use.

Both current new-urban seeds 2/3 also buy only DMS and lose **205.263118M / 209.252348M**. Cheap CRM/full T367 improve some outcomes, but seed 1 still loses **1172.831372M / 1164.201336M**, far beyond the licence spend.

**Verdict: bot misvaluation/execution, not evidence for inflating DMS effects.** `tech-player.ts:184,194` holds `own delivered × target outlets / home partners × margin` across the productive horizon. It does not establish target sell-through, credit, inventory mix or daily delivery feasibility. Its minimum listed supplier-cost margin (`:58-65`) can also differ from service2's fastest feasible supplier (`service2-player.ts:79-89`). DMS completion merely adds partners; the engine does not create stock or revenue (`packages/sim-core/src/tech/dms.ts:480-490`). Correct the bounded plan, not the engine's access semantics or protected cash reserve.

### C. Industrial seed 1: a completed expansion still fails its forecast

Current/s0 tech `11ad8a801a11afbf1bb19a8b6a36b39f1f82f01238d7073a0589501d2fd61243.match.json:1`; none `d9979c8ed54fc854bf167a1d7fcd4ca2328516ac44e3c58e873373bd94620d83.match.json:1`.

Residential expansion is committed day **22**, completed **29** (W4/W5), so this is not an unexecuted path. Nevertheless annual revenue is **5821.088M vs 6022.856M**: **−201.768M**, not demonstrated incremental business. Wages are **+98M**, hiring **+2M**, fees **+30.2M**. Lower COGS **147.476M**, spoilage **0.608160M**, and higher logistics **0.3005M** bridge to **−184.184340M**.

The DMS forecast was **185.720262M** gross against **107.79M** future operating cost; CRM forecasts were **35.359380M** and **48.100635M**. The portfolio does not realize that picture. All industrial pairs lose under all three catalogues, even when DMS+cheap CRM acquisition/fees are just **12.32–13.19M**. This is strong evidence against solving industrial losses through licence prices alone, but does not separately identify the CRM contribution.

### D. HRMS-only central seed 4: do not blame an unbought DMS/WMS/ERP

Current central seed 4 buys **HRMS1 W3 / HRMS2 W7 only**, no DMS, WMS, CRM or ERP, and loses **412.128520M**. Checkpoints current/s3 tech `66a1ac633385ab86576e82946745a9d92c4568cd4b912c8022e3b22a25811d02.match.json:1`, none `14ca2ded8ebd3678fa63924fcf6846046a0a867ca486092a637de54cbcdd2910.match.json:1`.

Revenue falls **1423.560400M**; COGS fall **1015.647824M**; wages rise **1.6M**; logistics rise **0.1962M**; spoilage falls **1.340256M**; fees rise **3.76M**. These sum to **−412.128520M**. The 9M purchase is capitalised and is not the cause of this operating P&L gap. The 1.6M wage-account difference is consistent with two 800k warehouse courses; the terminal ledger alone is not a dated training-event history.

HRMS's controls/training change operations. `trainingGain` subtracts immediate course/downtime cost (`tech-player.ts:111-117`) but extrapolates a fixed usable-backlog/margin gain; the first licence's valuation does not know the actual future upgrade-offer wait. The engine's demand/service feedback can make a temporary throughput loss much larger than the one-week lost-margin estimate. **Policy diagnosis is warranted; a precise allocation to individual training weeks is not available.** Add a baseline-service/downtime feasibility check and actual upgrade delay to this path before cutting HRMS fees. Do not simply ban HRMS: central seeds 1/2 are two of the four current winners.

### E. WMS/TMS: content economics versus policy persistence

WMS accounts for **770.5/1173.67M ≈65.6%** of current technology spend and **601/802.87M ≈74.9%** of CRM-only spend. It deserves content attention, but not the claim that it caused every losing operating path.

- Current WMS3, residential seed 2 W38, is accepted for **74.551414M projected marginal gross** versus **60M acquisition +14M incremental remaining fees =74M**: only **0.551414M** forecast headroom. One week's saturated picking/backlog is extrapolated fourteen weeks. Replace optimistic catalogue margin and require persistent *deliverable*, stock-backed benefit; do not make a broad capacity buff.
- At the explicit suitable starter example from R24 — 17,500 packs/week, 5% extra picking, 500 VND contribution/pack — WMS1 gross is **437.5k/week**, below current **500k** fee, before receiving savings. Candidate fee **50k**, price **2M** gives static payback `2M/(437.5k−50k) = 5.16 weeks`. This is **illustrative content arithmetic, not a measured family median**. Receiving damage savings must be added from real receipt quantities/rounding, not expiry or residual lots.
- TMS1 at 17,500 delivered packs ×100 VND eligible freight ×8% saves **140k/week**, below current **500k** fee. It needs **62,500 packs/week just to cover current upkeep**. Candidate **500k /40k** yields net **100k/week**, static payback **5 weeks**. No current or CRM-only TMS purchase occurred, so this hurdle explains rejection, not an observed paid loss.
- TMS's consumer is live and scoped to eligible GT variable freight (`packages/sim-core/src/round.ts:1157-1167`); WMS picking/receiving savings are also live. Full T367's cheap TMS is acquired in 13 portfolios, but adds **no winning cell over CRM-only**. That is not evidence of zero TMS savings: full T367 also changes WMS/Camera/search and NPC decisions.

## 4. Ranked minimum changes and expected B-2 arithmetic

### What can and cannot be forecast

At N=16, 55–70% means **9–11 strict positive pairs**: 8/16 is only 50%; 12/16 is already 75%. Current needs **five to seven additional wins**; either discount catalogue needs **four to six**. A prevented loss becoming a tie does **not** satisfy the win criterion.

A useful fixed-trajectory upper-bound calculation: erase **all current tech fees** from P&L, leaving every delivery, wage and NPC decision unchanged. Only residential seed 1 crosses zero: `−0.363774 +62.5 = +62.136226M`. Every other loser remains negative. That generous fee-forgiveness calculation yields **5/16 =31.25%**, not 55–70%. Making capitalised purchase prices free does not directly increase operating P&L; any real improvement must come through changed cash/decisions/operations. This is arithmetic, **not an experiment or a simulated free-tech result**.

If existing four wins survive, the five least-negative current cells need improvements strictly greater than **0.363774, 78.081490, 85.409636, 95.132860, 137.984040M** (residential-1, residential-4, urban-4, central-3, industrial-4). Their thresholds sum to **396.971800M**, with at least one VND beyond each zero boundary. Converting them yields `4+5=9/16=56.25%`. Adding the next two deficits **184.184340M /205.263118M** would yield `11/16=68.75%`, total thresholds **786.419258M**. This is the scale of operating recovery required, **not a prediction that the proposed patch delivers it**. Removing current fees first still leaves **63.081490 /66.309636 /67.792860 /123.384040M** of the next four deficits, totalling **320.568026M**.

| Rank | Minimum owner change | Expected share supported by these observations | Main risk / confirmation required |
|---:|---|---|---|
| **1** | **DMS execution/abandonment guard**, in `tech-player.ts:177-219,274-293,393-407`: price the path at staff/licence readiness; do not strand speculative hires when headroom vanishes; do not value a silently substituted target using the original target's forecast. Maintain a bounded real plan or cancel excess staffing with severance. Use deliverable target contribution and realized procurement margin rather than home-volume equivalence. | No measured post-fix share. The forensic −96M abandoned path can recover to **a tie**, not automatically a win. Ten of the twelve current DMS-bearing portfolios lose, so there is enough exposure to seek five conversions, but simply returning them to no-tech does not create those wins. The **9–11/16** range is conditional on measured positive operating gains above the explicit thresholds and preserving current winners. | Hires cannot be undone for free: staffing rules have severance and seven-day delay (`beta-operations.ts:50-53`). Do not remove replacement capacity needed for committed projects/home delivery. Do not relax replenishment/payroll reserves. This is player-policy-only: it should not directly alter NPC valuation. |
| **2** | **HRMS path feasibility**, `tech-player.ts:104-117,379-381,424-425`: include upgrade waiting, baseline fulfilment lost during a course, and recoverable demand; defer training when remaining picking cannot sustain the baseline plan. First inspect the HRMS-only central loss rather than applying a DMS-only story. | Current central has **2 wins /2 losses**, including one **−412.129M HRMS-only** cell. Repairing that one to a *positive* result while preserving everything else gives `4+1=5/16`; returning it to a tie leaves **4/16**. Combining with DMS recovery still needs the five net conversions above. | A blanket no-HRMS guard may remove both large central wins. No benefit claim survives without checking both losing and winning seeds and held-out seeds. No price/effect inflation is justified by this operating disruption. |
| **3** | If an economic row is changed, **CRM-only first**: adopt the existing `beta-tech.ts:281` candidate **P=1.5M, fees30/60/120k**, effects/cap unchanged. Pair with corrected CRM scope/margin (`tech-player.ts:370-378`), not forced CRM3. | **Observed standalone catalogue result:5/16, not a forecast55–70%.** At R24's explicitly suitable 15M/week unretained contribution base, +2pp gives **300k gross**, **270k net**, `1.5M/270k=5.56 weeks`; current gross equals300k upkeep, so no finite static payback. That example is not a measured median. CRM-only still needs **four to six additional positive pairs**. | Fifteen buyers versus six creates wider policy exposure. New-urban seed3 is only **+4.465418M** before acquisition and negative after expensing it. Central seed4 worsens sharply. Content must be global, not treatment-only. |
| **4** | Only after the above, isolate **WMS**, then **TMS** existing economics at `beta-tech.ts:279-280`, without adopting Camera/RPA/search changes by default. No ERP, security or engine-gate patch. | Full T367 is the available bundled observation: **5/16**, the **same cells** as CRM-only. It cannot justify expecting another +4 to +6 wins. WMS/TMS candidate unit economics are plausible at suitable volume, but standalone share effects are **unidentified**. | NPCs value WMS/TMS and also get these prices. Cheap paths accelerate legal 3★ and can affect standings in both control and treatment. Isolate catalogue rows and remeasure before adoption. |

**Recommendation:** smallest first patch is rank 1's bounded execution/abandonment correction, with rank 2's independent HRMS diagnosis addressed before declaring the remaining central losses “content”. If a catalogue treatment is retained for the next owner-run comparison, use CRM-only rather than the full five-family bundle. Do not promise B-2 acceptance from these data. The defensible content-only planning baseline is **31.25%**, and policy uplift must be measured against the required **9–11/16** count, including ties and lost winners.

## 5. B-3, B-7 and NPC guardrails

### B-3: preserve the release, do not buy stars for the metric

- GDD §5.5, `packages/contracts/src/tech.ts:140,289-291`: 52-week matches forbid 3★ before **W10**. Keep the gate and 25% focus; no contract change is requested.
- Current observed third stars **W28/33/38**; CRM-only **W29**; full T367 earliest **W10**, all observed third-star purchases W10+. Cheaper TMS makes the boundary relevant immediately; price reductions can accelerate stars without violating it.
- The cohort does not include reroll-one versus reroll-max policy contrasts. Do not call B-3 closed from the legal-release observation. Nor should CRM3 be forced: retention is already capped at CRM2.

### B-7: operating wins can conceal failure to earn back acquisition

Subtract acquisition once from the same paired annual operating Δ:

| Catalogue | Asset/operating P&L wins | Acquisition-expensed P&L wins | Cells losing positive status |
|---|---:|---:|---|
| Current | 4/16 | **3/16** | Residential seed3: `112.842432−123.75 = −10.907568M` |
| CRM-only | 5/16 | **3/16** | Residential seed3: `60.819300−125.25 = −64.430700M`; urban seed3: `4.465418−8.25 = −3.784582M` |
| Full T367 | 5/16 | **4/16** | Urban seed3: `8.931118−11.25 = −2.318882M` |

These are direct accounting arithmetic on retained results, **not new score re-runs**. All remain below half; that negative pooled sign does not establish B-7 acceptance for a future positive reference. In a candidate approaching nine wins, expensing marginal winners can reverse the B-2 result. Re-score all three supported weight vectors and both accounting treatments with frozen, consistent pars; do not tune score weights to rescue a bad purchase. The retained shard summaries already contain such diagnostics for the old cohort, but this review has not recomputed them or approved new economics through B-7.

### NPCs and global content

NPCs buy from the **same catalogue and authoritative shop rules** (GDD §5.7). `packages/sim-core/src/npc/utility-v3-compose.ts:251-285` values WMS/TMS but filters out other new family valuations. Consequently:

1. A DMS/HRMS player-policy correction is the cleanest first diagnosis; it changes player decisions, not NPC prices or rules.
2. CRM-only discounts do not automatically teach NPCs to value CRM. Wider player access can create a policy asymmetry; measure it rather than claiming global fairness from B-2.
3. Full T367 changes NPC WMS/TMS purchasing and search as well as the player. Its matched-none comparator controls the catalogue *within* the cohort, but the difference between catalogue cohorts is not an isolated player discount effect.
4. On the candidate published revision, owners should run the existing rotated-profile/public-best NPC strength protocol and examine profile shares, bankruptcies, acquisitions and seats. No free NPC tech, scripted stars, treatment-only prices, or inside-comparison par refit.
5. This risks-off evidence cannot decide B-8 security ROI. Do not infer effects of T388's already-adopted security/reroll economics from old `69770a4` data. Joint current-main balance needs separately labelled confirmation.

## Handoff

- **Task:** R26 read-only diagnosis of tech purchases, losses, policy versus content, and ranked minimum changes. The 48 full-tech portfolios and reconstructed family costs are recorded above; attribution limits are explicit.
- **Files changed:** `docs/reviews/r26-tech-loses.md` only. Caller/test/fixture/export reach considered: `techPlayer` → direct/shared tech-value runner → service2 operations; `betaTech`/`betaTechT367` → shared player/NPC catalogue; engine DMS/training/passive consumers; purchase/accounting checkpoints. No caller, test, fixture, contract or export needs changing for this documentation-only task.
- **Tests run and result:** **Not run — read-only documentation review; simulations/experiments prohibited. No test summary or PASS claimed.** Read-only file searches, retained summary reconciliation and terminal ledger bridges were used; Python aggregation did not execute.
- **Known limits:** Four seeds, dependent seats, old source/content cohort, no individual-family counterfactuals or complete dated fulfilment/training/admin event history. Exact incremental delivery counts and per-SKU median payback cannot be recovered from the retained aggregate columns. Cost allocation reconciles but is not family-labelled fee telemetry. Share targets and fixed-trajectory fee forgiveness are conditional arithmetic, not a predicted or measured patch result. No B-2/B-3/B-7/NPC acceptance is established.
- **Requests to other owners:** Harness owner: implement/review bounded DMS execution/abandonment and HRMS downtime/upgrade-wait valuation, with focused command/invariant tests; expose existing own target-fulfilment and plan-state evidence without inventing a passive buff. Content owner: consider CRM-only before isolated WMS/TMS economics, keep ERP/security untouched for this diagnosis. Coordinator/NPC owner: approve candidate scope and run held-out paired B-2, full B-7 and global NPC confirmation on the actual candidate revision, preserving B-3's W10 release. Any new contract/telemetry schema goes through the coordinator. No dependency, commit, push or install is requested here.
