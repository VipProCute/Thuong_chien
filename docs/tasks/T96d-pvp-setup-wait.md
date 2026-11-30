# T96d — PvP SETUP: waiting state after confirming a seat

Owner paths (touch nothing else): `apps/web/src/App.tsx` (MatchShell SETUP branch only), `apps/web/src/screens/setup/**` (only if the setup screen must accept a `waiting` prop), tests next to them or in `apps/web/test/**`. Do NOT edit `screens/pvp/**`, api, server, packages. No dependencies. **Ponytail lite** (full visual fidelity: reuse `ReadyWaitPanel` from `screens/pvp/`, design `docs/design/screens/08-pvp-waiting.html`).

## Why
In PvP SETUP each seat confirms its region × category with the setup screen's "Sẵn sàng" button (`POST /api/matches/:id/start`). The match starts only when every connected human confirmed. Today, after confirming, the player sees no feedback while others choose.

## Do exactly this (only when `state.room` is present; PvE unchanged)
1. After this seat confirmed (`state.room.seats.find(s => s.you)?.ready` in SETUP), show `ReadyWaitPanel` under the HUD with the seats (ready = confirmed) and the copy "Đã chốt khu và ngành — chờ người chơi khác" (pass it as a prop if the component supports a title; otherwise wrap it — do not edit the component). Keep the map visible; the player may still change the pick before everyone confirmed (re-confirm calls the same route) — keep the button enabled and labelled "Đổi lựa chọn".
2. Never show other seats' picks (the server already hides them; do not render `competitors` regions/categories in SETUP for PvP).
3. Tests: PvP SETUP not confirmed → no wait panel; confirmed → panel with N/M; PvE SETUP unchanged.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
