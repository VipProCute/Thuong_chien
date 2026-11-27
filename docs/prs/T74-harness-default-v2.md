T74 Harness and plan simulator default to logit-v2
Scope: packages/test-harness/src/{match.ts,experiment.ts,experiments/price-response.ts}, test/{conformance,experiment,price-response}.test.ts
What: matchConfig always writes marketModel, default DEFAULT_MARKET_MODEL = 'logit-v2' (same as new server matches), so runMatch/runPlan/sweep/tester panel use v2. Golden hashes: v2 pinned for no model and 'logit-v2'; v1 pinned for explicit 'logit-v1'. price-response v1 arms name 'logit-v1' explicitly.
Tests: test-harness 216 passed | 20 skipped; typecheck clean; npm run sweep -> OK seeds=1000 weeks=12 on logit-v2 (coordinator run).
Limits: none.
Worker: Claude Opus (coordinator) · Reviewer: coordinator
