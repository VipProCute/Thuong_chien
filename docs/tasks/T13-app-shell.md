# T13 — web app shell (owner: `apps/web/src/{main.tsx,App.tsx,shell/**}`, `apps/web/index.html`, `apps/web/test/shell.test.ts`)

Read `AGENTS.md` — **Ponytail level lite: full visual fidelity to the design.** Then `docs/design/README.md`, `docs/design/screens/02-dms-week.html` and `06-mobile-dms.html` (layout of HUD, tabs, Ready, toasts), `apps/web/src/screens/types.ts` (the screen seam — do not change it), `apps/web/src/api/*.ts`, and `packages/ui/src/index.ts` (use these components; do not re-create them).
Screens are built by other agents in `apps/web/src/screens/<Name>/` at the same time. Until a screen exists, render a placeholder `EmptyState` for that route.

## Do exactly this
1. `index.html`: `lang="vi"`, title "Thương Chiến Online", viewport meta, theme-color from tokens. `main.tsx` imports `@tc/ui/styles.css`, mounts `<App/>` with `IconSprite` once.
2. `App.tsx` + `shell/`: start flow — if no `?match=` in the URL, `createMatch` then put the id in the URL (`history.replaceState`); load `useMatch` + `getContent` (function arrives with T19 in `api/client.ts`; if it is not there yet, import it anyway — the coordinator merges T19 first). Route by phase: SETUP → `setup`; PREPARE → `dms` by default with tabs DMS/ERP/HRMS (`1/2/3`, phone `BottomTabBar`); REPORT/FINISHED → `report`. LOCKED/RESOLVING → keep the last screen under a non-blocking "Đang chạy 7 ngày…" overlay (no modal that blocks the timer).
3. Layout exactly as the design: `Hud` always visible (week, phase, `TimerRing` from `useMatch.secondsLeft`, KPIs from the latest report or the company state), `AppTabs`, `ReadyButton` in view (states idle/confirmed/locked; Ready saves the draft then calls `ready`), `ToastRegion` (draft saved / conflict → reload / rejected commands with their Vietnamese reasons), shortcuts via `useShortcuts` (`1/2/3`, `Enter` = Ready, `M` = Marketplace "Sắp có" toast, `Escape` closes drawers).
4. Wire `useDraft` into a `DraftApi` and pass `ScreenProps` to the screen component for the current route. Alert → cluster navigation: `navigate('dms', { clusterId })` sets `focusClusterId`.
5. Error and loading: `LoadingState` while the first state loads; `ErrorState` with retry on `ApiError`; 409 conflict re-reads state and shows a toast.
6. Test `apps/web/test/shell.test.ts`: the pure `routeFor(phase, tab)` function and the shortcut map; no DOM test.

Run `npx vitest run apps/web/test`, `npm run typecheck -w apps/web`, `npm run build -w apps/web`.
