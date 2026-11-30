T108h Account <-> owner link survives logging out everywhere; tidy the used-link page
Scope: server/src/{auth-store,app}.ts, server/test/{auth-store,auth-routes}.test.ts, apps/web/src/screens/login/LoginScreen.tsx (+ test)
What: accounts.owner_id (per-dialect migration, backfilled from the newest session) is set on the first verify and adopted by later verifies, so a player who logged out on every device still gets their seats back on a new device. The expired/used link page no longer repeats its sentence in the title and the alert.
Tests: server 23 files, 190 passed, 4 skipped; web 21 files, 150 passed; both typechecks clean (coordinator).
Limits: Postgres migration not run on a real database.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
