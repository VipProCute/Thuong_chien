T108f Wire the login screen into the app (?signin=1 and ?login= results)
Scope: apps/web/src/App.tsx (entry rule), apps/web/src/screens/login/LoginGate.tsx (+ test)
What: ?signin=1 or a ?login= result renders LoginGate; other entries unchanged (login stays optional until the server routes exist). LoginGate sends the link, shows the sent stage with a 60 s resend countdown, maps ?login=ok (getMe -> "Đã đăng nhập", links to PvE and PvP), expired/used (expired stage with the right message) and invalid; ApiError codes and network errors reach the screen.
Tests: web 20 files, 138 passed; typecheck clean (coordinator).
Limits: server login routes are T108b.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
