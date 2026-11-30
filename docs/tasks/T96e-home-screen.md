# T96e — home screen: choose PvE, PvP or sign in

Owner paths (touch nothing else): `apps/web/src/App.tsx` (entry rule only), new `apps/web/src/screens/home/**` (component + test), new `docs/design/screens/10-home.html`. Do NOT touch other screens, api, server, packages. No dependencies. **Ponytail lite: full visual fidelity** (same card/button styles as `07-lobby.html` and `09-login.html`).

## Why
Today `/` immediately creates a PvE match. With PvP and login, players need a start page.

## Do exactly this
1. Mockup `10-home.html`: title "Thương Chiến Online", one-line pitch (Vietnamese: "Điều hành nhà phân phối hàng tiêu dùng trong 12 tuần."), three cards: "Chơi với máy" (PvE, 1 người + 3 NPC, primary), "Chơi nhiều người" (PvP, 2–8 người, mã mời), "Đăng nhập" (secondary, "Không bắt buộc khi chơi thử"); phone 390 px layout stacked.
2. `HomeScreen.tsx` (props: `onPve()`, `onPvp()`, `onSignIn()`), accessible buttons/links, 44 px targets.
3. `App.tsx` entry: no params → `HomeScreen`; `?pve=1` → today's PvE auto-create; `onPve` → `location.assign('?pve=1')`, `onPvp` → `?pvp=1`, `onSignIn` → `?signin=1`. Keep `?match=`, `?room=`, `?pvp=1`, `?signin=1`, `?login=` as they are. Update any existing App test that expects `/` to auto-create (make it use `?pve=1`).
4. Test: home renders three choices and each calls its handler; `?pve=1` still auto-creates.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
