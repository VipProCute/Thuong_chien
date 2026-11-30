T108d Resend mailer adapter (fetch, no dependency) + deploy notes
Scope: server/src/mailer-resend.ts, server/test/mailer-resend.test.ts, docs/DEPLOY.md (Email login), render.yaml (RESEND_API_KEY, MAIL_FROM, TC_PUBLIC_URL with sync: false)
What: resendMailer POSTs to the Resend API with a 10 s timeout and throws a fixed MAIL_FAILED (no key or body in messages). mailerFromEnv picks Resend when RESEND_API_KEY and MAIL_FROM are set; in dev it logs only the masked domain and the link; in production without a key it throws at startup so logins are never silently dropped.
Tests: mailer 9 passed (coordinator); worker ran server 133/133 and typecheck.
Limits: not wired into the login routes yet (T108b); no live Resend call was made.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
