# D04 — refresh user-facing docs after the login, home and PvP work (doc only)

Owner paths (touch nothing else): `docs/ACCEPTANCE.md`, `docs/PLAN-PVP.md` (status section only), `README.md` (login and home lines only), `docs/DEPLOY.md` (login section only). Read-only elsewhere. No code.

## Read first
`apps/web/src/App.tsx` (entry URLs now: `/` home with "Tiếp tục trận", `?pve=1`, `?pvp=1`, `?signin=1`, `?confirm=`), `apps/web/src/screens/login/**` (confirm page: link opens a page with "Xác nhận đăng nhập"; must be the same browser that asked), `server/src/app.ts` auth routes (`/api/auth/request|confirm|me|logout|logout-all`, dev mailer prints the link in the server log), `docs/reviews/r03-pvp-server.md`, `r05-auth.md`, `r07-web-a11y.md` (what is fixed now: see `docs/prs/T109a*`, `T108i*`, `T118*`), `render.yaml` (env vars incl. `TC_PUBLIC_URL`, `TC_TRUST_PROXY`, `RESEND_API_KEY`, `MAIL_FROM`, `TC_ALLOWED_ORIGINS`).

## Update
- `ACCEPTANCE.md`: add a short "Đăng nhập" section (request link, find it in the server log in dev, open → confirm page → button; opening the link in another browser is refused) and the home "Tiếp tục trận" check; keep the existing PvE/PvP steps, fix any URL that changed (PvE is `/?pve=1`).
- `PLAN-PVP.md`: a dated "Status 2026-11-30" section: what of T88–T97 is done, which R03 items are fixed, what is still open.
- `README.md` and `DEPLOY.md`: login is implemented (optional for play); production needs `TC_PUBLIC_URL` (https) and a mail provider key, or the server refuses to start.
Vietnamese where the file is Vietnamese. Do not invent features.

Final report in the AGENTS.md shape (Tests: none, doc only).
