T99b PvP lobby load test script + first numbers
Scope: scripts/load/pvp-lobby-load.ts, docs/LOAD-TEST.md
What: Concurrent rooms; host and guests each with their own cookie; concurrent joins, 5 room polls at 2 s, start, each member's state; checks seat count, distinct "you" seats, invite visible only to the host, distinct member companies, 9th join ROOM_FULL; schema-validated responses, per-route timings.
Tests: coordinator ran 10 rooms x 8 players against the local server with T91 -> 0 errors, 0 failed checks, join p95 171 ms.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
