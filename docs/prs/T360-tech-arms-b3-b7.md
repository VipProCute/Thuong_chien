T360 beta-tech-value arms for B-3 (reroll none/one/max) and B-7 (re-scoring weights, asset vs expense)
Direct CLI `node packages/test-harness/src/experiments/beta-tech-value.ts --arms ... | --summarize <dirs>`; per-match checkpoints survive a Kaggle cut; default arms and default v2 score unchanged. Gate-off and focus-15 stay UNMEASURED (contracts fix gate week 10 and focus 25 %; no experiment seam).
Tests: tech-player + beta-tech-value + beta-tech-value-arms 3 files / 76 passed; harness typecheck 0 (coordinator rerun).
