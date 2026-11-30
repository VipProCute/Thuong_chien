# D02 — README up to date (Vietnamese, doc only)

Owner paths (touch nothing else): `README.md`. Read-only everywhere else. No code.

## Read first
`README.md`, `docs/PROGRESS.md`, `docs/DEPLOY.md`, `docs/LOAD-TEST.md`, `docs/TEACHING.md`, `apps/web/src/App.tsx` (entry URLs), `server/src/main.ts` (env vars), `render.yaml`.

## Update (keep the existing tone and Vietnamese; short)
- What the game is now: PvE (1 người + 3 NPC) and PvP (2–8 người, NPC lấp ghế trống), 12 tuần, mùa vụ và sự kiện thị trường.
- "Chạy game": `/` is the start page; `?pve=1` PvE; `?pvp=1` phòng chơi; `?signin=1` đăng nhập (chưa bắt buộc); `?tester=1` công cụ kiểm thử (needs the dev server's `--dev-tools`, which `npm run dev:server` passes).
- Env vars table: `PORT`, `HOST`, `TC_DB_PATH`, `DATABASE_URL` (Postgres), `TC_ALLOWED_ORIGINS`, `TC_DEV_TOOLS`, `RESEND_API_KEY`, `MAIL_FROM`, `TC_PUBLIC_URL`, `NODE_ENV` — one line each, from the code.
- Links to `docs/DEPLOY.md`, `docs/LOAD-TEST.md`, `docs/TEACHING.md`, `docs/PLAN-PVP.md`, `docs/PROGRESS.md`.
- Tests: `npm test` (all), per package `npm test -w <pkg>`, experiments `npm run experiment -w packages/test-harness -- <name>`.
Do not invent features; mark login as "đang làm".

Final report in the AGENTS.md shape (Tests: none, doc only).
