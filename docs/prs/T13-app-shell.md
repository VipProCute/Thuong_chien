T13 Web app shell: start flow, phase routing, HUD, Ready, toasts, shortcuts
Scope: apps/web/index.html, apps/web/src/main.tsx, apps/web/src/App.tsx, apps/web/src/shell/, apps/web/test/shell.test.ts
What: lang=vi page with tokens; creates a match when the URL has none; loads state (useMatch) and public content; routes SETUP -> setup, PREPARE -> DMS/ERP/HRMS tabs (1/2/3, phone bottom tabs), REPORT/FINISHED -> report, LOCKED/RESOLVING keeps the screen with a non-blocking status; HUD always visible; Ready saves the draft then locks; toasts for saved / conflict / rejected reasons; M shows "Marketplace sap co"; loading and error states.
Tests: npx vitest run apps/web/test -> 9 passed; npm run build -w apps/web -> built (coordinator run)
Limits: screens are found by import.meta.glob on screens/<route>/index.tsx (replace with static imports once all screens exist); stock-days KPI shows 0 until the report carries it; resolving status is inline, not an overlay; Escape cannot close screen-owned drawers
Worker: gpt-6.1-terra (Ponytail lite) - Reviewer: coordinator
