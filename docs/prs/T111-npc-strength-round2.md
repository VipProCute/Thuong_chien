T111 NPC strength round 2 — partial: tuner --seeds option and diagnostics (no new θ)
Scope: packages/test-harness/src/tune-npc.ts (--seeds N, default 10, validated), docs/model/npc-utility-v1.md (baseline, profile diagnostics, why the run stopped)
What: The tuner can now train on more seeds (the 10-seed θ overfits). The 300-iteration, 25-seed annealing could not finish inside the worker's 2-hour command limit, and it trained on T82's unaccepted content snapshot, so no θ is frozen.
Tests: npc 317, server 193 (+4 skipped), harness fast suite 304 (+20 skipped), typecheck (worker); harness typecheck (coordinator).
Limits: freeze θ and the 50-seed strength run remain; the coordinator runs the long tuning in the background once T82's content is final.
Worker: gpt-6.1-sol · Reviewer: Claude Opus (coordinator)
