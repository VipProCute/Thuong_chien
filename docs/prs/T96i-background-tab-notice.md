T96i PvP notice: a background tab can be handed to the NPC (R03-05)
Scope: apps/web/src/screens/pvp/index.tsx (TakeoverNotice), apps/web/src/App.tsx (PvP PREPARE branch), apps/web/src/screens/pvp/pvp.test.tsx, apps/web/test/pvp-match.test.tsx
What: In PvP PREPARE before Ready a dismissible line under the HUD says "Giữ tab này mở: rời tab quá 10 giây, NPC sẽ tạm chơi thay bạn."; returning after more than 10 s hidden shows once "Bạn đã rời tab — tuần này có thể đã do NPC chơi thay." PvE unchanged.
Tests: web 21 files, 147 passed; typecheck clean (coordinator).
Limits: not checked visually in the browser.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
