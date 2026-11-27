# T47 — NPCs buy like real competitors (owner: `packages/sim-core/src/npc/index.ts`, `packages/sim-core/test/npc/npc.test.ts`)

Read `AGENTS.md` (Ponytail **full**), GDD §1.2 fairness (69–77), §4.5 NPC and competitive signals (239–250), §12.5 B-1 (1146: no profile should win more than 40% of 4-seat matches), and `docs/reviews/economy-m1.md`.

Measured (T44): NPCs only place a PO when stock + open POs < 100 / 50 / 25 packs and order 60–150 packs, while weekly demand is in the tens of thousands of packs. After 4 weeks: player 9568 bps share, cost leader 336, coverage builder 0, digital optimizer 94. NPC cash (~420M) is never the constraint.

## Do exactly this
- Size each NPC PO from **days of cover** of its own last-week deliveries (week 1: its opening stock and the region's public outlet count), the way the harness player does: cost leader 12–14 days, coverage builder 10 days, digital optimizer 6–8 days. Use every SKU of its category, round to MOQ, cap by `availableCash` (already exported from `validate.ts`) and warehouse space. Keep the existing profile differences in price index and hiring.
- No reading of other companies' private data (keep the existing fairness test).
- Tests: all NPC commands still pass `validateCommands` (existing 50-seed test); each profile orders in week 1; the three profiles have different cover targets.
- Measure with `node packages/test-harness/src/experiments/economy.ts` before/after: the player's median share must drop well below 9600 bps; report each profile's share after 12 weeks for seed 1 (write a 10-line throwaway probe and delete it afterwards, or extend the experiment script's output if it already prints per-company share — it is in `packages/test-harness/src/experiments/`, which you may edit for this print only).

Run `npx vitest run packages/sim-core`, `npm test -w packages/test-harness`, `npm run typecheck`. Another agent edits `packages/sim-core/src/round.ts` (market share per category) right now — do not touch it. Do not commit.
