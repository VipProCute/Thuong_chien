# D05 — Draft `docs/PLAN-BETA.md`: from M1 to the GDD Beta (S3 → S4 → S5, 52 weeks)

Owner path: `docs/PLAN-BETA.md` (new) only. Read-only everywhere else. No code.

## Decision (user, 2026-12-01)
Go-live is the **full GDD Beta S5**: 52-week matches for **both PvE and PvP**, 1+7 companies, 20 industries on one map with 3–5 regions, the tech "auto battler" (S3), full tech and risk (S4: 20 families, 8 vendors, GT / private chain / online channels, DWH/BI/Forecast, disruption cards from week 8, hazards and insurance), sector switching. The 12-week match was only a fast test format. The coordinator estimated 35–50 working days; go-live moves to about March 2027.

## Read
- `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`: §5 (tech shop, stars, vendors, focus, reroll, `star3_min_round`), the channel, risk, disruption-card, hazard and insurance sections, §12 (milestones S0–S6, backlog 12.1, compressed plan 12.4, cut order), the test catalogues (S01–S19, M00–M12, O01–O05, A01–A06, N01–N04, V01–V06, B-1…B-10, Q01–Q08) and §15 seed data. Use `grep -n` to find sections; read only what you need.
- `docs/PLAN-M1.md`, `docs/PLAN-MARKET.md`, `docs/ENGINE-INTEGRATION.md`, `docs/PROGRESS.md` (what exists now), `docs/contracts.md`, and `packages/contracts/src/*.ts` headers to see the current schema (e.g. `weeks: z.literal(12)`).

## Write `docs/PLAN-BETA.md` (≤ 400 lines, English, plain words)
1. **What exists vs. what the Beta needs**: one table per area (match length, map/regions, industries/SKUs, NPCs, tech shop, tech families and effects, channels, risk systems, UI screens, PvP for 52 weeks, save/resume, balance gates).
2. **Milestones in dependency order** (B0 contracts freeze for the Beta → B1 52-week loop with today's 4 categories → B2 tech shop S3 → B3 S4 systems → B4 20 industries + regions + sector switching → B5 balance and release). For each: goal, gate (which GDD tests), and **tasks** in our format: `Txxx — title`, owner paths, size S/M/L (S ≤ 0.5 day, M ≤ 1 day, L ≤ 2 days; split anything bigger), depends-on, which gate/experiment proves it, and whether it changes goldens or contracts.
3. **Parallel lanes**: which tasks can run at the same time without touching the same files (engine `round.ts` tasks are always serial).
4. **Balance plan**: which experiments run on Modal (the runner is `scripts/modal/tune_npc.py --cmd …`), seed counts, and how old gates G1–G4 and NPC strength are re-stated for 52 weeks and 20 industries.
5. **Risks and cut order** for a March go-live, following GDD §12.4's cut list but with the user's decision that 52 weeks and PvP 52 weeks are not cuttable; mark anything you think the user must decide as **Open question**.
6. A day-by-day calendar estimate from 2026-12-02 (working days only, 6 per week) with the total.

Do not invent numbers that the GDD does not give: write "to measure" instead. Do not commit. Final report in the AGENTS.md shape (tests: none, docs only).
