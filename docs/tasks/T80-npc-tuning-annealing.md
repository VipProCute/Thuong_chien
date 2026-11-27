# T80 — tune `utility-v1` NPCs offline with simulated annealing, then gate their strength

Starts after T79 is merged. Owner paths:
- `packages/test-harness/src/experiments/npc-strength.ts` (new);
- `packages/test-harness/src/tune-npc.ts` (new) and an npm script `tune-npc` in `packages/test-harness/package.json`;
- `packages/test-harness/test/npc-strength.test.ts` (new);
- the `NPC_PARAMS` table in `packages/sim-core/src/npc/**` (values only);
- `docs/model/npc-utility-v1.md` (results section).

Read first: `AGENTS.md`, `docs/model/npc-utility-v1.md` (targets, θ), `packages/test-harness/src/experiments/g2-balance.ts` (seats, plans, win definition — reuse its helpers).

## Do
1. **`npc-strength` experiment.** 4-company matches, events off, logit-v2, `npc: 'utility-v1'`, all 8 seats, paired seeds. Measure:
   - win rate of the sensible plan (100/14);
   - win rate of the best plan in the G2 grid;
   - each NPC profile's win rate;
   - NPC bankruptcy share (cash < 0 or unpaid payroll);
   - a profile-distinctness diagnostic: median price index and cover per profile.

   `summary` prints PASS/FAIL against the targets in the design note.
2. **`tune-npc` (simulated annealing).**
   - State = θ for the three profiles. Neighbour = one parameter perturbed within bounds. Seeded RNG from `sim-core/rng`.
   - Energy = squared distance of each measured rate to its target band (0 inside the band), plus a penalty when two profiles' median price index and cover are both within 1 point of each other.
   - Geometric cooling. A fixed budget given by `--iterations` (default 200). Evaluation on seeds 1–10; the final check on 1–50.
   - It prints the best θ and its energy. Seeds and the RNG make it deterministic.
3. Freeze the best θ into `NPC_PARAMS`. Record before/after in the design note.
4. `npc-strength.test.ts`: the gate on seeds 1–20 (`it.skip` while it fails) and a fast unit test of the energy function.

## Acceptance
- `npm run tune-npc -w packages/test-harness -- --iterations 200`
- `npm run experiment -w packages/test-harness -- npc-strength` (50 seeds) — all PASS
- `npm run experiment -w packages/test-harness -- g2-balance --seeds 20` with `utility-v1` NPCs: report which G2 checks change. G2.6 is replaced by the strength gate.
- `npm test -w packages/test-harness`, `npm test -w packages/sim-core`

Switching the default to `utility-v1` (server + harness) is a separate coordinator step after this passes. Do not commit. Final report in the AGENTS.md shape.
