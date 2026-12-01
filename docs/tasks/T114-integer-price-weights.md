# T114 — Integer price weights for new matches (finding #16)

Read first: `docs/reviews/r06-open-findings-plan.md` section **#16** and item 3 (T114); `docs/ENGINE-INTEGRATION.md`; how T112 gated a behaviour change behind an optional config field (`capacityRule` in `packages/contracts/src/state.ts`, `docs/contracts.md`, `server/src/app.ts`, `packages/test-harness/src/match.ts`). Ponytail **full**. No dependencies.

Owner paths: `packages/sim-core/src/market/allocation.ts` (+ the callers `market/sellOut.ts`, `market/reorder.ts` and whatever passes the option down, e.g. `round.ts`/model options), sim-core tests, `packages/contracts/src/state.ts` + `docs/contracts.md` + contracts tests (coordinator approves one new **optional** config field, bump contracts to **0.9.9** with a Changes line), `server/src/app.ts` (one line: new matches write the field), `packages/test-harness/src/match.ts` (harness default = new behaviour, like `capacityRule`), `packages/test-harness/src/invariants.ts` if it rebuilds the config, golden arrays in `packages/test-harness/test/conformance.test.ts` and `packages/sim-core/test/perf.test.ts` for the **new** behaviour only.

## Why
`priceWeights` uses `Math.log`/`Math.exp` and then rounds. A different libm (another OS, CPU or Node build) can flip a rounding boundary and change every later state hash of an archived match. Replays must be bit-identical everywhere (server on Render/Linux vs the dev machine on Windows).

## Do exactly this
1. Add an integer-only implementation of the same weights: fixed-point (BigInt or safe-integer) `ln` of the price ratio and `exp` of the utility, with explicit precision and bounds checks; no `Math.log/exp/pow`, no float division in the hashed path. Keep β (a content number such as 2.5) exact by scaling it to an integer (e.g. basis points) at the boundary, and reject non-representable values with zod/explicit errors.
2. **It must reproduce today's integer weights almost everywhere** so the market does not change: add a test that sweeps realistic inputs (prices 50–200 % of reference in 1 % steps, β in content's range, anchored and not anchored) and asserts the integer result equals today's `Math.round(...)` result in ≥ 99.9 % of cases and differs by at most 1 unit otherwise. Print the mismatch count.
3. Gate it: optional `MatchConfig` field (suggested `priceMath: 'float' | 'integer'`; missing = float forever) so old saves replay byte-identically. New server matches and the harness default write `'integer'`.
4. Tests: monotonic in price, always ≥ 1, exact expected weights for a few hand-checked points, legacy goldens unchanged, new goldens pinned (compute them with the existing conformance/perf golden helpers).

## Heavy runs: do NOT run them
The coordinator runs G1/G2/G3, the 1,000-seed sweep, the full harness and the slow suite on Modal. You run only: `npx vitest run --no-file-parallelism` inside `packages/sim-core` (or the changed test files), `npm test -w packages/contracts`, `npm test -w packages/test-harness -- test/conformance.test.ts`, `npm run typecheck -w packages/sim-core`. Keep the user's machine light.

Do not commit. Final report in the AGENTS.md shape; list every golden you re-pinned and the mismatch count from step 2.
