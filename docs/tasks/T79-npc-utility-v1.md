# T79 — NPC model `utility-v1`: utility AI with an own-demand estimate (contracts 0.6.0)

Owner paths (touch nothing else):
- `packages/sim-core/src/npc/**` and `packages/sim-core/src/round.ts` (company history only);
- `packages/sim-core/src/index.ts` (exports), `packages/sim-core/test/**`;
- `packages/contracts/src/state.ts`, `packages/contracts/package.json` (version), `packages/contracts/test/**`, `docs/contracts.md`;
- `server/src/app.ts`: only the `decideNpcCommands` call passes `cfg.npcModel`, plus the same for `pickNpcSetup` if the server calls it;
- `packages/test-harness/src/match.ts`: a `npc?: string` option on `runMatch` and `matchConfig`, passed through; `packages/test-harness/test/**` for new tests;
- `docs/model/npc-utility-v1.md` (fill in the parameter table at the end).

Do not touch `packages/content`, `docs/seed-rationale.md`, g2-balance files or web. **Another worker (T78) is changing content at the same time.** The content-dependent golden-hash tests (harness `conformance.test.ts` golden-*/injected-default, sim-core `perf.test.ts`) may fail for that reason alone. Say so in the report; do not edit them. No dependencies.

Read first:
- `AGENTS.md` (Ponytail **full**; sim-core purity rules);
- `docs/model/npc-utility-v1.md` — **the spec**: design, fairness rules, targets;
- `packages/sim-core/src/npc/index.ts` (current `rules-v1`);
- `packages/sim-core/src/market/models/index.ts` (registry pattern to copy);
- `packages/contracts/src/{state.ts,api.ts}` (`MatchConfigSchema`, `OwnerMatchStateSchema` is a whitelist);
- `packages/sim-core/src/round.ts`;
- `packages/test-harness/src/match.ts`.

## Do exactly this
1. **Contracts 0.6.0.** Add:
   - `MatchConfig.npcModel: IdSchema.optional()` — missing = `rules-v1` forever;
   - `MatchState.companyHistory: z.record(CompanyIdSchema, z.array(row).max(12)).optional()` — engine-only, never in the owner response, row = `{ round, priceIndexBps, packsSold, revenueVnd, stockoutDays }` (integers, refine as usual).

   Add one changes line to `docs/contracts.md`.
2. **History.** `resolveWeek` appends one row per company per week **only when `config.npcModel` is set**, so matches without it keep bit-identical state hashes. A test proves that hashes are unchanged for config without `npcModel`.
3. **Registry.**
   - `npcModels = { 'rules-v1': …, 'utility-v1': … }`, each `{ id, pickSetup, decide }`;
   - `decideNpcCommands(state, companyId, content, rng, model?)` and `pickNpcSetup(…, model?)` look up the model; missing = `rules-v1`, unknown = throw;
   - `rules-v1` stays byte-for-byte the current behaviour.
4. **`utility-v1`**, per the spec:
   - **Belief.** Log-linear fit of own packs sold against own price index over own history rows. Rows with `stockoutDays ≥ 3` are excluded. With fewer than 3 distinct prices, use the profile prior ε.
   - **Candidates.** 28 candidates: price index × cover days.
   - **Utility.** Expected contribution − cash-safety penalty, plus a profile term. Softmax at temperature τ, drawn with the given `rng`.
   - **Operations.** Deliveries to every partnered cluster, sized to open orders and warehouse capacity. Hire only when the payback rule holds. Setup scores region × category from public content only, with no region or category names in code.
   - **Parameters.** One `NPC_PARAMS` table per profile (priors, weights, τ, `safetyWeeks`, `paybackWeeks`) with sensible first values. T80 tunes them. Fill the table in the design note.
   - **Fairness.** Read only own company/lots/POs/GT orders/recent sales/history, `publicSignals` and public content fields (never `content.cohorts`, `content.market` or another company's rows). Enforce with a test: pass a content whose `cohorts` and `market` are replaced by different values and get the same commands.
5. Wire `cfg.npcModel` / `config.npcModel` through the server and harness call sites. Defaults stay `rules-v1` (no default switch in this task).

## Tests
- Contracts: the new fields parse and bounds hold. The owner projection never contains `companyHistory` (server test on the Ready body).
- sim-core:
  - `rules-v1` is unchanged (same commands as before on a fixed state);
  - `utility-v1` is deterministic for the same rng seed;
  - the fairness test (above);
  - the ε fit recovers a known elasticity from synthetic history (±0.3);
  - it never places a PO that cash or the warehouse cannot hold;
  - it is cheap: under 5 ms per call, as a median over 100 calls;
  - full matches with `utility-v1` pass the invariant checker on 20 seeds.
- Harness: `runMatch({ npc: 'utility-v1' })` runs 12 weeks. Report, on 20 seeds of industrial C07 (player default plan 100/14), the player's win rate and each profile's win rate with `rules-v1` vs `utility-v1`. These are numbers in the report, not assertions.

## Acceptance (run these, paste the summary lines)
- `npm test -w packages/contracts`
- `npm test -w packages/sim-core`
- `npm test -w packages/test-harness`
- `npm test -w server`
- `npm run typecheck -w packages/sim-core`

Do not commit. Final report in the AGENTS.md shape.
