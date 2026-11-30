T88 PvP contracts 0.9.0: PVP mode, 8 seats, room DTOs
Scope: packages/contracts/{src,test}, packages/contracts/package.json, docs/contracts.md
What: MatchConfig.mode accepts PVP; state holds up to 8 companies, owner projection and report up to 7 competitors. New strict InviteCode, DisplayName, RoomView (exactly one "you" seat, invite only for host), create/join/room-response and report-ack DTOs; owner state gets optional room. Room/owner data stays out of MatchState and hashes. PvE create unchanged.
Tests: npm test -w packages/contracts -> 240 passed, 0 failed; typecheck clean. Worker also ran server 47/47 and web 63/63.
Limits: schemas only; room behaviour comes in T91-T93.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
