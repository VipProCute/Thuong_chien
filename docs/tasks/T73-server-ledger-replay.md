# T73 — server: persist ledger entries and replay inputs (review #9, #10)

Owner paths (touch nothing else): `server/src/app.ts`, `server/test/persistence.test.ts` (new).
Other workers are editing `packages/content`, `packages/test-harness`; do not touch them, sim-core, contracts or web. No dependencies.

Read first: `AGENTS.md` (Ponytail **full**), `docs/reviews/architecture-qa-m1.md` findings **#9** and **#10** (the spec), `server/src/app.ts` (`finish()`, the `CREATE TABLE` block, `BEGIN IMMEDIATE` transactions), `packages/contracts/src/{ledger,engine}.ts`.

## Do exactly this
1. **Ledger (#9).** New table `ledger_entries(match_id TEXT NOT NULL, tx_id TEXT NOT NULL, round INTEGER NOT NULL, company_id TEXT NOT NULL, entry_json TEXT NOT NULL, PRIMARY KEY(match_id, tx_id))`. In `finish()`, insert every `resolved.ledger` entry **in the same transaction** as the `round_results` insert and the state update (append-only; a duplicate tx id must fail the transaction, not be ignored).
2. **Replay inputs (#10).** Add to `round_results` (with `ALTER TABLE … ADD COLUMN` guarded so an existing database keeps working, or `CREATE TABLE IF NOT EXISTS` plus a check of `PRAGMA table_info`): `commands_json TEXT` = all accepted commands of all companies passed to `resolveWeek` (`ValidatedCommand[]`, player + NPCs, in order), `prepare_state_json TEXT` = the locked PREPARE snapshot that was resolved. Fill them in `finish()` (both the normal path and the E12 fallback — store what was actually resolved).
3. No API change: nothing new is returned to the client (these are engine-private: NPC commands and the full state must never reach an owner response).

## Tests (`server/test/persistence.test.ts`, real engine `@tc/sim-core` + `@tc/content` `an-phu-m1`, temp sqlite file like `app.test.ts`)
- After one played week: the stored ledger entries sum, per company and account, to the change in that company's `ledgerBalances` between the PREPARE state and the stored state; every stored entry `isBalanced`.
- Replay: `resolveWeek(JSON.parse(prepare_state_json), JSON.parse(commands_json), config, content).stateHash` equals the stored `state_hash` for weeks 1 and 2.
- An old database created with the previous schema (create the three old tables by hand, insert nothing) opens and plays a week.
- No owner response contains `commands_json`/NPC commands (assert on the Ready and report bodies).

## Acceptance (run these, paste the summary lines)
- `npm test -w server`
- `npm run typecheck -w server`

Do not commit. Final report in the AGENTS.md shape.
