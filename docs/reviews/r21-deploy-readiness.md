# R21 — Render deployment readiness review

**Date:** 2026-12-05  
**Scope:** read-only review of the current checkout; only this report is changed.  
**Verdict:** **not ready for a first public Beta deployment as committed.** Fix the Blueprint/static routing blockers and obtain the missing deployment evidence before sign-off. Successful local compilation is not deployment approval.

## Evidence and limits

Reviewed contracts first, then `render.yaml`, root/workspace manifests and lockfile, `.node-version`, server startup/configuration, authentication/mail/origin handling, persistence initialization, API/static client integration, PvP polling, content loading, and the deployment/runbook/acceptance documents. Relevant tests were inspected as source; only the commands below were executed as verification.

Local runtime: `node --version` → `v25.0.0`.

| Command | Result / summary |
|---|---|
| `npm run build -w apps/web` | PASS: `✓ 237 modules transformed.` / `✓ built in 1.81s`. Vite warns about a chunk larger than 500 kB. |
| `npm run typecheck` | PASS, exit 0: all seven workspace `tsc -p . --noEmit` invocations completed without diagnostics. This script has no aggregate summary line. |
| `npm test -w server -- --no-file-parallelism test/postgres.test.ts` | `Test Files  1 passed (1)` / `Tests  2 passed | 7 skipped (9)`. `TC_TEST_PG_URL` was not configured; the seven real PostgreSQL cases skipped. **This is not a PostgreSQL integration pass.** |

`npm ci` and the production start command were **not run**: the task permits the checks above, not reinstalling dependencies or starting a deployment. Consequently a clean-checkout Linux install/start remains unverified. Render Blueprint validation, current provider documentation/prices, real proxy behavior, DNS, Resend delivery, empty managed-Postgres startup, restarts, backups/restores and rollback were not exercised. A provider-documentation fetch was unavailable under the session permissions. Platform configuration findings below are a configuration review, not a claimed Render rehearsal.

## Ranked findings

### Blocker

#### B1 — The static service uses the wrong Blueprint service type

- **Where:** `render.yaml:31`–`34`.
- **Why it matters:** `type: static` is not Render's static-site Blueprint declaration. Static sites are declared as `type: web` with `runtime: static`. The Blueprint cannot be relied on to provision the intended frontend as written, regardless of whether Vite builds locally.
- **Smallest fix:** correct that service declaration before validating/provisioning the Blueprint, or remove the separate static service as part of B2's same-origin serving fix. Validate the final file with Render before provisioning. Platform reference: <https://render.com/docs/blueprint-spec>.

#### B2 — The proposed static-site rewrite is not an API reverse proxy

- **Where:** `render.yaml:35`–`41`; `apps/web/src/api/client.ts:66`–`71`; `apps/web/vite.config.ts:4`–`6`; `server/src/app.ts:336`–`343`.
- **Why it matters:** Render static-site rewrites serve paths within the static site; they are not an external-origin reverse proxy to a Node service. `/api/* → https://tc-api.onrender.com/api/*` therefore does not establish the deployment architecture the client requires. The Vite development proxy exists only during development, and the API currently has no handler for the built frontend. The deployed client always calls relative `/api` URLs, so login and gameplay have no supported route to the API. An external **redirect** is not a substitute: it changes origin, and the current server does not implement credentialed cross-origin CORS.
- **Smallest fix:** deploy the built frontend and `/api` on one Node web service, adding static-asset/SPA serving without swallowing unknown `/api/*` routes. If using this option, build with `npm ci --include=dev && npm run build -w apps/web` so Vite is available even with `NODE_ENV=production`. Alternatively provision a real same-origin reverse proxy. Update `docs/DEPLOY.md:5` and `docs/RUNBOOK.md:28`, which currently repeat the unsupported rewrite assumption. Do not treat changing the hard-coded hostname or adding CORS alone as this fix. Platform reference: <https://render.com/docs/redirects-rewrites>.

#### B3 — Required PostgreSQL and release rehearsal evidence is still absent

