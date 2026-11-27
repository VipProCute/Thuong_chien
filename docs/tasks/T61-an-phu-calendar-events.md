# T61 — An Phú season calendar and first event set; gate G3

Owner paths (touch nothing else):
- `packages/content/src/an-phu-m1.ts` (new fields only: `scenarioStarts`, `seasons`, `events`, `eventRules`, `modifierClampBps`; do not change existing numbers);
- `docs/seed-rationale.md` (a "T61 seasons and events" section);
- `packages/test-harness/src/experiments/g3-events.ts` (new);
- `packages/test-harness/test/g3-events.test.ts` (new).

Do not touch sim-core, contracts, server or web. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**);
- `docs/PLAN-MARKET.md` §2 G3, §3.2, §3.3 (first content set) and §5;
- `packages/contracts/src/content.ts` (0.7.0 season/event schema);
- `packages/sim-core/src/events/**`;
- `packages/test-harness/src/experiments/g2-balance.ts` (seats, how to write an experiment and its `summary`).

## Do
1. **Calendar** (public, `seasons`). Weeks of the year. Every number is an assumption, documented with old → new and why.
   - Year-end bonus + Tết run-up (≈ weeks 47–3): budget up, and C01/C07/C16 demand up.
   - Post-Tết dip (≈ weeks 4–6): all categories down.
   - Hot season (≈ weeks 14–30): C01 and C06 up.
   - Industrial pay week: one week in four, budget up. Express it as repeated short windows.
2. `scenarioStarts`: 3–4 starts that make different 12-week stories (e.g. week 44 "before Tết", week 14 "hot season", week 30 "rainy season").
3. **Events** (hidden; Vietnamese `newsText`): heat wave, cold rainy spell, epidemic wave, factory cuts orders, factory overtime, food-safety scare, storm warning → storm (two phases: stockpile surge, then delivery capacity down and budget dip), supplier price rise. Use scopes by region and category as in PLAN-MARKET §3.3.
4. `eventRules`: `firstWeek` 4, gap 3–5, warning accuracy 7000. Clamp 5000–20000.
5. **`g3-events` experiment.** Paired seeds, logit-v2, default plan, `events: 'on'`. Measure:
   - (a) same seed gives the same schedule and news (determinism);
   - (b) `events: 'off'` gives state hashes identical to the G2 run on the same seeds;
   - (c) per event: on ≥ 90 % of the seeds where it fires, sell-out of its target category in its region moves in the stated direction against the same seed with that event removed (a forced-off variant: content with that event's effects set to 10000);
   - (d) the combined modifier stays inside the clamp (assert in the summary);
   - (e) no event starts in weeks 1–3;
   - (f) no report's `marketNews` is about an event starting after round + 1.

   `summary` prints PASS/FAIL for each.
6. **Balance check with events on.** The default plan (100/14) should still have positive median profit in weeks 6–12 in at least 6 of 8 seats. Report it, do not assert. Events must add variance, not ruin G2.

## Acceptance (run these, paste the summary lines)
- `npm run experiment -w packages/test-harness -- g3-events` (50 seeds) — all PASS
- `npm run experiment -w packages/test-harness -- g2-balance --seeds 20` — unchanged from before your change (events off)
- `npm test -w packages/content`, `npm test -w packages/test-harness`, `npm test -w packages/sim-core`

Content-dependent golden hashes do not change (new fields with events off must not change results). If a hash test fails, that is a bug: report it. Do not commit. Final report in the AGENTS.md shape.
