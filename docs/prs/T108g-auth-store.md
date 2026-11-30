T108g Login storage on the Db interface (accounts, login tokens, sessions)
Scope: server/src/auth-store.ts, server/test/auth-store.test.ts
What: ensureAuthTables for SQLite and Postgres; createLoginToken stores only the hash with a 15-minute expiry and drops older unused tokens; consumeLoginToken verifies, marks used and finds-or-creates the account in one tx; createSession stores only a hash, 30-day expiry, linked to the browser's existing owner id; sessionFor, ownerForAccount (a second device adopts the first device's owner id so seats follow the account), deleteSession.
Tests: auth-store 3 passed (coordinator); worker ran server 168 passed, 4 skipped, typecheck clean.
Limits: SQLite only in tests; routes and cookie flow are T108b.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
