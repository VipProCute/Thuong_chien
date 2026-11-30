# R02 — independent correctness review of the uncommitted sim-core changes (read-only)

Owner paths: create `docs/reviews/r02-sim-core-session5.md` only. Read-only everywhere else; never edit code. Use `git diff -- packages/sim-core packages/contracts/src/engine.ts packages/content` and `git status` to see the changes (they are uncommitted work of three tasks: T82 opening GT orders in `setup.ts`/`reorder.ts`/content, T87 NPC seat spreading in `run-round.ts`/`npc/**`, T90 per-company reports in `round.ts`). Briefs: `docs/tasks/T82-week1-pending-orders.md`, `docs/tasks/T87-npc-spread-seats.md`, `docs/tasks/T90-per-company-reports.md`. Rules: `AGENTS.md`.

## Check, per task
- Does the code do what the brief says, for every company the same way (fairness), with no RNG/clock misuse (sim-core purity), integer money, no overflow paths?
- T82: opening orders capped by stock, deterministic ids, shelf price rounding identical to `reorder.ts`, expiry/ledger behaviour on day 3; anything that lets the player's company get a different rule from NPCs.
- T87: picks returned in `state.companies` order; RNG streams unchanged; `rules-v1` unaffected; the "lonely seat first" rule in `utility-v1` — can it produce > 2 companies in one seat or leave a human seat without a rival when an NPC could have joined?
- T90: state, ledger and hash identical to before for one player; every per-company accumulator (revenue, cashCollected, wages, wageShortfall, activity, stockout keys) keyed by company; any value still computed for the first player only; report leaks of another company's data.
- Tests: does each new test actually fail if the feature is removed? Name weak tests.
Each finding: severity (bug / risk / nit), file:line, concrete failing scenario, smallest fix. End with "merge blockers" (if any).

Final report in the AGENTS.md shape (Tests: none, review only).
