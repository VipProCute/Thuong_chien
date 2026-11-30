T101 Server hardening from review R01 (F02, F04, F05, F12)
Scope: server/src/{app,limits}.ts, server/test/hardening.test.ts
What: Bounded fixed-window limiter with injected time. Match+room creation also limited per client IP (200/h, coordinator raised it from 30 so a classroom behind one NAT can play); failed joins limited per owner (10/min), per IP (20/min) and globally (2000/min). State-changing /api/ requests with a foreign Origin get 403 BAD_ORIGIN. A Fastify error handler returns the fixed envelope (400 BAD_REQUEST for parse/validation errors, 500 INTERNAL otherwise) and logs no bodies or cookies.
Tests: server 12 files, 90 passed (coordinator).
Limits: limits are per process; Render needs trustProxy: 1 at deploy (shortcut comment) or every client shares the proxy IP. Origin is compared with Host, not a configured origin list.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
