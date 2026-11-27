# T41 review: Solution Architect + QA/Red Team, M1 code

Reviewer: independent (did not write the code). Read-only; no source edited. GDD §13.1 roles: Solution Architect, QA/Red Team.
State reviewed: on-disk at review time. `packages/sim-core/src/round.ts` changed during the review (mtime 10:01, stockout counting and alerts), so line numbers there may drift. Probes were run against the post-10:01 file.
Checks run: `npx vitest run server` (3 files, 11 tests pass), `npm run typecheck` (clean), `node packages/test-harness/src/cli.ts --seed 1 --weeks 12` (OK), plus read-only `node -e` probes with an in-memory or scratchpad sqlite.

Counts: P0 = 2, P1 = 6, P2 = 8, P3 = 6.

## P0

**1. Server drops every player and NPC command (validated against a LOCKED state).** `server/src/app.ts:65-68, 72-75`
- Code: `finish()` is called with `locked` (phase `LOCKED`) and calls `engine.validateCommands(state, ...)`. `validate.ts:17` rejects everything when `state.phase !== 'PREPARE'`. Same for NPCs (line 72-75).
- Case: PUT draft `[PLACE_PO 60 cup, HIRE sales 3]` returns `accepted 2`. After Ready, state shows `purchaseOrders: 0`, workforce still 2/2/1, no payables, cash 482M (= 500M minus only wages). Direct call `validateCommands({...s, phase:'LOCKED'}, ...)` returns `rejected: "Không trong giai đoạn chuẩn bị"`. NPCs never act either (all four companies play "no commands" forever).
- Why tests miss it: `server/test/app.test.ts:19,159` use a fake validator that accepts all; the e2e test asserts phase and idempotency, not that a command took effect. The headless harness validates in `PREPARE` so it passes.
- Smallest fix: validate with the `PREPARE` state (validate first, then lock), or pass `{ ...locked, phase: 'PREPARE' }` for validation only. Better: move "validate + NPC + resolve" into one sim-core `runRound()` used by server and harness (see #13).
- Test: e2e: PUT `PLACE_PO`, Ready, assert `purchaseOrders.length === 1` or a lot arrives; assert an NPC's `priceIndexBps` or PO is present after week 1. Use the real engine, not a fake.

**2. POST /api/matches leaks the hidden demand model (`cohorts`).** `server/src/app.ts:115`
- Code: `CreateMatchResponseSchema.parse({ state, content })` sends the full `Content`. `CreateMatchResponseSchema.content = ContentSchema` (api.ts:36), which includes `cohorts`. Only `/content` uses `publicContent()`.
- Case: `POST /api/matches` returns `content.cohorts[0] = {count:10000, weeklyDemandUnits:{C07:6,...}, weeklyEnvelopeVnd:{C07:80000,...}, priceSensitivityBps:25000}`. These are exactly the inputs of `sellOutDay`, a full oracle on hidden demand (GDD §10.1, contracts.md "no oracle").
- Smallest fix: return `publicContent(content)` and change `CreateMatchResponseSchema.content` to a public schema (contracts change, coordinator approval; the web client already builds a `PublicContentSchema`).
- Test: create a match, assert `'cohorts' in body.content === false`; contract test that the create response parses without cohorts.

## P1

**3. Draft accepted after the deadline; the timer can be skipped.** `app.ts:202-219`
- Code: PUT draft checks `phase === 'PREPARE'` but never `deps.now() >= phaseDeadline`; the lazy finalize only runs on GET /state and Ready.
- Case: week 2 deadline passes, nobody polls. `PUT /rounds/2/draft {SET_PRICE_INDEX 9500}` returns 200 (probe confirmed). The next GET /state then resolves week 2 with that late draft. A player can keep thinking indefinitely by not polling. GDD §11.1 "Lock đúng giờ", §10.3.
- Fix: in PUT draft call `lazyFinish(row)` first (or compare `now >= phaseDeadline`, 409 `WRONG_PHASE`).
- Test: advance injected clock past the deadline, PUT draft, expect 409 and a week resolved with the previous draft only.

**4. `COMMIT` then response `parse` inside the same try: success path can return 500 and mask the real error.** `app.ts:166-178` (same shape at 85-97)
- Code: `db.exec('COMMIT'); return ReadyResponseSchema.parse(...)` sits inside `try { ... } catch (e) { db.exec('ROLLBACK'); throw e }`. If `parse` throws after COMMIT, ROLLBACK throws "cannot rollback - no transaction is active" and the client sees `RESOLVE_FAILED` for a week that has in fact resolved and been persisted.
- Case (observed earlier in this review while `round.ts` was mid-edit): report violated `stockoutDays <= 7`; Ready returned 500 with message "cannot rollback...", GET `/rounds/1/report` returned 500 forever, GET state showed REPORT. Any future schema drift between engine and contracts produces a committed-but-unreadable report.
- Fix: parse the response before COMMIT, or move the return after the try; `ROLLBACK` only if `db.isTransaction`. Validate the report with `WeeklyReportSchema` inside the transaction so a bad report aborts the round instead of being stored.
- Test: engine stub returning an invalid report: expect 500 with the original message and no `round_results` row, state still PREPARE.

**5. A resolve exception bricks the match.** `app.ts:82-100, 139`
- Code: if `resolveWeek` throws during lazy finalize (overflow `RangeError`, `Insufficient workforce`, schema parse), the transaction rolls back and every later GET /state hits the same deadline and the same exception: 500 forever. No fallback.
- Fix: on failure of the draft round, retry once with empty commands for the player (GDD E12), log, and never leave a match unreadable.
- Test: engine stub throws when commands non-empty; GET /state returns REPORT.

**6. Cash reservation ignores open POs, unpaid payables and wages.** `validate.ts:10,43-51`; `round.ts:101-110,172-175`
- Code: `cash` starts from current `company.cash` per draft. PO cost is only charged at receipt (`dueDay = receipt day`), and `paid = min(cash, outstanding)`.
- Case (probe): payable 40M outstanding, cash 45M, a new 40M PO is accepted. Cash 10M and 40M PO is rejected, but a PO placed the week before still holds the same cash. Two weeks of full-cash POs receive 2x goods, the second paid "when cash arrives" (interest-free supplier credit; PO stays unpaid).
- Fix: validator subtracts `sum(open PO qty*unitCost) + sum(payables.outstanding) + next-week wage due` from cash (bigint). Document order of rejection (E13).
- Test: week 1 PO at 100% cash accepted; week 2 same PO rejected; same for outstanding payable.

**7. Unpaid wages and unpaid payables are forgiven.** `round.ts:177-182`
- Code: `paid = Math.min(company.cash, due)`; the shortfall only goes into an alert text and is not recorded anywhere; next week's `due` is computed fresh. Payables never accrue penalty.
- Case: cash 0, `HIRE warehouse 10000` (validator cap 10000/op, PLAN allows) effective next week: due = 10000 x 3.2M = 32 bn, paid 0, no debt. Capacity (450 packs/head/day) is free. In M1 effective only once #1 is fixed, but it is an exploit waiting. GDD §11.1 "cash không bị trừ hai lần", E02 "cash chịu hậu quả".
- Fix: record unpaid wages as a `payable` (or `wages_payable` balance) and collect first next week; reject `HIRE` when `count*wage` exceeds cash after reservation (#6).
- Test: cash 0 + hire 100: week-2 report shows wages owed carried; cash never negative; ledger balanced.

**8. `/next` is not idempotent and has no round guard (skips a week on a delayed retry).** `app.ts:180-191`
- Code: any POST /next in `REPORT` advances. No `expectedVersion`/round.
- Case: client sends `/next` (week 2 starts), the response is lost, user plays week 2 to REPORT, the proxy/browser retry of the first request arrives: week 3 starts with no draft (empty commands lazily resolved). A retry arriving early gets 409 instead of the current state.
- Fix: accept `?round=` or `expectedVersion`; if state is already past it, return the current state (200). Contract change, ask coordinator.
- Test: call `/next` twice with the same version: both 200, one transition.

## P2

**9. Ledger entries are never persisted.** `app.ts:77-80`; contracts.md ("whole-round persistence")
- Code: `finish()` stores `report_json` and `state_hash`; `resolved.ledger` is dropped, only `ledgerBalances` survive in `state_json`. GDD §10.2 "Ledger append-only", §10.3 "ledger transaction keys".
- Case: balances cannot be re-derived or audited; `isBalanced` per entry is unverifiable after the fact; no unique `tx_id` constraint.
- Fix: `ledger_entries(match_id, tx_id PRIMARY KEY, round, company_id, json)` inserted in the same transaction.
- Test: after a week, sum of stored entries equals the balance delta per account.

**10. Replay inputs are not stored; `state_hash` cannot be re-verified.** `app.ts:77-80, 207-217`
- Code: the draft row is overwritten on every PUT; NPC commands and accepted commands are not saved; no `command_hash`; `state_json` is overwritten each round.
- Case: a reported hash cannot be reproduced from stored data. GDD §10.2 RoundResult has `command_hash`.
- Fix: store `accepted_commands_json` (all companies) and `command_hash` in `round_results`.
- Test: replay `createInitialState` + stored commands per round, assert equal `state_hash`.

**11. No rate limit, no `Secure`/`Max-Age` on the owner cookie; server binds 0.0.0.0.** `app.ts:117`, `main.ts:14`
- Case: `owner` cookie has no `Secure`/`Max-Age`; creating matches is unlimited (`POST /api/matches` = one state_json row + `loadContent` each); content type is JSON so classic CSRF is blocked, but nothing else is. A local single-owner app listening on all interfaces exposes unauthenticated create to the LAN. §10.5 lists rate limit, log hygiene as required.
- Fix: bind `127.0.0.1` by default (env override), cap matches per owner (e.g. 20), `@fastify/rate-limit` only if a dependency is approved, else a tiny in-memory counter.
- Test: 21st create from one cookie returns 429.

**12. `String(e)` leaks internals in 400/500 bodies.** `app.ts:119, 134, 139, 148, 178, 191, 219`
- Case: `INVALID_MATCH`/`RESOLVE_FAILED` return stack-ish strings (zod issue arrays, sqlite messages, "Unknown supplier offer"). Not secret today, but §10.5 "log không chứa secrets".
- Fix: log server-side, return a fixed message plus code.
- Test: force a throw, assert body message has no engine text.

**13. Round orchestration is duplicated (server `finish` vs test-harness `match.ts`).** `app.ts:65-80`; `packages/test-harness/src/match.ts`
- Case: this is how #1 passed 12-week harness runs while the server dropped all commands. Two copies of validate, NPC seed streams, resolve order.
- Fix: one `runRound(state, playerCommands, cfg, content)` in sim-core (validate in PREPARE, NPC decide, resolve); both call it. Lean: deletes the server copy and the optional `decideNpcCommands?` `createRng?` `seedFor?` hooks in `ServerEngine` (silently disables NPCs if absent).
- Test: server e2e and harness produce the same `stateHash` for seed N with the same drafts.

**14. Shared outlet shelf/credit capacity is first-come by company array order.** `round.ts:113-131` (reads `shelfUsed`, `creditUsed` across companies)
- Case: all four companies serve the same outlets (server gives everyone the same region/category, `app.ts:127`). `state.companies[0]` (player) is processed first, so when the shelf or credit limit binds, the player always wins. Violates M01 "đảo thứ tự công ty không đổi kết quả" and GDD §11.1 E16 for shared resources. Not demonstrated: with no commands the 4-company revenues were identical under three orderings (10,392,000 each), so the limit never bound. Unverified under load.
- Fix: process orders sorted by `(deliveryDay, outletId, companyId)` with a seeded tie-break or pro-rata split.
- Test: reverse `state.companies`, run a week with shelf capacity binding, compare per-company revenue by id.

**15. `MarketCarry` is dropped at week end; deferred demand and unit remainders vanish.** `round.ts:89` (`let carry = {}`), `sellOut.ts:40, 66`
- Case: day-7 `DEFERRED` demand is keyed `deferred:${day+1}` and never read in week 2; remainder `numerator % 7` is lost each week. Breaks §11.1 conservation ("hoãn chuyển sang kỳ sau") and M03/M04 (week boundary). The only shortcut comment (line 90) mentions sales history, not carry.
- Fix: persist `carry` in `MatchState` (contract change) or document as shortcut and exclude week-boundary deferred from the invariant test.
- Test: week-boundary conservation: demand generated = completed + deferred(next week) + lost.

**16. Floating-point `Math.exp`/`Math.log` inside the hashed path.** `market/allocation.ts:195-197`
- Case: `priceWeights` rounds `exp(...) * 1e6`; results depend on the V8 libm port. Same Node major is stable; a Node upgrade (or different host) can flip one rounding and change `stateHash` for archived matches (GDD E18).
- Fix: pin Node in `engines` plus a golden-hash test; long term replace with an integer lookup table.
- Test: golden `stateHash` for seed 1/12 weeks checked into the test suite.

## P3

17. **`stateHash` is 32-bit FNV-1a.** `round.ts:22-27`. Collision odds 2^-32 per comparison; fine as a regression check, not an integrity proof (§10.2). Use SHA-256 via a shared helper in the server and keep sim-core pure. Test: hash differs after a 1 VND change.
18. **Draft idempotency has no body check; order of checks wrong after Ready.** `app.ts:207-209`. Same key with a different body returns the old response; after the phase changes the replay gets 409 instead of the cached response. Fix: store a body hash, check the key first. Test: replay after Ready.
19. **Web retry of a draft save always fails with "conflict".** `apps/web/src/api/draft.ts:152`: a new `crypto.randomUUID()` per call, and the version already moved if the first attempt committed. Fix: keep one key per draft revision.
20. **Dead/lean:** `finish(row, ...)` only uses `row.config_json` and callers pass `{...row, config_json: row.config_json}` (`app.ts:91`); `pickNpcSetup` is exported but never used by the server (all companies take the player's pick); `SET_PRICE`, `SET_WAGE`, `SET_REPLENISHMENT`, `EXPAND_OUTLETS` are always rejected (`validate.ts:24-26,37-42`) yet appear in the UI target-key map. Intentional per contracts 0.2.0, but 4 of 9 commands are dead surface; PLAN-M1 still lists 8 commands.
21. **Stuck PO and unbounded arrays.** `round.ts:105` skips a PO that exceeds warehouse capacity forever (never cancelled, no alert); `receivables`/`payables` keep zero-outstanding rows (contracts say open only), so state_json and per-day filters grow with deliveries. Fix: drop settled rows, reject PO over capacity in the validator.
22. **Not in §10.3:** `/pause`, `/resolve`, `/catalog` absent. Acceptable for PvE M1 (pause is mode-gated), listed for the record.

## Checked and fine
- Ownership: every route calls `owned()`; cross-owner and unknown match both return 404 (no existence oracle). IDs are 128-bit random. Cookie is `HttpOnly; SameSite=Lax`.
- Hidden data in the state projection: own lots, own POs/AR/AP/balances only; `OwnerMatchStateSchema.superRefine` re-checks it. `/content` strips cohorts. Seed and config are never returned.
- Zod on every route (params, body, response); money/qty bounds in `commands.ts`; PO cost is checked with bigint; `mulDivFloor` and `applyEntries` use bigint and reject overflow.
- BEGIN IMMEDIATE wraps start, Ready, next, draft write and lazy finalize; `round_results UNIQUE(match_id, round)`; `round_results` insert and state update are in the same transaction. node:sqlite is synchronous and handlers do not `await`, so in-process interleaving cannot occur.
- Duplicate Ready returns the stored report (`round_results`), duplicate Start returns the current state.
- sim-core: no `Date`/`Math.random`; RNG streams via `seedFor`; `stable()` sorts keys; sell-out and allocation sort their inputs.

## Not checked
- `outletReorderDay`, `npc/` economics and balance (Economy role), `alerts.ts`, UI screens beyond `api/*` and `App.tsx` (only skimmed), `packages/content` numbers.
- Multi-process access to the same sqlite file (the in-process serialization argument does not hold there).
- Property tests over many seeds for ledger balance and stock conservation; only seed 1 and one seed-7 probe were run.
- #14 under a binding shelf/credit limit; #16 across Node versions.
- Dependency audit, CSP/headers, backup/retention.
