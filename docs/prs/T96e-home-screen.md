T96e Home screen: choose PvE, PvP or sign in
Scope: apps/web/src/App.tsx (entry rule), apps/web/src/screens/home/, apps/web/test/pvp-match.test.tsx, docs/design/screens/10-home.html
What: / now shows a start page with three cards: Chơi với máy (PvE, ?pve=1 auto-creates as before), Chơi nhiều người (?pvp=1 lobby), Đăng nhập (?signin=1, optional). Other entries unchanged; tests that expected / to auto-create use ?pve=1. Coordinator changed the sign-in card subtitle from "save your journey" (not built) to "email, no password".
Tests: web 21 files, 140 passed; typecheck clean; home page text checked in the browser (coordinator).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
