# T102 — re-measure NPC strength after seat spreading (data only)

Owner paths (touch nothing else): `docs/model/npc-utility-v1.md` (add a dated "2026-11-30 after T87" results section), results land in `packages/test-harness/results/npc-strength/` via the runner (git-ignored).
Do NOT change any code. No dependencies.

## Do exactly this
1. Read `docs/model/npc-utility-v1.md` (targets: sensible player wins 20–40 %, best plan ≤ 60 %, each NPC profile 15–40 %, NPC bankruptcy ≤ 2 %) and `packages/test-harness/src/experiments/npc-strength.ts`.
2. Run `npm run experiment -w packages/test-harness -- npc-strength --seeds 30`.
3. Write the summary numbers into the new section, next to the previous numbers (72 % / 77 % / 10-4-13 %), and one paragraph on what changed: since T87 the utility-v1 NPCs first join a company that is alone in its seat and never put 3 companies in one seat while a seat below 2 is open. Also count, from the result rows if available, how often the player's seat has a rival.
4. If the experiment output lacks a number the doc needs, say so; do not change the experiment.

Final report in the AGENTS.md shape; paste the summary lines.
