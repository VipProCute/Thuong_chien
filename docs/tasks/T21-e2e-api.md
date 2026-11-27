# T21 — real end-to-end API test and the two bugs it must catch (owner: `server/**`, `apps/web/src/App.tsx`, `apps/web/src/shell/**`)

Read `AGENTS.md` (Ponytail **full**), `server/src/app.ts`, `server/src/main.ts`, `apps/web/src/App.tsx`. Unit tests are green but a real run in the browser failed. Observed by the coordinator on 2026-11-27 with `npm run dev -w server` + `npm run dev -w apps/web`:
1. After the setup screen's Ready (`POST /api/matches/:id/start`), the state is PREPARE round 1 and the HUD briefly shows 0:29, but a later `GET /api/matches/:id/state` returns `phaseDeadline: null` while `phase` is still `PREPARE` — the contract says PREPARE always has a deadline, and the expired round was never finalized.
2. A few seconds after entering PREPARE, React unmounts the whole app (`#root` empty, white page) — there is no error boundary, so one render error kills everything.

## Do exactly this
1. `server/test/e2e.test.ts`: `buildServer` with the **real** `@tc/sim-core`, `@tc/content` and a temp sqlite file, injected clock. Script: create → start (industrial + the noodles category) → GET state (deadline set) → PUT draft with one `SET_GT_DELIVERY_LIMIT` and one `PLACE_PO` → ready → report (GDD §12.3 fields present, ledger-consistent: revenue ≥ 0, receivablesOpen + cashCollected = revenue for the week's invoices) → next → advance the clock past the deadline without Ready → GET state finalizes the week exactly once → continue to week 12 → FINISHED. Assert `phaseDeadline !== null` whenever phase is PREPARE.
2. Fix the root cause of bug 1 in the server (likely the owner view or the deadline write/finalize path) — once, in the shared code.
3. `apps/web`: wrap the routed screen (not the HUD) in an error boundary that shows `ErrorState` with "Tải lại" and logs the error; the HUD and timer stay alive. Find the actual render error of bug 2 (reproduce with the dev servers; read the console) and fix it if it is in shell code; if it is inside a screen, name the file and error under Requests.
4. `useMatch`: when `secondsLeft` reaches 0 in PREPARE, call `refresh()` once so the lazy finalize runs and the UI moves on (today nothing re-reads state after the deadline).

Run `npm test -w server`, `npx vitest run apps/web/test`, `npm run typecheck -w server`, `npm run build -w apps/web`.
