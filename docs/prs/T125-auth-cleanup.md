T125 Purge expired login tokens and sessions
Scope: server/src/{auth-store,app}.ts, server/test/auth-store.test.ts
What: purgeExpired(db, now) deletes expired login tokens, used tokens older than a day and expired sessions; runs at startup and at most once per hour on a login request; expiry indexes for SQLite and Postgres.
Tests: server 26 files, 203 passed, 5 skipped (serial); typecheck clean (coordinator).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
