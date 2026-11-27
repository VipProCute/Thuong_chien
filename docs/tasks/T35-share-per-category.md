# T35 — market share per category × region (owner: `packages/sim-core/src/round.ts` share computation only, `packages/sim-core/test/round.test.ts`)

Read `AGENTS.md` (Ponytail **full**), `docs/reviews/economy-m1.md` fix #4, GDD §4.2 (217: share is based on what end customers buy, per competing category) and §12.3.

Today `marketShareBps` divides the company's shelf value by `totalShelfValue` across **all** categories and regions, so a noodles seller in the industrial region is compared with water sellers in the residential region.

## Do exactly this
- A company's `kpi.marketShareBps` = its shelf value sold ÷ total shelf value sold by **all sellers of the same category in the same region** that week (0 when nobody sold; null only when the company has no region/category yet). Public signals use the same per-category-region share.
- Check finding #4's second half: `round.ts` reads prices only from the price index; confirm per-SKU `SET_PRICE` is gated off (T09) and say so — do not change pricing.
- Tests: two companies in the same category and region split 100% between them; a company in another category does not change their shares; shares of the sellers in one category-region sum to ≤ 10000 bps; determinism.

Run `npx vitest run packages/sim-core`, `npm test -w packages/test-harness` (the invariant "share ≤ 10000 per category" must hold), `npm test -w server`, `npm run typecheck`. Another agent edits `packages/sim-core/src/npc/index.ts` right now — do not touch it. Do not commit.