- **Where:** `docs/RUNBOOK.md:3`; `docs/RUNBOOK.md:60`–`73`; `docs/ACCEPTANCE.md:155`–`168`.
- **Why it matters:** the runbook explicitly says this is preparation, not rehearsal evidence. This review's PostgreSQL integration cases skipped. There is no new evidence here that an empty Render database initializes, that accounts/sessions and matches resume after a process replacement, or that the selected backup can actually restore. A local build and the two non-live-Postgres tests cannot close those release gates.
- **Smallest fix:** the owner/release engineer must run the permitted PostgreSQL test command against an isolated disposable database with `TC_TEST_PG_URL`, then record a dated/SHA-linked Render staging rehearsal: empty startup, second startup, same-browser email confirmation, existing session and match after restart, two-browser PvP/reconnect, backup restored to a different database, and previous-build rollback against the staging copy. Keep this as an **evidence blocker**, not a claim that the unexecuted SQL has failed. Follow the runbook's explicit approval and disposable-target safeguards.

### Should-fix

#### S1 — Missing production `DATABASE_URL` silently selects ephemeral SQLite

- **Where:** `server/src/main.ts:12`–`15`; `render.yaml:16`–`19`; `docs/RUNBOOK.md:15`.
- **Why it matters:** if the managed-database environment binding is omitted or cleared during manual setup, production creates `server/data/game.sqlite` and can appear to work. No persistent disk is configured. A Render replacement/redeploy can then lose matches, accounts and sessions. A nonempty but invalid PostgreSQL URL fails differently; the dangerous case is the missing/empty value.
- **Smallest fix:** fail production startup when `DATABASE_URL` is missing/empty, before creating a directory or opening SQLite. Keep SQLite fallback for local development; add a startup regression test for the missing-production-DB case.

#### S2 — A content identifier does not preserve the content used by an old save

- **Where:** `packages/content/src/an-phu-beta.ts:240`–`241`, `301`–`304`; `packages/content/src/index.ts:7`–`14`; `server/src/app.ts:142`–`144`, `329`–`333`; `docs/RUNBOOK.md:54`.
- **Why it matters:** saves pin `an-phu-beta` and model IDs, but that identifier resolves to the current code-defined catalogue and its current imported data. There is no per-save content snapshot or content-digest check. Deploying edited economics under the same identifier changes the rules for an existing match's next resolution; deleting an identifier prevents loading its content. Persisted round-state digests do not make content immutable. The runbook correctly warns that rollback compatibility is not automatic, but pinning the string alone is insufficient.
- **Smallest fix:** for any rule/content-changing release, keep the complete old catalogue available under its old identifier and issue a new identifier for new matches; test a representative old save through resume and another round. Preserve referenced old model implementations too. If this is deliberately a disposable Beta reset instead, obtain explicit owner/user approval and document the reset rather than silently reinterpreting existing matches.

#### S3 — Heartbeat and private game GETs lack explicit no-store protection

- **Where:** `server/src/routes/matches.ts:47`–`60`, `122`–`136`; `server/src/routes/rooms.ts:77`–`89`; `server/src/routes/rounds.ts:147`–`167`; `apps/web/src/api/client.ts:66`–`71`.
- **Why it matters:** state/room GETs renew presence and can resolve deadlines; they are not cacheable snapshots. Unlike auth and draft-preview responses, these handlers do not set `Cache-Control: no-store`, and the client does not request `cache: 'no-store'`. A caching layer introduced with the B2 routing fix must not answer a poll without reaching the server: a seat expires after ten seconds, and these responses contain owner-private state/reports. This review did not observe an actual cache leak; the missing cache policy is the deployment risk.
- **Smallest fix:** set `Cache-Control: private, no-store` on authenticated/owner-specific API responses and bypass proxy/CDN caching for `/api/*`; use `cache: 'no-store'` for heartbeat/state polling as defense in depth. Keep intentionally cacheable public content separate. Verify repeated staging polls reach the API and do not receive cached responses.

#### S4 — Health remains green after a runtime database outage

