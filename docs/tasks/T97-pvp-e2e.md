# T97 — PvP end-to-end acceptance test (server, real engine)

Owner paths (touch nothing else): new `server/test/pvp-e2e.test.ts`. Read-only everywhere else; if you find a bug, describe it under Requests with file:line and a failing assertion — do not fix server code.
No dependencies. Ponytail **full**.

## Read first
`server/test/e2e.test.ts` (PvE 12-week test with the real engine and content — copy its setup), `server/test/pvp-round.test.ts`, `server/test/pvp-ack.test.ts`, `docs/PLAN-PVP.md` (T97 row: 1, 2 and 8 humans; 12 rounds; disconnect takeover/reconnect; per-seat secrecy; replay; simultaneous Ready).

## Tests (real `@tc/sim-core` engine and `an-phu-m1` content, injected `now`)
1. **Two humans, 12 weeks:** create room, join, start, both confirm different seats, then each week: each GETs state (heartbeat), PUTs a draft (A sets price index 105 %, B 95 % — find the command shape in `packages/contracts/src/commands.ts`), both Ready (fire both requests with `Promise.all` to exercise simultaneous Ready), each GETs its own report, both ack. Assert: exactly one `round_results` row per round, 2 `round_reports` per round, each report's `companyId` is the caller's, A never sees B's private records in any response (`company`, `inventoryLots`, `gtOrders`, receivables, report clusterSku), final room status FINISHED after week 12.
2. **Disconnect takeover and reconnect:** in week 3 B stops polling; advance time past the lease and the deadline; A's GET resolves the week; B's company still got commands (NPC) — assert its ledger has activity that week; B polls again in week 4 and its own draft/Ready work normally.
3. **Eight humans, 2 weeks:** 8 cookies join, all confirm, play 2 weeks; 8 private reports per round; each sees 7 competitors.
4. **One human PvP room** (7 NPC seats) plays 3 weeks to completion of week 3.
5. **Replay:** for the 2-human match, re-run the persisted `prepare_state_json` + `commands_json` of each round through `resolveWeek` and assert the same `state_hash` (look at how the server stores them; PvE replay tests may already show the pattern).
Each test with an explicit timeout (e.g. 60 s) — the CPU is shared.

## Acceptance (run, paste summary lines)
- `npx vitest run test/pvp-e2e.test.ts` inside `server`
Do not commit. Final report in the AGENTS.md shape; list any bug found under Requests.
