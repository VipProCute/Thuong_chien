# T96b — wire the PvP lobby into the app (entry, lobby, hand-off to the match)

Owner paths (touch nothing else): `apps/web/src/App.tsx`, new `apps/web/src/screens/lobby/LobbyGate.tsx` (+ test `LobbyGate.test.tsx` next to it). Do NOT edit `LobbyScreen.tsx`, `api/**`, other screens, server, packages. No dependencies. Ponytail **lite** for anything visual (reuse `LobbyScreen` as is).

## Read first
`apps/web/src/App.tsx` (today: no `?match` → auto-creates a PvE match), `apps/web/src/screens/lobby/LobbyScreen.tsx` (props), `apps/web/src/api/client.ts` (`createRoom`, `joinRoom`, `startRoom`, `ApiError`), `apps/web/src/api/useRoom.ts`, `docs/PLAN-PVP.md` "Target flow" 1–2.

## Do exactly this
1. URL rules in `App.tsx` (only the entry decision; keep everything else):
   - `?match=<id>` → today's match app, unchanged (members of a PvP room also use this; the server projects their own company).
   - `?room=<id>` or `?pvp=1` → render `<LobbyGate />` instead of auto-creating a PvE match.
   - nothing → today's PvE auto-create, unchanged.
2. `LobbyGate.tsx`: holds `roomId` from `?room=` (or none). With none: `LobbyScreen` in start state; `onCreate(name)` → `createRoom({ contentVersion: 'an-phu-m1', displayName: name })`, `onJoin(name, code)` → `joinRoom(...)`; on success `history.replaceState` to `?room=<matchId>` and start `useRoom(matchId)`. `onStart` → `startRoom(id)`. `onCopyCode` → `navigator.clipboard.writeText(code)` guarded with try/catch. `busy` while a call is in flight; `error` = `{ code }` from `ApiError` (or `NETWORK`). When the polled room status becomes `SETUP` or `ACTIVE`, `location.assign('?match=<matchId>')` (full reload into the match app is fine).
3. Test with mocked api module: create → URL gets `?room=`, LobbyScreen gets the room; a `ROOM_FULL` error reaches LobbyScreen as `{ code: 'ROOM_FULL' }`; status `SETUP` triggers the hand-off to `?match=`. Existing App tests must still pass (PvE auto-create path unchanged).

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Note: the PvP SETUP confirm and Ready flow on the server are later tasks; after hand-off the match app may show SETUP and the start button may only work for the host. That is expected.
Do not commit. Final report in the AGENTS.md shape.
