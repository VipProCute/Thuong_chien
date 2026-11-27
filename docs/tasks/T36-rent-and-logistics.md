# T36 — post rent and logistics costs (owner: `packages/sim-core/src/{round,ledger/index}.ts`, `packages/sim-core/test/{round,ledger}.test.ts`, `packages/content/src/an-phu-m1.ts` only if a logistics rate must be added + `docs/seed-rationale.md`)

Read `AGENTS.md` (Ponytail **full**), `docs/reviews/economy-m1.md` fix #5, GDD §2.2 (125: transport cost per delivery), §4.4 (230–238), and the content schema for `weeklyRentVnd` and any delivery/transport cost field.

Today `rent` and `logistics` are always 0: the region's `weeklyRentVnd` (industrial 4,2 tr) is never posted, and deliveries cost nothing.

## Do exactly this
1. Ledger helpers `payRent(company, amount)` and `payLogistics(company, amount)` (expense / cash, unpaid part → payable like wages in T44 — reuse that path, do not write a second one).
2. `round.ts`: post the company's region `weeklyRentVnd` once per week (end of week, with wages); post logistics per delivery day = packs delivered × a per-pack rate. If the content has no rate, add one field to the content in the smallest way the schema allows (or, if a schema change would be needed, use a named const in `round.ts` with `// shortcut: logistics rate not in content yet, move to content at S3` and the GDD source) — say which you did.
3. Report: `profitLastWeek` includes rent and logistics; the existing alert/receivable logic unchanged.
4. Tests: rent posted once per week and balanced; logistics proportional to delivered packs; profit = revenue − COGS − wages − rent − logistics for a small fixture week; determinism.
5. Measure: `node packages/test-harness/src/experiments/economy.ts` — paste the three 50-seed median lines. If the best policy's weeks 6–12 median turns clearly negative, say so (balance follow-up), do not tune content beyond step 2.

Run `npx vitest run packages/sim-core`, `npm test -w packages/test-harness`, `npm test -w server`, `npm test -w packages/content`, `npm run typecheck`. Do not commit.
