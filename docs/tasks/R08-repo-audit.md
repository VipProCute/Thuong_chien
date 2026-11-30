# R08 — whole-repo quality audit (read-only)

Owner paths: create `docs/reviews/r08-repo-audit.md` only. Read-only everywhere else; never edit code. Other workers are editing `packages/sim-core/src/{setup,market/reorder}.ts`, content and NPC tuning right now — review the committed versions (`git show HEAD:<path>`) for those files.

## Scope
All packages (`packages/contracts`, `content`, `sim-core`, `test-harness`, `ui`), `server`, `apps/web`, `scripts`. Rules: `AGENTS.md` (purity of sim-core, integer money, zod at trust boundaries, ponytail style).

## Find (each: severity, file:line, plain-English impact, smallest fix)
1. Bugs and data-loss risks not already listed in `docs/reviews/*.md` (read their titles to avoid duplicates).
2. sim-core purity breaks (Date, Math.random, I/O), float money, unchecked overflow.
3. Dead code, duplicated helpers (e.g. several cookie/owner parsers, repeated money formatting), files > 600 lines that should split, stale `shortcut:` comments whose condition is now met.
4. Tests that cannot fail (assert nothing meaningful) and important paths with no test.
5. Slow paths in the server request path (N+1 queries, JSON parse of whole match state per request, missing indexes on SQLite/Postgres tables).
End with a ranked top-10 "do next" list sized as tasks (owner paths, ≤ 400 lines each).

Final report in the AGENTS.md shape (Tests: none, review only).
