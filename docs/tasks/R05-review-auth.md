# R05 — security review of email magic-link login and "my matches" (read-only)

Owner paths: create `docs/reviews/r05-auth.md` only. Read-only everywhere else; never edit code.

## Scope
`server/src/auth.ts`, `auth-store.ts`, `mailer-resend.ts`, the `/api/auth/*` and `/api/my/matches` routes in `server/src/app.ts`, cookie helpers, limits, Origin hook; web `apps/web/src/screens/login/**`, `apps/web/src/api/client.ts` auth calls; `docs/DEPLOY.md` email section; `render.yaml`.

## Look for (each: severity high/medium/low, file:line, concrete attack/failure scenario, smallest fix)
- Token: entropy, single use under concurrent verify (two tabs open the link at once), expiry, timing-safe compare, storage of only hashes, logging of tokens/links/emails (dev console mailer prints the link — acceptable only in dev?).
- Account takeover: login CSRF (an attacker makes the victim's browser verify the attacker's link → victim plays in the attacker's account), owner-id adoption on verify (can an attacker adopt someone else's owner id or seats?), session fixation, logout completeness, cookie flags and names in prod vs dev.
- Enumeration and abuse: response timing differences for known vs unknown emails, per-email/IP limits, mail-bombing a victim, open redirect in `/api/auth/verify`, link host built from request headers (`TC_PUBLIC_URL` unset → Host header injection into emailed links).
- `/api/my/matches`: any data about other owners; behaviour without cookie.
End with a ranked "fix before go-live" list.

Final report in the AGENTS.md shape (Tests: none, review only).
