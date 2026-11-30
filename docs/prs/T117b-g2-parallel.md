T117b G2, G3, price-response and NPC-strength run on worker threads (plans as data)
Scope: packages/test-harness/src/{experiment.ts,experiments/g2-balance.ts,g3-events.ts,price-response.ts,npc-strength.ts}, test/{experiment,g2-balance,price-response,npc-strength}.test.ts
What: Arms declare planId + JSON params; each experiment exports a plans registry; the worker re-imports the experiment module and rebuilds the policy, so closure-free arms run in parallel. Arm content transforms are applied before dispatch. Invalid or unknown plans throw. Coordinator updated the three tests that still called arm.player.policy.
Tests: experiment + g2 + price-response + npc-strength 46 passed (incl. TC_THREADS=1 vs 8 deep-equal rows); typecheck clean. G2 10 seeds: 174 s parallel vs 619 s serial (T117 run), measured while two other heavy jobs ran (coordinator).
Limits: G2.5 currently fails in the working tree because T82's content is mid-change; slow suite not timed yet.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
