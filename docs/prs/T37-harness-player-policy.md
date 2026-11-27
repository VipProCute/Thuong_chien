T37 Harness scripted player orders sensibly; acceptance tests assert properties
Scope: packages/test-harness/src/match.ts, packages/test-harness/test/acceptance.test.ts
What: The scripted player orders every SKU of its category to 10 days of cover (week 1 from opening stock), rounded to MOQ, capped by warehouse space and by cash minus two weeks of the real wage bill. Acceptance tests no longer assert content-specific numbers: two runs with delivery limits 40 vs 60 differ by exactly 20 packs in delivered, shelf sold and warehouse stock; the player orders when cover is low, does not double-order, and orders nothing without cash or space.
Tests: npm test -w packages/test-harness -> 30 passed (coordinator run); CLI seed 1: loss in weeks 1-6, profit from week 7, +8.3M in week 12
Limits: when a cap applies the PO is not rounded to a MOQ multiple (only >= MOQ); first supplier per SKU
Worker: claude-sonnet (started by glm-4.7-flash, stopped after an hour with a partial edit) - Reviewer: coordinator
