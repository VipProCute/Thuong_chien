T71 resolveWeek 2.9x faster, results byte-identical
Scope: packages/sim-core/src/{round.ts,market/sellOut.ts,market/reorder.ts,market/allocation.ts,inventory/index.ts}, test/perf.test.ts; packages/test-harness/test/plan.test.ts (timeouts restored, plan-speed < 40 s); docs/tasks/T71-resolve-week-speed.md
What: per-call Map indexes instead of repeated linear scans, weight cache per sellOut call, fewer allocations in consume. logit-v1 891 -> 328 ms/match, logit-v2 878 -> 303 ms/match; 50-seed plan 18.6 s.
Tests: sim-core 420 passed; test-harness 213 passed | 20 skipped; server 32; content 9; typecheck clean (coordinator run). Worker: state hashes seeds 1-10 x {v1, v2} identical (240/240); golden conformance hashes untouched and green.
Limits: timings are machine-dependent; zod parsing is now the top profile entry.
Worker: gpt-6.1-sol · Reviewer: Claude Opus
