# R03 — independent PvP server and client review

Date: 2026-11-30. **Static review only; no application code changed and no tests run.** Reviewed the current worktree against `docs/PLAN-PVP.md` and R01, including the requested server routes, room/barrier/limiter code, client polling and lobby flow, contracts, and relevant existing tests. Scenarios below are code-path analyses, not observed browser or concurrency runs. Severity labels: **bug**, **risk**, **nit**.

## Findings

### R03-01 — bug: SETUP can wait forever after the last unconfirmed player disconnects

**Location:** `server/src/app.ts:352-363`, `server/src/app.ts:381-387`.

At t=0 A confirms while B is connected and unconfirmed. B closes their browser; at t=10 s B's lease expires. A continues polling every 2 s, but state polling only evaluates PREPARE and REPORT in `lazyFinish`, not the SETUP confirmation barrier. No deadline exists in SETUP, so the match remains there indefinitely unless someone posts another confirmation. This is distinct from the intended no-traffic lazy behavior: there is ongoing polling.

**Smallest fix:** On an authenticated SETUP poll, renew the caller and re-evaluate the connected-seat confirmation barrier under the same transaction, using the same finalization logic as `/start`. Test disconnect at 9,999/10,000 ms and concurrent poll/confirm/reconnect.

### R03-02 — bug: successful gameplay actions are not heartbeats

**Location:** `server/src/app.ts:343-363`, `server/src/app.ts:398-420`, `server/src/app.ts:518-545`; `server/src/pvp-barrier.ts:6-17`.

A's last state poll is t=0; at t=10,000 ms A successfully saves a draft but `last_seen_at` is unchanged. If B is Ready and the barrier locks before A's Ready arrives, A is classified disconnected and their saved draft is replaced by NPC decisions, despite their recent authenticated action. Setup confirmation and Ready also do not renew the lease; a Ready commitment itself remains human-controlled even when disconnected. Room GET and state GET do renew; ACK renews when acknowledging the current REPORT. Report GET and content GET do not renew.

**Smallest fix:** Renew the acting member inside the same transaction as accepted setup/draft/Ready actions, before checking connectivity; explicitly specify the deadline ordering so a late action cannot revive an already locked round. Decide whether report/content reads count as presence and test each route at the exact lease boundary.

### R03-03 — bug: a saved draft can be erased after refresh before Ready

**Location:** `apps/web/src/api/draft.ts:63-78`, `apps/web/src/api/draft.ts:93-98`, `apps/web/src/api/draft.ts:111-117`, `apps/web/src/App.tsx:107-124`.

A saves a nonempty draft, then Ready fails before reaching the server, or the user refreshes in the gap between save and Ready. Successful save already deleted the session-storage copy. On reload the editor loads an empty draft, and clicking Ready saves that empty draft over the server's previous one before sending Ready. The user's valid decisions are lost; this is not just a stale display. A lost Ready response may instead have committed Ready, so the client must first check current seat status.

**Smallest fix:** Retain the local draft until Ready is confirmed or the round changes, or restore the caller's saved server draft through an owner-only API before allowing replacement. Test failed Ready, refresh and lost-response/committed-Ready cases.

### R03-04 — bug: REPORT waits unnecessarily after its last blocker disconnects

**Location:** `server/src/app.ts:193-201`, `server/src/app.ts:222-230`, `server/src/app.ts:451-467`.

At t=1 s A acknowledges while B is connected and has not acknowledged. B disappears and its lease expires at t=10 s. A keeps polling, but `lazyFinish` invokes `advanceReport` only at the 30-second deadline, so A waits until timeout even though all connected humans have acknowledged. A second ACK happens to re-evaluate the barrier, but the normal UI prevents repeatedly acknowledging.

**Smallest fix:** Re-evaluate `advanceReport` under its existing transaction on REPORT polling, including before the deadline, after the polling member's heartbeat. Test disconnection and simultaneous ACK/poll at the timeout.

### R03-05 — risk: background throttling and retry backoff cause NPC takeover

**Location:** `apps/web/src/api/useMatch.ts:26-30`, `apps/web/src/api/useMatch.ts:43-59`; `server/src/pvp-barrier.ts:6-17`.

A tab throttled to a one-minute timer cadence stops sending the nominal 2-second polls. At 10 s its lease expires, and at the 30-second PREPARE deadline an unready seat receives NPC commands rather than its saved draft. Network errors can also back off polling to 16 s. This follows the current lease policy, but an apparently open tab is not a reliable signal of presence. A previously Ready draft remains committed.

