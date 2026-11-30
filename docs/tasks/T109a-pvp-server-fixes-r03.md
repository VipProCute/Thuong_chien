# T109a — PvP server fixes from review R03 (barrier, lease, idempotency, own pick)

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/rooms.ts`, `server/src/pvp-barrier.ts`, `server/test/**` (new tests + updates of PvP tests whose expectations the fixes change). Contracts change allowed only for R03-08 as specified below (coordinator-approved): `packages/contracts/src/api.ts` (`RoomViewSchema` one optional field), `packages/contracts/package.json` (0.9.3 → 0.9.4), `docs/contracts.md` (one line), `packages/contracts/test/**`. No dependencies. Ponytail **full**.

## Read first
`docs/reviews/r03-pvp-server.md` findings **R03-01, R03-02, R03-04, R03-07, R03-08** (failure scenario + smallest fix each); `server/src/app.ts` PvP paths (after T106a/T106b: all DB calls go through `Db`/`tx`).

## Do exactly this
1. **R03-01:** SETUP finalization is re-checked on every PvP state/room read (inside `tx`, like the PREPARE deadline path): when every *connected* human has confirmed, finalize — so a seat that disconnects while being the last blocker no longer stalls SETUP.
2. **R03-02:** every authenticated PvP action (draft PUT, Ready, ack, setup confirm, report GET) renews the seat's `last_seen_at` inside its transaction.
3. **R03-04:** REPORT advance is re-evaluated on every PvP read (not only on ack): if all connected seats acked, advance.
4. **R03-07:** Ready idempotency survives the round: a repeated Ready with the same key for an already-resolved round returns the stored outcome (the caller's report), not 409.
5. **R03-08:** `RoomViewSchema` gains optional `yourPick?: { regionId, categoryId }` — the caller's own confirmed SETUP pick only (never others'); the server fills it in SETUP. Contracts 0.9.4.
6. Keep R01/T101/T103 protections intact.

## Tests
One test per finding reproducing its failure scenario from the review (it must fail on the old code and pass now), plus: `yourPick` is present only for the caller and absent for every other seat; PvE tests unchanged.

## Acceptance (run, paste summary lines)
- `npm test -w server`, `npm run typecheck -w server`, `npm test -w packages/contracts`
Do not commit. Final report in the AGENTS.md shape.
