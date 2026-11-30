T89 Per-seat setup picks and commands, NPC takeover for a disconnected human
Scope: packages/sim-core/src/{run-round.ts,npc/index.ts,npc/rules-v1.ts,npc/utility-v1.ts}, packages/sim-core/test/per-seat-round.test.ts, server/test/app.test.ts (mock signature only)
What: setupPicks accepts one pick (legacy) or a map keyed by company; a PLAYER without an entry gets a deterministic NPC pick with its own stream and the seat counts. roundCommands accepts an array (legacy) or a map keyed by company, plus npcControlled for PLAYER seats the NPC plays this round; a takeover uses the fixed COVERAGE_BUILDER profile through a profileOverride, never mutating company.profile. Legacy forms unchanged.
Tests: sim-core per-seat + npc 364 passed (coordinator); server 90/90 and sim-core 647/649 with the 2 failures being T82's in-flight events goldens (worker).
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
