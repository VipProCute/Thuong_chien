T65b Experiment runner: events flag per experiment/arm, recorded in the manifest
Scope: packages/test-harness/src/{experiment.ts,experiments/g3-events.ts,experiments/g4-information.ts}, packages/test-harness/test/experiment.test.ts
What: Experiment and arms take events off/on (default off); the runner passes it to the match config; manifest records events per arm (and startWeekOfYear if set); CSV rows carry an events column. g3 and g4 use the flag; G4 writes its real rows through the normal runner (no side file).
Tests: experiment + g3 + g4 tests 37 passed; typecheck clean (coordinator). G4 10-seed summary identical before and after (worker): G4.1 3/10, G4.2 pass.
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
