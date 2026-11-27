# T60 — wire seasons and events into the runner and both market models

Owner paths (touch nothing else):
- `packages/sim-core/src/market/**` (both models read the modifiers);
- `packages/sim-core/src/round.ts`;
- `packages/sim-core/src/alerts*` (wherever `buildAlerts` lives);
- `packages/sim-core/test/**`;
- `packages/test-harness/src/{match.ts,plan.ts,invariants.ts}` and `packages/test-harness/test/**` (new tests only, plus the `conformance` suite).

Do not touch `npc/**` (T80 is tuning it), contracts, content, server or web. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**);
- `docs/ENGINE-INTEGRATION.md` — the runner owns event modifiers; models only read them;
- `docs/PLAN-MARKET.md` §3.2 and the T60 row in §4;
- `packages/sim-core/src/events/**` (T59: `eventSchedule`, `seasonOf`, `modifiersFor`, `newsFor`);
- `packages/contracts/src/{state,content,report,plan}.ts` (0.7.0);
- `packages/sim-core/src/market/{types.ts,sellOut.ts,reorder.ts}`;
- `round.ts`.

## Do exactly this
1. **Seam.** Add `SellOutInput.modifiers?: Map<'cohortId:categoryId', { demandBps, budgetBps, sensitivityBps }>`. In `sellOut` (both models, the same code path), for the cohort × category:
   - daily units = `weeklyDemandUnits × demandBps / 10000`;
   - wallet = `weeklyEnvelopeVnd × budgetBps / 10000`;
   - β = `β × sensitivityBps / 10000`.

   Use integer bigint arithmetic with the existing rounding helpers. With no modifiers (`undefined` or an empty map) the result must be **bit-identical**.
2. **Runner.** `resolveWeek` computes `schedule = eventSchedule(config, content)` once per call, then `modifiersFor(config, content, schedule, state.round)`, and passes the cohort map to `sellOutDay` each day. It applies the supply map:
   - `logisticsBps` multiplies the per-pack logistics rate for deliveries in that region × category;
   - `deliveryCapacityBps` multiplies the daily GT delivery capacity (the sales/warehouse capacity used for deliveries) of companies in that region;
   - `supplierCostBps` multiplies the unit cost of POs **placed** this week for SKUs of that category (the cost is fixed at placement, as today);
   - `leadTimeBps` multiplies the lead time of those POs (round up, minimum 1 day).

   Validation (`validate.ts` cash reservation) must reserve the modified cost. If that touches `validate.ts`, it is in your owner paths for that change only.
3. **Report.** `report.marketNews = newsFor(config, content, schedule, round + 1)`: the news visible when the player starts the next PREPARE, plus the `EVENT` items active this round. An active event whose scope includes the player's region × category adds one `MARKET_EVENT` alert. Keep the max-3 alert rule and its priority; put `MARKET_EVENT` after `STOCKOUT` and `CASH_SHORTFALL`.
4. **Harness.**
   - `matchConfig(seed, content, model, npc, events?)`. When `events === 'on'`: write `events: 'on'`, plus `startWeekOfYear` picked by `createRng(seedFor(seed, 'start-week', 0))` from `content.scenarioStarts` (or 1 when empty).
   - `runMatch({ events })`.
   - `runPlan` honours `PlanRequest.events`, `startWeekOfYear` and `forceEventId`. A forced event starts in round 4, in the plan's region, `warned: true`, and replaces the random schedule.
   - The invariant checker reconstructs the same config.
5. **Determinism.** Nothing about the schedule is stored in `MatchState`. Recomputing it from config and content each round must give the same result. Add an invariant: no report's `marketNews` mentions an event whose start round is greater than `round + 1`.

## Tests
- sim-core:
  - no modifiers gives the same state hash as before (golden test with the current content);
  - a `demandBps` 15000 cohort modifier raises that category's sell-out on a fixed seed, and other categories are unchanged;
  - `sensitivityBps` 20000 makes a price rise lose more units than with 10000;
  - `supplierCostBps` raises the PO cost and the reserved cash;
  - `logisticsBps` raises logistics posted.
- harness:
  - the conformance suite runs both models with `events: 'on'` on fixture content that has one season and one event;
  - `runPlan` with `forceEventId` shows the event in the week-4 report news and alerts;
  - the 200-seed sweep with events on has 0 invariant violations.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/sim-core`
- `npm test -w packages/test-harness`
- `npm run typecheck -w packages/sim-core`
- `npm run sweep -w packages/test-harness` (events off, the default) — 0 violations

Do not commit. Final report in the AGENTS.md shape.
