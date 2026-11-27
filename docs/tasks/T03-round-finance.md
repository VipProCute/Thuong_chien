# T03 — round runner, finance, supply, workforce, validator (owner: `packages/sim-core/src/**` except `src/market/**`; tests in `packages/sim-core/test/**` except `test/market/**`)

Read `AGENTS.md`, `docs/PLAN-M1.md`, `docs/contracts.md`, `packages/contracts/src/*.ts`, and `packages/sim-core/src/market/types.ts` (the market seam: another agent implements `sellOutDay`/`outletReorderDay` in `src/market/` right now; code against the types, import from `./market/index.ts`; until it exists, tests may use a stub you write in your test file). Ponytail level **full**.

GDD sections (use offsets): §2 phases (90–127), §3.4 permissions (171–179), §4.3 weekly order of processing (219–229), §4.4 finance and ownership (230–238), §4.13 (415–432), §10.2–10.4 (820–918), §11.1 invariants (926–934), §11.2 test matrix (935–986, E/V/M families relevant to M1), §12.3 (1111–1119).

## Implement
1. `src/rng/` — `seedFor(matchSeed, stream, week)` and `createRng(seed): Rng` (small deterministic PRNG, e.g. xorshift32/mulberry32 with a string hash). Unit test the sequence is stable (golden values).
2. `src/ledger/` — post balanced `LedgerEntry`s; `applyEntries(balances, entries)`; reject any unbalanced entry (throw).
3. `src/inventory/` — lots: receive, FEFO pick (earliest expiry, then oldest receipt, then lot id), move warehouse → shelf keeping `supplierCompanyId`, expire lots, cost remainder kept exact.
4. `src/validate.ts` → `validateCommands: ValidateCommands` (phase PREPARE only, ownership, known ids, region/category of the company, cash incl. reservation of PO spend so the draft cannot spend twice, workforce limits, MOQ). Rejections carry a short Vietnamese reason.
5. `src/round.ts` → `resolveWeek: ResolveWeek`. Apply accepted commands at day 1 in a fixed order, then 7 day substeps: receive POs due → deliver pending GT orders (limited by `SET_GT_DELIVERY_LIMIT`, warehouse stock, sales/warehouse daily capacity) creating invoice + receivable (sell-in at wholesale) → `sellOutDay` on shelves (consumer purchases move outlet-owned lots; market share numerator uses shelf value) → `outletReorderDay` creates `GtOrder`s → collect receivables / pay payables due. End of week: wages, replenishment rules → POs, `WeeklyReport` (max 3 alerts ranked), `publicSignals`, `stateHash` (stable JSON + simple hash), `version + 1`, phase REPORT (or FINISHED after week 12).
6. `src/index.ts` exports `resolveWeek`, `validateCommands`, `createRng`, `seedFor`, `createInitialState(config, content, players)` (SETUP → one company per seat; region/category chosen later), `startMatch(state, picks)` (SETUP → PREPARE round 1), and re-exports `./market/index.ts`.

## Tests (must pass)
- GDD §12.3 inventory case via `fixtureInventoryCase`: warehouse 40, shelf 20, revenue on 60 at wholesale, share numerator 40 at shelf price, whole invoice in receivables.
- Every ledger entry balanced; cash never negative without a recorded reason; Σ inventory conserved (in = out + stock + expired).
- Same state + commands + seed ⇒ identical `stateHash` (run twice).
- Validator: double-spend draft rejected; wrong phase rejected; foreign company id rejected.
- Two different delivery limits from the same start state ⇒ deliveries differ exactly by the valid amount (GDD §12.3 step 4).
Run only your tests: `npx vitest run packages/sim-core/test --exclude "**/market/**"` and `npm run typecheck -w packages/sim-core`. The purity test in `test/purity.test.ts` must stay green.
