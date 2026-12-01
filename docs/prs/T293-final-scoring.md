T293 Canonical final scoring module (not wired yet)
Scope: packages/sim-core/src/scoring.ts, packages/sim-core/test/scoring.test.ts, docs/tasks/T293.md
What: pure scoreFinalMatch: 45/30/15/10 (equity, cumulative profit, last-four-week whole-map sell-out share, resilience), 40 % technology liquidation, insolvency ranks last, ties equity → cash coverage → company id; integer/BigInt math, overflow rejected; scenario targets passed in explicitly. Coordinator: trailing four-week window for operating cash flow and debt service is accepted.
Tests (Modal, HEAD + this task only): scoring 38 passed; sim-core typecheck exit 0.
Limits: wiring and exports in T271/T206; sim-core imports zod (hoisted from contracts) like test-harness does: T206 declares "zod": "4.6.7" in sim-core/package.json and the lock.
