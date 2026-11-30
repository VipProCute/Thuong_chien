# T99b — PvP lobby load test script

Owner paths (touch nothing else): new `scripts/load/pvp-lobby-load.ts`, `docs/LOAD-TEST.md` (add a PvP section; keep the PvE table).
No dependencies. Do not change server code. Ponytail **full**. Copy structure, timing table and schema validation from `scripts/load/pve-load.ts`.

## Do exactly this
`node scripts/load/pvp-lobby-load.ts --base http://127.0.0.1:8787 --rooms 10 --players 8`:
- per room: a host (own cookie) `POST /api/rooms` `{ contentVersion: 'an-phu-m1', displayName }`; then `players - 1` guests (each own cookie) `POST /api/rooms/join` with the invite code **concurrently**; then every member polls `GET /api/rooms/:id` 5 times at 2 s; then the host `POST /api/rooms/:id/start`; then every member `GET /api/matches/:id/state` once.
- Checks (count as errors, print which): every room ends with exactly `players` seats and distinct `you` seats; each member's state `company.id` differs from every other member's; nobody but the host sees `inviteCode`; an extra 9th join gets 409 `ROOM_FULL` when `players` = 8.
- Validate responses with `RoomResponseSchema` / `GetStateResponseSchema` from `@tc/contracts`. Per-route p50/p95/max, error counts, wall time; exit 1 on any 5xx or failed check.
Routes and errors: read `server/src/app.ts` (`/api/rooms*`, uncommitted but present in the working tree).

## Acceptance
- Typecheck the script the way you can; you may not be able to start the server — the coordinator will run it. Say what you ran.
Do not commit. Final report in the AGENTS.md shape.
