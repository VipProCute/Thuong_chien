# Release runbook (draft)

This is preparation only, not a deployment approval or evidence of a rehearsal. T267, R21 B3 and the release gates in [PLAN-BETA](PLAN-BETA.md) remain open. Account access, external changes, pushing the repository and deployment require owner authorization. The T330 configuration must ship with its matching server changes and tests; the runtime behavior below still requires verification at the deployed endpoint.

## Environment

Set values on the single Render web service, `tc-api`; never commit credentials. Examples are placeholders, not real secrets. `.env` and `.env.*` are ignored except `.env.example`, which must contain placeholders only; `*.dump` is ignored too. Check staged changes anyway and rotate any leaked credentials.

| Variable | Required? | Example shape | If missing or wrong |
|---|---|---|---|
| `NODE_VERSION` | Yes, for reproducibility | `26.14.0` | A different runtime can change simulation results; Blueprint pins the version. Change it only after a full Kaggle run on the new version (`run_kaggle.py push --node`). |
| `NODE_ENV` | Yes on Render | `production` | Without it production cookie, origin, database and mail safeguards are not enabled. |
| `HOST` | Yes on Render | `0.0.0.0` | Default `127.0.0.1` may make the service unreachable. |
| `PORT` | Render supplies it | `10000` | Wrong port prevents Render reaching the service; locally defaults to `8787`. |
| `DATABASE_URL` | Yes in production | `postgresql://USER:PASSWORD@HOST:5432/DB` | T330 must reject missing/empty/whitespace-only values before any SQLite directory/open; wrong connection prevents startup or database operations. |
| `TC_DB_PATH` | Local non-production SQLite only | `server/data/game.sqlite` | Only used without `DATABASE_URL` outside production; wrong path can select the wrong SQLite database. Local SQLite is not a managed Postgres backup. |
| `TC_PUBLIC_URL` | Yes in production | `https://web.example.com` | Final HTTPS origin of `tc-api`, without path, credentials, query or fragment; invalid/missing prevents startup, wrong origin makes login links unusable. |
| `TC_ALLOWED_ORIGINS` | Only for additional trusted browser origins | `https://other.example.com` | Exact comma-separated origins, without spaces; wrong origins cause `BAD_ORIGIN` or trust an unintended origin. Leave unset for the normal single-origin deployment; `TC_PUBLIC_URL` is independently allowed. |
| `TC_TRUST_PROXY` | Yes for the intended single trusted Render proxy hop | `1` | Other values disable proxy trust and can group users under a proxy IP; trusting an unsanitized/bypassable hop permits IP spoofing. Verify the real topology. |
| `RESEND_API_KEY` | Yes in production | `re_PLACEHOLDER` | Missing prevents startup; invalid key prevents delivery. |
| `MAIL_FROM` | Yes in production | `Game <login@example.com>` | Missing prevents startup; unauthorized sender prevents delivery. Verify the sending domain with Resend. |
| `TC_DEV_TOOLS` | No; leave unset | `0` | T330 must refuse production startup with `1` or `--dev-tools`; never enable either opt-in on Render. |

## First Render deployment

1. **Owner:** after explicit authorization for staging, connect the reviewed repository/ref to Render and validate `render.yaml` before provisioning. It defines **one Node web service, `tc-api`, plus managed Postgres `tc-db` in Singapore**. There is no static service, API rewrite or cross-origin redirect. Review the API/database plans, actual cost, storage and backup retention; the API plan and price are not pinned here. Start with one API instance while R21 S10 and process-local rate-limit limits remain open.
2. **Owner:** create a Resend key and verify the sender domain. Set `RESEND_API_KEY`, `MAIL_FROM` and `TC_PUBLIC_URL` on `tc-api`, using its actual public HTTPS origin or approved custom domain. Do not assume the service name guarantees a hostname. Leave `TC_ALLOWED_ORIGINS` unset unless additional exact trusted origins are necessary. Confirm the single trusted proxy hop before relying on `TC_TRUST_PROXY=1`.
3. **Owner:** confirm `DATABASE_URL` is linked to the intended isolated managed database, `NODE_VERSION=26.14.0`, and the service uses the exact build command below and `node server/src/main.ts` as its start command. Dev dependencies are needed for Vite even in production. Render's health check must be `/api/ready`.

   ```sh
   npm ci --include=dev && npm run build -w apps/web
   ```

