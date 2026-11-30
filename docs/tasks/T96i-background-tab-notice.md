# T96i — PvP notice: a background tab can be handed to the NPC (R03-05)

Owner paths (touch nothing else): `apps/web/src/screens/pvp/index.tsx` (add one small `TakeoverNotice` component), its test, `apps/web/src/App.tsx` (render it in the PvP PREPARE branch only). No other files. No dependencies. **Ponytail lite.**

## Do exactly this
1. `TakeoverNotice` (props `{ seconds: number }`): a compact info line under the HUD in PvP PREPARE before Ready: "Giữ tab này mở: rời tab quá 10 giây, NPC sẽ tạm chơi thay bạn." with the info icon; dismissible for the match (state in a `useState`, not storage).
2. When the page becomes visible again after > 10 s hidden (use `document.visibilityState` + the time it went hidden), show an inline alert "Bạn đã rời tab — tuần này có thể đã do NPC chơi thay." once; the match state refresh is already handled by `useMatch`.
3. Tests: notice shows in PvP PREPARE before Ready and hides after dismiss; not shown in PvE; returning after 11 s hidden shows the alert (fake timers + dispatch `visibilitychange`).

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`, `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
