# T90 — one resolve, one private report per human company (PvP)

Owner paths (touch nothing else): `packages/sim-core/src/round.ts` (report-building part at the end of `makeResolveWeek`), `packages/contracts/src/engine.ts` (`RoundResult` type only), new test `packages/sim-core/test/per-company-reports.test.ts`.
Do NOT touch `setup.ts`, `run-round.ts`, `npc/**`, content, server, web, golden hashes: other workers are editing those now. No dependencies. Ponytail **full**. Plan: `docs/PLAN-PVP.md` (T90 row).

## Why
In PvP several companies have `profile: 'PLAYER'`. Today `makeResolveWeek` builds one `WeeklyReport` for the first player only. Each human needs their own private report from the **same** resolve (never resolve twice).

## Do exactly this
1. `RoundResult` (`contracts/src/engine.ts`) gains `reports: WeeklyReport[]` — one per company with `profile === 'PLAYER'`, in `state.companies` order. Keep `report` as today (= the first player's report; legacy callers use it).
2. In `round.ts`, turn the existing report construction (clusterSku, profit from ledger, alerts via `buildAlerts`, revenue, shelfValueSold, cashCollected, receivablesOpen, wages, competitors, marketNews) into a small local function of `companyId` and call it for each PLAYER company. Values that today are computed only for the player (e.g. `revenue`, `cashCollected`, `wages`, `wageShortfall`, `activity`) must be computed per company the same way — read how each is built and key them by company id; do not change what the first player's report contains.
3. `competitors` for each report = public signals of every other company (now up to 7).
4. State, ledger and `stateHash` must be byte-identical to today: only the returned reports change.

## Tests (new file)
- Build a state with two PLAYER companies in different seats on An Phú (see how existing sim-core tests start a match: `createInitialState` + `startMatch` with explicit picks; give the second player a different region/category). Resolve one week: `reports.length === 2`; each report's `companyId`, cash KPI, clusterSku rows and receivables belong to its own company only (assert no clusterSku key / receivable of the other company appears); `report` deep-equals `reports[0]`.
- With a single player (the existing PvE setup), `reports` deep-equals `[report]` and the state hash matches what the current code gives (compare with an existing golden, e.g. run `runMatch` seed 1 for 2 weeks with `rules-v1` and compare `stateHashes` before/after your change by asserting against the values the current conformance test uses — read `packages/test-harness/test/conformance.test.ts`, do not edit it).
- Print failures as `ERROR per-company-reports seed=<n> week=<w>`.

## Acceptance (run, paste summary lines)
- `npm test -w packages/sim-core` (perf timing may fail under CPU load: re-run `npx vitest run test/perf.test.ts` in `packages/sim-core` alone)
- `npm run typecheck -w packages/sim-core` and `npm run typecheck -w packages/contracts`
- `npm test -w server` (it reads `report`; must still pass)

Do not commit. Final report in the AGENTS.md shape.
