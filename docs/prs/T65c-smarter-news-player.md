T65c G4: a smarter news-reading player (user decision 2026-11-30)
Scope: packages/test-harness/src/experiments/g4-information.ts, packages/test-harness/test/g4-information.test.ts, docs/PLAN-MARKET.md (G4 row)
What: The reads-news arm acts fully on confirmed EVENT news and partly on WARNING news (warnings are only partly reliable), sizes extra cover to weeksLeft and supplier lead time and stops at weeksLeft 0, may raise the price index one step while an UP event lasts, never cuts below baseline safety stock on DOWN; seasonal reactions need at least 3 weeks left. Only the player's own projection/report is read; the ignore arm is unchanged.
Tests: g4-information 9 passed; typecheck clean (coordinator). 50 seeds (worker): G4.1 36/50 wins (72 %), ties 10, losses 4 — was 12/50 (24 %); target 55-70 %, so 1 win above the band; G4.2 PASS. Median profit 193.3M vs 189.0M.
Limits: provisional until T82's content lands; re-measure then and soften one constant if still above 70 %. MIXED and supply-only news are not acted on.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
