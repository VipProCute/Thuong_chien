T97 PvP end-to-end acceptance test (server, real engine)
Scope: server/test/pvp-e2e.test.ts
What: Real sim-core + An Phú through the server: 2 humans x 12 weeks with simultaneous Ready, private reports, no cross-seat private data, FINISHED room, and replay of every persisted round reproducing its state hash; offline seat taken over by the NPC in week 3 then back in control in week 4; 8 humans x 2 weeks (8 private reports, 7 competitors from week 2); 1 human + 7 NPCs x 3 weeks.
Tests: npx vitest run test/pvp-e2e.test.ts -> 4 passed (coordinator). Coordinator fix: the 8-human test checked 7 competitors in week 1, but public signals exist only after a week resolves (known limit), so it checks from week 2.
Limits: the worker hit the GPT usage limit before its final report; coordinator reviewed and ran the file.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
