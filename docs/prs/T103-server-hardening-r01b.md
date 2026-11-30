T103 Server hardening part 2 (R01 F03, F10, F11)
Scope: server/src/{app,main,plan-worker}.ts, server/package.json (dev flag), server/test/{hardening-2,hardening,rooms,app}.test.ts, docs/DEPLOY.md
What: Production owner cookie is __Host-owner (Secure, HttpOnly, Path=/, no Domain) and only the exact 32-hex format is accepted, no fallback name; dev keeps owner. Dev tools register only with TC_DEV_TOOLS=1 or --dev-tools (coordinator added the flag to the local dev script so ?tester=1 still works). Plan workers have a 60 s deadline that terminates the worker and frees the busy flag. Also carries the app.test roundCommands mock type fix for T89.
Tests: server 13 files, 94 passed; typecheck clean (coordinator).
Limits: production identities in a legacy owner cookie are not migrated (none exist yet).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
