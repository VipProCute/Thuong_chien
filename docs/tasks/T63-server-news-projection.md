# T63 — server: start week, events switch, market news in the owner projection

Owner paths (touch nothing else): `server/src/**`, `server/test/**`.
Do not touch contracts, sim-core, content, harness or web. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**; security: no oracle, nothing hidden reaches a client);
- `docs/PLAN-MARKET.md` §2 G3 ("client state never contains a future event") and §3.2;
- `server/src/app.ts` (match creation `DEFAULT_MARKET_MODEL`, `ownerState`/projection, `finish()`, the plan route);
- `packages/sim-core/src/events/**` (`eventSchedule`, `newsFor`);
- `packages/contracts/src/{state,api,report,plan}.ts` (0.7.0).

## Do exactly this
1. **Match creation.**
   - Write `startWeekOfYear` into the config, picked by `createRng(seedFor(seed, 'start-week', 0))` from `content.scenarioStarts`. When that list is empty, omit it.
   - Write `events: DEFAULT_EVENTS`, a new constant set to `'off'`. The coordinator flips it to `'on'` after gate G3, the same way the market model was switched.
   - Old saves keep whatever their config has.
2. **PREPARE projection.**
   - `OwnerMatchState.marketNews = newsFor(cfg, content, eventSchedule(cfg, content), state.round)`, at most 8 items.
   - Add `startWeekOfYear` when the contract has it.
   - The schedule is recomputed from config and content, never stored, and never sent.
   - The report path already carries `report.marketNews` from the engine. Pass it through unchanged.
3. **Plan route.** Forward `events`, `startWeekOfYear` and `forceEventId` to `runPlan`. An unknown `forceEventId` returns 400 `UNKNOWN_EVENT` with the fixed-message style of T68. The route stays dev-only, as today.
4. The server needs nothing else from sim-core. If `newsFor` or `eventSchedule` is not exported from `@tc/sim-core`, list it under Requests instead of reaching into its files.

## Tests (`server/test`, real engine + an-phu content patched in the test with one season and one event, events on)
- **No leak.** For every round of a 12-week match:
  - every `marketNews` item in the Ready, state and report bodies has `kind`, `id`, `name`, `text`, `regionIds`, `categoryIds`, `weeksLeft` only;
  - no item is about an event whose start round is after `round + 1`;
  - no body contains the event's `phases`, `effects`, `weight` or the strings `eventSchedule` and `eventRules`.
- **Defaults.** A new match's stored config has `events: 'off'` and `startWeekOfYear` (or none when `scenarioStarts` is empty). An old config without them still plays.
- **Plan route.** `forceEventId` with a known id returns 200; with an unknown id it returns 400 `UNKNOWN_EVENT`.

## Acceptance (run these, paste the summary lines)
- `npm test -w server`
- `npm run typecheck -w server`

Do not commit. Final report in the AGENTS.md shape.
