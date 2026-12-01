T131 Run the server suite against a real PostgreSQL on Modal
Scope: scripts/modal/pg-test.sh (new), scripts/modal/tune_npc.py (image installs Debian's postgresql)
What: pg-test.sh starts a throwaway PostgreSQL in the Modal container and runs `npm test -w server -- --no-file-parallelism` with TC_TEST_PG_URL, so the pg adapter (T106b) is verified without installing Postgres on the user's machine. Run: `--label pg --cmd "sh scripts/modal/pg-test.sh" --cores 4 --budget-usd 0.2`.
Limits: Debian bookworm's PostgreSQL 15 in one container; Render's managed Postgres is still to be checked at deploy.
