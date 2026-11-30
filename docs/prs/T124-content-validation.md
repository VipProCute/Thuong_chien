T124 Validate schedulable event ranges and category SKUs (R08-07, R08-08), contracts 0.9.7
Scope: packages/contracts/src/content.ts, packages/contracts/{package.json,test/schemas.test.ts,test/seasons-events.test.ts}, docs/contracts.md
What: Content parsing rejects event windows that can never fall inside a 12-week match or before eventRules.firstWeek, categories without any SKU, and SKUs pointing at an unknown category, with clear messages. An Phú and the mini fixture still parse.
Tests: contracts 249 passed (includes another task's in-progress capacity test), content 11 passed (coordinator).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
