T87 utility-v1 NPCs spread over seats (user decision 2026-11-30)
Scope: packages/sim-core/src/run-round.ts (setupPicks), packages/sim-core/src/npc/{index,utility-v1}.ts, packages/sim-core/test/npc/spread-seats.test.ts, server/test/run-round.test.ts
What: setupPicks places humans first, then NPCs in company order, passing seat counts to the NPC model. utility-v1 first joins a company that is alone in its seat, then any seat below two companies, scoring with a crowd term; rules-v1 ignores the counts (harness goldens unchanged). RNG streams unchanged; picks returned in company order. NPCs now see humans' SETUP seats (seat only), accepted to spread.
Tests: sim-core npc + spread tests 324 passed; server 84/84 (coordinator). Worker's first formula avoided human seats (0/20 rivals on residential C01); coordinator replaced it with lonely-seat-first and, after review R02, a two-company cap.
Limits: NPC strength numbers change; re-measure with npc-strength in the NPC round-2 task.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator), gpt-6.1-terra (R02)
