T44 Money correctness: cash reservation, carried wage debt, NPCs on the same rule
Scope: packages/sim-core/src/{validate,round}.ts, packages/sim-core/src/npc/index.ts, sim-core tests (validate, round, npc)
What: availableCash(state, company) = cash - payables due this round - wage bill - open POs arriving this round, used by validateCommands and by the NPCs (one rule); a PO that does not fit is rejected with the shortfall in VND. Unpaid wages are no longer forgiven: booked in full, the unpaid part becomes a payable due next week and is settled before supplier invoices; supplier payables keep outstanding amounts. Review #6 and #7.
Tests: npm test (all workspaces) green; sim-core 365 passed incl. "every NPC command passes the validator on An Phu, 50 seeds x 3 weeks" (coordinator run)
Limits: wage debt is encoded as a payable with supplierId 'wages'; reservation ignores receivables collected during the week. FINDING: NPCs stay near 0 share because of their own PO policy (reorder below 25-100 packs, lots of 60-150 vs weekly demand in the tens of thousands) - T47
Worker: claude-sonnet - Reviewer: coordinator
