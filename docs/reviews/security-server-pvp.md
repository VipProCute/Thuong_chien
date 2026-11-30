# R01 — server security and correctness review

Date: 2026-11-30. **Read-only review; no application code changed.**

## Scope and method

Reviewed the working-tree versions of `server/src/app.ts`, `server/src/rooms.ts`, `server/src/plan-worker.ts`, `server/src/main.ts`, and the room/owner DTOs in `packages/contracts/src/api.ts`, against `docs/PLAN-PVP.md` and GDD §10.5. Traced relevant command routing, report generation, public-content filtering, plan execution, and existing server tests. The lobby implementation is unmerged; line references describe the source inspected, not only committed code. HEAD observed during review: `8e83fd161b89eb9a7b35e8d34381013f690a17eb`.

**Tests: none, review only.** Findings are supported by static control/data-flow inspection; browser attacks, concurrency, load, and deployment configuration were not exercised. The security-review skill could not initialize because this checkout lacks `origin/HEAD`; direct source review proceeded instead.

**Disposition: lobby-only work is not approval for playable PvP or public invitations.** T91 explicitly defers per-seat gameplay to T89/T92/T93. Finding F01 is an unsafe integration boundary in the current tree, not a claim that T91 was tasked with implementing all those features. Keep legacy PvE behavior intact while fencing unfinished PvP paths.

## Findings

### F01 — High: legacy PvE mutations can control every human seat in a PvP match

**Locations:** `server/src/app.ts:253-267`, `server/src/app.ts:285-310`, `server/src/app.ts:314-326`, `server/src/app.ts:355-375`; supporting routing at `packages/sim-core/src/run-round.ts:7-29`.

**Failure scenario:** Two humans join and the host starts the room into SETUP. The host can then call the existing match `/start`: authorization accepts the host, there is no PVP mode guard, and `setupPicks` applies the host's region/category to every `PLAYER`. The host's saved `SET_PRICE_INDEX` draft is subsequently passed to `roundCommands`, which validates/applies the same list for every `PLAYER`. Host Ready immediately resolves everybody's round without a per-seat Ready barrier; host `/next` advances everybody without report acknowledgements. The other human cannot submit their own draft through these host-only routes. Thus company-scoped state reads do not imply company-scoped authority. Room status also remains SETUP after these legacy phase transitions.

**Smallest immediate fix:** Reject PVP on legacy match `/start`, draft, Ready, and `/next` until company-keyed setup/command routing and the Ready/report barriers are integrated. Fence the expired-round `lazyFinish` path as well: a guest's permitted state GET must not invoke the legacy PvE resolver on a PVP match. The complete fix is membership → bound company on every gameplay route, separate human inputs, private setup confirmation, and authoritative Ready/report barriers under T89/T92/T93. Do not merely broaden `owned()` to admit all room members: current draft/report defaults would then operate on or return the first human's private data.

### F02 — High: room/match creation limits can be reset by omitting the cookie

**Locations:** `server/src/app.ts:145-147`, `server/src/app.ts:156-172`, `server/src/app.ts:177-192`.

**Failure scenario:** A client repeatedly creates rooms or PvE matches without retaining `Set-Cookie`, or changes its supplied owner value. Each request obtains a fresh identity, so the 20-per-owner cap never applies across requests. Room/seat rows and full match snapshots persist without an expiry/cleanup path in the reviewed code. Starting attacker-owned rooms additionally generates eight-company states. The existing cap therefore does not bound anonymous storage growth or synchronous creation work.

**Smallest fix:** Add a bounded creation rate limit/quota keyed independently of the bearer cookie, plus an overall admission/storage bound for anonymous rooms/matches. An ingress limit can be a short-term measure without adding a dependency. If using client IP, configure the actual trusted proxy chain rather than trusting arbitrary forwarding headers. Retain the per-owner cap as an additional limit, not the primary abuse control.

### F03 — Medium, deployment-dependent: an injected owner cookie can fix a victim's identity

**Locations:** `server/src/app.ts:55`, `server/src/app.ts:145`, `server/src/app.ts:160`, `server/src/app.ts:180`, `server/src/app.ts:198-199`.

**Failure scenario:** An attacker controlling a same-site sibling subdomain can plant a parent-domain cookie named `owner` with an attacker-known value before the victim's first visit. The parser accepts that value and room/match creation binds ownership to it; the server then reissues the same value as a host-only cookie. The attacker can use the known bearer to access subsequently created rooms/matches once their IDs are known, including obtaining host views. The parser also accepts arbitrary-length/prefix-matched alphanumeric values rather than exactly the generated 32-character hex token. `HttpOnly` on the server's cookie does not prevent a sibling from creating a separate domain cookie with the same name.

