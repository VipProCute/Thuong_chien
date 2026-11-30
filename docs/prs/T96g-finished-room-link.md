T96g Finished room links open the final match (R03-09) + "Về trang chủ" links
Scope: apps/web/src/screens/lobby/{LobbyGate,LobbyScreen}.tsx (+ tests), apps/web/src/screens/login/LoginGate.tsx (+ test)
What: LobbyGate hands off to ?match= for SETUP, ACTIVE and FINISHED rooms; the lobby start view and the login screen have a focusable "Về trang chủ" link to /.
Tests: web 21 files, 144 passed; typecheck clean (coordinator).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
