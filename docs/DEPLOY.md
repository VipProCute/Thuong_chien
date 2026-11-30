# Deploying on Render

The `render.yaml` Blueprint creates a `tc-api` Node web service and a `tc-db` PostgreSQL database in Singapore, plus a `tc-web` static site. The API's health check uses `/api/health`.

The API service sets `NODE_VERSION=25`, `NODE_ENV=production`, `HOST=0.0.0.0`, and `DATABASE_URL` from the database's internal connection string. The static site rewrites `/api/*` to the API service and sends other paths to `/index.html` for SPA routing. Serving the web app and API through the same origin is required for the HttpOnly, SameSite=Lax owner cookie to work reliably.

To deploy later, connect the repository in the Render dashboard and create a Blueprint from `render.yaml`. The repository is not on GitHub yet, so deployment is not being run now.

## PostgreSQL

Render creates `tc-db` on `basic-256mb`, the smallest paid PostgreSQL plan, and wires its connection string into `tc-api` as `DATABASE_URL`. The API no longer needs a persistent disk or `TC_DB_PATH` on Render. Backup availability and retention are those of the selected Render database plan; this application does not manage backups. Check the plan's backup/restore options in Render before go-live.

When `DATABASE_URL` is set, the server uses PostgreSQL and creates/migrates its tables on startup. Writer transactions take a shared PostgreSQL advisory lock, serializing game updates across API instances. Existing SQLite saves are not copied automatically; use a fresh database or arrange a separate data migration before switching an existing deployment.

Local development stays on SQLite when `DATABASE_URL` is unset, using `TC_DB_PATH` or `server/data/game.sqlite`. To test PostgreSQL, set `TC_TEST_PG_URL` to a disposable test database URL and run `npm test -w server`. The test user needs permission to create/drop schemas; each test uses its own schema and cleans it up. Without that variable, PostgreSQL integration tests are skipped, while the placeholder converter test still runs.

## Email login

Create a Resend account, verify a sending domain (or use Resend's test sender for testing), and create an API key. In the Render dashboard for `tc-api`, set `RESEND_API_KEY` to that key, `MAIL_FROM` to an allowed sender address, and `TC_PUBLIC_URL` to the public web origin used to build login links. Put keys only in the Render dashboard, never in the repository. Production requires both the key and sender; without them the mailer refuses to start. Resend's test sender has recipient restrictions, so use a verified domain for real users.

The mailer adapter still needs to be wired into the server's login flow before email login works.

## Dev tools
The tester plan route (`?tester=1` in the web app) is off unless `TC_DEV_TOOLS=1` is set or the server is started with `--dev-tools` (the local `npm run dev -w server` script does this). Never set either on the Render service. In production the owner cookie is `__Host-owner` (Secure, HttpOnly, no Domain); Fastify needs `trustProxy: 1` behind Render so per-IP limits see real client IPs.
