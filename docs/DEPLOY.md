# Deploying on Render

## Status and topology

This is deployment preparation, not approval or evidence of a successful deployment. See [R21](reviews/r21-deploy-readiness.md) and the [release runbook](RUNBOOK.md). The T330 Blueprint must ship with the matching server implementation and verification; changing config/docs alone does not close the runtime findings or authorize provisioning.

The `render.yaml` Blueprint defines **one Node web service, `tc-api`**, and a `tc-db` PostgreSQL database in Singapore. That web service must serve both `apps/web/dist` and `/api` on the same public HTTPS origin. There is no separate static site, static-site rewrite or cross-origin API redirect. Use the actual Render-assigned hostname or approved custom domain; the service name is not a hostname guarantee.

The build command is exactly:

```sh
npm ci --include=dev && npm run build -w apps/web
```

Dev dependencies are required for the Vite build even with `NODE_ENV=production`. The start command remains `node server/src/main.ts`; workspace packages expose TypeScript source, so this does not require a separate server transpilation step. Only serve the SPA when `apps/web/dist` exists; local development keeps Vite and its development API proxy. Browser navigation should fall back to the built SPA, but unknown `/api/*` must remain JSON 404 responses, never HTML. Authenticated/owner-specific API responses must use `Cache-Control: private, no-store`; do not introduce proxy/CDN caching for `/api/*`.

## Environment and startup contract

The Blueprint pins `NODE_VERSION=26.14.0` (Active LTS), `NODE_ENV=production`, `HOST=0.0.0.0`, and `DATABASE_URL` from the database's internal connection string. Render supplies `PORT`. R21 S8 closed: the coordinator moved from 25.0.0 to the maintained 26.14.0 LTS after replay evidence (Kaggle run `tc-node26-6da290d` (2026-12-05): typecheck and every suite incl. golden hashes passed on 26.14.0; only the timing test beta-coverage-weekly timed out). Bump only to a later 26.x LTS after the same Kaggle run (`run_kaggle.py push --node <version>`).

Set `TC_PUBLIC_URL` to the final HTTPS origin of this **same web service**, without credentials, path, query or fragment. It is independently allowed for browser mutations; leave `TC_ALLOWED_ORIGINS` unset unless additional exact trusted origins are genuinely needed. Do not add wildcard origins. The Blueprint sets `TC_TRUST_PROXY=1` for one trusted hop; verify the real forwarded-header chain is sanitized and direct access cannot bypass that assumption before relying on per-IP limits.

The T330 production startup contract is to refuse a missing, empty or whitespace-only `DATABASE_URL` **before creating directories or opening SQLite**, and to refuse `TC_DEV_TOOLS=1` or `--dev-tools`. Never enable either dev-tools opt-in on Render. Confirm these protections in the matching server tests before release. Production cookies use `__Host-` names, Secure, HttpOnly, SameSite=Lax and no Domain; keep browser/API traffic same-origin.

## PostgreSQL

The Blueprint selects `basic-256mb` for `tc-db` and wires its connection string into `tc-api`. No persistent disk or `TC_DB_PATH` is needed on Render. The API plan, actual cost, storage budget and database backup retention still need owner review in Render; no free tier, price or retention entitlement is promised here. Start with one API instance: process-local rate limits and startup initialization are not proven safe for a fleet.

With PostgreSQL selected, the server creates/migrates tables on startup. Writer transactions use a shared PostgreSQL advisory lock; that does **not** establish serialized concurrent schema initialization (R21 S10). Existing SQLite saves are not copied automatically; use a fresh staging database or arrange a separately approved migration before switching an existing deployment.

Local non-production development stays on SQLite when `DATABASE_URL` is unset, using `TC_DB_PATH` or `server/data/game.sqlite`. For real PostgreSQL verification, obtain approval for an isolated disposable database, supply `TC_TEST_PG_URL` securely, then run:

```sh
npm test -w server -- --no-file-parallelism
```

The test user needs permission to create/drop schemas; tests create isolated schemas and clean them up. Without `TC_TEST_PG_URL`, real PostgreSQL cases skip: a green suite with skips is **not** a PostgreSQL integration pass. Record both the `Test Files` and `Tests` summary lines. See the runbook for the remaining staging, restore and rollback gates.

