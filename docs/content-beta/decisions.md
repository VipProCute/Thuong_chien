# Beta decisions (user and coordinator)

Source of truth for choices the GDD leaves open. Gap ids refer to `gaps.md`.

## User decisions (2026-12-01)
| Gap | Decision |
|---|---|
| Scope | Go-live = full GDD Beta S5: 52-week matches for PvE **and** PvP, 1+7 companies, 20 industries, tech shop (S3), S4 channels/risks, sector switching. 12 weeks stays only as a fast test format. |
| U01 | **5 regions** (GDD maximum). Industrial and residential keep their M1 data; three new regions get game-assumption data (see U07). |
| U03 | **12 opening outlets** per company, as GDD §15; rents, wages and catchments are rebalanced for this baseline. |
| U07 | Missing numbers = **game assumptions with a written reason**, anchored on quick public Vietnamese market research where possible (like `docs/seed-rationale.md` for M1), then tuned by balance experiments on Modal. Never present a game assumption as real market data. |
| U06 | **PvP enabled for 52 weeks, and humans may play disruption cards on each other** from week 8, with the GDD §7.5 anti-teaming rules (shields, per-target limits). Hazards and cards keep the "Hòa bình" switch for Tutorial/Casual. |

## Coordinator defaults (to apply in B0 contracts; user may override later)
- U02: use the GDD's 60 illustrative goods as the goods catalogue (3 per industry); the 76 GDD SKUs are technology products. Stable ids: `<categoryId>-<nn>`.
- U04: extend storage to ambient / chilled / frozen / fresh with explicit outlet capability flags; region-specific rents and wages are content fields.
- U05: C04 tea is not online-eligible in Beta; "large pack" = the industry's largest pack in the catalogue.
- U08–U20 (shop, risk and effect edge cases): the B0 contracts task picks the simplest deterministic rule consistent with the cited GDD sections and lists each choice here, one line each, for coordinator review.

## Coordinator decisions on the S3 shop mockups (2026-12-01)
- Tech effects start the week **after** the purchase is locked (PLAN-BETA §1 rule; "hiệu lực từ tuần sau khi chốt").
- A new SKU goes to the bench automatically when equipped slots are full; with a full bench, new 1★ offers are disabled, upgrades of owned SKUs stay allowed.
- `rolling_positive_net_saving` window = **4 weeks** (matches the DWH 4-week window); balance may change it later.
- Slot 1 draws an ACTIVE family (DMS/ERP/HRMS) from the tiers open in that week band; slots 2–5 may also show ACTIVE families.
- The HUD shows the draft cash after planned purchases (e.g. "38,0 → 13,0 tr", marked as draft), because the HUD is always visible.
- A shop quick-access button sits in the HUD on every tab (GDD §5.7: shop lives in ERP).
- First-ever shop and "all 5 sold" states are drawn by the UI task (T222), not the mockup.

## Coordinator decisions on the setup / season / sector-switch mockups (2026-12-01)
- An industry is **locked** in a region whose outlets lack the storage it needs (chilled/frozen/fresh); no "buy cabinets" option in Beta.
- A late sector switch (weeks left ≤ downtime + payback) is **warned, not blocked**.
- Final score shows on the GDD's 0–200 scale (each part clamped 0–200, weights 45/30/15/10).
- The 12-week format stays out of player setup; it lives only in the tester panel (`?tester=1`).
- Season/event names and new-region numbers in mockups are illustrative until the content tasks land.

