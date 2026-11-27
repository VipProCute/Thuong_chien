T47f Give the 150-week NPC validation test 30 s
Scope: packages/sim-core/test/npc/npc.test.ts
What: The test that resolves 50 seeds x 3 real weeks timed out at the 5 s vitest default under parallel load (flaky on main after T47); explicit 30 s timeout.
Tests: npx vitest run packages/sim-core three times -> 367 passed each (coordinator)
Limits: none
Worker: coordinator (Opus) - Reviewer: coordinator