## Content and running matches (T335 / R21 S2)

PvE/PvP saves pin the exact loaded catalogue in `matches.content_digest` (`sha256:` plus 64 lowercase hex digits, over stable JSON of the complete content). The server caches content and its digest by id until process restart. On an existing match, changed content returns **409 `CONTENT_CHANGED`** with **“Nội dung trận đã thay đổi sau bản cập nhật; hãy tạo trận mới.”** before state/draft/resolution/presence writes; the saved match remains unchanged. A digest detects changes, it does not archive old content or models.

For a content-changing release, either **ship a new id for new matches and retain the complete old catalogue under the old id**, or **accept and communicate that running disposable Beta matches stop with `CONTENT_CHANGED`** and require a new match. Never clear/overwrite digests to bypass the guard. Retain referenced model implementations and verify a representative old save through resume and another round when promising compatibility. A pre-T335 rollback lacks this protection.

Startup adds nullable `content_digest TEXT` on SQLite/PostgreSQL. Legacy NULL rows are allowed once and backfilled on their next successful content load, logging `Legacy match content digest backfilled` with match/content ids. This trusts the then-current catalogue; it cannot establish the historical rules of a legacy save. Before release, inspect the database using an authorized client:

```sql
SELECT id, content_digest FROM matches ORDER BY id;
SELECT COUNT(*) AS legacy_unpinned FROM matches WHERE content_digest IS NULL;
```

See [RUNBOOK.md](RUNBOOK.md#content-changing-releases-t335--r21-s2) for release/rollback policy and staging checks. Run `npm test -w server -- test/content-digest.test.ts` for content-change, unchanged-resume and legacy-backfill regressions; its PostgreSQL cases run only with `TC_TEST_PG_URL` set to an approved disposable target.

## Email login

Email magic-link login is optional for playing; PvE and PvP do not require an account. Production startup nevertheless requires a valid HTTPS `TC_PUBLIC_URL`, `RESEND_API_KEY` and `MAIL_FROM`. Create a Resend account, verify a sending domain, and configure the key and authorized sender only in the `tc-api` environment. Resend's test sender has recipient restrictions; it is not a general Beta sender.

A login request sends a one-time link requiring explicit confirmation in the same browser that requested it; another browser is refused. The link expires after 15 minutes. Local development prints links in the server log: treat them as secrets and use test addresses only. R21 S6's URL/history/infrastructure-log handling remains outside T330; a sanitized application logger alone does not close it. Session logout also does not revoke the independent owner capability; do not promise shared-device game-access revocation.

## Health, logging and shutdown contract

Render's health check is `/api/ready`: the server must share one outstanding `SELECT 1` probe across readiness requests, responding within **2 seconds** with non-2xx on failure or timeout. PostgreSQL connection acquisition also has a two-second timeout. `/api/health` remains cheap process liveness (`{"ok":true}`), not a database check. Neither endpoint proves email delivery or full gameplay health.

T330's production Fastify logger is error-only, with error messages/stacks redacted and a request serializer exposing only the method; there are no ordinary access logs. Pool/rollback errors use constant sanitized stderr messages. Do not log cookies, authorization, database URLs, query tokens, email bodies or raw provider/database errors. Verify application output and Render edge/proxy logs separately; application sanitization cannot guarantee infrastructure never records a sensitive URL.

SIGTERM/SIGINT must use one bounded shutdown path that calls `app.close()` to stop accepting requests, drain Fastify work and close the database, exiting on completion or force-exiting after **10 seconds**. Forced termination can interrupt work. Unawaited mail sends are **not guaranteed to drain**, even if the provider timeout is also ten seconds; a successful login-request response is not delivery evidence.

## Release gate

After explicit owner authorization, validate the final Blueprint in Render, review plans/cost/retention, and provision isolated staging first. Do not use production as a rehearsal target. Follow [RUNBOOK.md](RUNBOOK.md) and retain the open/skipped R21 issues listed there. No clean Linux install/start, Render staging, real PostgreSQL, email, restore or rollback result is claimed by this document. Keep `.env` files, connection strings, keys and dumps out of the repository; ignore rules are only a guardrail.
