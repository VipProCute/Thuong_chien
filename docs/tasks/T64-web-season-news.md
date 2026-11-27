# T64 — web: season strip on SETUP, market news on DMS and the report, tester flags

Owner paths (touch nothing else): `apps/web/src/screens/{setup,dms,report}/**`, `apps/web/src/tester/**`, `apps/web/src/api/**` (types and calls only), `apps/web/test/**`, `packages/ui/src/**` (only for a new icon or a shared badge, if needed).
Do not touch contracts, sim-core, content, server or the test harness. No dependencies.

Read first:
- `AGENTS.md` — **Ponytail level lite**: it must look like part of the product (same tokens, `tc-` classes, `@tc/ui` components, hover/focus, empty/loading/error states, 360–1440 px);
- `docs/design/README.md`; `docs/design/screens/01-setup-map.html`, `02-dms-week.html`, `05-week-report.html`, `06-mobile-dms.html` (house style; there is no mockup for news, so design it in that style, as a sibling of the existing alert list);
- `packages/contracts/src/{report.ts,api.ts,plan.ts}` (0.7.0: `marketNews` items `{ kind: SEASON | EVENT | WARNING, id, name, text, regionIds, categoryIds, weeksLeft }`, `OwnerMatchState.marketNews`, alert kind `MARKET_EVENT`, `PlanRequest.events / startWeekOfYear / forceEventId`; public content `seasons`, `scenarioStarts`; `OwnerMatchState.startWeekOfYear` if present);
- `apps/web/src/screens/{setup,dms,report}/index.tsx`; `apps/web/src/tester/TesterPanel.tsx`.

## Do exactly this
1. **SETUP: season strip.** Under the map card, show a compact strip of the 12 weeks of the match (T1…T12). Each season that overlaps the match is a labelled band over its weeks, named as in `content.seasons`, with a tooltip for its effects in plain Vietnamese ("Nhu cầu nước tăng", "Ngân sách hộ giảm"). Derive the effect text from the effect target and whether bps is above or below 10000; no numbers. Show the strip only when `startWeekOfYear` is known and at least one season overlaps; otherwise render nothing (no empty box).
2. **DMS: "Tin thị trường".** Read `state.marketNews` in PREPARE. Show it as a panel next to or under the alert list, matching its style.
   - Kind badges: **Mùa vụ** (neutral), **Sự kiện** (info), **Cảnh báo** (warning colour, with "Có thể xảy ra tuần tới").
   - Each item shows its name, text, region and category names (from public content) and "còn N tuần" when `weeksLeft > 0`.
   - With no items, the panel is hidden. Phone layout follows `06-mobile-dms.html`.
3. **Alerts.** `MARKET_EVENT` renders in the existing alert list with its own icon and label "Sự kiện thị trường". Clicking it scrolls to and highlights the news panel.
4. **Report: "Tin thị trường tuần tới".** A section in the week report listing `report.marketNews` in the same item style. Hidden when empty.
5. **Tester panel.**
   - "Sự kiện" is an on/off toggle, default off.
   - "Tuần bắt đầu" is a 1–52 number input or a select of `content.scenarioStarts`.
   - "Ép sự kiện" is a free-text event id, shown only when events are on (events are hidden content, so there is no list).
   - Send them in `PlanRequest`. Show the server's error text when the id is unknown.
6. Pure helpers with tests:
   - season bands for a start week (including a season that wraps over the new year);
   - effect → Vietnamese phrase;
   - news sort order: WARNING first, then EVENT, then SEASON.

## Tests and acceptance (run these, paste the summary lines)
- `npx vitest run apps/web/test`
- `npm run typecheck -w apps/web`
- `npm run build -w apps/web`

The server may not send `marketNews` yet (T63 adds it). Build against the contract types and test with fixture data, and keep every new block hidden when the data is missing. The coordinator checks the look in the browser after T63. Do not commit. Final report in the AGENTS.md shape.
