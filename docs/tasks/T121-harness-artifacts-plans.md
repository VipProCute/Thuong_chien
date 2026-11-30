# T121 — experiment test artifacts isolated; custom plans keep semantics across worker counts (R08-05, R08-06)

Owner paths (touch nothing else): `packages/test-harness/src/experiment-cli.ts`, `packages/test-harness/src/experiment.ts`, `packages/test-harness/test/experiment.test.ts`, `packages/test-harness/test/cli*.test.ts`. No dependencies. Ponytail **full**.
Read `docs/reviews/r08-repo-audit.md` R08-05 and R08-06. Tests must write results to a temp directory (never `results/<name>/` a user may be using); a plan not in the experiment's registry runs serially instead of changing behaviour. One test per finding. Keep T117b's `TC_THREADS=1` vs N equality test.
Acceptance: `npm test -w packages/test-harness` (fast suite), `npm run typecheck -w packages/test-harness`. Do not commit. Final report in the AGENTS.md shape.
