# T96g — finished room links open the final match (R03-09) + "back to home" links

Owner paths (touch nothing else): `apps/web/src/screens/lobby/LobbyGate.tsx` (+ its test), `apps/web/src/screens/lobby/LobbyScreen.tsx` (one "Về trang chủ" link only), `apps/web/src/screens/login/LoginGate.tsx` (one "Về trang chủ" link only), tests next to them. No other files. No dependencies. Ponytail **lite** (link style from existing `tc-*` classes).

## Do exactly this
1. R03-09 (`docs/reviews/r03-pvp-server.md`): `LobbyGate` hands off to `?match=` for status `SETUP`, `ACTIVE` **and `FINISHED`**.
2. Add a small "Về trang chủ" link (`href="/"`) at the top of the lobby start view and the login screen wrapper, matching existing link styles; keyboard focusable.
3. Tests: FINISHED room → hand-off to `?match=`; the home link exists and points to `/`.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`, `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
