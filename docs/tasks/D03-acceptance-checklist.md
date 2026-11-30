# D03 — acceptance checklist for the user (PvE + PvP), Vietnamese, doc only

Owner paths (touch nothing else): new `docs/ACCEPTANCE.md`. Read-only everywhere else. No code.

## Read first
`docs/PROGRESS.md` ("Next steps" 1), GDD §12.3 (grep "12.3": the first-week acceptance steps), `apps/web/src/App.tsx` (URLs: `/`, `?pve=1`, `?pvp=1`, `?signin=1`, `?tester=1`), the screens in `apps/web/src/screens/*` (names of tabs/buttons as shown in Vietnamese), `docs/TEACHING.md`.

## Write (Vietnamese, checkbox list, ≤ 150 lines)
1. **Chuẩn bị:** two commands to start (`npm run dev:server`, `npm run dev:web`), open `http://localhost:5173/`.
2. **PvE 12 tuần:** step-by-step checks per screen (SETUP map + season strip + public facts; DMS alerts → cluster; delivery limit; ERP purchase order; HRMS hire/layoff; Ready; report; market news; week 12 summary). For each: what "đúng" looks like and a blank "Ghi chú" line.
3. **PvP với 2 trình duyệt:** use two different browsers (or one normal + one private window — cookies must differ): create room, join by code, both confirm seats, waiting panel, Ready, private reports, ack, 3 weeks; one player closes the tab for > 10 s and sees the NPC take over, then returns.
4. **Báo lỗi:** what to note (URL, tuần, ảnh chụp, bước), where to put it (reply in chat).
Use the exact Vietnamese labels the UI shows (grep them); do not invent screens.

Final report in the AGENTS.md shape (Tests: none, doc only).
