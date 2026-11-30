# T99 — load test script for the server (no dependency)

Owner paths (touch nothing else): new `scripts/load/pve-load.ts`, new `docs/LOAD-TEST.md`.
No dependencies (Node 25 global `fetch`, `node:perf_hooks`, `node:util` parseArgs). Do not change server code. Ponytail **full**.

## Goal
Measure how the current server behaves with many simultaneous PvE players before go-live (PROGRESS "Go-live blockers": load test).

## Do exactly this
1. `scripts/load/pve-load.ts`, run as `node scripts/load/pve-load.ts --base http://127.0.0.1:8787 --players 20 --weeks 3`:
   - each virtual player: `POST /api/matches` (contentVersion from `GET`-free knowledge: read `packages/content` for the An Phú version id), keep its own `owner` cookie from `set-cookie`, `POST /api/matches/:id/start` with a valid region/category, then per week: `GET state`, `PUT` an empty draft (read the request shape in `packages/contracts/src/api.ts` / `commands.ts`), `POST ready` with an idempotency key, `POST next` — read `server/src/app.ts` for exact routes and bodies.
   - players run concurrently (`Promise.all`), each call timed; print per-route count, p50/p95/max ms, error count by status code, and total wall time. Exit code 1 if any 5xx.
   - validate every response with the contracts zod schemas (`@tc/contracts`) so a wrong shape counts as an error.
2. `docs/LOAD-TEST.md`: how to run it against the local dev server (`npm run dev:server`), what the numbers mean, and a results table to fill (leave the table empty; the coordinator runs it). Note the 20-matches-per-owner cap (each virtual player has its own cookie, so it does not hit the cap).

## Acceptance
- `npx tsc --noEmit --allowImportingTsExtensions --module nodenext --target es2024 --strict scripts/load/pve-load.ts` (or explain the typecheck command you used).
- You may not be able to start the server yourself; if you can, run it with `--players 3 --weeks 1` and paste the output. Otherwise say so.
Do not commit. Final report in the AGENTS.md shape.
