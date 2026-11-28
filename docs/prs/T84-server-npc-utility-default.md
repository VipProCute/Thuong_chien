T84 New server matches use the annealed utility-v1 NPCs
Scope: server/src/app.ts (DEFAULT_NPC_MODEL = 'utility-v1' written into new configs), server/test/news.test.ts (asserts it)
What: the PO asked for harder NPCs; utility-v1 with the frozen theta (T80b) beats rules-v1 clearly (player win rate 72% vs 96% on 50 seeds). Saves without npcModel keep rules-v1. The harness default stays rules-v1 (missing npcModel), so G2/G3 numbers are unchanged. Revert this commit to go back.
Tests: server 47 passed; typecheck clean.
Limits: the strength gate is not met yet (see docs/model/npc-utility-v1.md).
Worker: Claude Opus (coordinator)
