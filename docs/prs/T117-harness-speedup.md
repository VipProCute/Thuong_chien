T117 Faster test-harness suite: slow gate cases split out, parallel-capable experiment runner
Scope: packages/test-harness/{src/experiment.ts,package.json,vitest.config.ts}, test/{cli,experiment,g2-balance,g3-events,npc-strength,plan,price-response}.test.ts and their new *.slow.test.ts files
What: Heavy gate/acceptance cases (50-seed G2/G3, plan-speed, npc-strength, CLI end-to-end) moved to *.slow.test.ts, excluded from npm test and run by npm run test:slow; each keeps a 2-3 seed smoke case in the normal suite; 60 s test timeout. runExperiment can evaluate (seed x arm) cells in worker threads (TC_THREADS, default availableParallelism-1) with identical rows and order, but experiments whose arms are policy closures (G2) still run serially.
Tests: normal suite 3001 s -> 227 s (worker), 5 min 10 s on the coordinator's run with 3 other heavy jobs: 300 passed, 20 skipped, 10 failed in conformance.test.ts only (T82's in-flight content; not T117's file); typecheck clean. G2 10-seed summary identical before and after (worker).
Limits: slow suite not timed yet; G2 parallelism needs plans expressed as data (follow-up T117b).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
