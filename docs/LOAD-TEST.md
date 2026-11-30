# PvE server load test

The script creates independent PvE matches and advances each virtual player concurrently through the requested weeks. Each player uses the `owner` cookie issued by the server, so the 20-matches-per-owner cap does not constrain a run: each virtual player has a separate cookie.

## Run locally

1. Start the development API server in one terminal:

   ```sh
   npm run dev:server
   ```

2. From the repository root, run the test in another terminal:

   ```sh
   node scripts/load/pve-load.ts --base http://127.0.0.1:8787 --players 20 --weeks 3
   ```

The defaults are the same as the example above. `--players` must be 1–1000; `--weeks` must be 1–12. A smaller smoke run is `node scripts/load/pve-load.ts --players 3 --weeks 1`.

The script exercises match creation, starting a match, and for every week fetching state, saving an empty draft, readying the round, and advancing to the next week. It validates successful response bodies and API error bodies against the `@tc/contracts` Zod schemas. Any HTTP 5xx response makes the process exit with status 1.

## Reading the output

- **Count** is the number of timed requests recorded for that route (including HTTP errors).
- **p50 / p95 / max ms** are request durations, calculated from the recorded route samples; these include server response time and exclude response-schema parsing.
- **Errors** lists HTTP status counts. `network` means fetch failed before receiving a response; `schema` means a successful response did not match its contract; `N (invalid error shape)` means an HTTP error body failed `ApiErrorSchema` validation.
- **Total wall time** covers all concurrent virtual players from launch until they finish or fail.
- **Players failed** reports virtual-player workflows that stopped on an error; the individual failure messages follow the summary.

Record coordinator-run results below; do not treat these as a production capacity guarantee. Results depend on the machine, database, runtime, and workload.

## Results

| Date / environment | Players | Weeks | Total wall time | 5xx | Notes |
|---|---:|---:|---:|---:|---|
| 2026-11-30, local dev server (Windows laptop, CPU shared with 6 agent workers) | 3 | 1 | 0.47 s | 0 | Ready p50 222 ms |
| 2026-11-30, same | 20 | 3 | 5.87 s | 0 | Ready p50 836 / p95 1309 ms; next p50 799 ms; state p95 380 ms |

## PvP lobby load test

The PvP script creates independent rooms concurrently. Each room has a host and the requested number of human players, each with its own `owner` cookie. It joins guests concurrently, polls the room five times at 2-second intervals for every member, checks the full-room rejection, starts the match as the host, and fetches each human seat's state once.

Run against a running API server from the repository root:

```sh
node scripts/load/pvp-lobby-load.ts --base http://127.0.0.1:8787 --rooms 10 --players 8
```

`--rooms` must be 1–100 and `--players` 2–8. The defaults are 10 rooms and 8 players. The script validates room and state responses against `RoomResponseSchema` and `GetStateResponseSchema`; it checks seat count, unique `you` seats, invite-code privacy, distinct company IDs, and (at 8 players) the ninth-player `409 ROOM_FULL` response. Any HTTP 5xx or failed check makes it exit with status 1.

Output reports per-route count, p50 / p95 / max latency and error counts, plus total wall time. `409 ROOM_FULL` is expected for the extra join and is not counted as an error. This is a local workload measurement, not a production capacity guarantee.

### PvP lobby results
| Date / environment | Rooms × players | Wall time | 5xx | Failed checks | Notes |
|---|---:|---:|---:|---:|---|
| 2026-11-30, local dev server, CPU shared with agent workers | 10 × 8 | 8.65 s (incl. 5 polls at 2 s) | 0 | 0 | join p50 114 / p95 171 ms; room GET p95 130 ms; state p95 44 ms; 9th join → ROOM_FULL |
