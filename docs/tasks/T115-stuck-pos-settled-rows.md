# T115 — Close stuck POs and prune settled AR/AP rows (finding #21)

Read first: `docs/reviews/r06-open-findings-plan.md` section **#21** and item 4; how T112 (`capacityRule`) and T114 (`priceMath`) gated new behaviour behind an optional `MatchConfig` field so old saves replay byte-identically (`packages/contracts/src/state.ts`, `docs/contracts.md`, `server/src/app.ts` makeConfig, `packages/test-harness/src/match.ts` matchConfig, `src/invariants.ts`). Ponytail **full**. No dependencies.

Owner paths: `packages/sim-core/src/round.ts`, `packages/sim-core/src/validate.ts`, sim-core tests; `packages/contracts/src/state.ts` + contracts test + `docs/contracts.md` (coordinator approves **one** new optional config field, suggested `stateRules: 'v2'`, missing = today's behaviour forever; bump contracts to **0.9.10** with a Changes line; also set the same version in `package-lock.json` under `"packages/contracts"`); one line in `server/src/app.ts` makeConfig and in `packages/test-harness/src/match.ts` matchConfig (+ `invariants.ts` if it rebuilds the config); new-behaviour golden arrays in `packages/test-harness/test/conformance.test.ts` and `packages/sim-core/test/perf.test.ts`. If a server projection or web screen reads settled rows, list it under Requests instead of editing it.

## Do exactly this (only when the new field is set)
1. **Oversized PO:** `validateCommands` rejects a PO whose quantity can never fit the company's warehouse capacity (the same capacity the arrival check in `round.ts` uses), with a clear reason in the existing rejection shape.
2. **Capacity-blocked PO:** an open PO whose arrival is still blocked a documented number of days after its ETA (pick the smallest sensible rule, e.g. 7 days, and write why in one comment) gets a terminal outcome: cancelled, removed from `purchaseOrders`, any prepaid/committed amount handled so the ledger stays balanced (check how POs are paid today: if nothing was paid before arrival, cancellation needs no ledger entry; say which), and an alert/report line through the existing alert mechanism.
3. **Settled rows:** receivables and payables whose outstanding amount reaches zero are removed from state on the day they settle; positive balances stay.
4. Tests: oversized PO rejected; blocked PO cancelled after the rule with the alert; settled AR/AP rows absent while positive ones remain; **legacy (field missing) goldens unchanged**; new goldens pinned; ledger/invariant checks still pass.

## Heavy runs: do NOT run them
The coordinator runs G1/G2/G3, the sweep, the full harness, the slow suite and server tests on Modal. You run only: the changed sim-core test files and `npx vitest run --no-file-parallelism` in `packages/sim-core` once at the end, `npm test -w packages/contracts`, `npm test -w packages/test-harness -- test/conformance.test.ts`, `npm run typecheck -w packages/sim-core`.

Do not commit. Final report in the AGENTS.md shape; list every golden you re-pinned.
