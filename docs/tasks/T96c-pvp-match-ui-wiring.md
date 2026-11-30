# T96c — wire the PvP waiting / report-ack UI into the match app

Owner paths (touch nothing else): `apps/web/src/App.tsx` (MatchShell only), `apps/web/src/api/client.ts` (one new call), `apps/web/src/api/useMatch.ts` (polling only), tests in `apps/web/test/**` or next to the files. Do NOT edit `screens/pvp/**` components (use them as they are), other screens, server, packages. No dependencies. Ponytail **lite** for visuals (reuse components, match `docs/design/screens/08-pvp-waiting.html`), **full** for logic.

## Read first
`apps/web/src/App.tsx` (MatchShell: HUD, routing, Ready, report), `apps/web/src/api/useMatch.ts` (today it polls only in LOCKED/RESOLVING), `apps/web/src/screens/pvp/index.tsx` (`ReadyWaitPanel`, `ReportAckBar`, `ConnectionAlert` props), `docs/design/screens/08-pvp-waiting.html`, `docs/PLAN-PVP.md` "Web and fairness", `OwnerMatchStateSchema.room` (`RoomView`: seats ready/connected/you) in `packages/contracts/src/api.ts`.

## Server behaviour to code against (built in parallel, T93a/T93b)
- PvP owner state has `room` (seats with `ready`, `connected`, `you`; `reportDeadline` in REPORT).
- `POST /api/matches/:id/rounds/:n/ready` returns `report: null` until every connected human is Ready; the match then resolves and `GET state` moves to REPORT; the own report comes from `GET /api/matches/:id/rounds/:n/report`.
- New `POST /api/matches/:id/rounds/:n/ack` body `{ round }` (`ReportAckRequestSchema`) → `{ state }` (`NextWeekResponseSchema` shape); the next week starts when all connected humans acked or at `reportDeadline`. In PvP the client never calls `/next`.

## Do exactly this (only when `state.room` is present; PvE unchanged)
1. `client.ts`: `ackReport(matchId, round)`.
2. `useMatch`: when `state.room` exists, poll `GET state` every 2 s in PREPARE (after this seat is Ready), RESOLVING/LOCKED and REPORT, with the same backoff style as `useRoom` (2→16 s on errors), cleared on unmount. PvE polling unchanged.
3. MatchShell: after Ready in PvP show `ReadyWaitPanel` under the HUD (timer stays visible), disable draft editing; in REPORT show `ReportAckBar` above the report, `onAck` → `ackReport`; replace the PvE "next week" action with it in PvP; on repeated network errors show `ConnectionAlert` with retry. Pass the seat's company id to `useDraft(matchId, round, version, companyId)` so drafts are seat-keyed in PvP.
4. Seconds left: from `phaseDeadline` (PREPARE) or `room.reportDeadline` (REPORT) and the existing clock helper.

## Tests
- With a mocked PvP state (room present): after Ready the wait panel renders and drafts are read-only; REPORT shows the ack bar and calls `ackReport` once; PvE state (no room) still renders the old next-week path; polling stops on unmount (fake timers).

## Acceptance (run, paste summary lines)
- `npm test -w apps/web`
- `npm run typecheck -w apps/web`
Do not commit. Final report in the AGENTS.md shape.
