T120 PvE in-flight draft edits and repeat-save idempotency (R08-03, R08-04)
Scope: apps/web/src/{App.tsx,api/draft.ts}, apps/web/test/{draft-hook,pvp-match}.test.ts(x)
What: Edits made while a save is in flight are kept consistent with the submitted revision instead of being lost or overwritten; repeated saves of the same draft reuse the same idempotency key so the server replays the first result exactly. PvP seat-keyed drafts and markCommitted unchanged.
Tests: web 22 files, 182 passed; typecheck clean (coordinator).
Limits: no browser check.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