**Smallest fix:** In HTTPS deployments use a `__Host-`-prefixed owner cookie with `Secure; HttpOnly; Path=/` and no Domain, and parse only the protected cookie name with an exact token format. Do not retain an unrestricted legacy-cookie fallback that defeats the prefix. Treat local HTTP compatibility and any identity migration explicitly; do not rotate established room identities on every request and strand existing seats.

**Boundary:** No arbitrary remote session takeover was demonstrated. This requires cookie injection, such as control of a sibling origin; the reviewed host-only cookie alone does not grant that ability. Setting a fresh cryptographically random cookie before a failed join is **not, by itself, session fixation**. The actual issue is accepting/reissuing an attacker-planted bearer identity.

### F04 — Medium, deployment-dependent: SameSite=Lax is not an Origin check

**Locations:** `server/src/app.ts:145`, `server/src/app.ts:229-251`, `server/src/app.ts:314-327`; no Origin/CSRF hook in `buildServer`.

**Failure scenario:** A malicious same-site sibling origin knows a room/match ID, for example because its operator is an invited participant. It submits a simple browser form POST to the host's `/api/rooms/:id/start` or `/api/matches/:id/next`. Both routes accept requests without a JSON body. SameSite=Lax still sends cookies on same-site, cross-origin requests, and no Origin check or CSRF token rejects the request. CORS prevents reading the response, not performing these form mutations.

**Smallest fix:** Before cookie-authenticated mutations, enforce the configured application Origin and/or a proper CSRF token. Define treatment of absent Origin/non-browser clients explicitly; do not derive the trusted origin from an unchecked Host or forwarding header. Apply the policy consistently to room and match mutations, not just JSON-bodied endpoints.

**Boundary:** An ordinary cross-site form POST does not automatically bypass an explicitly Lax cookie. The concrete scenario above is same-site but cross-origin; absence of CORS headers is not a mitigation for it.

### F05 — Medium: invite-attempt limiting trusts a freely replaceable cookie and has no global bound

**Locations:** `server/src/app.ts:176`, `server/src/app.ts:195-219`.

**Failure scenario:** After ten failures, a client drops or changes `owner` and immediately gets another ten attempts. Syntax-invalid bodies are rejected before this limiter, and successful joins are not charged. The failure map can accumulate arbitrarily many cookie keys within its one-minute window; every well-formed join scans the entire map for expiry. This permits unbounded guessing traffic and increasing limiter memory/scan cost despite the apparent ten-attempt rule. A client already knowing an invitation can likewise occupy multiple seats using fresh identities; one cookie per seat is not one verified person per seat.

**Smallest fix:** Put a bounded attempt limiter before join processing, keyed at least by a trusted network identity with a global budget; use a bounded store and expiry strategy that does not scan all identities on every request. Keep a per-owner limit as an extra signal. For multiple server instances use a shared or ingress-enforced limit. Count attempts independently of receiving or reusing the response cookie.

**Boundary:** The eight-character, 32-symbol cryptographic invitation has 40 bits of entropy. Bypassing the limiter is verified from the code; recovery of an actual invite by brute force was not demonstrated. Preventing one person with a known invite from posing as multiple people ultimately needs stronger identity/admission policy.

### F06 — Medium: active state polling does not renew the room connection lease

**Locations:** `server/src/app.ts:221-227`, `server/src/app.ts:269-274`, `server/src/rooms.ts:15`.

**Failure scenario:** A guest polls their authorized match state every two seconds but does not also poll the room endpoint. At ten seconds after joining or their last room GET, a host room GET reports the guest disconnected. Match-state requests never update `last_seen_at`. This contradicts the plan's promise that authenticated room **or state** polling renews the lease, and would cause incorrect NPC takeover/Ready-barrier membership if the forthcoming round implementation trusts this data.

**Smallest fix:** Renew the authenticated member's lease on successful state polling too. In the forthcoming lock transaction, reread membership/lease/Ready state using the injected clock before choosing human versus NPC control. Do not treat room `connected` output as authoritative input supplied by the client.

**Boundary:** Current code reports a false disconnected status; NPC takeover itself is not yet implemented here. This is an integration prerequisite, not an observed takeover in the current tree.

### F07 — Medium: draft/Ready acceptance does not recheck the deadline at the lock boundary

**Locations:** `server/src/app.ts:292-307`, `server/src/app.ts:365-375`; contrast `server/src/app.ts:129-136`.

