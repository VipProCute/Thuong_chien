T96h PvP SETUP restores the player's own confirmed pick after reload (R03-08 web side)
Scope: apps/web/src/screens/setup/index.tsx, apps/web/test/setup.test.ts
What: When the room view carries yourPick, the setup screen starts with that region and category selected (and syncs until the player changes it), so a reload shows the confirmed pick and the "Đổi lựa chọn" state. PvE unchanged.
Tests: web 21 files, 145 passed; typecheck clean (coordinator).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
