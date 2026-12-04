# Release runbook (draft)

This is preparation only, not a deployment approval or evidence of a rehearsal. T267 and the release gates in [PLAN-BETA](PLAN-BETA.md) remain open. Account access, external changes, pushing the repository and deployment require owner authorization.

## Environment

Set values on the Render API service; never commit credentials. Examples are placeholders, not real secrets.

| Variable | Required? | Example shape | If missing or wrong |
|---|---|---|---|
| `NODE_VERSION` | Yes, for reproducibility | `25.0.0` | A different runtime can change simulation results; Blueprint pins the version. |
| `NODE_ENV` | Yes on Render | `production` | Without it production cookie, origin and mail safeguards are not enabled. |
| `HOST` | Yes on Render | `0.0.0.0` | Default `127.0.0.1` may make the service unreachable. |
| `PORT` | Render supplies it | `10000` | Wrong port prevents Render reaching the API; locally defaults to `8787`. |
| `DATABASE_URL` | Yes for managed Postgres | `postgresql://USER:PASSWORD@HOST:5432/DB` | Missing falls back to local SQLite; wrong connection prevents startup or database operations. |
| `TC_DB_PATH` | No with Postgres | `server/data/game.sqlite` | Only used without `DATABASE_URL`; wrong path can fail startup or select the wrong SQLite database. Local SQLite is not a managed Postgres backup. |
| `TC_PUBLIC_URL` | Yes in production | `https://web.example.com` | Must be an HTTPS origin, without path, credentials, query or fragment; invalid/missing prevents startup, wrong origin makes login links unusable. |
| `TC_ALLOWED_ORIGINS` | Configure for browser origins beyond `TC_PUBLIC_URL` | `https://web.example.com,https://other.example.com` | Exact comma-separated origins, without spaces; wrong origins cause browser mutations to return `BAD_ORIGIN` or trust an unintended origin. Production defaults to empty; `TC_PUBLIC_URL` is independently allowed. |
| `TC_TRUST_PROXY` | Yes for the intended single trusted Render proxy hop | `1` | Other values disable proxy trust and can group users under a proxy IP; trusting a hop when clients can bypass it or forwarded headers are not sanitized permits IP spoofing. |
| `RESEND_API_KEY` | Yes in production | `re_PLACEHOLDER` | Missing prevents startup; invalid key prevents delivery. |
| `MAIL_FROM` | Yes in production | `Game <login@example.com>` | Missing prevents startup; unauthorized sender prevents delivery. Verify the sending domain with Resend. |
| `TC_DEV_TOOLS` | No; leave unset | `0` | `1` enables the tester API; never enable it in production or start with `--dev-tools`. |

## First Render deployment

1. **Owner:** after explicit authorization and release sign-off, connect the reviewed repository/ref to Render and create a Blueprint from `render.yaml`. It defines the API, static web service and managed Postgres in Singapore. Review plan, cost and backup retention before provisioning.
2. **Owner:** create a Resend key and verify the sender domain. Set `RESEND_API_KEY`, `MAIL_FROM` and `TC_PUBLIC_URL` in the API service's environment, using the actual public HTTPS web origin. Set `TC_ALLOWED_ORIGINS` to the actual allowed web origins and confirm `TC_TRUST_PROXY=1` is appropriate for the real proxy topology.
3. **Owner:** confirm `DATABASE_URL` is linked to the intended managed database, `NODE_VERSION=25.0.0`, and the static site's `/api/*` rewrite targets the actual API service URL. The committed `tc-web.onrender.com` and `tc-api.onrender.com` hostnames are placeholders if Render assigns different names. API and web traffic should share the web origin for cookies.
4. Deploy the reviewed commit. The server creates and alters tables on startup; it does not import SQLite saves. Check startup and migration errors before allowing users. Do not use a production database for rehearsal.

## Health

```sh
curl --fail https://web.example.com/api/health
```

Expect `{"ok":true}`. Check the API service's configured `/api/health` too. This is a process response, not proof of database, email, or full gameplay health; run the staging checks below.

## Backup and restore

**Owner:** check the current Render plan's backup availability, retention and restore procedure in the database dashboard. Take a Render backup or snapshot if supported, and rehearse restoring it to a separate disposable database. A restore to a live database can overwrite data: stop writes, obtain explicit approval, and take a fresh backup first. Secure backups and connection strings as sensitive data.

For a portable custom-format dump and restore to a new **empty disposable** database, use compatible PostgreSQL client tools and URLs supplied securely by the owner (not literal credentials in shell history). Use an externally reachable connection and required TLS settings from Render:

```sh
pg_dump --format=custom --no-owner --no-acl --file=tc-backup.dump "$SOURCE_DATABASE_URL"
pg_restore --verbose --no-owner --no-acl --dbname="$DISPOSABLE_DATABASE_URL" tc-backup.dump
```

Protect the dump, record its timestamp and source, and verify restoration by starting the reviewed app against the restored copy and checking representative matches and login data. Never point the restore command at production for a rehearsal. Render's built-in restore may create a separate database; follow its current dashboard instructions, verify the target, and update `DATABASE_URL` only during an approved cutover.

## Rollback

**Owner:** stop or restrict writes as needed, preserve a fresh database backup, then use Render to redeploy the previously reviewed commit for both API and web. Confirm environment, rewrite, health and representative existing matches. Match configuration pins content version and model choices, and backward-compatible contracts are intended to keep old matches replayable; this is not an automatic guarantee across every code or database migration. Verify the specific previous build can read the current schema and saved states in staging first. Redeploy alone does not undo schema changes or restore data; coordinate any database restoration and its potential loss of newer writes separately.

## Monitoring

Watch API and Render request/edge logs or metrics for 5xx, startup/database and mail failures, `INVALID_START` responses, and 429 rate-limit hits (`LOGIN_LIMIT`, `MATCH_LIMIT`, `JOIN_LIMIT`). Investigate sustained changes, distinguish unavailable seats from unexpected start errors, and avoid recording login links, credentials or personal data. The current Fastify instance does not explicitly enable request logging; application responses such as 429 and some `INVALID_START` cases may not appear in API logs. Confirm Render's available request metrics/logging or add observability before relying on these alerts.

## Staging rehearsal checklist

Use isolated staging services, database and test accounts. Record date, commit, result and evidence; failures block sign-off.

| Step | Who does it |
|---|---|
| Provision isolated Render Blueprint and Postgres, configure secrets and authorized staging domain. | **Owner** |
| Restore a representative sanitized copy or start empty; start the candidate twice and verify startup migrations, existing data and health. SQLite data is not migrated automatically. | **Owner** for account/database access; release engineer verifies |
| Take a backup and restore it to a separate disposable database; verify representative matches and login data. | **Owner** for Render/database access; release engineer verifies |
| Request a magic link using a test mailbox, open and confirm it in the same browser, then verify sign-in and resume. | **Owner** for Resend and mailbox access; tester verifies |
| Verify actual HTTPS origin, `/api/*` rewrite, cookies, rejected untrusted browser origin and client IP/rate limits through the trusted proxy; ensure direct access cannot bypass its assumptions. | **Owner** for Render configuration; release engineer verifies |
| Play a PvE match through all 52 weeks and final result; check resume after restart. | Tester |
| Create a PvP room with two browser sessions, join, play a round, reconnect and check each player's private report. | Tester |
| Rehearse previous-commit rollback against the staging copy, checking schema compatibility and an existing match. | **Owner** for Render/database access; release engineer verifies |
