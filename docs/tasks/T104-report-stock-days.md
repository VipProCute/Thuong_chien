# T104 — weekly report carries stock days; HUD shows it

Owner paths (touch nothing else): `packages/contracts/src/report.ts` (KPI schema only), `packages/contracts/package.json` (0.9.1 → 0.9.2), `docs/contracts.md` (one Changes line), `packages/sim-core/src/round.ts` (inside `buildReport` only), `apps/web/src/App.tsx` (the `stockDays={0}` prop only), tests in `packages/contracts/test/**`, new `packages/sim-core/test/report-stock-days.test.ts`, `apps/web` tests if one asserts the HUD.
Do NOT touch setup/content/server/other sim-core files (another worker edits `setup.ts`, `reorder.ts`, content). No dependencies. Ponytail **full**.

## Why
PROGRESS "Known limits": the HUD stock-days KPI shows 0 until the report carries it. GDD §2.1/§4.9 HUD KPI "stock".

## Do exactly this
1. `WeeklyReportSchema.kpi` gains optional `stockDays: z.number().int().min(0).max(999).nullable().optional()` (old reports stay valid). Bump contracts to 0.9.2 with one Changes line.
2. In `round.ts` `buildReport`: `stockDays` = floor(company's warehouse + its shelf packs at week end ÷ (its shelf packs sold this week ÷ 7)), capped at 999; `null` when nothing sold this week. Integer math only (`mulDivFloor` from contracts, as round.ts already uses). State, ledger and hash must not change (it is report-only).
3. `App.tsx`: `stockDays={report?.kpi.stockDays ?? 0}`.

## Tests
- sim-core: a resolved An Phú week gives `stockDays` equal to the formula computed from that report's own `clusterSku` rows (warehouse stock counted once, not per cluster — read the contracts.md note) and `null` when sales are 0; a two-player resolve gives each report its own value.
- contracts: old KPI without `stockDays` parses; 1000 and −1 rejected; null accepted.
- web: if an existing App/HUD test renders the HUD, assert it shows the value; otherwise no web test needed.

## Acceptance (run, paste summary lines)
- `npm test -w packages/contracts`, `npx vitest run test/report-stock-days.test.ts test/per-company-reports.test.ts` inside `packages/sim-core`, `npm test -w apps/web`, `npm run typecheck -w apps/web`, `npm run typecheck -w packages/sim-core`
Do not commit. Final report in the AGENTS.md shape.
