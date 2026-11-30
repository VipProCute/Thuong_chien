R04 Review of the async storage refactor (T106a)
Scope: docs/reviews/r04-async-store.md
What: No outer-db call inside a transaction (no deadlock path) found. Findings: owner match-cap check and insert not atomic (R04-01); Ready can return a state/report pair from different moments (R04-02); PvE deadline ordering under queue interleaving (R04-03); rollback failure handling (R04-04); nested transactions (R04-05); Postgres serialization and SQL/type compatibility (R04-06/07).
Tests: none, review only. Follow-up: T109b after T106b.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
