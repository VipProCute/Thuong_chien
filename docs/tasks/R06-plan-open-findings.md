# R06 — implementation plan for the open architecture findings #14, #16, #17, #21 (doc only)

Owner paths: create `docs/reviews/r06-open-findings-plan.md` only. Read-only everywhere else; no code.

## Read first
`docs/reviews/architecture-qa-m1.md` (find findings 14, 16, 17, 21 — numbered list; read their text and "status" lines), `docs/PROGRESS.md` ("Review findings still open"), and the code they cite (`packages/sim-core/src/round.ts`, `market/**`, the state hash function — grep `hash(` / `stateHash` in sim-core, ledger/AR/AP handling, PO capacity code).

## For each finding write (≤ 40 lines each)
- What exactly is wrong today, with file:line, and a concrete scenario (numbers).
- Smallest fix, which files, and whether it changes golden hashes / replay of old saves (if yes: how to keep old saves replaying — e.g. a config field like `marketModel` gating the new behaviour).
- Tests that prove it (failing before, passing after).
- Risk and order: which can be done together, which must be one task each (everything touching `round.ts` is one at a time).
End with a task list (T112…) in dependency order with owner paths and acceptance commands, sized ≤ 400 lines each. Note that T82 (week-1 orders) will merge first and regenerate goldens.

Final report in the AGENTS.md shape (Tests: none, doc only).