## Coordinator decisions on the S4 mockups (2026-12-01)
- Disruption-card spend cap = **10 % of start-of-round cash** (GDD §7.5 wording wins over the earlier brief's "opening cash").
- Shields and ineligible targets are never shown individually: the target picker shows only legal targets plus a count of the rest.
- Forecast horizon 3 weeks; DWH 1/2/3★ = 4/12/52-week windows, with the free "previous week" view without DWH.
- Insurance enrolment starts the week after purchase; deductible and ceiling stay "đang đo" until risk content lands.
- Visible vendor and marketplace names are fictional everywhere (Vạn Tín, Lục Hà, Mộc Lam, Bắc Đẩu, Chợ Mạng Sen…); the UI port of screens 11–13 (T222/T223) must replace the real names those mockups still show.

## Coordinator decision on finance accounting (2026-12-01)
- Loan principal and accrued interest go to a separate **`loan`** liability account (added like `interest`: optional, zero dropped, legacy hashes unchanged), not to `payable`, so the invariant "sum of payables = payable balance" keeps holding. Interest expense posts to `interest`. Follow-up task T228b: contracts + erp.ts use the shared `LoanSchema`/`CreditLimitsSchema` from `finance.ts` and persist `financeState`.
- Two more accounts, added the same way as `interest` (optional, zero dropped, legacy hashes unchanged): **`fixed_asset`** (owned-store opening capex is an asset at carrying value, no depreciation in Beta, written off on close; scoring counts it like other assets) and **`channel_fees`** (marketplace/payment/return-handling fees and D2C setup/weekly fixed). Site rent stays `rent`. Contested sites: winner pays its own committed rent (first price). Follow-up T233b moves sites.ts/online.ts postings from the `rent`/`logistics` shortcuts to these accounts.
- Tech accounting (GDD scoring: purchases/upgrades are assets, weekly fees are expenses): **`tech_asset`** (purchase and upgrade payments, carrying value; sale removes it at cost and books the 40 % refund difference to `tech_fees`) and **`tech_fees`** (upkeep, rerolls, IT capacity upgrades). Same optional/zero-dropped treatment. T273's `TECH_EXPENSE_ACCOUNT = 'rent'` stand-in and T216's postings move to these in T273b.
- Insurance gets its own **`insurance`** account (premium expense; payouts credited back to it), added with the next contracts change like the other Beta accounts; until then `INSURANCE_ACCOUNT = 'spoilage'` (shortcut in risk/insurance.ts). Deductible and ceiling: none in Beta (the GDD's 80 % of lost cost after 14 days is the only rule); revisit only if balance shows an insurance exploit.
- Beta scoring targets (no GDD numbers): equity 1,000,000,000 VND (2× opening cash), cumulative profit 500,000,000 VND, market share 1250 bps (fair 1/8). Placeholders for the balance pass (T262).
- ERP finance (coordinator ruling 2026-12-04, T262c): game-assumption loan offers and 15-day cash-price supplier credit terms added for T301/W12 commands, **to measure**, with positive borrowing costs above idle-cash return (0); warehouse asset offers remain blocked pending a coordinator-approved content schema (no free-money loop).

## Coordinator decisions from the R09/R11 fixes (2026-12-02)
- Shop offer ids use public company identity plus week/refresh/slot, never seed-derived state.
- Mandatory payroll pays the available unreserved cash; the rest becomes a wage payable due next week. Discretionary HRMS buckets are funded in full after payroll, KPI before retention; unfunded retention gives no protection.
- HRMS suspension keeps past decisions and staff commitments but disables current and future automation; regaining stars does not re-enable it.
- ERP auto-PO waits for the supplier MOQ instead of overshooting the target. DMS allocation serves signed expansions first, then routine routes in region-id order.
- Demand per use group is content data: optional cohort-total weekly milli-units with deterministic fractional carry; absent fields keep the legacy equal split.
- Opening inventory: every company starts with the same derived cost-value target (historically 17,401,263 VND; T262d procurement changes recompute it to 17,280,000 VND, whole packs; shortfall bounded by one pack of each SKU). Starting cash stays 500M.
- Online eligibility uses explicit catalogue pack rankings. Gift SKU C12-03: markup 2,500 bps, price sensitivity 80,000 (SKU-level overrides).
- Known limit kept on purpose: use-group seasons (tea and gift profiles in weeks 47–6) wait for group-scoped season targets plus calendar week at the market seam; Beta is playable without them.

## Coordinator rulings for site opening and online demand (2026-12-02, unblock T240b)
- **Site staffing:** `RetailSiteContentSchema` gets optional `staffRequired` (integer headcount; absent = site cannot be opened). `an-phu-beta` value: **2** per site (game assumption: one small store, two shifts; balance may change it). Staff are the company's sales-role headcount; `staffAvailable` = that headcount minus the staff already committed to its pending and open sites. Staff stay committed while the site is pending or open and are released on close. Wages are unchanged (the same people are paid by payroll).
- **Online demand:** authorised inside the market model. Online channels are extra alternatives in the existing shared-wallet choice pass of `logit-v3`, weighted by `onlineReachBps` (cohort × category × occasion) and the online price; admission is `dispatchOnlineOrder` from stock; a refused dispatch goes to the one existing retry pass. No second market pass, no synthetic GT outlet. `cohortId`/`demandOriginId` stay on the order and are never sent to clients.
- **Report rows:** `WeeklyReport` gets optional `channelRevenue` rows per company: `{ channel: 'GT' | 'OWNED_STORE' | 'MARKETPLACE' | 'D2C', revenueVnd, packs }`, absent for matches without channel state. Contracts 0.11.1.

## Coordinator rulings after R12 (2026-12-02)
- **Two balance arms for Beta (R12 finding 6).** *Stationary G2* (seasons/events/risks off) keeps every W6–52 weekly median > 0, fill 60–90 % and max-plan median margin ≤ 25 %. *Seasonal viability* (seasons on, events/cards/hazards off, paired calendar starts) requires median 52-week cumulative net profit > 0 per seat, annual median margin ≤ 25 %, no unpaid mandatory obligations in the confirmation pairs and bankruptcy ≤ 2 % on the full sample; weekly medians there are a diagnostic only. Low-season losses never excuse supply failures.
- **Balance is judged with a competent player.** Beta balance runs use the `servicePlayer` arm (T260a: lead-time-aware, recovers from zero weeks); the old `playerCommands` arm stays as the comparison and as the 12-week G2 player. Content is tuned only after the player is fixed (R12 order: policy → throughput → opening stock → fixed costs).
- **Contracts 0.11.2:** owner DTO carries the seat's own `dms` / `erp` / `hrms` rows; research owner view allows `windowWeeks: 1` (free previous-week view without DWH).
- **Beta NPC strength targets (R13; the M1 per-profile 15–40 % band cannot hold for seven profiles plus a player: shares sum to 100 %).** Same intent, eight-company form: sensible player wins 20–40 %, best frozen plan ≤ 60 % on held-out seeds, every NPC profile wins ≥ 5 % and none > 40 %, NPC bankruptcy ≤ 2 %. Win = canonical final ranking (split ties), reported with sum-to-one checks.
- **Beta NPCs get a new versioned model `utility-v3` (R13 ranks 1–5)** instead of changing `utility-v2`, so legacy and current Beta goldens replay. It restores seat spreading from public occupancy only, lead-time-aware supply, learning from entitled history, and composes the existing tech / channel-risk / sector policies under one cash reservation. Parameter tuning (T261) only after it lands.
- **C10 procurement spread (historical coordinator ruling 2026-12-04, T262a / R18 §4; superseded by the T262d candidate below).** Balanced supplier cost was set to 94% of reference wholesale, economy/balanced/fast factors 0.96 / 1 / 1.04 unchanged; equal-value opening packs recompute. This was a game assumption **to measure**, not measured balance acceptance. The later f08d08e coverage found four losing C10 seats; retain this entry as history, not the current candidate. Tension with GDD §4.13's 15–25% player-company margin aim is not resolved by procurement-spread arithmetic.

## Coordinator ruling on seat-profit spread (2026-12-04, T262d)

- **Target:** measured by `beta-coverage` with competent player **service2 p100-c14** pinned per seat, **utility-v2** NPCs, logit-v3, events/seasons/risks off: **every offered seat must have positive 52-week annual profit and fall within 0.4×–2.5× the all-seat median annual profit**. Recompute that median from the measured offered-seat set; do not substitute the old 795M median or the candidate's predicted median. Separate seasonal, service, margin, accounting, NPC-strength and held-out gates remain separate; this ruling does not declare them passed.
- **Evidence and candidate status:** f08d08e coverage completed 97 seats, median 795M, range −648M–3,206M, ten losing seats. The three setup crashes (suburban-C06, industrial-C14, suburban-C14) are not modeled, not zero-profit observations. T313 owns availability; any newly offered seat needs measured coverage. The decomposition, source coefficients, motivating rows and all 97 predictions are recorded in [t262d-balance.md](t262d-balance.md).
- **Superseding C10 candidate:** T262a's **94%-of-reference-wholesale balanced cost** is superseded for the pending T262d candidate by **78.5%**, keeping economy/balanced/fast factors **0.96 / 1 / 1.04**, lead times, MOQs, reference prices, pack units and expiry unchanged. Balanced C10-01/02/03 costs become **15,700 / 39,250 / 74,575 VND**; derived opening costs and quantities must preserve the common equal-value inventory rule. Four historical C10 losses, including central_market's −648M/bankruptcy W45, motivate reversing the over-correction. This is **to measure**, not approval of a measured optimum or recovery path.
- **Assumption policy:** all candidate supplier costs, buying frequencies and rents are **game assumptions, to measure**. Large procurement spreads, especially the sachet and C19 changes, are explicitly documented **game exceptions**, not researched category margins. Research anchors provide no category-specific supplier quotes or measured frequencies for the changed frequency categories. The residual variable-sink proxy is **not COGS**; consumer packs versus wholesale revenue leave sachet mix **unidentified**; stockout attenuation is an **unmeasured arithmetic assumption, not engine elasticity**. These qualifications are part of the candidate, not optional caveats.
- **No measured acceptance:** the temporary pure-arithmetic calculation verified predicted median **958.8M**, band **383.52M–2,397M**, range **388.933M–2,386.576M** across 97 modeled rows. These are predictions from rounded historical data, not simulations, confidence intervals, measured profit or a passed gate. The coordinator must re-run `beta-coverage` on Modal on a pinned current snapshot and the actual offered set before judging this target; content validation, opening-value tolerance, explicit spread exceptions and legacy/version handling remain the implementation owners' responsibility.

## Earlier warehouse ruling (2026-12-02)

- **Beta starting warehouse (R15, 2026-12-02).** R15 measured warehouse space as the binding Beta supply limit (industrial-C01, servicePlayer: 12k units → fill 38.3 %, profit 42.3M; 24k → fill 51.8 %, profit 320.8M; doubling picking staff instead → 38.5 %, 50.0M). The GDD 12k baseline was sized for M1's 4,600 industrial households; Beta has 4×. Ruling: `an-phu-beta` starts at 24,000 capacity units (one content change, documented as a game assumption "to measure", goldens re-pinned once), after T241 lands. Fix the player policy (T260b) before any further capacity change; buying more space stays an ERP decision once ERP asset commands exist.

## T262e candidate record — regional seat repair (2026-12-04)

- **Not a new coordinator acceptance ruling.** Commit 4536254 measured T262d at zero losses, **89/97** inside the profit band. Preserve that historical result and the T262d ruling above. The target remains every offered seat positive and within **0.4×–2.5× the newly measured median**, under the same coverage policy/NPC configuration. No local 52-week runs are authorized by this candidate.
- **Regional levers, all game assumptions to measure:** suburban C01 fit/budget **7500→9000 bps / 45000→54000 VND**; residential/new_urban C10 independent fit **10000→8000 / 10000→7000**, budgets **50000→40000 / 50000→35000 VND**. F10 no longer aliases rice/condiments. C19 S/L/any eligibility: central **400/600/1000→800/1200/2000**, urban **800/1200/2000→600/900/1500**, suburban **600/900/1500→750/1125/1875 bps**. Keep industrial/residential C19 eligibility unchanged. No rent, population, household-mix, wage, storage/capability, price or source-frequency edit.
- **Narrow shared contribution lever:** C18-01 supplier costs **552/616/680→152/216/280 VND** (cheap/balanced/fast, −400 each); C18 bottles/body wash, MOQs and lead times unchanged. Exact reference spreads **90.5/86.5/82.5%** are a deliberately large **game exception, to measure**, not researched procurement margins or a margin-gate waiver. This supersedes only the old C18-01 exception. No existing region-specific supplier-price field is invented.
- **Calibration and predictions:** [t262d-balance.md, T262e appendix](t262d-balance.md#t262e--regional-seat-repair-2026-12-04) records old-model error, measured baselines, every one of the 20 touched-category seats, all 18 changed economic values and the incremental model. Old-model MAE on these 20 seats **734.615M**; a category-wide bias correction worsens C18/C19 MAE. Conditioning on each measured seat gives zero baseline reconstruction error **by construction, not predictive validation**. The `ownStockoutDays` aggregate is not a lost-demand fraction; the old attenuation is not reused. New arithmetic predicts 97/97 inside a rounded median-1036M band, but unit elasticity, actual SKU COGS, shared-wallet/competitor response and the future median are unmeasured. In particular, unchanged seats near the band edges are not guaranteed safe by this fit.
- **Opening assets and replay:** retain the **17,280,000 VND** equal cost-value target, whole-pack tolerance and 500M cash. Only C18's opening quantities/cost basis change; C19's proportional eligibility edits retain opening mix. No content version, legacy M1 data, golden or export is changed here. Coordinator must retain frozen old Beta content for old saves, handle version/public-score expectations, and run pinned **Modal** coverage before claiming all eight repaired without regressions among the 89. Separate accounting, margin, seasonal, service, NPC and held-out gates remain unchanged.

## Coordinator ruling on the last two seats (2026-12-04, after T262e/T262f)
- **central_market-C19 is a deliberate weak seat, excluded from the 0.4×–2.5× band.** Measured 116M (coverage-8dce662). T262f: all 12 central outlets accept C19, so it is not storage access; revenue is only 1.4B, so it is low baby-care demand in a wet-market district, not a broken supply chain (doubling eligibility in T262e moved it only 27M → 116M; reaching 423M would need ~90 % of households with small children). The public setup facts derive region fit from demand, so players see it as a low-fit seat before choosing. It must stay profitable; the band applies to the other 96 offered seats.
- **suburban-C13 (419M vs a 423M floor, 1 %) is treated as single-seed noise.** Re-check it in the next multi-seed coverage before any change.
- **Harness follow-up:** coverage writes annual totals only; per-week supply-flow rows (PO, receipt, warehouse, delivery, shelf, sell-out, unmet) are wanted before the next seat diagnosis.
