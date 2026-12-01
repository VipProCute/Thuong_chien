# Integrating a market model or another engine

For anyone who wants to change how the market behaves (buyer reaction, outlet ordering), plug in a different engine, or use the game as a research tool. Tasks named here are defined in `docs/PLAN-MARKET.md`. **The task that builds a part must update this file in the same PR.**

## Status
| Part | State |
|---|---|
| Whole-engine swap on the server (`buildServer({ engine })`, `server/src/main.ts`) | exists |
| Engine contract `ResolveWeek`, `ValidateCommands` (`packages/contracts/src/engine.ts`) | exists |
| Market seam types `SellOutDay`, `OutletReorderDay` (`packages/sim-core/src/market/types.ts`) | exists (T54) |
| Player strategy as a function (`runMatch({ player: { policy } })`, `packages/test-harness/src/match.ts`) | exists |
| Invariant checker and replay (`checkInvariants`), 1000-seed sweep, plan simulator (`npm run plan`) | exists |
| `MarketModel` registry, model id per match, conformance suite | exists (T54) |
| Market memory across weeks, shelf price kept on lots, local supply as shelves of seller `local` | exists (T55) |
| Demand modifiers (seasons, events) passed to the model (`SellOutInput.modifiers`), supply modifiers applied by the runner | exists (T58–T60; G3 passes, T61) |
| One round orchestration for server and harness (`setupPicks`, `roundCommands`, `sim-core/src/run-round.ts`) | exists (T81) |
| NPC model registry (`npcModels`: `rules-v1`, `utility-v1`; `MatchConfig.npcModel`) | exists (T79, tuned in T80b) |
| Experiment runner with CSV + manifest (`npm run experiment -w packages/test-harness -- <name>`) | exists (T52) |
| Per-day market trace, model description | planned — T65 |

## Pick the smallest level that does the job
| Level | You change | Use it for |
|---|---|---|
| 0. Data | `packages/content` only | Demand, budgets, price sensitivity, prices, credit, costs; from T60 also seasons and events |
| 1. Market model | One file in `packages/sim-core/src/market/models/` | A different buyer or outlet-ordering algorithm. **The normal path.** |
| 2. Whole engine | Your own `ResolveWeek` | A different economy altogether. You re-implement stock, ledger, credit, reports |

## Level 1 — market model

### Shape (T54)
```ts
export type MarketModel = {
  id: string                      // 'logit-v1'; stored in MatchConfig.marketModel, so a match replays with the model it was played with
  sellOutDay: SellOutDay          // one day of buying: shelves in, sales + unmet demand + memory out
  outletReorderDay: OutletReorderDay // what each outlet orders from whom for tomorrow
  claims: { priceMonotone: boolean } // extra properties the conformance suite should hold the model to
}
// sim-core
export const marketModels: Record<string, MarketModel>
export const makeResolveWeek: (models: Record<string, MarketModel>) => ResolveWeek
export const resolveWeek = makeResolveWeek(marketModels)
```
`resolveWeek` picks the model named in `config.marketModel`. Server, web and saves need no change. A study that must not touch the repo's registry calls `makeResolveWeek({ ...marketModels, [mine.id]: mine })`.

### Who owns what
| The runner (`round.ts`) owns | The model owns |
|---|---|
| Lots, FEFO, expiry, deliveries, staff and delivery limits | Which cohort buys which SKU from which shelf, in whole packs |
| Ledger, receivables, payables, outlet credit already used | Stock-out behaviour: substitute, go elsewhere, defer, give up, not buy |
| Local supply: added as shelves of seller `local` (T55) | Outlet order size and split between suppliers |
| Seasons and events: computes the modifiers (T59) | Applying the demand, budget and sensitivity modifiers it is given |
| Market share, report, alerts, state hash | Its own memory, through `carry` |

