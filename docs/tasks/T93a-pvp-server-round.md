# T93a — PvP rounds on the server: seat setup confirm, per-seat drafts, Ready barrier, private reports

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/rooms.ts`, new `server/src/pvp.ts` (if it keeps app.ts readable), new `server/test/pvp-round.test.ts`.
Do NOT touch packages, web, `pvp-barrier.ts` (import it), existing PvE behaviour. No dependencies. Ponytail **full**.

## Read first
`docs/PLAN-PVP.md` ("Target flow" 2–4, "Server"), `docs/reviews/security-server-pvp.md` F01, F06, F07, F08 and top-5 items 1 and 4, `server/src/app.ts`, `server/src/rooms.ts`, `server/src/pvp-barrier.ts` (`isConnected`, `shouldResolve`, `lockedInputs`, `LEASE_MS`), sim-core `setupPicks` / `roundCommands` in `packages/sim-core/src/run-round.ts` (both accept company-keyed maps; `roundCommands(..., map, npcControlled)`), `RoundResult.reports` in `packages/contracts/src/engine.ts` (one private report per PLAYER company).

## Rules (all PvP-only: `config.mode === 'PVP'`; PvE paths stay byte-for-byte the same)
1. **Identity:** every match route resolves cookie → `room_seats` row → that seat's `company_id`. Outsiders 404. Never accept a company id from the client.
2. **Heartbeat:** `GET /api/matches/:id/state` and `GET /api/rooms/:id` both renew `last_seen_at`.
3. **SETUP:** `POST /api/matches/:id/start` = this seat confirms its pick (store `setup_pick_json` on its `room_seats` row; idempotent; changing the pick before finalize is allowed). Finalize inside the same `BEGIN IMMEDIATE` when every **connected** human seat has confirmed: `setupPicks(state, config, content, mapOfConfirmedPicks)` (unconfirmed / disconnected seats get NPC picks), `startMatch`, room status `ACTIVE`. Until then the response is the caller's SETUP projection. A seat's pick is never visible to others before finalize (projection already hides seats in SETUP).
4. **Drafts:** `PUT draft` saves per company (the `drafts` table is already keyed by company); a seat that is Ready this round gets 409 `ALREADY_READY`.
5. **Ready:** `POST ready` marks this seat ready for the round (new column `ready_round` on `room_seats`; idempotent by key as today). Then, in the same transaction, if `shouldResolve(seats, deadline, now)`: build `lockedInputs`, call `roundCommands(state, config, content, humansMap, new Set(npcCompanyIds))`, resolve once, persist the round result, and persist **every** `reports` entry in a new table `round_reports(match_id, round, company_id, report_json, UNIQUE(match_id, round, company_id))`. Response: this seat's own report when resolved, else `report: null`.
6. **Deadline:** the existing lazy deadline path (`lazyFinish` / GET state) applies the same PvP resolve when `now >= deadline`, re-reading seats, drafts and time inside the lock (F07).
7. **Failure (F08):** in PvP a resolve error rolls back everything and returns a fixed 500 `RESOLVE_FAILED`; never re-run with commands dropped.
8. **Reports:** `GET /api/matches/:id/rounds/:n/report` in PvP reads `round_reports` for the caller's company only.
9. **Room view:** `ready` = confirmed (SETUP) / ready this round (PREPARE); `OwnerMatchStateSchema.room` is filled for PvP state responses via `roomView`.
10. **Next week:** leave `POST next` as today but in PvP only the host may call it (403 `NOT_HOST`) — report acknowledgements come in T93b.

## Tests (`server/test/pvp-round.test.ts`, inject + injected `now`, two human cookies in one room)
- SETUP: A confirms, B not yet → still SETUP; B confirms → ACTIVE, each has its own region/category; B disconnected (advance `now` > 10 s without B polling) → A's confirm alone finalizes, B gets an NPC pick.
- PREPARE: A drafts a distinctive price command, B a different one; A Ready → `report: null`; B Ready → resolves once; each response carries its own report (`companyId` = own), never the other's; `round_results` has one row; `round_reports` two rows.
- A disconnects before Ready, deadline passes → B's GET state resolves; A's company commands came from the NPC (assert A's draft command was not applied, e.g. its price unchanged).
- Ready then disconnect → that seat's committed draft is used.
- Draft after Ready → 409; outsider → 404 on every match route; GET report returns only own report.
- PvE regression: all existing server tests pass unchanged.

## Acceptance (run, paste summary lines)
- `npm test -w server`
- `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape.
