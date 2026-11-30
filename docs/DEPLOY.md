# Deploying on Render

The `render.yaml` Blueprint creates a `tc-api` Node web service in Singapore and a `tc-web` static site. The API keeps SQLite at `/var/data/game.sqlite` on a 1 GB persistent disk. Its configured health check uses `/api/health`; that route must be added before deployment.

The API service sets `NODE_VERSION=25`, `NODE_ENV=production`, `HOST=0.0.0.0`, and `TC_DB_PATH=/var/data/game.sqlite`. The static site rewrites `/api/*` to the API service and sends other paths to `/index.html` for SPA routing. Serving the web app and API through the same origin is required for the HttpOnly, SameSite=Lax `owner` cookie to work reliably.

This SQLite setup is single-instance only; SQLite must be replaced with PostgreSQL in a separate task before go-live. To deploy later, connect the repository in the Render dashboard and create a Blueprint from `render.yaml`. The repository is not on GitHub yet, so deployment is not being run now.
