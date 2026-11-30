T93b PvP report acknowledgements and next week
Scope: server/src/{app,rooms}.ts, server/test/{pvp-ack,pvp-round,e2e}.test.ts
What: Resolving a PvP week sets a 30 s report deadline on the room and clears acks. POST /api/matches/:id/rounds/:n/ack (member only, body round = path round) marks this seat; when all connected humans acked or the deadline passed (also checked lazily on GET state) the next week starts once and Ready flags clear. Room view: ready = acked in REPORT, reportDeadline filled; after week 12 the room is FINISHED. PvP next returns 409 USE_ACK. Coordinator updated the T93a assertion (403 NOT_HOST -> 409 USE_ACK) and gave the 12-week e2e test a 30 s timeout (it crossed 5 s under shared CPU).
Tests: server 15 files, 107 tests: all pass (e2e re-run alone after the timeout fix; coordinator).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
