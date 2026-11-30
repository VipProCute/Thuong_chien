# T116 — versioned SHA-256 digest for persisted round state (finding #17)

Owner paths: as listed for **T116** in `docs/reviews/r06-open-findings-plan.md` (read its #17 section first: shared canonical serializer, `server/src/app.ts`, server persistence/schema and tests; contracts only if the digest version is exposed). Do NOT change the sim-core `stateHash` used by simulation goldens (harness/sim-core golden arrays must not change). No dependencies (Node `crypto`). Ponytail **full**.

## Do exactly this
Follow the plan's T116 section: store a versioned SHA-256 digest of the canonical persisted state next to the existing 32-bit FNV hash for every new round result (e.g. `state_digest` = `sha256:<hex>`), verify it on replay/read where the FNV hash is checked today, keep legacy rows (no digest) readable and replayable, both SQLite and Postgres DDL/migrations.

## Tests
New rows carry `sha256:` digests; a tampered persisted state is detected by the digest even when an FNV collision is simulated (mock the FNV check); legacy rows without a digest still replay; sim-core/harness golden tests untouched.

## Acceptance (run, paste summary lines)
- `npx vitest run --no-file-parallelism` inside `server` (CPU is shared with heavy jobs; serial avoids false timeouts)
- `npm run typecheck -w server`
Do not commit. Final report in the AGENTS.md shape.

## Resume note (2026-11-30 15:20, coordinator)
The GPT usage limit stopped the previous run mid-task. Your partial changes are still in the working tree: run `git diff` on your owned paths first, keep what is right, and continue from there instead of starting over. Then do the acceptance steps.
