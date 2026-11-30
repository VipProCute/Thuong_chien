# T99c — PvP rounds load test (rooms playing weeks concurrently)

Owner paths (touch nothing else): new `scripts/load/pvp-rounds-load.ts`, `docs/LOAD-TEST.md` (add a "PvP rounds" subsection, keep existing tables). No dependencies. Do not change server code. Ponytail **full**.

## Read first
`scripts/load/pvp-lobby-load.ts` (reuse its structure: cookies, timing table, schema validation, exit codes), `server/test/pvp-e2e.test.ts` (the exact PvP flow: room → join → start → each seat confirms a pick → per week: GET state heartbeat, PUT draft, Ready (simultaneous), GET own report, ack), `server/src/app.ts` routes.

## Do exactly this
`node scripts/load/pvp-rounds-load.ts --base http://127.0.0.1:8787 --rooms 10 --players 4 --weeks 3`:
- rooms run concurrently; inside a room the seats act concurrently (`Promise.all`); every seat polls `GET state` every 2 s in the background while the room is live (the heartbeat), stopped at the end.
- per week: each seat PUTs a small valid draft (e.g. price index 95–105 % varied by seat), all Ready at once, wait until the state is REPORT, each GETs its own report, all ack; continue.
- checks (errors counted and printed): each round resolves exactly once per room (every seat sees the same round number advance by 1), each report's `companyId` is the caller's company, no 5xx, no seat ever handed to the NPC during the run (each seat's own price policy is in its next state).
- print per-route p50/p95/max and errors, total wall time; exit 1 on any failed check or 5xx.
- Note in the doc: the server's per-IP creation limit (200/h) and join-failure limits apply; one run of 10 rooms is fine.

## Acceptance
- Typecheck the script as you can; you may not be able to start the server — the coordinator runs it. Say what you ran.
Do not commit. Final report in the AGENTS.md shape.
