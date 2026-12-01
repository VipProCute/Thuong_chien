# NPC policies

## Replay and opt-in

`MatchConfig.npcModel = 'utility-v2'` opts new matches into seven distinct profiles. No schema, default, content version or old golden changes. Missing model remains `rules-v1`; explicit `rules-v1` and `utility-v1` retain their commands and RNG consumption, including T206's four legacy aliases. The aliases in `legacyNpcParams` are replay compatibility, not the Beta policy.

`NPC_PARAMS` keeps exactly its three tuned entries and values. The tuner continues mutating those entries in place. New profiles have independent parameter objects in `BETA_NPC_PARAMS`; mutating a new profile never mutates a tuned profile.

## Parameters and policy rationale

Source: GDD §4.5's seven profile identities, public-only setup scoring, contribution-based decisions and differing cash safety/payback windows. The GDD supplies no numeric policy weights. **`BETA_NPC_PARAMS.*`: to measure** in the coordinator's Modal balance runs; these are provisional game assumptions, not calibrated market data. Every numeric parameter is copied from an existing `NPC_PARAMS` anchor rather than inventing a new economic value. All cover/price bounds are subsets of the existing utility-v1 candidate grid.

| Profile | Parameters and decision difference |
|---|---|
| COST_LEADER | Tuned parameters unchanged; full price/cover grid with existing low-price incentive. |
| COVERAGE_BUILDER | Tuned parameters unchanged; full grid with existing coverage/share incentive. |
| DIGITAL_OPTIMIZER | Tuned parameters unchanged; full grid with existing margin/cash incentives and short hiring payback. |
| LEAN_OPERATOR | Digital cash/carrying discipline, cost-leader elasticity and rent weight, coverage-builder hiring payback; only seven-day cover to avoid tying cash up in deep inventory. |
| SERVICE_CHAMPION | Coverage weights without the low-price incentive; digital hiring payback and exploration temperature, cost-leader warning buffer; only 14/21-day cover to prioritize availability. |
| BRAND_BUILDER | Digital margin emphasis, cost-leader share/safety/payback, coverage news trust and zero setup noise; no below-reference price, 10/14-day cover to protect positioning rather than undercut. |
| BALANCED | Coverage anchors with cost-leader share/temperature/payback and digital margin/low-price weights; full price range but intermediate 10/14-day cover. |

No profile receives free resources, bypasses the command schema, or changes economics. All share the same utility calculation, capacity/cash/MOQ reservations, profitable hiring rule and human command validator via `roundCommands`.

## Information fairness

The Beta model reads only own company, own commitments/stock/attributed sales, public prices/shares, public content and the same current public news. It uses only the previous completed week's own history (the free view); older engine history is ignored without granting DWH access. No rival financials, inventory, drafts, hidden cohort demand, market memory, future RNG rolls or hidden event magnitudes enter its utility.

Setup deliberately ignores the orchestrator's `taken` map: unlocked choices are secret under GDD §4.5. Existing utility-v1 seat spreading is unchanged. Setup still scores public opportunity, observed prior shares and seeded profile noise. Coordinators should measure clustering when adopting v2 rather than enforce private-seat knowledge.

## Limits and integration

This task covers GT setup, price, cover and hiring policies, not shop/channel/risk/sector-switch commands (separate Beta tasks). Brand positioning is a price/margin heuristic, not a fabricated marketing command or brand bonus. The previous-week view is intentionally conservative; DWH-aware history can be added when its legal owner view is integrated.

No new root exports are required: `utility-v2` is registered in the existing `npcModels`. New-match config factories/server/harness must opt in and supply the four new profile seats; this task does not change their defaults. Heavy balance/52-week gates remain the coordinator's responsibility.
