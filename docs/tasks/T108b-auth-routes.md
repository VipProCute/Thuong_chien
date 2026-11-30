# T108b — magic-link login routes wired into the server

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/main.ts`, new `server/test/auth-routes.test.ts`. Use (do not rewrite) `server/src/auth.ts`, `server/src/auth-store.ts`, `server/src/mailer-resend.ts`. No dependencies. Ponytail **full**.

## Read first
`server/src/auth.ts`, `auth-store.ts`, `mailer-resend.ts` (`mailerFromEnv`), contracts `AuthRequestSchema`, `MeResponseSchema`, `LoginResultSchema` (0.9.3+), `server/src/app.ts` (owner cookie helpers `parseOwner`/`setOwner`, `__Host-owner` in production, limiters in `limits.ts`, Origin hook, error envelope), `docs/DEPLOY.md` "Email login", `apps/web/src/api/client.ts` (the client already calls these routes).

## Routes (exactly what the web client expects)
- `POST /api/auth/request` body `AuthRequestSchema` → 204. 400 `BAD_EMAIL`; 429 `LOGIN_LIMIT` (limits: 5 per email per 15 min, 20 per IP per hour, with `createLimiter`). Always 204 for a valid email (no enumeration). Builds the link with `loginLink(TC_PUBLIC_URL or the request origin, token)` and sends `emailText(link)` through the injected mailer. A mailer failure → 503 `MAIL_FAILED` (fixed message), token kept.
- `GET /api/auth/verify?token=` → `consumeLoginToken`; on OK: the browser's current owner id (existing cookie, else new) — but if the account already has an owner (`ownerForAccount`), **adopt that owner id** and set the owner cookie to it so seats follow the account; create a session; set a `session` cookie (`__Host-session` in production; HttpOnly, SameSite=Lax, Secure in prod, 30 days); 302 to `/?login=ok`. Else 302 to `/?login=expired|used|invalid`. This GET is exempt from the Origin hook (it is a top-level navigation from email).
- `GET /api/auth/me` → `{ account: { email } }` or 401 `NOT_SIGNED_IN`.
- `POST /api/auth/logout` → delete session, clear the session cookie, 204 (owner cookie kept).
- `ServerDeps` gains `mailer?: Mailer` and `publicUrl?: string`; `main.ts` passes `mailerFromEnv()` and `process.env.TC_PUBLIC_URL`. `ensureAuthTables` runs with the other DDL.
Login stays optional: every existing route keeps working with only the owner cookie.

## Tests (`server/test/auth-routes.test.ts`, memoryMailer)
- request → mail sent with a link; verify → 302 `/?login=ok`, session cookie set; `me` returns the email; logout → `me` 401.
- second device: same email verified from a fresh browser adopts the first device's owner id → can `GET /api/matches/:id/state` of a match the first device created.
- expired (advance `now` 15 min) and used tokens redirect to the right result; invalid email 400; 6th request for one email → 429; no account enumeration (unknown email still 204).
- production mode cookie names `__Host-session` / `__Host-owner` with Secure.
- existing server tests unchanged and passing.

## Acceptance (run, paste summary lines)
- `npm test -w server`, `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape.
