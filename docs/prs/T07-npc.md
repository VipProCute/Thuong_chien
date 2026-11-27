T07 NPC policies: three rule-based profiles
Scope: packages/sim-core/src/npc/index.ts, packages/sim-core/test/npc/
What: pickNpcSetup and decideNpcCommands for COST_LEADER, COVERAGE_BUILDER, DIGITAL_OPTIMIZER; read only own company and publicSignals; commands schema-valid, PO spend within cash, max 6 per week, deterministic per rng.
Tests: npx vitest run packages/sim-core/test/npc -> 8 passed (coordinator run)
Limits: uses per-SKU SET_PRICE, which M1 gating will restrict to a generic price index (follow-up task); not yet exported from sim-core index (T03d)
Worker: gemini-3.8-flash-high - Reviewer: coordinator
