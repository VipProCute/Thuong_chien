# T58 — contracts 0.7.0: seasons, random demand events, market news

Owner paths (touch nothing else): `packages/contracts/src/**`, `packages/contracts/test/**`, `packages/contracts/package.json` (version), `docs/contracts.md`, `packages/content/src/public.ts` and `apps/web/src/screens/types.ts` (only if the public-content shape needs the new public fields), `packages/contracts/src/fixtures.ts` (fixtures for the new shapes).
Do not touch sim-core, content data (`an-phu-m1.ts`), server or web screens. Another worker is changing `packages/content/src/an-phu-m1.ts` and `packages/test-harness`: do not touch them. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**);
- `docs/PLAN-MARKET.md` §2 (gate G3), §3.2, §3.3 and the T58 row in §4 — **the spec**;
- `packages/contracts/src/{state.ts,content.ts,report.ts,plan.ts,api.ts}`;
- `docs/contracts.md` (the changes list; 0.5.0 and 0.6.0 are already taken).

## Decisions (coordinator; follow them)
All new fields are **optional or default-empty**, so 0.6 saves and content parse and replay unchanged.

1. **MatchConfig**
   - `startWeekOfYear: int 1–52` (optional).
   - `events: z.enum(['off', 'on'])` (optional; missing = `off`).
   - When both are missing, the engine applies no season and no event, so the result stays identical to today.
2. **Content**
   - `scenarioStarts: int[1–52]`, unique, default `[]`. The seed picks one when a match is created.
   - `modifierClampBps: { min, max }`, default `{ min: 5000, max: 20000 }`, with `min ≤ 10000 ≤ max`.
   - **Effect** `{ target, bps }`.
     - `target ∈ demand | budget | sensitivity | supplierCost | leadTime | deliveryCapacity | logistics`.
     - `bps` is an int 1–100 000 (10 000 = no change), used as a multiplier.
   - **Scope** `{ regionIds?: RegionId[], categoryIds?: CategoryId[] }`; missing = all.
   - **`seasons`** (default `[]`)
     - Fields: `id`, `name` (≤ 120), `fromWeek`, `toWeek` (1–52; `fromWeek > toWeek` wraps over the new year), `scope`, `effects` (1–8).
     - Seasons are **public** content.
   - **`events`** (default `[]`)
     - Fields: `id`, `name`, `newsText` (≤ 240, Vietnamese, shown to players), `scope` (exactly one region is picked at schedule time from `regionIds`), `weight` (int ≥ 1, relative draw).
     - `phases`: 1–3 entries of `{ weeks: 1–3, effects }`, played in order. A "surge then dip" stockpile shape is two phases.
     - Events are **hidden** content: drop them from `PublicContentSchema`, like `cohorts` and `market`.
   - **`eventRules`** (optional; missing = no events even when config says `on`)
     - `firstWeek: int ≥ 1`, default 4.
     - `gapWeeks: { min, max }`, default 3–5.
     - `warningAccuracyBps`, default 7000.
3. **Report.** `WeeklyReport.marketNews` defaults to `[]`; each item is `{ kind: 'SEASON' | 'EVENT' | 'WARNING', id, name, text, regionIds, categoryIds, weeksLeft }`. The same item schema is used for the PREPARE projection (`OwnerMatchState.marketNews`, optional, max 8). `AlertKindSchema` gains `MARKET_EVENT`.
4. **PlanRequest.**
   - `events: 'off' | 'on'`, default `'off'`.
   - `startWeekOfYear` (optional).
   - `forceEventId` (optional, dev/tester only). It must name an event when given; validate against content where the plan is run, not in the schema.
5. Validate in `ContentSchema.superRefine`: unique ids; known region and category ids in scopes; `scenarioStarts` unique; effect targets valid. Write the error messages like the existing ones.
6. Bump the version to **0.7.0**. Add one changes line in `docs/contracts.md`, plus a short "Seasons and events" section with the field table.

## Tests (contracts)
- Every new field parses, and old content, state and reports (without the fields) still parse.
- Bounds are checked: bps 0 and 100 001 are rejected; `fromWeek` 53 is rejected; an unknown region in a scope is rejected; a duplicate event id is rejected; an empty `phases` array is rejected.
- `PublicContentSchema` has no `events` key, and a public parse of full content strips them.
- `marketNews` parses on the report and on `OwnerMatchState`.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/contracts`
- `npm run typecheck -w packages/contracts`
- `npm test -w packages/sim-core` and `npm test -w server` must stay green: they parse existing content and state.

Do not commit. Final report in the AGENTS.md shape.
