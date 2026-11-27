T28 Shell chrome per phase, HUD week label, 1/2/3 on first press
Scope: apps/web/src/App.tsx, apps/web/src/shell/routing.ts, apps/web/test/shell.test.ts
What: The sub-bar, DMS/ERP/HRMS tabs and the shell Ready (desktop and phone bottom bar) only render in PREPARE/LOCKED/RESOLVING, never in SETUP/REPORT/FINISHED; HUD shows week max(1, round) and "Chon khu" in SETUP; keys 1/2/3 go through a pure tabForKey(phase, key) gated by the same rule.
Tests: npx vitest run apps/web/test -> 42 passed (coordinator); in the browser: SETUP has no sub-bar/tabs/locked Ready and reads "Tuan 1/12 - Chon khu"; in PREPARE key 2 -> ERP, 3 -> HRMS on the first press (coordinator)
Limits: shortcutMap still lists 1/2/3 for its old test although App no longer reads them
Worker: claude-haiku (started by gpt-6-luna and a Gemini attempt, both stopped on quota) - Reviewer: coordinator
