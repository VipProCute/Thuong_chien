# T26 — static screen imports in the shell (owner: `apps/web/src/App.tsx`, `apps/web/test/shell.test.ts`)

Read `AGENTS.md` (Ponytail **full**). All five screens now exist: `apps/web/src/screens/{setup,dms,erp,hrms,report}/index.tsx`, each `export default`.

Replace the `import.meta.glob` lookup and the `screenFor` name-guessing in `App.tsx` with five static imports and a `const SCREENS: Record<Route, ComponentType<ScreenProps>>`. Delete the placeholder branch for missing screens. Nothing else changes. Keep the test for `routeFor`; add one assertion that every `Route` has a screen.

Run `npx vitest run apps/web/test`, `npm run typecheck -w apps/web`, `npm run build -w apps/web`.
