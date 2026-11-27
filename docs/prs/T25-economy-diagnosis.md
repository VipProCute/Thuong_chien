T25 Economy diagnosis for M1 (report + experiment script, no engine changes)
Scope: docs/reviews/economy-m1.md, packages/test-harness/src/experiments/
What: Measured why the scripted player loses ~17M every week: 18M/week payroll vs a structural gross-profit ceiling of ~10M/week (outlet credit 67M with 14-day terms caps sell-in at ~33.5M/week); 6 of 7 alert kinds have no rule and stockoutDays is never incremented; share swings come from the weekly reset of sales history and stale NPC GT orders blocking reorders; rent and logistics are never posted; share mixes categories. 50-seed medians for three player policies all around -17.4M/week. Six ranked fixes split into content balance vs code bugs.
Tests: node packages/test-harness/src/experiments/economy.ts ran (worker); npm test -w packages/test-harness -> 30 passed
Limits: effects of the fixes are bounded estimates, not post-fix runs
Worker: gemini-4-hydrogen-xhigh - Reviewer: coordinator
