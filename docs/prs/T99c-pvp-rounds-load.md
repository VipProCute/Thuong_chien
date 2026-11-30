T99c PvP rounds load test + first numbers
Scope: scripts/load/pvp-rounds-load.ts, docs/LOAD-TEST.md
What: Concurrent rooms; seats act concurrently with a 2 s background state heartbeat; per week each seat drafts a different price, all Ready at once, wait for REPORT, read own report, ack. Checks: one round advance per week per room, own-company reports, no 5xx, no seat handed to the NPC (own price policy kept).
Tests: coordinator ran 10 rooms x 4 players x 3 weeks on the local server -> 0 errors, 0 failed checks; Ready p95 1.16 s, state p95 1.05 s.
Limits: cannot count DB resolution rows from the API; an NPC choosing the same price as the seat would go unnoticed.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
