# T27 — keep the harness test fast (owner: `packages/test-harness/test/**`, `packages/test-harness/package.json`, `packages/test-harness/README.md`)

Read `AGENTS.md` (Ponytail **full**). `npm test -w packages/test-harness` takes ~6.5 minutes because `invariants.test.ts` runs 200 seeds × 12 weeks.

- Default test: 20 seeds × 12 weeks (must finish in well under 60 s). Read the seed count from `process.env.TC_SEEDS` with default 20, so CI or a coordinator can raise it.
- Add script `"sweep": "node src/cli.ts --seeds 1000 --weeks 12"` and one line in the README.
- Nothing in `src/` changes.

Run `npm test -w packages/test-harness` (paste the duration line) and `npm run typecheck -w packages/test-harness`.
