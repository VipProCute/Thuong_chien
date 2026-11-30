T121 Experiment tests write to a temp directory; unregistered plans run serially (R08-05, R08-06)
Scope: packages/test-harness/src/{experiment-cli,experiment}.ts, packages/test-harness/test/experiment.test.ts
What: The experiment CLI takes --output-dir and tests use a temp directory, so a test run never overwrites a user's results/<name>/; an arm whose plan is not in the experiment's registry runs on the serial path instead of changing behaviour across worker counts.
Tests: experiment + cli 41 passed, typecheck clean (coordinator); fast harness suite 305 passed, 20 skipped (worker).
Worker: gpt-6.1-terra · Reviewer: Claude Opus (coordinator)