**Failure scenario:** A draft's `lazyFinish` check sees `deadline - 1 ms`. Command validation or other synchronous work crosses the deadline before `BEGIN IMMEDIATE`. The transactional recheck tests phase/round/version but not `deps.now() >= phaseDeadline`, so the new draft is saved after the lock deadline and may determine the result. Ready similarly checks expiration before opening its mutation transaction and does not recheck the clock inside. No concurrent JavaScript execution is needed: elapsed real time between the two checks suffices.

**Smallest fix:** Inside the transaction reread state, deadline, the caller's membership/lease, and saved drafts. Enforce expiry before accepting the new draft or committing Ready. If expired, resolve from previously committed inputs and reject the late write. The existing in-transaction deadline check in `lazyFinish` is the appropriate pattern; do not recursively open another transaction from a deadline handler.

### F08 — Medium: the resolve fallback silently discards committed commands for PvP

**Locations:** `server/src/app.ts:102-124`, especially `server/src/app.ts:110-114`.

**Failure scenario:** A round with a nonempty host draft reaches `finish` and command routing, resolution, or report validation throws. The catch retries with `run([])`, bypassing `roundCommands` entirely: both human and NPC commands are removed, and the altered result is committed. This is an intentional PvE recovery behavior, but PVP currently takes the same path. An engine failure can therefore erase the round's decisions instead of atomically failing. There is no evidence that a particular valid client command reliably triggers the failure; the loss behavior on an exception is explicit in the code.

**Smallest fix:** For `cfg.mode === 'PVP'`, rethrow and roll back; return a fixed error and leave committed drafts available for retry. Preserve the existing PvE fallback unless its owner separately approves changing it. When per-seat Ready is added, persist/replay the actual committed inputs rather than replacing them on failure.

### F09 — Medium: the public-content boundary exposes hidden event-scheduling rules

**Locations:** `packages/contracts/src/api.ts:65-68`, `server/src/app.ts:170`, `server/src/app.ts:276-282`; supporting filter at `packages/content/src/public.ts:3-7` and current data at `packages/content/src/an-phu-m1.ts:636`.

**Failure scenario:** Creating a normal PvE match or reading its content returns `eventRules`, because both the strict public schema and `publicContent()` remove only `cohorts`, `market`, and `events`. The current rules expose first event week 4, event gaps of 3–5 weeks, and warning accuracy 7000 bps. A player can infer hidden event timing windows and calibrate warning reliability before receiving in-game news. Strict response parsing accepts this because the private field remains in the allowed shape. The existing news test explicitly treats `eventRules` as secret (`server/test/news.test.ts:119-122`), but that test was not run during this review.

**Smallest fix:** Coordinator-approved contract/content change: exclude `eventRules` from both the public-content runtime schema and the content projection/type. Keep public seasons/calendar data. Add an explicit assertion on create and content-route responses, rather than relying only on state/report news checks.

**Boundary:** This leaks scheduling parameters, not the seed, selected event identities, or an entire live match's future event schedule.

### F10 — Medium, conditional on enabling remote dev tools: the plan route has no tester authorization or caller quota

**Locations:** `server/src/main.ts:13-16`, `server/src/app.ts:338-352`.

**Failure scenario:** An instance with unset/non-production NODE_ENV is exposed through a tunnel/proxy or an external HOST, or production explicitly enables `TC_DEV_TOOLS=1`. Any caller can run a valid plan of up to 200 seeds × 12 weeks plus checks/projections, and submit another after it completes. The busy flag prevents concurrency, not continuous occupation. The same endpoint distinguishes unknown `forceEventId` values and simulates known hidden events, creating a content-existence/economic-outcome oracle for non-testers.

**Smallest fix:** Make dev-tool registration explicit opt-in instead of defaulting on outside production. Require server-validated tester authorization and a quota/cooldown for any remotely reachable instance; otherwise keep it network-local and disabled on the PvP testing service. Removing only the event error detail does not remove the simulation oracle.

**Boundary:** Default binding is loopback; NODE_ENV=production without TC_DEV_TOOLS=1 disables registration. This is not evidence that a production deployment currently exposes the route. Plan execution uses independent simulations, not a live match's seed/state, so it is not a demonstrated live-match future-event oracle.

### F11 — Low: plan workers have no deadline or cancellation path

**Locations:** `server/src/plan-worker.ts:10-25`, `server/src/app.ts:351-352`.

**Failure scenario:** A caller starts an expensive valid plan and abandons the request. The worker continues and `planRunning` remains set until it returns/errors/exits. An upstream HTTP timeout does not terminate it. If execution ever stalls, the promise has no application-level deadline and further plans remain blocked.

