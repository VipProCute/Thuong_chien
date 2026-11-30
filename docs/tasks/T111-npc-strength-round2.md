# T111 — NPC strength round 2: tune on more seeds, re-freeze θ

Owner paths (touch nothing else): `packages/sim-core/src/npc/utility-v1.ts` (`NPC_PARAMS` values only, plus at most one new parameter if step 2 needs it), `packages/test-harness/src/tune-npc.ts` (seed count / iterations options only), `docs/model/npc-utility-v1.md` (new dated section). Do NOT touch content, `setup.ts`, `reorder.ts`, other sim-core files, golden hashes (another worker is finishing T82 there). No dependencies. Ponytail **full**.

## Read first
`docs/model/npc-utility-v1.md` ("Frozen θ" and the 2026-11-30 after-T87 section: sensible player wins 56.67 % (target 20–40 %), best plan 61.25 % (≤ 60 %), COST_LEADER 9.17 %, DIGITAL_OPTIMIZER 5.83 % (15–40 % each)), `packages/test-harness/src/tune-npc.ts`, `src/experiments/npc-strength.ts`, `packages/sim-core/src/npc/utility-v1.ts`. PROGRESS "Next steps": tune on 20–30 seeds with more iterations (10-seed θ overfits: energy 0.032 → 0.158 on 50 seeds).

## Do exactly this
1. Let `tune-npc` take `--seeds N` (default stays 10) if it does not already. Run `npm run tune-npc -w packages/test-harness -- --iterations 300 --seeds 25` (run it in the background of your shell if your tool allows long runs; it may take a long time — report progress lines).
2. If after the run COST_LEADER / DIGITAL_OPTIMIZER are still far below 15 %, look at why in one paragraph (e.g. their seat choice or price rule) and, only if one small parameter clearly fixes it, add it (one line why).
3. Freeze the best θ into `NPC_PARAMS`, then run `npm run experiment -w packages/test-harness -- npc-strength --seeds 50` and record before/after in the doc. Do not un-skip the strength gate unless every target passes.
4. Rules-v1 and harness defaults must be unaffected (harness goldens use rules-v1).

## Acceptance (run, paste summary lines)
- the tune-npc final energy line (and seed count/iterations)
- the 50-seed npc-strength summary
- `npx vitest run test/npc` inside `packages/sim-core`, `npm test -w server` (utility-v1 is the server default)
Do not commit. Final report in the AGENTS.md shape.

## Resume note (2026-11-30 15:20, coordinator)
The GPT usage limit stopped the previous run mid-task. Your partial changes are still in the working tree: run `git diff` on your owned paths first, keep what is right, and continue from there instead of starting over. Then do the acceptance steps.