4. Deploy the reviewed candidate to staging. The server creates/alters tables on startup; it does not import SQLite saves. Check startup/migration errors. Verify `/` and a client-side route serve the built `apps/web/dist`, `/api/*` reaches the same process, and an unknown `/api/*` returns JSON 404 rather than SPA HTML. Static serving must only activate when dist exists; local development keeps Vite. Complete the rehearsal and release sign-off before authorizing production. Never use production for rehearsal.

## Health

```sh
curl --fail https://web.example.com/api/health
curl --fail https://web.example.com/api/ready
```

`/api/health` should return `{"ok":true}` as cheap process liveness. Render uses `/api/ready`, which must share one outstanding `SELECT 1` database probe across requests, respond within a **2-second bound** and return non-2xx on failure/timeout. PostgreSQL connection acquisition also has a two-second timeout. A green liveness response cannot override failing readiness. Neither check proves mail delivery, schema compatibility for every save or full gameplay health. During an approved staging database interruption, verify readiness fails promptly, sanitized database errors are observable, and readiness recovers when connectivity returns.

## Backup and restore

**Owner:** check the current Render plan's backup availability, retention and restore procedure in the database dashboard. Take a Render backup or snapshot if supported, and rehearse restoring it to a separate disposable database. A restore to a live database can overwrite data: stop writes, obtain explicit approval, and take a fresh backup first. Secure backups and connection strings as sensitive data.

For a portable custom-format dump and restore to a new **empty disposable** database, use compatible PostgreSQL client tools and URLs supplied securely by the owner (not literal credentials in shell history). Use an externally reachable connection and required TLS settings from Render. Run from a protected directory outside the checkout so the dump stays outside the repository:

```sh
pg_dump --format=custom --no-owner --no-acl --file=tc-backup.dump "$SOURCE_DATABASE_URL"
pg_restore --verbose --no-owner --no-acl --dbname="$DISPOSABLE_DATABASE_URL" tc-backup.dump
```

Protect the dump, record its timestamp and source, and verify restoration by starting the reviewed app against the restored copy and checking representative matches and login data. Never point the restore command at production for a rehearsal. Render's built-in restore may create a separate database; follow its current dashboard instructions, verify the target, and update `DATABASE_URL` only during an approved cutover. Ignore rules do not encrypt dumps or establish a retention policy.

## Content-changing releases (T335 / R21 S2)

Every new PvE/PvP match stores `matches.content_digest`: `sha256:` plus the SHA-256 of the complete loaded catalogue serialized with recursively sorted object keys (array order is preserved). Each server process caches the loaded catalogue and digest by content id; deploy/restart to load a changed catalogue. Match reads and actions check the pin before any gameplay, draft, barrier or presence writes. A mismatch returns **HTTP 409 `CONTENT_CHANGED`**, with the fixed message **“Nội dung trận đã thay đổi sau bản cập nhật; hãy tạo trận mới.”** The saved match is not reinterpreted or rewritten; the player must create a new match.

A content-changing release must choose one of these policies explicitly:

- **Preserve running matches:** ship a new content id for new matches and keep the complete old catalogue loadable under its old id, including imported data. Preserve referenced model implementations too. Resume representative old saves and resolve another round in staging.
- **Disposable Beta matches:** accept that running matches pinned to edited content stop with `CONTENT_CHANGED`. Communicate this release impact; do not clear digests or silently repin saves to force them through. A digest is a guard, not a content snapshot or a database reset.

