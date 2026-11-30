T99 PvE load test script (no dependency) + first numbers
Scope: scripts/load/pve-load.ts, docs/LOAD-TEST.md
What: Concurrent virtual players (own owner cookie each) create, start, then per week read state, save an empty draft, Ready, next; every response validated with contracts schemas; per-route p50/p95/max and error counts; exit 1 on any 5xx.
Tests: coordinator ran it against the local dev server: 3x1 -> 0 errors; 20x3 -> 0 errors, Ready p50 836 ms / p95 1309 ms with the CPU shared with agent workers.
Limits: PvE routes only; no PvP rooms yet. Needs a quiet machine and the deployed instance for go-live numbers.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
