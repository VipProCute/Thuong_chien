#!/bin/sh
# Server suite against a real PostgreSQL. shortcut: throwaway Postgres inside the Modal container; re-check on Render's managed Postgres before go-live.
set -e
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | head -1)
mkdir -p /tmp/pg && chown postgres /tmp/pg
su postgres -c "$PGBIN/initdb -D /tmp/pg -A trust" >/dev/null
su postgres -c "$PGBIN/pg_ctl -D /tmp/pg -o '-c listen_addresses=localhost' -w start" >/dev/null
su postgres -c "$PGBIN/postgres --version"
TC_TEST_PG_URL=postgres://postgres@localhost:5432/postgres npm test -w server -- --no-file-parallelism
