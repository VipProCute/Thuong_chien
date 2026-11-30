# T108i — login hardening from review R05

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/main.ts`, `server/src/auth.ts`, `server/src/auth-store.ts`, server tests (`auth-routes`, `auth-store`, new ones), `apps/web/src/screens/login/**`, `apps/web/src/api/client.ts` (auth calls only), web tests, contracts only for a new confirm DTO (`packages/contracts/src/api.ts`, version 0.9.5 → 0.9.6, docs line, test). Another worker edits `server/src/app.ts` round-persistence code (T116, state digest): touch only auth/my-matches/cookie/Origin code in `app.ts`. No dependencies. Ponytail **full** (server), **lite** (UI).

## Read first
`docs/reviews/r05-auth.md` — every finding R05-01 … R05-08 with its scenario and smallest fix.

## Do exactly this
1. **R05-01 + R05-06 (login CSRF, scanner-safe):** the emailed link opens a web page (`/?confirm=<token>`), not a state-changing GET. The page shows "Đăng nhập Thương Chiến Online với <masked email>?" and a button; the button POSTs `/api/auth/confirm` `{ token }` (Origin-checked like every POST). The login request binds the token to the requesting browser: `POST /api/auth/request` sets a short-lived HttpOnly `login_nonce` cookie, its hash is stored with the token, and confirm requires the same nonce — a link opened in another browser shows "Mở liên kết trên đúng trình duyệt đã yêu cầu đăng nhập" and offers to send a new link. Owner adoption happens only on a confirmed, nonce-matching login. Keep `GET /api/auth/verify` only as a redirect to `/?confirm=…` (no state change) so old links still work.
2. **R05-02:** logout revokes the session and the session cookie; endpoints that rely on the account-adopted owner still work only through the owner cookie the confirm set (document the model in one line). Add "logout everywhere" (`POST /api/auth/logout-all`) deleting all sessions of the account.
3. **R05-03:** in production the link base comes only from `TC_PUBLIC_URL` (validated `https://` URL at startup; startup fails without it when `NODE_ENV=production`), never from request headers.
4. **R05-04/05/07/08:** follow each finding's smallest fix (mail-abuse limits shared across instances via the Db, uniform 204 timing/shape, full-origin comparison incl. scheme and port).
5. Web: confirm page in `screens/login/` (reuse LoginScreen styles; states: confirm, confirming, wrong-browser, expired/used), wired by `?confirm=` in the existing LoginGate.

## Tests
One per finding reproducing its scenario (fails before, passes after): CSRF link opened in another browser does not log in; GET verify changes nothing; logout-all; production without TC_PUBLIC_URL fails at startup; Host header cannot change the emailed link; plus web tests for the confirm page states.

## Acceptance (run, paste summary lines)
- `npx vitest run --no-file-parallelism` inside `server`, `npm run typecheck -w server`
- `npm test -w apps/web`, `npm run typecheck -w apps/web`, `npm test -w packages/contracts`
Do not commit. Final report in the AGENTS.md shape.

## Resume note (2026-11-30 15:20, coordinator)
The GPT usage limit stopped the previous run mid-task. Your partial changes are still in the working tree: run `git diff` on your owned paths first, keep what is right, and continue from there instead of starting over. Then do the acceptance steps.
