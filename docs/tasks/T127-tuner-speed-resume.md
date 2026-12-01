# T127 — NPC tuner: faster evaluation and resumable runs

Owner paths: `packages/test-harness/src/tune-npc.ts`, `packages/test-harness/src/experiments/npc-strength.ts`, `packages/test-harness/test/npc-strength.test.ts` (and a new `test/tune-npc.test.ts` if needed), the tuning section of `docs/model/npc-utility-v1.md`. Do **not** touch `src/match.ts`, `src/invariants.ts`, `test/conformance.test.ts`, sim-core, contracts or content: another worker (T112) owns them right now. No dependencies. Ponytail **full**.

## Why
`npm run tune-npc -- --iterations 300 --seeds 25` needs an estimated 30–35 hours on this 16-thread machine (measured 2026-12-01: one 2-seed evaluation ≈ 74 s under full CPU load; evaluation cost is linear in seeds). The user cannot keep the machine on that long, and cloud compute is not available for free. Goal: make the full tuning finish in ≤ ~8 machine-hours in total, split over several sittings.

## Do exactly this
1. **Profile first.** Run one evaluation at a few seeds with `node --cpu-prof` (allowed) and write the top 10 self-time functions with % in your report. If the hot spots are in sim-core, list them under "Requests" with a concrete suggestion; do not edit sim-core.
2. **Use every thread.** Today the tuner starts one worker per seat (8), and each worker runs that seat's 12 plans × N seeds serially. Split the work into finer jobs (seat × plan, or seat × plan × seed chunk) over `availableParallelism() - 1` workers (respect `TC_THREADS` like `src/experiment.ts` does). Results must be **identical** to the current code for the same θ and seeds: add a test that the energy and the aggregated measurement are deep-equal between the old per-seat path and the new split path on 2 seeds (keep `measureSeat` as the reference).
3. **Cut repeated work** inside one evaluation where it is pure waste (e.g. the same `runMatch` computed twice, content re-parsed or re-cloned per job, `eventsOff` per call). No change of what is measured.
4. **Resumable runs.** After every iteration write a checkpoint JSON (iteration, current θ and energy, best θ and energy, the energy cache, iterations and seeds, training content SHA-256) to `packages/test-harness/results/tune-npc/checkpoint.json` (atomic write: temp file + rename). Add `--resume`: load it, refuse with a clear `ERROR tune-npc:` message if seeds, iterations or the content hash differ, and continue from the next iteration. To make this deterministic without RNG state, draw iteration i's randomness from `createRng(seedFor(80, 'npc-annealing', i))` (this changes the sequence vs today; say so in the doc). Test: a run of 4 iterations equals a run of 2 iterations + `--resume` for 2 more (same best θ and energy), using a stub evaluator.
5. Measure and report: seconds per evaluation at `--seeds 25`, old vs new, and the projected hours for 300 iterations. Note in the report that T112 may be running gate experiments at the same time (check CPU; say if numbers were taken under load).
6. Update the tuning section of `docs/model/npc-utility-v1.md` (how to run, how to resume, expected hours).

## Acceptance (run, paste summary lines)
- `npm test -w packages/test-harness` (fast suite)
- `npm run typecheck -w packages/test-harness`
- `npm run tune-npc -w packages/test-harness -- --iterations 2 --seeds 2`, then stop it and run with `--resume` to show it continues (paste both outputs' iteration lines)
Do not commit. Final report in the AGENTS.md shape.
