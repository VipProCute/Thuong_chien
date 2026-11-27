T52 Experiment runner + price-response experiment + G1 test
Scope: packages/test-harness/src/experiment.ts, experiment-cli.ts, experiments/price-response.ts, test/experiment.test.ts, test/price-response.test.ts, package.json (script), .gitignore (results/), scripts/agents/run-worker.sh (workers may run experiment/sweep/plan)
What: `npm run experiment -w packages/test-harness -- <name> [--seeds N]` runs every arm on the same seeds, writes results/<name>/rows.csv (arm × seed × week × company) + manifest.json (git commit, contracts/content version, seeds, arms, elapsed, node). price-response reproduces PLAN-MARKET §1 and names the second ceiling. G1 test written, skipped until T56.
Result (8 seeds, coordinator run, 110 s): base packs 54,308 / 63,363 / 59,594 / 55,545 at 95/100/105/110 %, arc elasticity +0.15 (wrong sign); credit+shelf ×5 flat ~106k at every price; + warehouse ×5 → 130,900 (95) / 124,468 (110). Second ceiling = company warehouse 12,000 units; next limit warehouse staff ≈ 14,000 packs/week.
Tests: npm test -w packages/test-harness -> 129 passed | 21 skipped; typecheck clean.
Limits: NPC shelf value not in rows (recentSales has no price); no `model` arm field yet (T54 added runMatch({ model }), arms gain it when needed).
Worker: gpt-6.1-sol · Reviewer: Claude Opus