- **Where:** `server/src/app.ts:337`; `render.yaml:8`; `docs/RUNBOOK.md:31`–`37`.
- **Why it matters:** startup initialization awaits the database, which is good, but afterward `/api/health` always returns `{ ok: true }`. Lost connectivity, exhausted connections or a failing database can leave Render's configured health check green while login and gameplay fail. The runbook labels this limitation honestly; it does not eliminate it.
- **Smallest fix:** make the deployment readiness check perform a bounded database probe and return non-2xx on failure, or add a readiness route and point Render at it. Keep a separate cheap liveness route if needed. Do not send real email on every health probe.

#### S5 — Operational error logging is disabled, including mail failures

- **Where:** `server/src/app.ts:54`–`56`, `82`, `89`–`93`; `server/src/routes/auth.ts:35`–`42`; `docs/RUNBOOK.md:56`–`58`.
- **Why it matters:** Fastify is constructed without a logger, so its default logger is disabled. The `app.log.error` calls do not provide the promised application error signal. Resend sends asynchronously, and failure deliberately still yields a generic 204; with logging disabled an invalid sender/key or provider outage can look like successful requests with no delivered links. Render request metrics cannot identify these mail failures from status codes.
- **Smallest fix:** enable a minimal sanitized operational logger/metric for database, resolution and delivery failures. Do not turn on unredacted request logging: never log cookies, authorization, database URLs, email contents or login query tokens. Add a failure-path test asserting a useful error event without secret values, and align the runbook with what is actually observable.

#### S6 — Login secrets travel in URLs visible to infrastructure

- **Where:** `server/src/auth.ts:30`–`37`; `apps/web/src/api/client.ts:106`–`107`; `apps/web/src/screens/login/LoginGate.tsx:15`–`30`, `69`–`77`; `apps/web/index.html:3`–`8`.
- **Why it matters:** the email link sends the complete one-time token to the static/web edge as `?confirm=…`; inspection sends it again as `?token=…`. The frontend retains it in the address bar after confirmation, and there is no explicit no-referrer policy. The production Resend wrapper suppresses provider errors correctly, but that does not prove secrets never reach access logs, URL history or same-origin referrers. Tokens are nonce-bound and short-lived, so a token alone is not sufficient for login; it should nevertheless remain secret. No actual external log disclosure was observed in this review.
- **Smallest fix:** use a URL fragment for the mailed token and a POST body for inspection, retain the token only in component memory, and remove it from browser history immediately after capture. Set `Referrer-Policy: no-referrer` on login pages and verify edge/proxy logs do not record sensitive query values, including the legacy verification endpoint. At minimum configure log redaction and history/referrer handling before claiming the no-secret-logging requirement is met.

#### S7 — Repository ignore rules do not protect local secret files or backup dumps

- **Where:** `.gitignore:1`–`12`; `docs/RUNBOOK.md:7`, `43`–`50`.
- **Why it matters:** the runbook correctly says not to commit credentials and to protect dumps, but repository ignore rules do not cover `.env`, `.env.*` or PostgreSQL dump files. Creating a local deployment environment file or following the documented `tc-backup.dump` example inside the checkout leaves sensitive artifacts eligible for an accidental broad add. No `.env` examples/files were found in this checkout, and no actual credential leak is alleged.
- **Smallest fix:** ignore local environment files and dump artifacts, exempting any deliberate placeholder-only `.env.example`; preferably write backups outside the checkout. The runbook's existing environment table is adequate as a placeholder reference—do not copy real Render/Resend values into an example. Ignore rules are a guardrail, not a replacement for checking staged changes or rotating leaked credentials.

#### S8 — The exact Node pin is reproducible but not a maintained production runtime

- **Where:** `.node-version:1`; `package.json:16`–`18`; `render.yaml:10`–`11`.
- **Why it matters:** all three pins agree and local verification used that version, but Node 25 is an odd-numbered, non-LTS release whose support window has ended by this review date. Pinning the initial `25.0.0` release indefinitely does not receive subsequent runtime/security fixes. This is separate from whether the application starts successfully.
- **Smallest fix:** the coordinator should approve a maintained, patched runtime and update all three pins together only after deterministic replay/old-save compatibility evidence. Do not silently float the Render version or change the simulation runtime just to make deployment succeed. If the task's Node-25 constraint must remain for rehearsal, record the unsupported-runtime exception and do not present it as the production security baseline. Schedule reference: <https://nodejs.org/en/about/previous-releases>; live provider/runtime availability was not checked here.

