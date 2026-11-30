# T95 — PvP lobby screen (design + React, props only)

Owner paths (touch nothing else): new `docs/design/screens/07-lobby.html`, new folder `apps/web/src/screens/lobby/**` (component + test). Do NOT touch App.tsx, `apps/web/src/api/**` (another worker is writing the room API now), other screens, packages. No dependencies. **Ponytail lite: full visual fidelity** (AGENTS.md).

## Read first
- `docs/design/README.md` (principles, tokens, component inventory), `docs/design/tokens.css`, `docs/design/components.css`, `docs/design/screens/00-components.html` and `01-setup-map.html` (closest layout).
- `apps/web/src/screens/setup/` (how a screen is built from `tc-*` classes, Vietnamese copy style, tests).
- `docs/PLAN-PVP.md` "Target flow" 1–2 and "Web and fairness".
- Room view shape: `RoomViewSchema` in `packages/contracts/src/api.ts` (`status`, `isHost`, `seats[{name, ready, connected, you}]`, `inviteCode?` host only).

## Build
1. `07-lobby.html`: static mockup using only existing `tc-*` classes and tokens (add no new CSS file; if one tiny class is truly missing, put it in a `<style>` block inside the mockup and reuse it in React via the same class name in the component's own CSS module or inline style — prefer existing classes). Show these states side by side, as the other screen files do: (a) start: two cards "Tạo phòng" (display name input + primary button) and "Vào phòng" (name + 8-char invite code input, uppercase, monospace) ; (b) host lobby: invite code big with a copy button, seat list 1–8 (filled seats with name, "Bạn" badge for you, connected dot + text "Đang kết nối"/"Mất kết nối"; empty seats "Ghế trống — NPC sẽ chơi"), primary "Bắt đầu" button with helper "N người · 8 − N NPC"; (c) guest lobby: same list, no code, text "Chờ chủ phòng bắt đầu…"; (d) errors: invalid code, room full, room closed, join limit, network error (inline alert component from 00-components); (e) loading/skeleton. Phone width 390 must work (container queries like the other screens).
2. `apps/web/src/screens/lobby/LobbyScreen.tsx`: pure component, props only: `room?: RoomView`, `busy: boolean`, `error?: { code: string }`, `onCreate(name)`, `onJoin(name, code)`, `onStart()`, `onCopyCode()`. Map error codes to Vietnamese messages (`ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_CLOSED`, `JOIN_LIMIT`, `NOT_HOST`, anything else → generic network message). Accessible: labels on inputs, `aria-live="polite"` on the seat list and errors, buttons disabled while `busy`, 44 px touch targets, focus styles from tokens. Invite input auto-uppercases and limits to 8 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
3. Test (`LobbyScreen.test.tsx`, follow the setup screen tests' style): renders start state; host sees code + start button, guest does not; seat list shows "Bạn" on the right seat and 8 − N empty seats; each error code shows its message; create/join callbacks receive trimmed values.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
- The coordinator will screenshot the mockup and the component; make the React output match the mockup.
Do not commit. Final report in the AGENTS.md shape.
