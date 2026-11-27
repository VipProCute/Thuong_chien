T03b Double-entry ledger and M1 posting helpers
Scope: packages/sim-core/src/ledger/index.ts, packages/sim-core/test/ledger.test.ts
What: entry() refuses unbalanced/unsafe postings; applyEntries() is pure with debit-positive balances; six helpers for sale on credit, cost of sale, collection, goods receipt, supplier payment, wages.
Tests: npx vitest run packages/sim-core/test/ledger.test.ts -> 9 passed (coordinator run)
Limits: applyEntries assumes every account key exists in balances (true for schema-parsed state); companyOf argument duplicates entry.companyId - drop it when wiring the round runner (T03d)
Worker: gpt-6.1-terra - Reviewer: coordinator
