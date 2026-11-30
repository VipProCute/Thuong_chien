# R03 — independent review of the merged PvP server rounds (read-only)

Owner paths: create `docs/reviews/r03-pvp-server.md` only. Read-only everywhere else; never edit code.

## Scope
PvP code merged today: `server/src/app.ts` (everything under `mode === 'PVP'`: `finishPvp`, `pvpSeats`, `advanceReport`, `lazyFinish`, setup confirm in `/start`, PvP draft/Ready/ack/report routes), `server/src/rooms.ts`, `server/src/pvp-barrier.ts`, `server/src/limits.ts`, and the web side that drives it: `apps/web/src/api/useMatch.ts`, `apps/web/src/App.tsx` (MatchShell PvP branches), `apps/web/src/screens/lobby/LobbyGate.tsx`. Plan and rules: `docs/PLAN-PVP.md`, `docs/reviews/security-server-pvp.md` (R01: check which findings are now fixed, partly fixed, open).

## Look for (each: severity bug/risk/nit, file:line, concrete failing scenario with timings, smallest fix)
- Races: two Ready requests at once; Ready vs deadline vs GET state; ack vs report deadline; two hosts' tabs; a seat reconnecting exactly at the 10 s lease boundary; setup confirm when the last connected human confirms while another reconnects.
- Exactly-once: can a week resolve twice, a report be stored twice, or the next week start twice (round_results / round_reports uniqueness, version checks)?
- Fairness and secrecy: any response (state, Ready, report, room, error) that reveals another seat's pick before finalize, draft, private data, or whether a named seat is human vs NPC beyond the room view.
- Heartbeat: every live phase now polls every 2 s; check the server renews `last_seen_at` on all those routes, and what happens with a background tab (browsers throttle timers to ≥1 min).
- Liveness: can a room get stuck (nobody connected, FINISHED never set, report deadline null in REPORT)?
- R01 status table: F01–F12 → fixed / partly / open.
End with "fix before the PvP playtest" (ranked).

Final report in the AGENTS.md shape (Tests: none, review only).
