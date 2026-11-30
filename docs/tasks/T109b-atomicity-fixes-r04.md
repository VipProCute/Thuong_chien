# T109b — atomicity fixes from review R04

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/db.ts`, `server/test/**`. No dependencies. Ponytail **full**.

## Read first
`docs/reviews/r04-async-store.md` findings **R04-01 … R04-05** and the ranked fix list; `server/src/db.ts`; `server/src/app.ts`.

## Do exactly this
1. R04-01: owner match/room cap check and insert in one `tx`.
2. R04-02: Ready builds its response (state + report) from the same transaction snapshot.
3. R04-03: PvE deadline: lazy finalize and draft/Ready writes decide "before or after deadline" inside one `tx` with `deps.now()` read inside it; add queue-interleaving tests.
4. R04-04: a failed ROLLBACK closes/poisons nothing silently: log a fixed message, rethrow the original error, and leave the queue usable (test with a fake connection that throws on ROLLBACK).
5. R04-05: nested `tx` is either inline-by-design and documented in the interface comment, or rejected with an error — pick inline (current behaviour) and add the one-line comment + test.

## Acceptance (run, paste summary lines)
- `npm test -w server`, `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape.
