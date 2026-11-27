T23 Relative imports use .ts/.tsx so Node can run the server
Scope: relative imports in packages/{contracts,sim-core,content,ui}, server, apps/web; server/test/imports.test.ts
What: Node 25 runs .ts directly but does not map ./x.js onto ./x.ts, so the server crashed at start (ERR_MODULE_NOT_FOUND) while vitest and tsc were green. Every relative import now names the real file (.ts or .tsx). A guard test fails if any relative import names a file that does not exist.
Tests: npx vitest run server/test/imports.test.ts -> 1 passed; server starts under node --watch and serves POST /api/matches (coordinator, in the browser)
Limits: test-harness is left to its worker (T08 still running)
Worker: coordinator (Opus) - Reviewer: coordinator
