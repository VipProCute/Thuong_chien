T94 Web client API for PvP rooms: calls, polling hook, seat-keyed drafts
Scope: apps/web/src/api/{client.ts,draft.ts,useRoom.ts}, apps/web/test/{api,useRoom}.test.ts
What: createRoom/joinRoom/getRoom/startRoom parse RoomResponse and map errors to ApiError; invite input trimmed and uppercased. useRoom polls every 2 s in LOBBY/SETUP with setTimeout, backs off to 16 s on errors, stops on unmount or ACTIVE. Drafts keyed by match+company+round when a company id is given; the old key is read once for back-compat.
Tests: npm test -w apps/web -> 13 files, 82 passed (coordinator); typecheck clean.
Limits: PvE still uses the legacy draft key until the PvP wiring passes a company id (T96).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