### Rules every model must keep
1. **Pure and deterministic.** No clock, network, files, `Math.random`. Randomness only from the `rng` argument. Same input and seed give a deep-equal result; input order of shelves must not matter; inputs are never mutated.
2. **Integers out.** Packs and VND are integers. Split with `allocate` (largest remainder) from `market/allocation.ts`. Optional `MatchConfig.priceMath` reaches both hooks as `input.priceMath`: missing/`float` retains legacy libm utilities forever; new server/harness matches write `integer`. Built-in models then use `integerPriceWeights` with exact integer beta basis points, BigInt ln/exp at 24 decimal places, and integer rounding to 1/1,000,000 (anchored cap 1000×, floor 1). Inputs must be safe nonnegative integers, references positive; fractional beta basis points are rejected. Injected models must honour the option if they claim integer price math.
3. **Never sell what is not there.** Per shelf: sold ≤ quantity; `shelfValueVnd = qty × shelfPriceVnd`. Only shelves in the input exist.
4. **Never spend money that is not there.** Weekly spend of a cohort in a category ≤ its envelope (after modifiers).
5. **Memory only through `carry`** (string key → safe integer, JSON). Drop keys that expired; size must stay bounded over 12 weeks.
6. **Modifiers are optional** (from T58). Missing means 10,000 bps.
7. **Speed.** A 12-week match stays near today's 0.5 s, so 50 seeds remain interactive.

### Steps
1. Read `market/types.ts`, `market/README.md` and the current model.
2. Add `market/models/<id>.ts`. Reuse the default `outletReorderDay` if only buyer behaviour changes. A variant of an existing model is an option on that implementation, not a copy of the file.
3. Register it in `market/models/index.ts`.
4. `npm test -w packages/test-harness` — the conformance suite runs on every registered model: the rules above on generated inputs, plus full 12-week matches with `checkInvariants` (ledger balanced, cash reconciled, stock conserved, replay hash equal).
5. Compare with the baseline on paired seeds: `npm run experiment -w packages/test-harness -- price-response` (T52).
6. Describe it in `docs/model/<id>.md`: purpose, state (carry keys), order of steps in a day, every parameter with its source or the word "assumption", known limits.
7. One task, one PR (`docs/WORKFLOW.md`). Changing the **default** model is the lead's decision, recorded under Decisions in `docs/PROGRESS.md` with the gate results.

### What a model cannot do yet
- Keep per-household agents: memory is numeric keys only.
- Use brand, quality or distance: content has no such fields (outlets have a map position, cohorts do not).
- Move a purchase to another category.
- Run outside TypeScript, or asynchronously. For Python or R: port the model (v1 is about 150 lines), or fit offline on exported data (below). A process bridge is not planned.

## Level 2 — whole engine
Implement `ResolveWeek` and `ValidateCommands` from `packages/contracts/src/engine.ts` and pass them to `buildServer({ engine })`. The state, command, report and ledger schemas in `packages/contracts` are the boundary; the server validates what you return. The harness (`runMatch`) is still bound to `@tc/sim-core`, so `checkInvariants` cannot yet run against a foreign engine — ask the coordinator before starting.

## Research use
What works today:
- `runMatch({ seed, weeks, content, player })` — a full match as data: weekly states, reports, ledger, accepted commands, hashes. `player.policy` is the strategy under test.
- `npm run plan -w packages/test-harness -- --region industrial --category C07 --price 95 --cover 14 --seeds 50` — one plan, many seeds, p10 / median / p90.
- `npm run sweep -w packages/test-harness` — 1000 seeds through the invariant checker.

Planned (T52): `npm run experiment -w packages/test-harness -- <name>`. An experiment is a TypeScript module in `packages/test-harness/src/experiments/` exporting `{ name, seeds, weeks, arms }`; an arm is `{ id, content?, model?, player? }`. Every arm runs on the same seeds. Output in `results/<name>/` (git-ignored): `rows.csv`, one row per arm × seed × week × company, and `manifest.json` (git commit, contracts and content version, model ids, seeds, arms, elapsed).

Rules for a result worth quoting:
- Paired seeds; change one factor per experiment; keep the manifest with the numbers.
- Re-run the baseline in the same session — numbers from different code versions are not comparable (GDD §4.11 has an example).
- Say whether events were on. Judge balance with events off.
- State the limit: parameters are game assumptions until calibrated on real sell-out data (GDD §4.10). The tool supports "under this model, policy A beats B"; it does not support claims about a real market.
