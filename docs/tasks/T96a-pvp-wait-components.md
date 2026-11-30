# T96a — PvP waiting + report-acknowledge components (design + React, props only)

Owner paths (touch nothing else): new `docs/design/screens/08-pvp-waiting.html`, new folder `apps/web/src/screens/pvp/**` (components + tests). Do NOT touch App.tsx, `apps/web/src/api/**`, `screens/lobby/**` (other workers are writing those now), other screens, packages. No dependencies. **Ponytail lite: full visual fidelity** (AGENTS.md).

## Read first
- `docs/design/README.md`, `tokens.css`, `components.css`, `screens/00-components.html`, `02-dms-week.html` (HUD + timer ring rule), `05-week-report.html`.
- `docs/PLAN-PVP.md` "Target flow" 3–5 and "Web and fairness" (names + Ready/connected only, never rival data).
- `RoomViewSchema` / `RoomSeatViewSchema` in `packages/contracts/src/api.ts`.

## Build
1. Mockup `08-pvp-waiting.html` (existing `tc-*` classes only; at most one small `<style>` block if truly needed), states side by side: (a) PREPARE, you pressed Ready: a compact panel under the HUD "Đã sẵn sàng — chờ người chơi khác" with the timer ring still visible, seat chips (name, ✓ Sẵn sàng / … Đang quyết định / ⚠ Mất kết nối — NPC tạm chơi), shape+text cues not color only; (b) all ready → "Đang xử lý tuần…" (resolving); (c) REPORT: banner at the top of the report "Đã xem xong" primary button + "N/M người đã xem · tự sang tuần sau 0:30" countdown; after ack: "Chờ người khác xem báo cáo…"; (d) disconnected self: inline alert "Mất kết nối, đang thử lại…" with retry. Phone 390 px must work.
2. React (pure, props only) in `apps/web/src/screens/pvp/`: `ReadyWaitPanel` props `{ seats: RoomSeatView[], phase: 'PREPARE' | 'RESOLVING', secondsLeft: number }`; `ReportAckBar` props `{ seats: RoomSeatView[], acknowledged: boolean, secondsLeft: number, busy: boolean, onAck(): void }`; `ConnectionAlert` props `{ retrying: boolean, onRetry(): void }`. Seat `ready` means Ready in PREPARE and "đã xem" in REPORT. `aria-live="polite"` for counts, 44 px targets, focus styles, button disabled while `busy`.
3. Tests (follow existing screen test style): counts N/M correct, the "you" seat labelled "Bạn", disconnected seat shows the NPC text, ack button calls `onAck` once and hides after `acknowledged`, timer text formats `0:30`.

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
