# T120 — PvE in-flight draft edits and repeat-save idempotency (R08-03, R08-04)

Owner paths (touch nothing else): `apps/web/src/App.tsx`, `apps/web/src/api/draft.ts`, web tests (server tests only if a server behaviour must be pinned). No dependencies. Ponytail **full**.
Read `docs/reviews/r08-repo-audit.md` R08-03 and R08-04 (scenario + smallest fix). Fix both; one test per finding that fails before and passes after; keep PvP draft behaviour (seat-keyed, markCommitted) and all existing tests.
Acceptance: `npm test -w apps/web`, `npm run typecheck -w apps/web`. Do not commit. Final report in the AGENTS.md shape.
