# T80 — tune `utility-v1` NPCs offline with simulated annealing, then gate their strength

Starts after T79 is merged. Owner paths:
- `packages/test-harness/src/experiments/npc-strength.ts` (new);
- `packages/test-harness/src/tune-npc.ts` (new) and an npm script `tune-npc` in `packages/test-harness/package.json`;
- `packages/test-harness/test/npc-strength.test.ts` (new);
- the `NPC_PARAMS` table in `packages/sim-core/src/npc/**` (values only);
- `docs/model/npc-utility-v1.md` (results section). Do not touch content, contracts, server, web, `round.ts`, `market/**` or the g2-balance files.

Read first: `AGENTS.md`, `docs/model/npc-utility-v1.md` (targets, θ), `packages/test-harness/src/experiments/g2-balance.ts` (seats, plans, win definition — reuse its helpers).

## Scope approved by the coordinator (answer to the first run's questions)
- `packages/sim-core/src/npc/utility-v1.ts`: you may **add** setup-score parameters to `NPC_PARAMS` (credit, rent, margin, outlet weights, noise) and use them in `pickSetup`. Public content only; `rules-v1.ts` stays untouched; the T79 fairness test must still pass.
- `packages/test-harness/src/experiment.ts` and `experiment-cli.ts`: add an optional `npc` to `Arm` and forward it to `runMatch`. Missing = today's behaviour, so the existing experiments and manifests stay unchanged; update `test/experiment.test.ts` only if the manifest gains a field.
- **Do not edit `g2-balance.ts`**: T78 is running it. Drop the acceptance line "g2-balance --seeds 20 with utility-v1". Instead, `npc-strength` also prints, per seat, the player's median 12-week profit, so the change is visible.

## Baseline and the main lever (coordinator, after T79)
On 20 seeds (industrial C07, player 100/14) the player wins 20/20 against both rules-v1 and utility-v1. The win compares 12-week profit **across seats**, and seats differ a lot: on T57 content, the median 12-week profit of the default plan is about 185M for industrial C07, 170M for residential C07, 100M for residential C06/C16, and 40–75M for the rest. An NPC that sits in a weak seat cannot win, however well it plays. So:
- θ must include the **setup score weights** over public content only: SKU wholesale margin (wholesale vs supplier unit cost), outlet count, credit limits, rent, plus seeded noise. Never cohorts or `market`, and never a hard-coded region or category id. Several companies may pick the same seat (GDD §4.5).
- Report win rates per player seat (all 8 seats), not just industrial C07, and the NPC seat-choice distribution.
- Another worker (T78) is changing `packages/content/src/an-phu-m1.ts` (yogurt markup, residential water β) while you run. Tune on the content you load, and re-run the final 50-seed check at the end.
- If the targets cannot be reached with θ alone (for example because the player's seat advantage is structural), stop at the best θ. Report the gap and the engine change that would close it.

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
- `npm test -w packages/test-harness`, `npm test -w packages/sim-core`

Switching the default to `utility-v1` (server + harness) is a separate coordinator step after this passes. Do not commit. Final report in the AGENTS.md shape.
