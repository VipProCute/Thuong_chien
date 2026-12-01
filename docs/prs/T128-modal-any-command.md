T128 Modal runner runs any heavy npm command, results on the volume
Scope: scripts/modal/tune_npc.py
What: `--cmd "<npm command>"` runs that command at the repo root on Modal instead of tune-npc (default unchanged); packages/test-harness/results is symlinked to /ckpt/results on the volume, so the tune checkpoint now lives at results/tune-npc/checkpoint.json there, like locally. Lets the coordinator move gate experiments, sweeps and long suites off the user's machine.
Tests: smoke run on Modal `--cmd "npm test -w packages/contracts" --cores 2`: 248 passed, 0 failed.
Limits: `--cmd` is split on spaces (no quoting); code shipped is `git archive` of TC_REF, so uncommitted work needs a temporary commit.
