# T59 — sim-core events module: seeded schedule, daily modifiers, news

Owner paths (touch nothing else): `packages/sim-core/src/events/**` (new), `packages/sim-core/src/index.ts` (exports only), `packages/sim-core/test/events/**` (new).
Do not touch `round.ts`, `market/**`, `npc/**`, contracts, content, server or web. Other workers are editing `sim-core/src/npc/**`, `packages/content` and `packages/test-harness` at the same time. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**; purity: RNG only from `sim-core/rng` via `seedFor`);
- `docs/PLAN-MARKET.md` §2 (G3), §3.2 — **the spec**;
- `packages/contracts/src/content.ts` (0.7.0: `seasons`, `events`, `eventRules`, `modifierClampBps`, effect targets) and `state.ts` (`MatchConfig.startWeekOfYear`, `events`), `report.ts` (`marketNews` item);
- `packages/sim-core/src/rng/index.ts`.

## Do exactly this (pure functions, no state stored)
1. `eventSchedule(config, content)` returns `ScheduledEvent[]`, each `{ eventId, regionId, categoryIds, startRound, phases: { fromRound, toRound, effects }[], warned: boolean }`.
   - Rounds are 1–12. Use only `createRng(seedFor(config.seed, 'events', 0))`.
   - If `config.events !== 'on'` or `content.eventRules` is missing, return `[]`.
   - Rules:
     - the first start is ≥ `firstWeek`, and each gap between starts is drawn from `gapWeeks`;
     - pick the event by `weight`; pick the region uniformly from the event's `scope.regionIds` (or from all open regions when the scope has none);
     - no two events overlap in the same region × category;
     - `warned` is true with probability `warningAccuracyBps`;
     - also schedule **false warnings**: one per (1 − accuracy) share of events, a warning in the round before a non-event. Return them as `{ falseWarning: true }` entries with no phases.
2. `seasonOf(config, content, round)` returns the active seasons. The week of year is `((startWeekOfYear − 1 + round − 1) mod 52) + 1`, and wrapping windows count. With `startWeekOfYear` missing, return `[]`.
3. `modifiersFor(config, content, schedule, round)` returns `{ cohort: Map<'cohortId:categoryId', { demandBps, budgetBps, sensitivityBps }>, supply: Map<'regionId:categoryId', { supplierCostBps, leadTimeBps, deliveryCapacityBps, logisticsBps }> }`.
   - Multiply every active season and event-phase effect whose scope matches the cohort's region and the category. Use bigint, round half up.
   - Then clamp each metric to `modifierClampBps`.
   - Omit entries that are all 10000, so that "no modifiers" is an empty map.
4. `newsFor(config, content, schedule, round)` returns `MarketNews[]`, visible at the start of `round`:
   - `SEASON` for every active season;
   - `EVENT` for every event active in `round`, with `weeksLeft`;
   - `WARNING` for every event (or false warning) whose `startRound === round + 1` and `warned`.

   **Never** include anything that starts later than `round + 1`, and never an unwarned event before it starts. Text comes from `newsText` and season `name`.
5. `schedule` is pure: the same config and content always give the same output. Nothing new is written to `MatchState`, because the runner (T60) calls these functions each round.

## Tests (fixture content built in the test file; do not touch an-phu)
- Determinism: same config, same schedule, and the result is JSON-identical.
- Off: `events` missing or `'off'` gives `[]`, and empty modifier maps.
- Frequency over 1,000 seeds: no start before `firstWeek`; the gaps stay within the rules; the median number of events per 12-week match is 2–3 for `gapWeeks` 3–5.
- Warning accuracy: the share of real events that are warned is within ±5 percentage points of `warningAccuracyBps` over 1,000 seeds.
- Clamp: an effect of 50 000 bps clamps to 20 000.
- Season wrap: `fromWeek` 50, `toWeek` 3 is active in weeks 51 and 2.
- No leak: for every round, every item from `newsFor` is about rounds ≤ `round + 1`.
- Overlap: same region × category never overlaps.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/sim-core`
- `npm run typecheck -w packages/sim-core`

Do not commit. Final report in the AGENTS.md shape.

## Resume note (coordinator)
A previous run of this task stopped on a GPT usage limit (429). Its partial edits are still in the working tree: read `git status` and `git diff` of your owner paths first, then continue from there, without starting over or reverting unless the partial work is wrong.
