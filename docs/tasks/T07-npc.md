# T07 — NPC policies (owner: `packages/sim-core/src/npc/**`, `packages/sim-core/test/npc/**`)

Read `AGENTS.md`, `docs/PLAN-M1.md`, `docs/contracts.md`, `packages/contracts/src/state.ts`, `commands.ts`, `report.ts`. Ponytail level **full**.
GDD sections (use offsets): §1.2 fairness pillar (69–77), §4.1 (182–202), §4.5 NPC and competitive signals (239–250), §12.5 B-1 (1146).

Other agents are writing the rest of sim-core right now. You only read contracts types.

## Implement
`src/npc/index.ts` → `decideNpcCommands(state: MatchState, companyId: string, content: Content, rng: Rng): Command[]` and `pickNpcSetup(state, companyId, content, rng): { regionId, categoryId }`.
- Three profiles from `Company.profile`: `COST_LEADER` (low price, big lots), `COVERAGE_BUILDER` (more outlets/sales staff), `DIGITAL_OPTIMIZER` (tight stock cover, balanced price). Each is a short rule table reading only its own company and `state.publicSignals` (never other companies' drafts, never hidden demand) — GDD fairness.
- Output only commands that pass the contract `CommandSchema`; stay within own cash (reserve PO spend), at most 6 commands per week, deterministic given `rng`.
- `pickNpcSetup` chooses among open regions/categories; at least one profile prefers the industrial region + noodles so the §12.3 "NPC picks the same" case happens with the default seed.

## Tests `packages/sim-core/test/npc/*.test.ts` (use `fixtureContentMini` and a hand-built state)
- every returned command parses with `CommandSchema`; total PO spend ≤ cash; ≤ 6 commands.
- determinism for the same rng seed; the three profiles produce different price levels.
- never reads another company's policies (build a state where a competitor's private prices are absurd and assert NPC output does not change).
Run only `npx vitest run packages/sim-core/test/npc` and `npm run typecheck -w packages/sim-core`.
