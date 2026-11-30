T108a Email magic-link login: pure module (user decision 2026-11-30)
Scope: server/src/auth.ts, server/test/auth.test.ts
What: Mailer interface + in-memory mailer; email normalization; 32-byte base64url tokens with only the sha256 hash stored; 15-minute TTL; login link and short Vietnamese email text; verifyToken with constant-time compare returning OK / INVALID / EXPIRED / USED.
Tests: npx vitest run test/auth.test.ts -> 5 passed (coordinator).
Limits: not wired into routes or storage (T108b after the async store); a real mail provider is configured at deploy.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
