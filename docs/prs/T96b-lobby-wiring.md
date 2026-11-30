T96b Wire the PvP lobby into the app (?pvp=1 / ?room=, hand-off to ?match=)
Scope: apps/web/src/App.tsx, apps/web/src/screens/lobby/LobbyGate.tsx (+ test)
What: ?pvp=1 or ?room= renders LobbyGate instead of auto-creating a PvE match; create/join store ?room=, useRoom polls, host Start calls startRoom, and SETUP/ACTIVE hands off to ?match= (full reload into the match app). PvE entry unchanged.
Tests: web 14 files, 86 passed (coordinator). Browser smoke on local server + web: create room -> invite code and 8 seats shown -> Start -> ?match= loaded (content then failed to parse only because T100 was mid-edit on the same schema).
Limits: PvP SETUP confirm and Ready flow are T92/T93.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
