# T98 — Render deploy blueprint (config only)

Owner paths (touch nothing else): new `render.yaml`, new `docs/DEPLOY.md`, root `package.json` (`engines` only), `server/src/main.ts` (env reading only).
No dependencies, no code paths changed beyond env reading. Ponytail **full**.

## Decided (PROGRESS "Go-live blockers")
Render, region Singapore. Static site for `apps/web` + web service for `server`. Web and API must share one origin so the `owner` cookie (HttpOnly, SameSite=Lax) works: the static site rewrites `/api/*` to the web service (Render static-site `routes` with `type: rewrite`). Node 25 pinned. PostgreSQL comes later (separate task); for now the service keeps SQLite on a Render persistent disk.

## Do exactly this
1. `render.yaml` (Render Blueprint): 
   - web service `tc-api`: `runtime: node`, `region: singapore`, `buildCommand: npm ci`, `startCommand: node server/src/main.ts`, env `NODE_VERSION=25`, `NODE_ENV=production`, `HOST=0.0.0.0`, `TC_DB_PATH=/var/data/game.sqlite`, a `disk` mounted at `/var/data` (1 GB), `healthCheckPath` pointing at an existing cheap GET route (look in `server/src/app.ts`; if none fits, use `/api/health` and put it under "Requests" — do not add it yourself).
   - static site `tc-web`: `buildCommand: npm ci && npm run build -w apps/web`, `staticPublishPath: apps/web/dist`, `routes`: rewrite `/api/*` → `https://tc-api.onrender.com/api/*`, then rewrite `/*` → `/index.html` (SPA).
   - Check field names against Render's blueprint spec as you know it; mark anything you are unsure of with a YAML comment `# verify:`.
2. Root `package.json`: `"engines": { "node": ">=25 <26" }`.
3. `server/src/main.ts`: `dbPath` = `process.env.TC_DB_PATH` if set, else today's path; keep `mkdirSync` of its directory. Nothing else.
4. `docs/DEPLOY.md` (short, English): what the blueprint creates, the env vars, the one-origin cookie reason, the SQLite-on-disk limit (single instance only; PostgreSQL task before go-live), how to deploy (connect repo in Render dashboard → Blueprint) — note the repo is not on GitHub yet, so this is not run now.

## Acceptance (run, paste summary lines)
- `npm run typecheck -w server`
- `npm test -w server`
- `npm run build -w apps/web` (proves the static build command works)
Do not commit, do not push, do not contact Render. Final report in the AGENTS.md shape.
