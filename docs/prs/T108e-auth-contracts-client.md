T108e Auth DTOs (contracts 0.9.3) + web client calls for magic-link login
Scope: packages/contracts/src/api.ts (+ test, version, docs line), apps/web/src/api/client.ts (+ test)
What: EmailSchema (trim, lowercase, consistent with server normalizeEmail), AuthRequest, AccountView, MeResponse, LoginResult (ok/expired/used/invalid). Web: requestLogin, getMe (401 NOT_SIGNED_IN -> null), logout, readLoginResult(?login=).
Tests: contracts 243 passed; web 19 files, 134 passed; typecheck clean (coordinator).
Limits: server routes come in T108b.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