**Smallest fix:** Give worker jobs a finite execution deadline; terminate/reject on expiry and clear the timer on every completion path. Where abandoned jobs should be cancelled, connect genuine request cancellation to the same cleanup mechanism. Route `finally` must still release the busy flag.

**Boundary:** Current harness loops are bounded; no infinite-loop request or permanently hung worker was identified. This is a resource-lifecycle hardening gap, lower priority than restricting who can invoke the planner.

### F12 — Low: some exception paths bypass the fixed API error envelope

**Locations:** `server/src/app.ts:221-227`, `server/src/app.ts:329-334`, `server/src/app.ts:355-370`; unguarded BEGIN at `server/src/app.ts:257` and `server/src/app.ts:318`.

**Failure scenario:** A resolver failure reached through a new draft's `lazyFinish`, a SQLite failure during room polling, or stored-report parsing failure escapes the route's local fixed-message handler. There is no application error handler in `buildServer`; Fastify's default error response can expose the exception message, for example a table/constraint detail, instead of the documented `{ error: { code, message } }` envelope. In contrast, the same resolution failure through GET state/Ready receives a fixed message. This requires an underlying failure; no secret-containing production error response was captured.

**Smallest fix:** Enclose the whole relevant route operation in its fixed-error boundary, or install a common error handler that emits a fixed safe response and performs secret-safe internal logging. Do not send raw SQL, Zod exception details from internal output validation, or arbitrary exception messages to clients. BEGIN failures should be caught too; rollback only if a transaction was actually acquired.

## Route-by-route authorization and response assessment

| Surface | Current check/projection | Assessment |
|---|---|---|
| POST matches / rooms | Creates or reuses cookie identity; strict body schemas | No client seed/config override; anonymous creation quota bypass is F02. |
| POST rooms/join | Invite-hash lookup; transactional member/capacity check | No returned invite for guests; replaceable-cookie limiter is F05. A failed join can set a cookie, but does not grant a seat. |
| GET rooms/:id | Membership before response/lease update | Only safe seat name/status booleans and host-only invite; no owner IDs, picks, drafts, or finance returned. F06 concerns state polling, not this renewal path. |
| POST rooms/:id/start | Member, then host, then status checked inside transaction | Outsider 404; seated non-host 403; SETUP retry is idempotent. F01 concerns subsequent match routes. |
| GET match state | PvE owner or room membership; company selected from seat binding | Financial rows/inventory filtered to that company; SETUP rival picks masked. No arbitrary company ID accepted from the client. The deadline side effect still reaches legacy finish (F01). |
| GET match content | Host/PvE owner only | A guest currently receives 404, not another seat's content. Hidden `eventRules` still leak through allowed content responses (F09). |
| POST match start | Host/PvE owner only | Does not protect a guest's setup choice from the host (F01). |
| PUT draft | Host/PvE owner only; first company | Stored retry response is authorized before retrieval. Guest drafts are unavailable; do not broaden access without company-scoping storage/retries (F01). |
| POST Ready | Host/PvE owner only; first company/report | No current guest report leak because guests are denied. Per-seat Ready/idempotency is absent; the supplied Ready key is not persisted/compared. Round uniqueness, not key/payload binding, currently supplies retry safety. |
| POST next | Host/PvE owner only | Guests denied, but host can skip everybody's REPORT; no report-ack route/deadline (F01). |
| GET report | Host/PvE owner only; one report per match/round | Host gets the first human's own report. Engine `reports` output is not persisted/selected. Before admitting guests, add `(match, round, company)` storage and assert report.companyId against the binding on reads and Ready retries. |
| POST dev/plan | Optional registration, strict request/result parsing, no auth | Independent worker; no match DB access. Access and lifecycle issues are F10/F11. |

No outsider/cross-match read or write bypass was identified in the inspected identity checks, assuming an uncompromised owner bearer. This is not a test result or a guarantee for unimplemented per-seat routes.

## Transaction and race audit