#### S9 — Idle PostgreSQL connection errors can terminate the API

- **Where:** `server/src/db.ts:72`–`75`, `93`–`110`.
- **Why it matters:** the pool has no `error` listener. When a database restart, failover or network interruption fails an idle client, `pg-pool` removes that client and emits an `error` on the pool. An unhandled EventEmitter error terminates Node, unnecessarily dropping the API and its PvP heartbeats instead of allowing subsequent requests to reconnect. Normal query exception handling does not handle this event.
- **Smallest fix:** attach a pool error listener that reports a sanitized operational failure without credentials/query values. Add an idle-client failure regression test and include database interruption/recovery in staging.

#### S10 — Concurrent startup is not serialized with schema initialization

- **Where:** `server/src/app.ts:102`–`133`; `server/src/auth-store.ts:14`–`28`; `server/src/db.ts:95`–`108`.
- **Why it matters:** runtime writer transactions acquire advisory lock 42, but startup CREATE/ALTER/backfill operations use the root pool outside that transaction. Two instances starting against the same empty database can race on PostgreSQL catalogue creation despite `CREATE TABLE IF NOT EXISTS`, causing one startup to fail. Running one initial instance avoids that trigger, but no migration-wide lock currently protects parallel provisioning/scaling.
- **Smallest fix:** run the complete PostgreSQL initialization and auth backfill on one transaction-scoped connection under the existing advisory lock. Keep SQLite's WAL pragma outside its transaction. Test two simultaneous initializers on an empty disposable schema; do not infer safety from sequential restarts.

#### S11 — Legacy account-owner backfill can retain cross-account ownership collisions

- **Where:** `server/src/auth-store.ts:25`–`28`; `server/src/routes/auth.ts:69`–`72`.
- **Why it matters:** normal confirmation checks whether another account already owns a candidate owner ID, but startup backfill blindly copies each unlinked account's latest session owner. If imported/legacy sessions associate two accounts with one owner, or reference an owner already claimed by another account, the migration persists that shared capability. Future logins then keep it and can access the same matches. This is conditional on legacy auth data, not a defect triggered by an empty first-deploy database.
- **Smallest fix:** detect and reconcile owner collisions during migration before assigning account ownership, and enforce uniqueness for non-null `accounts.owner_id`. Rehearse the migration on a sanitized copy; do not arbitrarily reassign existing owners or delete seats in production without an approved reconciliation policy.

#### S12 — Mail window rollover can bypass the one-minute address cooldown

- **Where:** `server/src/auth-store.ts:8`–`9`, `88`–`106`.
- **Why it matters:** an address request at `t=0` creates a 900-second window; another accepted request at `t=899000 ms` updates `last_at` but leaves the original expiry. A request at `t=900000 ms` deletes that row before checking cooldown and is accepted just one second later. IP/global budgets still limit total volume, but the promised one-minute per-address suppression does not hold across rollover.
- **Smallest fix:** retain recent address cooldown history when resetting a fixed-window count; add a small test spanning the window boundary with a recent accepted request.

### Nice-to-have

#### N1 — Reject dev tools in production instead of relying solely on operator discipline

- **Where:** `server/src/main.ts:16`–`21`; `server/src/routes/dev.ts:12`–`27`; `docs/RUNBOOK.md:22`.
- **Why it matters:** the committed production start command leaves dev tools off, so this is **not an active Blueprint exposure**. However, `TC_DEV_TOOLS=1` or an accidental `--dev-tools` enables the unauthenticated simulation endpoint even with `NODE_ENV=production`.
- **Smallest fix:** reject production startup with either development opt-in, with a small regression test. In the first rehearsal verify the dev endpoint returns 404.

#### N2 — Graceful shutdown is not connected to deployment signals

- **Where:** `server/src/main.ts:20`–`23`; `server/src/app.ts:341`.
- **Why it matters:** `app.close()` closes the DB, but the entrypoint installs no SIGTERM/SIGINT handler to invoke it. A deployment can interrupt in-flight HTTP work and pending asynchronous email rather than drain it. Database transactions/idempotency mitigate this; it is not evidence of committed-data corruption.
- **Smallest fix:** add one bounded, idempotent shutdown path that stops accepting requests, drains Fastify and closes the pool; document what happens to outstanding mail. Test signal handling separately from database restart durability.

