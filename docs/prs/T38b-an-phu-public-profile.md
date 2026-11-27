T38b An Phú public profile values for the SETUP screen
Scope: packages/content/src/an-phu-m1.ts (publicProfile on every region and category; no other line changed), packages/content/test/content.test.ts, docs/seed-rationale.md (T38b section); docs/tasks/T38b-an-phu-public-profile.md
What: open regions: industrial MID purchasing power, shift buying 85, two worker groups; residential HIGH, two household groups; warehouse names and Vietnamese delivery notes. Category buying patterns and regionFit ranked from the T78 G2 median 12-week profit (top third HIGH, bottom third LOW). Locked regions carry placeholder labels (traits 0) until they are modelled.
Tests: content 10 passed. Display-only: sim-core never reads publicProfile, so no state hash can change (the worker's harness hash failures came from T82 editing setup.ts at the same time).
Worker: gpt-6-luna · Reviewer: Claude Opus
