T56b Gate G1: price-response experiment on logit-v2, G1 test enabled
Scope: packages/test-harness/src/experiment.ts (Arm.model, manifest models), src/experiments/price-response.ts (v2 arms), test/price-response.test.ts (G1 un-skipped on v2-base), test/experiment.test.ts (manifest)
What: G1 PASSES on logit-v2. 8 paired seeds, industrial C07, cover 14, base content with provisional market params: player packs 67,274 / 62,955 / 59,033 / 51,804 at 95/100/105/110 %, arc elasticity -1.78 (target -3.5..-0.7). Spare-stock variant (households / 20): 19,444 / 16,472 / 15,586 / 13,939, elasticity -2.25. Same seeds on logit-v1: base -0.01, i.e. no price effect. Single seller vs another shelf losing units at 110 % is covered by sim-core logit-v2 unit tests; 1000-seed sweep 0 violations (T55, default model). Profit still negative in every arm (G2).
Tests: npm test -w packages/test-harness -> 213 passed | 20 skipped; typecheck clean (coordinator run). Experiment 245 s for 22 arms x 8 seeds.
Limits: G1 test adds ~40 s to the harness suite; sweep on logit-v2 runs once it is the default.
Worker: Claude Opus (coordinator) · Reviewer: coordinator
