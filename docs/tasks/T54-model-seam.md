# T54 — `MarketModel` seam + registry + conformance suite (behaviour must not change)

Owner paths (touch nothing else): `packages/sim-core/src/market/models/**` (new), `packages/sim-core/src/market/types.ts` (add the `MarketModel` type only), `packages/sim-core/src/market/index.ts`, `packages/sim-core/src/round.ts` (**model lookup only**), `packages/sim-core/src/index.ts`, `packages/sim-core/test/market/models.test.ts` (new), `packages/test-harness/src/match.ts` (`model` option only), `packages/test-harness/test/conformance.test.ts` (new), `docs/ENGINE-INTEGRATION.md` (Status table rows for T54 only).
Another worker is writing `packages/test-harness/src/experiment*.ts` right now — do not touch those files, `plan.ts` or `package.json`.

Read first: `AGENTS.md` (Ponytail **full**), `docs/ENGINE-INTEGRATION.md` (the "Level 1 — market model" section is the spec), `docs/PLAN-MARKET.md` §3.0, `packages/sim-core/src/market/{types,sellOut,reorder,allocation}.ts`, `packages/sim-core/src/round.ts`, `packages/contracts/src/state.ts` (`MatchConfig.marketModel` is optional; **missing means `'logit-v1'`**), `packages/test-harness/src/{match,invariants}.ts`.

## Do exactly this
1. `market/types.ts`: add `export type MarketModel = { id: string; sellOutDay: SellOutDay; outletReorderDay: OutletReorderDay; claims: { priceMonotone: boolean } }`.
2. `market/models/logit-v1.ts`: `export const logitV1: MarketModel = { id: 'logit-v1', sellOutDay, outletReorderDay, claims: { priceMonotone: false } }` reusing today's functions (no copy of their code). `market/models/index.ts`: `export const marketModels: Record<string, MarketModel> = { [logitV1.id]: logitV1 }`. Export both from `market/index.ts` (and therefore from `@tc/sim-core`).
3. `round.ts`: turn `resolveWeek` into `export const makeResolveWeek = (models: Record<string, MarketModel>): ResolveWeek => (input, commands, config, content) => { … }` and `export const resolveWeek = makeResolveWeek(marketModels)`. Inside, `const model = models[config.marketModel ?? 'logit-v1']`; unknown id → `throw new Error(\`Unknown market model ${id}\`)`. Replace the two direct calls `sellOutDay(...)` / `outletReorderDay(...)` with `model.sellOutDay(...)` / `model.outletReorderDay(...)`. **No other change in round.ts.** Export `makeResolveWeek` from `src/index.ts`.
4. **Hash guard** (the point of this task): before editing, record the 12 week state hashes of `runMatch({ seed, weeks: 12, content: loadContent('an-phu-m1') })` for seeds 1–20 (write a throwaway script under `packages/test-harness/src/` and delete it, or a temporary test). After the change they must be identical. Put the recorded hashes of seeds 1–3 (36 strings) into `test/conformance.test.ts` as a golden check: `runMatch` with no model and with `model: 'logit-v1'` must both reproduce them. State in your final report that seeds 1–20 matched.
5. `test-harness/src/match.ts`: `runMatch` input gets `model?: string` and `models?: Record<string, MarketModel>`; `matchConfig` sets `marketModel` only when `model` is given (so default configs stay byte-identical); resolve with `makeResolveWeek(input.models ?? marketModels)`. `rerun` keeps the same options.
6. Conformance suite `test-harness/test/conformance.test.ts`, one `describe` per entry of `marketModels` (so a new model is tested by registering it):
   - **sellOutDay rules** on ≥ 30 generated inputs (use `createRng` with fixed seeds to build shelves from `an-phu-m1`: random subsets of outlets × SKUs × the 4 company ids, random qty 0–500, shelf price = reference × 9000–12000 bps): deterministic (two calls deep-equal), input not mutated (`structuredClone` before/after), shuffled shelf order gives the same sales once both are sorted by a stable key, every sale qty is a positive integer, per shelf sold ≤ qty, `shelfValueVnd === qty × shelfPriceVnd` of that shelf, sales only for shelves in the input, carry values safe integers.
   - **budget rule**: per cohort cluster × category, sum of shelf value sold in one day ≤ the sum over that cluster's cohorts of `count × weeklyEnvelopeVnd[category]` (a weak but real bound — note it as such).
   - **outletReorderDay rules** on generated inputs: deterministic, integer positive qty, only to companies present in `offers`, `wholesalePriceVnd` copied from the offer.
   - **priceMonotone claim**: if `claims.priceMonotone`, raising one seller's shelf price by 10 % on every shelf (others fixed) never raises its total units sold on that day over 20 generated inputs. Skip with `it.skipIf(!model.claims.priceMonotone)`.
   - **full matches**: seeds 1–3 × 12 weeks with `model: id`, `checkInvariants(match)` returns `[]`.
   - Unknown model id → `runMatch` throws a message naming the id.
7. `sim-core/test/market/models.test.ts`: registry contains `logit-v1`; `makeResolveWeek({})` throws on resolve with a missing model; config without `marketModel` uses `logit-v1`.
8. `docs/ENGINE-INTEGRATION.md`: in the Status table set "Market seam types…" and "`MarketModel` registry, model id per match, conformance suite" to `exists (T54)`. Nothing else in that file.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/sim-core`
- `npm test -w packages/test-harness`
- `npm run typecheck -w packages/sim-core`
- `npm run typecheck -w packages/test-harness`
- `npm test -w server`

Do not commit. Final report in the AGENTS.md shape, including "hashes seeds 1–20 identical: yes/no".
