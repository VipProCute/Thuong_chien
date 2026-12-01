# T114b — Memoise integer price weights (speed)

Owner path: `packages/sim-core/src/market/allocation.ts` and `packages/sim-core/test/market/integer-price-weights.test.ts` only. Ponytail **full**. No dependencies. Another worker (T115) edits `round.ts`/`validate.ts` at the same time: do not touch them.

## Why
T114's BigInt `integerPriceWeights` made a 12-week match ~10–35 % slower than the float path (`lnRatio`/`expWeight` series run on every call). Prices, references and β take few distinct values, and both functions are pure, so a module-level cache gives the same integers faster. The 52-week Beta and Modal costs depend on engine speed.

## Do exactly this
1. Module-level caches (plain `Map`, bounded: clear when size passes e.g. 50,000 entries, one comment why) for `lnRatio(price, reference)` keyed by `${price}:${reference}`, and for `expWeight(utility)` keyed by the bigint's string. Remove the per-call `logs` map. Results must be bit-identical (pure functions; cache never changes an output).
2. Test: same outputs with a cold and a warm cache over the existing sweep inputs; the cache bound clears without changing results.
3. Report timing: `npx vitest run test/perf.test.ts` in `packages/sim-core` before and after (paste the duration lines).

Run only: `npx vitest run test/market test/perf.test.ts --no-file-parallelism` inside `packages/sim-core`, and `npm run typecheck -w packages/sim-core`. The coordinator runs the rest on Modal. Do not commit. Final report in the AGENTS.md shape.
