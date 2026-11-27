# T24 — root causes: PREPARE without deadline, and report money that does not add up (owner: `server/src/app.ts`, `server/test/e2e.test.ts`, `packages/sim-core/src/round.ts` report section + `packages/sim-core/test/round.test.ts`)

Read `AGENTS.md` (Ponytail **full**: fix the root cause once, in the shared code — no fallback that invents values). Read `server/src/app.ts`, `packages/sim-core/src/round.ts`, `packages/sim-core/src/setup.ts`, `packages/contracts/src/report.ts`, GDD §12.3 (1111–1119) and §4.4 (230–238).

`server/test/e2e.test.ts` (already written, currently failing) plays the real engine through the API. It shows two real bugs:
1. **Deadline:** in the browser, after `POST /start`, `GET /state` later returned `phase: PREPARE` with `phaseDeadline: null` (the contract says PREPARE always has a deadline). Find which write path stores PREPARE with a null deadline (draft upsert? owner view? startMatch arguments? `version` bump paths?) and fix that path. A previous attempt that filled in `now()+30s` when null was rejected — do not do that.
2. **Report money:** week 1 report has `revenue = 0` while `receivablesOpen + cashCollected = 1.000.000`. A receivable must come from a sell-in invoice (GDD §4.4, §12.3: revenue on delivered packs at wholesale; whole invoice in receivables until paid). Find where revenue or receivables are computed differently and make the report consistent with the ledger: for every week, `revenue` = Σ sell-in invoices of that week, and Σ receivables created that week = revenue of that week.

## Do exactly this
- Fix both root causes. Add one focused unit test per bug next to the code (server test for the deadline path, sim-core round test for the report equation).
- Make `server/test/e2e.test.ts` pass end to end (create → start → draft → ready → report → next … → week 12 → FINISHED, deadline never null in PREPARE, the money equation every week).
- Run `npm test -w server`, `npx vitest run packages/sim-core`, `npm run typecheck`. Everything green.