**Smallest fix:** Tell players that backgrounding or connection loss can cause takeover and refresh promptly on visibility/focus return. If background participation must remain human-controlled, agree a different presence/lease policy; faster nominal polling alone cannot guarantee it.

### R03-06 — bug: overlapping state responses can roll the UI backward

**Location:** `apps/web/src/api/useMatch.ts:15-32`, `apps/web/src/api/useMatch.ts:62-75`.

A poll returns a PREPARE snapshot but is delayed in transit. A separate deadline or manual refresh returns the newer REPORT first; the older response then unconditionally replaces state and can show stale actions until a subsequent poll. An older failure can likewise overwrite a newer successful connection state.

**Smallest fix:** Discard stale responses and errors using request ordering and/or monotonic match version with appropriate match identity checks. Test deliberately reordered responses across phase changes.

### R03-07 — risk: Ready idempotency history disappears after the round

**Location:** `server/src/app.ts:193-200`, `server/src/app.ts:407-419`.

A submits Ready for round 1 with key K and payload P. Advancing resets `ready_round`; a delayed round-1 retry with K and a different payload then bypasses the mismatch check and receives A's existing report. A subsequent round also overwrites the stored key/payload. This does not re-resolve the round or leak another seat's report, but violates the documented same-key/same-payload retry guarantee.

**Smallest fix:** Store and check Ready key and payload by match, round and company for as long as retries are supported. Test changed-payload retries after advancement and after the next Ready.

### R03-08 — bug: reconnect does not restore the owner's pending setup pick

**Location:** `server/src/app.ts:107-118`, `server/src/app.ts:353-359`, `apps/web/src/screens/setup/index.tsx:14-15`.

A confirms a selection while B is still choosing and reloads. The selection is stored in `room_seats`, but the owner projection still uses the unfinalized company; the setup screen therefore cannot restore A's confirmed selection. Confirmation may be changed before finalization (existing test `server/test/pvp-round.test.ts:80-86` explicitly exercises that behavior), so a second tab can also replace it. This review does not assume confirmation is intended to be immutable.

**Smallest fix:** With coordinator approval for any DTO change, return only the caller's own saved pick and restore the selection and waiting/confirmation state; preserve masking of other seats' picks. Make any ability to change a confirmed pick explicit.

### R03-09 — nit: finished room links do not return to the final match

**Location:** `apps/web/src/screens/lobby/LobbyGate.tsx:48-51`.

A player returns to an old `?room=` link after FINISHED. Only SETUP and ACTIVE redirect to the match, so they remain in the lobby rather than reaching the final result. **Smallest fix:** redirect FINISHED room members to their match as well.

## Race, secrecy and liveness assessment

- **Two Ready / deadline / GET:** PvP mutations and lazy resolution re-read state under `BEGIN IMMEDIATE`; `round_results` has unique `(match_id,round)`, `round_reports` unique `(match_id,round,company_id)`, and ledger entries a primary key (`server/src/app.ts:85-92`, `:173-190`, `:203-219`, `:402-424`). A resolver failure rolls back; the PvE empty-command fallback is not used for PvP. No static path to duplicate resolution or reports identified. PvP draft rechecks expiry before and after validation inside its transaction (`:522-545`). These observations are not proof under multi-process contention; run boundary and failure-injection tests.
- **ACK versus deadline / two host tabs:** ACK and lazy REPORT advancement lock and re-read phase/round (`server/src/app.ts:222-230`, `:451-468`); the first transition prevents a second next-week start. Room start also re-reads status under lock (`server/src/app.ts:318-341`). Same-seat setup changes before finalize are permitted, so two host tabs can overwrite the host's own selection; see R03-08 rather than treating this as a proven cross-seat race.
- **Lease and setup reconnect:** `isConnected` uses strict `< 10,000 ms` (`server/src/pvp-barrier.ts:6-9`). A state/room heartbeat committed before the setup or round lock is included; a reconnect serialized after it cannot retroactively change the lock. At exactly 10,000 ms the old lease is expired. The missing action heartbeat is R03-02; setup's missing poll re-evaluation is R03-01.
- **Secrecy:** SETUP competitor region/category fields are masked; draft and private-report reads are keyed to the authenticated company (`server/src/app.ts:107-123`, `:169-171`, `:487-493`, `:522-545`). Room view shows human seat names/status, not other picks or owner IDs (`server/src/rooms.ts:10-20`). No concrete cross-seat private draft, report, or pre-finalization pick leak identified in the reviewed responses; not a penetration-test guarantee. Review all errors and retries again when contracts or routes change.
- **No traffic / FINISHED:** No worker advances deadlines without requests; this is the plan's explicit lazy behavior, not a wall-clock guarantee. Resolution sets FINISHED and room FINISHED atomically on the last week (`server/src/app.ts:187-190`). A null REPORT deadline blocks `advanceReport` (`:193-196`), but normal resolution writes it atomically and startup repairs existing null PvP REPORT deadlines (`:97-100`); no normal path creating a null deadline was identified.
- **Coverage inspected, not run:** `server/test/pvp-e2e.test.ts:74-115` exercises simultaneous Ready injection, stored rows and replay; `server/test/pvp-round.test.ts:80-190` covers private picks, takeover, and a deadline; `server/test/pvp-ack.test.ts:62-103` covers ACK and timeout. Add the exact disconnect/reconnect, tab, stale-response and refresh cases above; tests do not establish real multi-process or browser behavior.