Startup adds the nullable `content_digest TEXT` column on SQLite and PostgreSQL. A legacy `NULL` row cannot prove its original content: its first successful content load is allowed and backfills the current digest once. The server emits `Legacy match content digest backfilled` with only match id/content id, including when the production Fastify logger is error-only. This is a one-time compatibility concession, not evidence that historical economics matched. Review/back up legacy saves before a content-changing release.

Inspect the column with the authorized database client (this query works on both databases):

```sql
SELECT id, content_digest FROM matches ORDER BY id;
SELECT COUNT(*) AS legacy_unpinned FROM matches WHERE content_digest IS NULL;
```

New/loaded matches should have `sha256:` followed by 64 lowercase hex digits. Do not expose this internal column in API DTOs. In staging, confirm unchanged content survives resume plus another round, edited numbers under the same id yield 409 with unchanged stored rows, and a legacy NULL row backfills. `test/content-digest.test.ts` covers SQLite and conditionally PostgreSQL; skipped PostgreSQL cases are not integration evidence.

## Rollback

**Owner:** stop or restrict writes as needed, preserve a fresh database backup, then use Render to redeploy the previously reviewed commit of the single web service (API and built SPA together). Confirm environment, same-origin routing, readiness and representative existing matches. Follow the content policy above: configuration pins ids/model choices, while `content_digest` detects a changed catalogue but does not preserve one. Keep old content/model implementations available, or accept `CONTENT_CHANGED` for disposable Beta matches. Builds before T335 do not enforce content digests; do not roll back to one against changed content and assume saves are protected. Verify the specific previous build can read the current schema and saved states and resolve another round in staging first. Redeploy alone does not undo schema changes or restore data; coordinate any database restoration and its potential loss of newer writes separately.

## Monitoring and shutdown

T330's minimal sanitized **production Fastify logger is error-only**, including request/resolution and delivery failure signals. Error messages/stacks are redacted; the request serializer exposes only the method, and there are no ordinary access logs. PostgreSQL pool/rollback errors use constant sanitized stderr messages. Do not emit cookies, authorization headers, database URLs, query tokens, email bodies, raw errors or provider responses. Verify a known failure produces a useful sanitized event. Request/status metrics are still needed for 5xx rates, 429 hits (`LOGIN_LIMIT`, `MATCH_LIMIT`, `JOIN_LIMIT`) and `INVALID_START` responses, which may not appear in error logs. Confirm the actual signals available from Render before relying on alerts.

Application sanitization does not control Render edge/proxy logs. R21 S6's login URL/history/referrer handling remains open; inspect infrastructure logging separately without copying real tokens into evidence. A generic successful login-request response does not prove delivery: mail is asynchronous and provider failures must be checked through sanitized error signals and a real test mailbox.

SIGTERM/SIGINT must invoke one idempotent shutdown path calling `app.close()`, to stop accepting requests, drain Fastify work and close the database, exiting on completion or force-exiting after **10 seconds**. A forced exit can interrupt in-flight work; verify committed-data durability and reconnect separately. **Unawaited mail is not guaranteed to drain** during shutdown, even with a ten-second provider timeout. A user may need to retry a missing email after restart, subject to login cooldowns; do not promise queued-mail durability.

## Staging rehearsal checklist

Use isolated staging services, database and test accounts. Record date, commit, result and sanitized evidence; failures block sign-off. No completed staging, PostgreSQL, mail, backup/restore or rollback result is asserted here.

Before staging, run the T330 checks against the reviewed candidate (the PostgreSQL URL requires explicit approval and a disposable target):

```sh
npm test -w server -- --no-file-parallelism
npm run build -w apps/web
npm run typecheck
```

Read and record both Vitest `Test Files` and `Tests` lines, including skips. Without `TC_TEST_PG_URL`, the real PostgreSQL cases skip; this is not a PostgreSQL integration pass. A local build/typecheck is not a clean Linux install/start or Render rehearsal.

