# T94 — web client API for PvP rooms

Owner paths (touch nothing else): `apps/web/src/api/**` and their tests (`apps/web/test/**` or wherever existing api tests live — look first).
Do NOT touch screens, App.tsx, server, packages. No dependencies. Ponytail **full**. Read `docs/PLAN-PVP.md` (T94 row, "Server" polling bullet), `apps/web/src/api/client.ts`, `draft.ts`, `useMatch.ts`, and the 0.9.0 schemas in `packages/contracts/src/api.ts` (`CreateRoomRequestSchema`, `JoinRoomRequestSchema`, `RoomResponseSchema`, `RoomViewSchema`, `ReportAckRequestSchema`).

Server routes (being built in parallel, T91; code against this exact shape):
- `POST /api/rooms` body `{ contentVersion, displayName }` → `{ room }`
- `POST /api/rooms/join` body `{ inviteCode, displayName }` → `{ room }`; errors 404 `ROOM_NOT_FOUND`, 409 `ROOM_FULL` / `ROOM_CLOSED`, 429 `JOIN_LIMIT`
- `GET /api/rooms/:id` → `{ room }` (also the heartbeat)
- `POST /api/rooms/:id/start` (host) → `{ room }`; 403 `NOT_HOST`
- Errors use the existing `ApiErrorSchema` envelope.

## Do exactly this
1. In `client.ts`, add `createRoom`, `joinRoom`, `getRoom`, `startRoom`, following the existing request helper (same error handling into `ApiError`, response parsed with `RoomResponseSchema`). Normalise the invite code input with `.trim().toUpperCase()` before validating.
2. New hook `useRoom(roomId)` in `apps/web/src/api/useRoom.ts`: polls `getRoom` every 2 s while mounted and status is `LOBBY` or `SETUP`; on error doubles the delay up to 16 s and resets on success; exposes `{ room, error, loading, refresh }`; clears its timer on unmount and when `roomId` changes. Use `setTimeout`, not `setInterval`.
3. `draft.ts`: draft storage key gains the company id (`match + company + round`) so two seats in one browser never share a draft. Keep reading the old key once for PvE back-compat (if a draft exists under the old key and none under the new, use it), so a PvE player mid-match keeps their draft.
4. Export the new functions/types from the api index if one exists.

## Tests (vitest, mock `fetch` the way existing api tests do)
- each room call sends the right method/path/body and parses the response; a 409 `ROOM_FULL` becomes an `ApiError` with that code; invite `' abcd efgh '` style input is rejected and `' abcdefgh '` becomes `ABCDEFGH`.
- `useRoom`: polls on 2 s ticks with fake timers, backs off to 4/8/16 s on errors, stops after unmount and when status becomes `ACTIVE`.
- draft key isolation between two company ids; old-key fallback works once.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
