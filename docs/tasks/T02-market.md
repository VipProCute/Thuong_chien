# T02 — market engine (owner: `packages/sim-core/src/market/**`, `packages/sim-core/test/market/**`)

Read `AGENTS.md`, `docs/PLAN-M1.md`, `docs/contracts.md`, `packages/contracts/src/*.ts` and **`packages/sim-core/src/market/types.ts` (the seam you implement; do not change it — ask in your report)**. Ponytail level **full**.

GDD sections (`docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`, use offsets): §4.2 demand → final purchase (203–218), §4.3 weekly order (219–229), §4.5 NPC/competition signals (239–250), §4.8 GT vs own chain (295–321, GT part only), §4.10–4.11 calibration + mechanism tests (329–383), §4.13 research seeds: four stock-out branches, price sensitivity by category, outlet margin (415–432), §11.1 invariants (926–934), §12.3 (1111–1119).

## Implement (pure functions, no clock/random except the passed `Rng`)
1. `src/market/sellOut.ts` → `sellOutDay: SellOutDay`. Daily household demand per cohort × category = weekly units / 7 with remainder carried deterministically (use `carry`). Allocate across the shelves in the cohort's cluster with a logit/share rule on shelf price vs SKU reference price using `priceSensitivityBps`; cap by shelf qty; when a shelf is empty apply the GDD §4.13 four branches (substitute same category on same shelf → other outlet in same cluster → defer to next day via carry → lost) with the GDD default splits. Output integer packs, `shelfValueVnd = qty × shelfPriceVnd`.
2. `src/market/reorder.ts` → `outletReorderDay: OutletReorderDay`. Each outlet tops its shelf toward a target cover (days of recent sales, GDD seed default) minus open orders, within `shelfCapacityPacks` and `creditLimitVnd`; splits between suppliers serving it by wholesale price attractiveness. Shelf price = wholesale × (1 + outlet margin from §4.13), rounded to a 100đ step.
3. `src/market/index.ts` re-exports both and the types.

## Tests (`packages/sim-core/test/market/*.test.ts`, use `fixtureContentMini` from contracts and small hand-built shelves)
- conservation: Σ sold ≤ Σ shelf qty; no negative qty; sold + unmet(LOST+DEFERRED) = demand for a day with no substitutes.
- price: higher shelf price at equal stock never gets a larger share (property test over ~200 seeds using a tiny LCG rng in the test).
- determinism: same input + same rng seed ⇒ identical output (deep equal).
- two companies sharing one cluster and one category share the same customers (GDD §12.3 step 1).
- reorder respects capacity, credit limit and open orders.
Run only your tests: `npx vitest run packages/sim-core/test/market` (other agents edit sim-core at the same time). Also `npm run typecheck -w packages/sim-core`.

Write every constant you take from the GDD as a named `const` with a one-line `// GDD §x.y` source comment. Report anything the GDD leaves open and the value you picked.
