T32 Content balance: a sensible player can turn a profit
Scope: packages/content/src/an-phu-m1.ts, packages/content/test/content.test.ts, docs/seed-rationale.md
What: Outlet credit doubled and receivable days 14 -> 7, so the regional sell-in ceiling (134M industrial, 184M residential per week) is 2.3x-3.2x payroll + rent; every SKU has opening stock (about one week of deliverable demand, formula and scale factor in seed-rationale.md); warehouse daily capacity 450 -> 1000 so the opening stock can ship in a week. Ids, regions, positions and schema unchanged.
Tests: npm test -w packages/content -> 10 passed incl. a ceiling/stock/capacity test; harness 30 passed with T37 (coordinator run). 50-seed medians before -> after: -17.4M -> -3.5M / -2.0M / +0.24M per week (best policy +1.06M in weeks 6-12, at most ~17% net margin)
Limits: player market share median ~96% - NPCs barely sell (follow-up: T35 share per category, NPC review); rent 4.2M/week is not posted yet (T36) and will pull the medians down again
Worker: claude-sonnet (first credit/terms edit by gpt-6.1-sol, attempt on Gemini stopped on quota) - Reviewer: coordinator
