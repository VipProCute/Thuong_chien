T108b Magic-link login routes wired into the server
Scope: server/src/{app,main}.ts, server/test/auth-routes.test.ts, docs/DEPLOY.md (stale note removed)
What: POST /api/auth/request (204 for any valid email, BAD_EMAIL, LOGIN_LIMIT per email and per IP, MAIL_FAILED), GET /api/auth/verify (consumes the token, adopts the account's existing owner id so seats follow the account across devices, sets the session cookie, 302 to /?login=ok|expired|used|invalid; exempt from the Origin hook as a top-level navigation), GET /api/auth/me, POST /api/auth/logout. ServerDeps gets mailer and publicUrl; main.ts uses mailerFromEnv and TC_PUBLIC_URL. Login stays optional.
Tests: server 23 files, 189 passed, 4 skipped; typecheck clean (coordinator). Browser: ?signin=1 -> send -> dev log prints the link -> open -> "Đã đăng nhập: tester@example.test"; reopening the same link -> "đã được sử dụng".
Limits: account->owner link lives in sessions, so logging out on every device forgets it (follow-up T108h); no live Resend send; the used-link page repeats the same sentence in title and alert (UI nit).
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