#### N3 — The API plan and monthly cost are not stated

- **Where:** `render.yaml:2`–`8`, `43`–`46`; `docs/DEPLOY.md:11`; `docs/RUNBOOK.md:26`, `41`.
- **Why it matters:** only Postgres explicitly selects `basic-256mb`; the API does not pin a plan. The repo states no numeric monthly cost, storage budget or retention entitlement. Therefore there is no documented price to verify and no basis to promise a free deployment, a particular API tier or a particular backup window. Provider defaults/current pricing were not independently checked here.
- **Smallest fix:** explicitly choose the intended API plan and record a dated owner-approved estimate from Render's provisioning screen, including database compute/storage, backup/retention, bandwidth/build usage and any Resend charges. Start with one API instance until the process-local match/join rate-limit behavior is accepted or moved to shared storage.

#### N4 — Account-wide session operations lack an account-leading index

- **Where:** `server/src/auth-store.ts:19`–`22`, `28`, `146`–`147`.
- **Why it matters:** session indexes cover the token hash and expiry, but not `account_id`. Logout-all scans unrelated sessions, and legacy backfill repeatedly filters/sorts them per unlinked account. This is not an empty-database deployment blocker but becomes avoidable work as accounts accumulate.
- **Smallest fix:** add an index on `sessions(account_id, created_at DESC, id_hash DESC)` and verify the relevant PostgreSQL query plans.

## Coverage notes: what is already present, and what remains conditional

- **PostgreSQL schema/persistence:** no statically evident single-instance empty-database SQL blocker was found: initialization selects PostgreSQL-compatible BIGINT columns, additive columns, conflict clauses and JSON extraction. Game identities/idempotency records have primary/unique keys; owner-leading lookup indexes exist (`server/src/app.ts:103`–`132`). Writer transactions use one dedicated client, advisory lock 42, commit/rollback and release (`server/src/db.ts:95`–`108`). These are source checks, not live PostgreSQL results; S9/S10 remain. The PostgreSQL suite contains restart/replay/rollback coverage, but that coverage skipped in this run. Its cross-pool test also polls at most 100 queries rather than an elapsed-time deadline and identifies any waiter on advisory lock 42, so an unexpected failure there needs backend-specific investigation (`server/test/postgres.test.ts:283`–`291`).
- **Session durability:** accounts, session-token hashes, owner mappings and expiries are stored in the database, not only in process memory (`server/src/auth-store.ts:110`–`127`); confirmation consumes the link and creates the session in one transaction (`server/src/routes/auth.ts:64`–`75`). This supports restart survival when the same database and cookies are retained. The reviewed PostgreSQL suite does not prove email-session restart survival; include it in B3 and restore the complete database, not only match tables.
- **Build/start shape:** root `.node-version:1`, `package.json:16`–`18` and `render.yaml:10`–`11` pin exactly Node 25.0.0. Workspace packages export TypeScript source, so direct `node server/src/main.ts` is intentional; a missing server transpilation step is not itself a defect. A lockfile exists. The web production build succeeds; its dev proxy is not part of `dist`. Clean `npm ci`, Linux dependency resolution and actual entrypoint startup still need rehearsal.
- **Environment/cookies/origins:** `server/src/app.ts:65`–`87` validates a fixed HTTPS public origin in production and checks exact configured browser origins for POST/PUT/DELETE. Production cookies use `__Host-`, Secure, HttpOnly, SameSite=Lax, Path=/ and no Domain. `TC_PUBLIC_URL` is independently trusted; do not add broad wildcard origins. Missing Origin is deliberately allowed for non-browser clients. No credentialed cross-origin CORS implementation exists; keep the supported browser deployment same-origin.
- **Email:** `server/src/mailer-resend.ts:3`–`27` has a ten-second provider timeout, hides response/error details and refuses incomplete production mail configuration. Development intentionally prints login links (`server/src/mailer-resend.ts:28`–`33`); do not deploy using development mode. A verified Resend sender/domain and a real delivery test remain mandatory.
- **Authentication semantics:** login requires explicit confirmation in the requesting browser. Session logout is not revocation of the independent owner capability: `server/src/routes/auth.ts:96`–`102` explicitly documents that the year-long owner cookie still authorizes match access after logout/session expiry. Treat this as a shared-device limitation, not a claim that revoking a session revokes all game access. Obtain product acceptance or request a separate capability-revocation change before promising otherwise.
- **Content/old saves:** both M1 and Beta loaders exist, and new configs persist model IDs and deterministic options. Keep M1 data/models and old content versions available; do not import or reset existing SQLite data implicitly. S2 and a representative replay/rollback rehearsal remain necessary.
- **PvP/proxy:** live-match polling is HTTP GET every two seconds with retry backoff up to sixteen seconds (`apps/web/src/api/useMatch.ts:17`–`39`, `50`–`83`), not WebSocket/SSE. Reads renew presence before barriers (`server/src/app.ts:303`–`310`); the lease is ten seconds (`server/src/pvp-barrier.ts:6`–`9`). No sticky-session/WebSocket setting is required by this design, but caching, long round execution, deploy pauses and background-tab throttling can expire a seat. All-offline progress is request-driven, not a background scheduler. Verify two-browser reconnect at the real public endpoint; do not cache heartbeats.
- **Proxy trust/rate limits:** the code trusts one forwarded hop only when `TC_TRUST_PROXY=1` (`server/src/main.ts:21`, `server/src/app.ts:81`–`82`). Existing injected proxy tests do not validate Render's actual header chain. Confirm the final B2 topology sanitizes forwarded addresses, distinguishes two clients correctly and cannot be bypassed through direct API access. Match/join counters are process-local (`server/src/app.ts:95`–`99`), resetting on restart and differing between instances; do not assume a fleet-wide quota.
- **Backups/restore:** `docs/RUNBOOK.md:39`–`54` correctly separates redeploy from schema/data rollback, warns against restoring over production and provides portable dump/restore commands for a disposable target. It records no completed restore or guaranteed retention. Have the owner record the selected plan's actual retention and a successful restored-copy verification before launch.
- **Acceptance:** `docs/ACCEPTANCE.md:3`, `97`–`105`, `164`–`168` explicitly describes unexecuted checks rather than PASS evidence. R21 does not close economy, 52-week gameplay, performance, naming or product acceptance gates.

