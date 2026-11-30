T92a PvP Ready barrier policy as a pure server module
Scope: server/src/pvp-barrier.ts, server/test/pvp-barrier.test.ts
What: isConnected (10 s lease), shouldResolve (deadline, or all connected seats Ready with at least one), controllerFor (Ready or connected = HUMAN, else NPC; a committed draft survives a disconnect), lockedInputs (sorted, disjoint), shouldAdvanceReport (all connected acked or deadline). No DB, no clock.
Tests: npx vitest run test/pvp-barrier.test.ts -> 30 passed (coordinator).
Limits: not wired into routes yet (T93).
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