## R01 status

Status addresses the original finding, with remaining limitations stated explicitly; deployment configuration was not verified.

| ID | Status | Evidence / remaining gap |
|---|---|---|
| F01 | fixed | PvP routes bind the acting company and `/next` rejects PvP; `server/src/app.ts:126-131`, `:347-363`, `:402-424`, `:470-475`, `:522-545`. Separate reconnect and liveness issues are above. |
| F02 | partly | Per-IP creation limits no longer depend on cookie (`server/src/app.ts:79-80`, `:246-249`, `:267-275`); no global persistent-storage admission cap or cleanup. |
| F03 | partly | Production uses strict `__Host-owner`, Secure and no Domain (`server/src/app.ts:60-63`, `:235`); exposed non-production HTTP lacks that protection, and no existing-cookie migration is provided. |
| F04 | partly | Origin hook exists (`server/src/app.ts:66-72`), but accepts absent Origin and compares fallback host rather than full configured origin. Validate proxy/Host handling and deployment policy. |
| F05 | partly | Bounded owner, IP and global failure limiters (`server/src/app.ts:81-83`, `:286-305`, `server/src/limits.ts:1-23`); invalid and successful joins are not charged, and budgets are process-local. Knowing an invite still permits multiple bearer identities. |
| F06 | fixed | Authenticated state and room polling renew leases (`server/src/app.ts:311-317`, `:381-387`). Other action routes and background throttling remain R03-02/R03-05. |
| F07 | partly | PvP draft and Ready recheck time inside their transactions (`server/src/app.ts:402-420`, `:522-545`); the originally reported PvE transactional deadline gap remains (`:438-445`, `:555-564`). |
| F08 | fixed | PvP uses `finishPvp` without empty-command fallback and rolls back errors (`server/src/app.ts:173-190`, `:203-219`). |
| F09 | fixed | Public content projection and schema omit `eventRules` (`packages/content/src/public.ts:3-7`, `packages/contracts/src/api.ts:65-68`). |
| F10 | partly | Planner is opt-in (`server/src/main.ts:13-17`, `server/src/app.ts:501-515`); if remotely enabled it still lacks tester authorization and caller quota. |
| F11 | partly | Worker now has a finite deadline and termination (`server/src/plan-worker.ts:10-40`); an abandoned request does not immediately cancel the job. |
| F12 | fixed | Common fixed-message error handler covers uncaught paths (`server/src/app.ts:73-78`); raw exception logging in locally caught failures still needs operational redaction review. |

## Fix before the PvP playtest

1. **R03-01:** make SETUP progress after a disconnected blocker; test the reconnect/confirm boundary.
2. **R03-02 and R03-05:** renew active actions transactionally and clearly communicate background-tab takeover; agree any lease-policy change before implementing it.
3. **R03-03:** preserve/recover saved drafts across refresh and failed or ambiguous Ready.
4. **R03-04 and R03-06:** re-evaluate REPORT on connectivity changes and prevent stale client responses from regressing phases.
5. **R03-07 and R03-08:** retain round-scoped Ready idempotency and restore the caller's own pending setup selection; coordinate any contract change.
6. **For remote playtests:** configure and verify production cookie, Origin and trusted proxy behavior; restrict anonymous creation/invitations and storage growth; leave remote dev tools disabled unless separately authorized (R01 F02–F05/F10).
