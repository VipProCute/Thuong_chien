T13r Screen seam: refresh() for screens
Scope: apps/web/src/screens/types.ts, apps/web/src/App.tsx
What: ScreenProps gets refresh() so the setup screen can re-read state after startMatch; the shell passes useMatch.refresh.
Tests: npm run typecheck -w apps/web -> no new errors
Limits: none
Worker: coordinator (Opus) - Reviewer: coordinator