- **Room create:** capacity quota rejection explicitly rolls back; inserts and response validation precede COMMIT; catch rolls back.
- **Room join:** lookup, count, duplicate-owner handling and seat insert are under one BEGIN IMMEDIATE. All explicit rejection branches roll back through `rejectJoin`; exceptions roll back. Unique `(match,owner)` and `(match,company)` constraints provide additional protection.
- **Seat numbering:** `player_${seats.length + 1}` is safe for the present append-only lifecycle. There is no leave/delete route in the reviewed code, so a collision after leave is **not a current reproducible defect**. If leave is added, allocate an unused/stable company ID rather than deriving it from count.
- **Room start:** host/status reread and match insertion are in one transaction. Repeated SETUP start commits without reinserting; exceptions roll back. No duplicate-start path was identified.
- **Lazy finish:** state and deadline are reread under the transaction; both resolution and result/ledger writes roll back on exception. Its commands remain first-company-only and fallback remains unsafe for PvP (F01/F08).
- **Ready:** result uniqueness and transactional state/version checks protect existing PvE-style single resolution. Explicit conflict returns roll back; the primary resolved response is validated before COMMIT. This is not a multi-seat Ready/deadline barrier. Deadline acceptance gap: F07.
- **Draft:** conflict returns roll back; write/state update and COMMIT share the transaction. Validation is before the transaction and expiry is not rechecked inside (F07). Exceptions before the local try are F12.
- **Match start / next:** explicit early-return branches COMMIT or ROLLBACK; their transactional catches attempt rollback. Successful response projection occurs after COMMIT, so a later output-validation error cannot undo that already committed transition. No transaction left open by an explicit early return was identified. BEGIN failures outside try are covered by F12, not falsely described as leaked open transactions.
- **Reports:** only one `round_results` row/report is stored per match/round even though the current engine can generate separate reports. Do not solve guest access by returning that shared report.

## Validation, secrecy, and determinism notes

- Room inputs use strict bounded Zod schemas; display names are trimmed and bounded. SQL inputs are parameterized. Room outputs validate the host-only invite rule and exactly one `you` seat. No arbitrary game URL/code execution path was identified.
- Owner state response validation checks company-scoped private rows and balances. Current `CompanySchema` contains no owner token, and room bindings stay outside the simulation snapshot. Future Company contract changes must preserve this exclusion.
- New match seeds and invite symbols use Node cryptographic randomness. Create schemas do not accept a seed, NPC model override, client clock, or arbitrary simulation config. No direct client seed/NPC-decision override was identified beyond the cross-seat command authority in F01.
- State news uses current-round `newsFor`; one-round-ahead warnings and next-week report news are intentional public mechanics, not blanket future-event leaks. Private seed, full event schedule, replay commands and full snapshots are not serialized by the inspected state/report responses. Public content's distinct metadata leak is F09.
- `host_invite` is stored plaintext deliberately under the T91 shortcut. The hash does **not** make a database/backup compromise harmless: it also exposes bearer owner IDs and the plaintext invite. Protect the DB/backups and restrict filesystem access; no DB-exfiltration path was identified in this review.
- No explicit cookie/invite/body logging was found in the room handlers. `failed()` and the resolve fallback pass raw exceptions to logging, so future logger configuration should redact secret-bearing error data; no actual secret log entry was demonstrated. Infrastructure logging, backup policy, dependency audit, TLS/proxy behavior, browser output escaping, and production account authentication were not verified here.
- Existing tests were read for intent, not run. Room tests cover basic membership, duplicate join, cap, first-company separation and lease expiry through room GET. They do not establish cross-seat gameplay/report secrecy, Origin enforcement, cookie rotation-resistant limiting, or Ready/deadline concurrency correctness.

## Ranked top 5 — fix before PvP testing

1. **Fence legacy PvE execution on PVP immediately, then integrate per-seat setup/drafts/Ready/reports/acknowledgements and state heartbeat renewal** — F01/F06; T89/T92/T93. Do not test a purported human-versus-human match whose host can choose both sides' actions. Include distinct-private-data checks on normal and retry responses.
2. **Add abuse limits independent of the owner cookie, with bounded admission/storage and bounded limiter state** — F02/F05. Cover anonymous room/match creation and invite attempts before exposing invitations outside a trusted local group.
3. **Enforce Origin/CSRF protection and isolate the production bearer cookie against domain-cookie injection** — F03/F04. Verify same-site cross-origin form POSTs and invalid/failed joins as well as normal JSON requests; explicitly preserve existing reserved identities during migration.
4. **Make deadline decisions and failure recovery atomic for PvP** — F07/F08. Reread inputs/time inside the lock, preserve Ready commitments, and roll back rather than committing an empty-command retry. Exercise simultaneous Ready/deadline, just-before/after-deadline writes, and resolver failure without duplicate ledger/results.
5. **Close information/resource side channels on the testing service** — F09/F10/F11/F12. Hide eventRules through a coordinator-approved public-content contract change; keep the dev planner disabled or tester-authorized with quotas/deadlines; normalize uncaught errors. Recheck deployment configuration before remote testing.
