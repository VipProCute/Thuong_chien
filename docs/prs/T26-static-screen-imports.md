T26 Static screen imports in the shell
Scope: apps/web/src/App.tsx, apps/web/test/shell.test.ts
What: Five static imports and SCREENS: Record<Route, ComponentType<ScreenProps>> replace the import.meta.glob lookup, the name guessing and the placeholder branch; a test asserts every route has a screen.
Tests: npx vitest run apps/web/test -> 35 passed; typecheck 0 errors; build ok (coordinator run)
Limits: none
Worker: gpt-6-luna - Reviewer: coordinator
