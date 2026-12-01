# C01 — Draft the Beta content data from the GDD (20 industries, regions, tech catalog, vendors)

Owner path: `docs/content-beta/` (new folder) only. Read-only everywhere else. No code, no schema changes (another task freezes the Beta contracts in parallel; this draft is its input).

## Why
Go-live is the full GDD Beta (52 weeks, 20 industries, 3–5 regions, tech shop with 20 families and 8 vendors). The content package today holds only An Phú with 2 regions and 4 categories (`packages/content/src/an-phu-m1.ts`, numbers explained in `docs/seed-rationale.md`). Every Beta number must come from the GDD with a reason, as `docs/seed-rationale.md` does for M1.

## Read (use grep -n, read only the sections)
GDD `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`: §4.6 (20 industries), §4.7 (sector switching), §4.12 (online channel), §4.13 (calibration seed 11/2026), §5.2 (20 families catalog), §5.5–5.7 (stars, shop), §6.3–6.4 (8 vendors, catalog matrix), §7.5 (disruption cards), §8.4 (hazards), §15 (YAML seed config). Current content: `packages/content/src/an-phu-m1.ts`, `docs/seed-rationale.md`, `packages/contracts/src/content.ts` (to mirror its field names where they already exist).

## Write
1. `docs/content-beta/industries.md`: one table row per industry (all 20) and per SKU (the GDD's 76 if given): category id, SKU id/name, pack, wholesale and shelf price VND, GT outlet margin, consumer β if given, purchase frequency, shelf life, seasonality, cohorts that buy it, and the GDD section each number comes from. Missing in the GDD → write `to measure`, never invent.
2. `docs/content-beta/map.md`: the 3–5 regions (ids, names, cohorts/households, outlets per region, rent, wages, logistics), with sources.
3. `docs/content-beta/tech-catalog.md`: the 20 families × stars (cost, recurring fee, effect parameters), the 8 vendors with synergy thresholds, shop odds/focus/reroll/`star3_min_round` rules for 12/26/52 weeks.
4. `docs/content-beta/risk.md`: disruption cards (unlock week, costs, shields), hazards/DC incidents (rates, windows), insurance (premium, coverage).
5. `docs/content-beta/gaps.md`: every number the GDD leaves open, grouped by who should decide (data research vs. balance experiment vs. user).

Plain English, tables, no prose padding. Do not commit. Final report in the AGENTS.md shape (tests: none, docs only), with counts: industries, SKUs, regions, families, vendors, cards, open gaps.