| Step | Who does it |
|---|---|
| Validate/provision the isolated single-service Blueprint and Postgres, review plan/cost/retention, configure secrets and authorized staging domain. Record clean Linux install/build/start evidence. | **Owner** |
| Start empty (or restore a representative sanitized copy), start the candidate twice sequentially and verify migrations, existing data and readiness. SQLite data is not migrated automatically; this does not prove concurrent startup safety. | **Owner** for account/database access; release engineer verifies |
| Verify production rejects missing/blank `DATABASE_URL` before touching SQLite and rejects both dev-tools opt-ins. Confirm the dev endpoint is 404 with the approved production configuration. | Release engineer on isolated targets |
| Take a backup and restore it to a separate disposable database; verify representative matches, login data and another resolved round. | **Owner** for Render/database access; release engineer verifies |
| Request a magic link using a test mailbox, confirm it in the requesting browser, then restart the process and verify the existing session and match resume. Another browser must be refused for confirmation. | **Owner** for Resend and mailbox access; tester verifies |
| Verify actual HTTPS same-origin SPA/API routing, client-side navigation, JSON 404 for unknown API paths, secure cookies, rejected untrusted browser origin and client IP/rate limits through the trusted proxy; ensure direct access cannot bypass its assumptions. | **Owner** for Render configuration; release engineer verifies |
| Verify authenticated/owner-specific state, room, rounds, reports and drafts use `Cache-Control: private, no-store`; repeated polls reach the API rather than a proxy/CDN cache. Public content may remain cacheable. | Release engineer |
| Interrupt/recover the staging database with approval: readiness fails within the two-second probe bound and recovers, liveness stays cheap, and pool errors are sanitized rather than unhandled process errors. | **Owner** for database access; release engineer verifies |
| Verify sanitized production error events and infrastructure log handling; exercise SIGTERM/SIGINT with the ten-second shutdown bound. Do not infer unawaited-mail delivery from shutdown success. | Release engineer |
| Play a PvE match through all 52 weeks and final result; check resume after restart. | Tester |
| Create a PvP room with two browser sessions, join, play a round, reconnect after restart and check each player's private report and uncached polling. | Tester |
| Rehearse previous-commit rollback against the staging copy, checking schema/content compatibility and an existing match through another round. | **Owner** for Render/database access; release engineer verifies |

## R21 findings not closed by T330

Preserve [R21](reviews/r21-deploy-readiness.md) as the original review, not a retroactive PASS. B1/B2 need the matching server implementation plus Blueprint/routing validation; B3 remains an evidence blocker until the authorized PostgreSQL and staging rehearsals are recorded. T330 runtime changes likewise need their own tests and deployment checks.

**S2 follow-up:** T335 implements the content-digest guard and the disposable-Beta/new-id policy above; old-catalogue retention and deployed old-save/rollback rehearsal evidence still depend on the chosen release.

The following findings are explicitly skipped, not fixed or waived by T330/T335:

- **S6:** login secrets in URLs/history/referrers and infrastructure logs need authentication/web-owner work.
- **S8:** closed. Pinned to Node 26.14.0 Active LTS after replay evidence (Kaggle run `tc-node26-6da290d` (2026-12-05): typecheck and every suite incl. golden hashes passed on 26.14.0; only the timing test beta-coverage-weekly timed out).
- **S10:** concurrent startup/schema initialization is not serialized; do not infer multi-instance safety from sequential starts.
- **S11:** legacy account-owner collisions need an approved reconciliation policy and migration verification.
- **S12:** address cooldown across mail-window rollover needs authentication-owner work.
- **N3:** the API plan, dated owner-approved monthly estimate, storage/retention and provider charges remain undecided/unverified.
- **N4:** account-leading session index/query-plan work remains deferred.

Session logout does not revoke the independent owner capability, and process-local rate limits are not fleet-wide quotas. These and the existing economy/gameplay/product acceptance gates remain separate from T330 deployment hardening.
