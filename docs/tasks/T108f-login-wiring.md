# T108f — wire the login screen into the app

Owner paths (touch nothing else): `apps/web/src/App.tsx` (entry decision only), new `apps/web/src/screens/login/LoginGate.tsx` (+ `LoginGate.test.tsx`). Do NOT edit `LoginScreen.tsx`, `api/**`, other screens, server, packages. No dependencies. Ponytail **lite** for anything visual (reuse `LoginScreen`).

## Read first
`apps/web/src/App.tsx` (entry rules: `?match=`, `?room=` / `?pvp=1`, else PvE auto-create), `apps/web/src/screens/lobby/LobbyGate.tsx` (pattern to copy), `apps/web/src/screens/login/LoginScreen.tsx` (props), `apps/web/src/api/client.ts` (`requestLogin`, `getMe`, `logout`, `readLoginResult`).

## Do exactly this
1. Entry rule in `App.tsx`: `?signin=1` or a `?login=` result → render `<LoginGate />`. Other entries unchanged. (Login is not required to play yet; the server routes land in T108b.)
2. `LoginGate`: if `readLoginResult(location.search)` is `ok` → call `getMe()`, show a small confirmation ("Đã đăng nhập: <email>") with links "Chơi với máy" (`/`) and "Chơi nhiều người" (`/?pvp=1`); `expired` / `used` → `LoginScreen` stage `expired` with the matching error code (`TOKEN_EXPIRED` / `TOKEN_USED`); `invalid` → stage `start` with a generic error. Start stage: `onSend(email)` → `requestLogin` → stage `sent` with a 60 s resend countdown (`setInterval` cleared on unmount); `onResend` → same call, restart countdown; `onChangeEmail` → back to start. `ApiError` code → `error`; network → `NETWORK`.
3. Tests with the api module mocked: send → sent stage with masked email and countdown; `?login=expired` → expired stage; `?login=ok` → shows the email from `getMe`; `LOGIN_LIMIT` error reaches the screen; existing App entry tests unchanged.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
