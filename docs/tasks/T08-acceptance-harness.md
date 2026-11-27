# T08 — headless acceptance harness and 12-week CLI (owner: `packages/test-harness/**`)

Read `AGENTS.md` (Ponytail **full**), `docs/PLAN-M1.md`, `docs/contracts.md`, `packages/sim-core/src/index.ts` (public API), `packages/content/src/index.ts`. GDD §11.1 invariants (926–934), §12.3 (1111–1119), §12.4 D1 gate line 1128 (`sim --seed 1 --weeks 1`).
Use only the public exports of `@tc/sim-core`, `@tc/content`, `@tc/contracts` — never import their internal files.

## Do exactly this
1. `src/match.ts`: `runMatch({ seed, weeks, content }) → { reports, states, ledger }` — create state with 1 player + 3 NPC (one per profile), NPC setup via `pickNpcSetup`, player picks industrial + noodles (GDD §12.3 step 1), each week: NPC `decideNpcCommands` + a simple scripted player policy (keep defaults, place a PO when warehouse cover < 7 days) → `validateCommands` → `resolveWeek`.
2. `src/invariants.ts`: `checkInvariants(result) → string[]` (empty = ok): every ledger entry balanced; cash never negative; inventory conserved per company/SKU (start + received = sold + expired + on hand anywhere); market-share bps sum ≤ 10000 per category; replay with the same seed gives identical `stateHash` per week.
3. `src/cli.ts`: `node packages/test-harness/src/cli.ts --seed 1 --weeks 12` prints one line per week (`W03 cash=… profit=… share=…bps alerts=…`) and `OK` or the invariant errors. Add script `"sim": "node src/cli.ts"` to the package.json.
4. Tests `packages/test-harness/test/`:
   - `acceptance.test.ts` — GDD §12.3 steps 1–4 on the An Phú content: an NPC shares industrial + noodles with the player; two runs from the same start with different delivery limits differ only by the valid amount; resolving the same week twice gives the same report.
   - `invariants.test.ts` — 12 weeks × 1.000 seeds with zero violations (if it exceeds ~60 s locally, run 200 seeds in the test and leave the 1.000-seed run to the CLI with `--seeds 1000`; say which in your report).

Run `npm test -w packages/test-harness`, `npm run typecheck -w packages/test-harness`, and `node packages/test-harness/src/cli.ts --seed 1 --weeks 12`. If an invariant fails because of an engine bug, do NOT fix sim-core: report the failing seed/week and the smallest reproduction under Requests.