## What the user must do by hand

1. **Accounts and authorization:** authorize the reviewed ref's deployment; provide Render repository access and billing approval, a Resend account/API key, and a mailbox for rehearsal. Do not provision production before B1/B2 and release sign-off are addressed.
2. **Provisioning and cost:** validate the corrected Blueprint, choose explicit API/database plans in Singapore, review the actual bill and backup retention, and first provision an isolated staging database. Use the actual generated hostnames, not assumed `tc-api`/`tc-web` URLs.
3. **Environment:** configure `NODE_VERSION=25.0.0`, `NODE_ENV=production`, `HOST=0.0.0.0`, the intended database's internal `DATABASE_URL`, `RESEND_API_KEY`, authorized `MAIL_FROM`, and `TC_PUBLIC_URL` as the final HTTPS web origin. Set `TC_ALLOWED_ORIGINS` only to additional exact trusted origins if needed and choose `TC_TRUST_PROXY` for the verified final topology. Let Render supply `PORT`. Leave `TC_DEV_TOOLS` unset; do not start with `--dev-tools`.
4. **DNS/email domain:** if using custom domains, configure the Render-prescribed DNS and TLS, and Resend-prescribed sender verification records. Wait for verification, then align the public URL/origin settings and email links with the final canonical domain. Resend's restricted test sender is not a general Beta sender.
5. **Release evidence:** supply a disposable `TC_TEST_PG_URL` securely to the permitted test invocation; record clean-install/start and staging evidence for database initialization, restart/session/match resume, same-browser login, untrusted-origin rejection, actual client IP limits, uncached PvP polling/reconnect, sanitized logs, backup restore and rollback. Never use production as a destructive rehearsal target. Keep dump files/URLs/keys out of the repository and shared evidence.
