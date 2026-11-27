T67 Dev plan simulator runs in a worker thread
Scope: server/src/plan-worker.ts, server/src/main.ts, server/test/plan-worker.test.ts, docs/tasks/T67-plan-worker-thread.md
What: POST /api/dev/plan now runs runPlan in a node:worker_threads Worker (one per request; the route already allows one plan at a time), so the game API stays responsive during a 30 s plan.
Tests: npm test -w server -> 26 passed (coordinator run); server typecheck clean in owned files (sim-core errors were T54 work in progress).
Limits: no pool, no cancel when the HTTP client disconnects.
Worker: gpt-6-luna · Reviewer: Claude Opus
