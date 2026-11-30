T96d PvP SETUP: waiting state after confirming a seat
Scope: apps/web/src/App.tsx (SETUP branch), apps/web/src/screens/setup/index.tsx, apps/web/test/pvp-match.test.tsx
What: After this seat confirms in PvP SETUP, a "Đã chốt khu và ngành — chờ người chơi khác" panel with the seat chips shows under the HUD; the setup button becomes "Đổi lựa chọn" (re-confirm allowed until everyone confirmed); the NPC rivals card is hidden in PvP SETUP so no rival seat data shows. PvE unchanged.
Tests: web 16 files, 113 passed; typecheck clean (coordinator).
Limits: after a reload the own pending pick is not restored on the map (R03-08, needs a server/DTO change).
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
