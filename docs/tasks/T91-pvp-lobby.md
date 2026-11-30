# T91 — PvP lobby and seat membership (server)

Owner paths (touch nothing else): `server/src/app.ts`, new `server/src/rooms.ts`, new `server/test/rooms.test.ts`.
Do NOT touch packages (contracts 0.9.0 is merged and fixed), web, or the existing PvE routes' behaviour. No dependencies (Node `crypto` is fine). Ponytail **full**. Read `docs/PLAN-PVP.md` ("Target flow" 1, "Server", "Web and fairness" security bullets) and `server/src/app.ts` first.

## Scope of this task (lobby only)
Ready barrier, setup confirm, per-seat drafts and reports are LATER tasks (T92/T93). Here: rooms, joining, and starting into SETUP.

## Do exactly this
1. Storage (in the existing sqlite `db`, created like the other tables in `app.ts`): `rooms(match_id PK, host_owner_id, invite_hash UNIQUE, status, content_version, created_at)` and `room_seats(match_id, company_id, owner_id, display_name, last_seen_at, UNIQUE(match_id, owner_id), UNIQUE(match_id, company_id))`. Join looks the room up by `sha256(inviteCode)` (`invite_hash`); the plain code sits only in a `host_invite` column that is returned to the host alone (`// shortcut: invite code stored plain for the host view, hash-only once auth lands`).
2. Owner identity: reuse the existing owner cookie helper (`parseOwner` / cookie set code in `POST /api/matches`; extract a tiny shared function if needed, same cookie flags).
3. Routes, all validated with the 0.9.0 schemas from `@tc/contracts` (`CreateRoomRequestSchema`, `JoinRoomRequestSchema`, `RoomResponseSchema`, `RoomViewSchema`):
   - `POST /api/rooms` → create room (status `LOBBY`), host takes seat 1; invite code = 8 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` via `crypto.randomInt`. Response `RoomResponse` with `inviteCode`. Counts toward the existing per-owner match cap.
   - `POST /api/rooms/join` → join by code; idempotent for an owner already seated (returns the same seat); 409 `ROOM_FULL` at 8 seats; 409 `ROOM_CLOSED` unless `LOBBY`; 404 `ROOM_NOT_FOUND` for a wrong code. Seat insert and count in one `BEGIN IMMEDIATE` transaction.
   - `GET /api/rooms/:id` → member only (404 otherwise); renews the caller's `last_seen_at = deps.now()`; `connected` = `now - last_seen_at < 10_000`; `ready` = false for now; `you` marks the caller; `inviteCode` only for the host.
   - `POST /api/rooms/:id/start` → host only (403 `NOT_HOST`), status `LOBBY` only; creates the match exactly like `POST /api/matches` does (same config defaults, seeded start week) but `mode: 'PVP'` and **8 companies**: one `PLAYER` per seat (company id `player_<n>`, name = display name), then NPCs to fill to 8 cycling the three profiles `COST_LEADER`, `COVERAGE_BUILDER`, `DIGITAL_OPTIMIZER` with ids `npc_<n>` and the existing Vietnamese NPC names plus a number. Store the match row with `owner_id` = host, set room status `SETUP`, bind each seat's `company_id`. Idempotent on repeat (returns the room).
4. Invite guessing limit: at most 10 failed joins per owner per minute (in-memory map keyed by owner, using `deps.now()`), 429 `JOIN_LIMIT`.
5. Existing `owned(...)` check: make `GET /api/matches/:id/state` also accept a seated member (resolve the member's company id) and project **that member's company** — the projection must take the company id instead of `companies[0]`. Keep PvE projection identical. Other routes stay host-only for now (later tasks).
6. Fixed error messages only (see T68 hardening style in `app.ts`); never log cookies or invite codes.

## Tests (`server/test/rooms.test.ts`, use the same Fastify `inject` setup the other server tests use)
- create → join by a second cookie → GET for both: two seats, each `you` on its own, invite code only in the host's view.
- duplicate join is idempotent; 9th owner gets `ROOM_FULL`; bad code `ROOM_NOT_FOUND`; 11th failed join in a minute `JOIN_LIMIT`; non-member GET 404; non-host start 403.
- start: match has 8 companies (2 PLAYER + 6 NPC), mode `PVP`, room `SETUP`; each member's `GET /api/matches/:id/state` returns its own company and 7 competitors, and neither response contains the other player's company id in `company`.
- connected flips to false after advancing the injected clock by 10 s.
- Existing PvE tests unchanged and passing.

## Acceptance (run, paste summary lines)
- `npm test -w server`
- `npm run typecheck -w server`

Do not commit. Final report in the AGENTS.md shape.
