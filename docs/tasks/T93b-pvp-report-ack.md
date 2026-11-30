# T93b — PvP report acknowledgements and next week

Owner paths (touch nothing else): `server/src/app.ts`, `server/src/rooms.ts`, new `server/test/pvp-ack.test.ts`. No packages, web. No dependencies. Ponytail **full**.

## Read first
`docs/PLAN-PVP.md` "Target flow" 5; `server/src/pvp-barrier.ts` (`shouldAdvanceReport`, `isConnected`); `server/src/app.ts` PvP paths added in T93a (`finishPvp`, `pvpSeats`, `lazyFinish`, PvP `next` currently host-only); `ReportAckRequestSchema`, `NextWeekResponseSchema`, `RoomViewSchema.reportDeadline` in `packages/contracts/src/api.ts`.

## Do exactly this (PvP only; PvE unchanged)
1. When `finishPvp` moves the match to REPORT, store `report_deadline = now + 30_000` (new column on `rooms`, or in `matches`; your choice, one line why) and clear every seat's ack (new column `ack_round` on `room_seats`).
2. `POST /api/matches/:id/rounds/:n/ack` body `ReportAckRequestSchema` (`round` must equal `:n`): member only; in one `BEGIN IMMEDIATE`: if REPORT and round matches, set this seat's `ack_round`; then if `shouldAdvanceReport(seats, reportDeadline, now)` start the next week exactly like today's `next` does (round+1, PREPARE, deadline now + 30 s, version+1) and clear every seat's `ready_round`; idempotent (a repeat ack or an ack for a round already left returns the current state). Response `NextWeekResponseSchema` with the caller's projection. FINISHED: ack is a no-op, room status → `FINISHED`.
3. Lazy advance: the same check runs in `lazyFinish` for PvP when phase is REPORT and `now >= report_deadline` (so a GET state after the deadline advances even if nobody acked).
4. `POST next` in PvP returns 409 `USE_ACK` (remove the host-only path from T93a).
5. Room view: in REPORT `ready` = acked this round; `reportDeadline` filled from the stored value.

## Tests (`server/test/pvp-ack.test.ts`, two humans, injected `now`)
- after resolve both are in REPORT with `reportDeadline`; A acks → still REPORT, A's seat `ready: true`; B acks → PREPARE round 2, both seats `ready: false`, new deadline.
- B disconnected (no poll for > 10 s): A's ack alone advances.
- nobody acks: GET state at `reportDeadline` advances; before it does not.
- duplicate ack and ack for an old round are harmless; ack with body round ≠ path → 400; outsider → 404; `POST next` in PvP → 409 `USE_ACK`; after week 12 ack keeps FINISHED and room status FINISHED.
- PvE `next` unchanged (existing tests).

## Acceptance (run, paste summary lines)
- `npm test -w server`
- `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape.
