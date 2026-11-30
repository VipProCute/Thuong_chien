T110b Home page "Tiếp tục trận" list
Scope: apps/web/src/{App.tsx,api/client.ts}, apps/web/src/screens/home/ (component, css, test)
What: getMyMatches; the home page shows up to 5 unfinished matches (mode, week N/12, phase label, relative time, "Tiếp tục" link) with finished ones under a disclosure; skeleton while loading; hidden on error or empty. Coordinator switched the client to the shared MyMatchesResponseSchema (the worker's local copy expected an ISO string for updatedAt; the server sends epoch ms).
Tests: web 21 files, 153 passed; typecheck clean (coordinator).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
