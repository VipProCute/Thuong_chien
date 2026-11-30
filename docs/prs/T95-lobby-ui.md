T95 PvP lobby screen: mockup and props-only React component
Scope: docs/design/screens/07-lobby.html, apps/web/src/screens/lobby/
What: Mockup with start (create/join), host lobby (invite code, copy, 8 seats, connected state, start with N people + NPC count), guest lobby, error and loading states; LobbyScreen renders the same from RoomView props, maps error codes to Vietnamese messages, uppercases and limits the invite input, aria-live seat list and errors.
Tests: npx vitest run src/screens/lobby -> 11 passed; web typecheck clean. Mockup checked in the design preview.
Limits: not wired into App or the room API yet (T96).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
