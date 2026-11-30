T98 Render deploy blueprint (Singapore, one origin, Node 25)
Scope: render.yaml, docs/DEPLOY.md, package.json (engines), server/src/main.ts (TC_DB_PATH)
What: Blueprint with web service tc-api (SQLite on a 1 GB disk at /var/data) and static site tc-web that rewrites /api/* to the API so the owner cookie stays same-origin, plus SPA fallback. Node pinned to 25 via engines and NODE_VERSION. main.ts reads TC_DB_PATH. The /api/health route lands with T91 (shared app.ts).
Tests: npm run build -w apps/web -> built; npm run typecheck -w server -> clean (worker). Not deployed: repo is not on GitHub yet.
Limits: SQLite on disk = single instance; PostgreSQL before go-live.
Worker: gpt-6-luna · Reviewer: Claude Opus (coordinator)
