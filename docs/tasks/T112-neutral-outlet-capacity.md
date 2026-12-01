# T112 — neutral shared outlet capacity (finding #14)

Owner paths: as listed for **T112** in `docs/reviews/r06-open-findings-plan.md` (read its #14 section first: `packages/sim-core/src/round.ts`, `market/allocation.ts` if reused, sim-core tests; config/contracts only if version gating is needed — coordinator approves a new optional config field such as `capacityRule: 'company-order' | 'neutral'` written by new matches only, so old saves replay byte-identically). Also own: golden arrays in `packages/test-harness/test/conformance.test.ts`, `packages/sim-core/test/perf.test.ts`, `events-wiring.test.ts` for the **new** rule only. No dependencies. Ponytail **full**.

## Do exactly this
Follow the plan's T112 section: when outlets' shared shelf/credit capacity binds, allocate it neutrally (e.g. pro-rata by requested packs with a deterministic remainder rule that does not depend on company order), gated so old saves keep company-order behaviour. Tests: swapping company order does not change any company's allocation under a binding limit; legacy rule reproduces old goldens exactly; new-rule goldens pinned.
Then run G1 (`price-response --seeds 8`), G2 (`g2-balance --seeds 50`), G3 (`g3-events --seeds 50`) and paste summaries; G2.4 currently fails at 25.21 % (known; report the new number).

## Acceptance (run, paste summary lines)
- `npx vitest run --no-file-parallelism` inside `packages/sim-core`, `npm test -w packages/test-harness`, `npm test -w packages/contracts` if contracts change, `npm run typecheck -w packages/sim-core`, sweep `npm run sweep -w packages/test-harness`
Do not commit. Final report in the AGENTS.md shape.

## Coordinator note (06:00)
Contracts is now 0.9.7 (T124 merged). If you change contracts, bump to 0.9.8 and add your own Changes line.

## Resume note (2026-12-01, session 6)
The partial diff from the first run is already in the working tree (contracts `capacityRule`, `round.ts`, `allocation.ts`, neutral-capacity tests, goldens). Read `git diff` first and continue from it; do not start over.
State when paused: G3 was 5/6 with **G3.c failing** (an event no longer moves sell-out of its target category the stated way on ≥ 90 % of firing seeds), and the sweep was unfinished.
1. Re-run sim-core, contracts and harness tests; fix anything red.
2. Re-run `g3-events --seeds 50`; name which event fails G3.c and why (look at the per-event rows). If the neutral rule masks the event because shared capacity binds, say so with numbers; fix in engine code only if it is a real bug (no content tuning, no event names in engine code). If it is a genuine trade-off, stop and report it under Known limits so the coordinator can decide.
3. Then G1, G2, and the sweep, and paste every summary line.
Contracts is 0.9.7 on main: bump to 0.9.8 with your own Changes line if not done.

## Resume note 2 (2026-12-01 ~09:50, coordinator)
Already verified by your previous run (do not repeat): sim-core 701 passed, contracts 249 passed (0.9.8), conformance 175 passed | 20 skipped, G1 all negative, **G2 6/6 (G2.4 24.96 %)**. The 1,000-seed sweep will be run by the coordinator on Modal on the final diff: **do not run the sweep, G1 or G2 again**.
Open: **G3.c fails** for `heat_wave/C01` (10/15 firing seeds UP) and `factory_overtime/C01` (6/9 UP); both need ≥ 90 %.
1. Diagnose with a small paired script, approved: create `packages/test-harness/src/diag-t112.ts` and run it with `node packages/test-harness/src/diag-t112.ts` (allowed). Only the failing firing seeds, events on vs off, company-order vs neutral rule. Print per seed and week for C01 in the event region: consumer demand, outlet shelf capacity, packs requested per company, packs allocated, sell-out. Decide which of these it is: (a) shared capacity binds, so sell-out cannot rise with demand under either rule (then why did company-order pass?), (b) the neutral rule mis-allocates (e.g. gives shelf to a company with no stock or the wrong SKU, or the remainder rule wastes capacity), (c) something else.
2. If (b) or (c) is an engine bug, fix it in `round.ts`/`allocation.ts` with a test, and re-run only conformance + `g3-events --seeds 50` (paste the summary). If it is (a), a genuine trade-off, do not tune content: report the numbers under Known limits and stop.
3. Delete `diag-t112.ts` before reporting (or say why it should stay). Final report in the AGENTS.md shape, with every summary line.
Keep local CPU use small: no other experiments.
