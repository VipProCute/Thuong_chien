T27 Fast harness tests, 1000-seed sweep as a script
Scope: packages/test-harness/test/invariants.test.ts, packages/test-harness/package.json, packages/test-harness/README.md
What: Invariant test defaults to 20 seeds x 12 weeks (TC_SEEDS raises it); npm run sweep -w packages/test-harness runs 1000 seeds via the CLI.
Tests: npm test -w packages/test-harness -> 30 passed in 39 s, was ~6.5 min (coordinator run)
Limits: the 1000-seed sweep has not been run yet
Worker: gpt-6-luna - Reviewer: coordinator
