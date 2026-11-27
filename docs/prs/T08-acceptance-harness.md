T08 Headless acceptance harness, invariants and 12-week CLI
Scope: packages/test-harness/
What: runMatch (1 player + 3 NPC profiles, player on industrial + noodles, scripted PO policy) through the public sim-core API; checkInvariants (balanced ledger, non-negative cash, inventory conservation, share <= 10000 bps, same seed -> same stateHash per week); CLI `node packages/test-harness/src/cli.ts --seed 1 --weeks 12 [--seeds N]`; GDD 12.3 acceptance tests.
Tests: CLI seed 1 x 12 weeks -> OK (coordinator run); npm test -w packages/test-harness -> 30 passed incl. 200 seeds x 12 weeks (worker run, 387 s)
Limits: the 200-seed test takes ~6.5 min (cut to a smaller default, keep 1000 for the CLI); exact conservation with mid-week expiry is not observable through the public API; FINDING: the scripted player loses ~17M VND every week for 12 weeks and every week reports 0 alerts - economy/alert generation needs review
Worker: gpt-6.1-sol - Reviewer: coordinator
