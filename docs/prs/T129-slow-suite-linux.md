T129 test:slow runs on Linux; Modal runs get one log per label
Scope: packages/test-harness/package.json, packages/test-harness/vitest.config.ts, scripts/modal/tune_npc.py
What: `test:slow` was `vitest run "**/*.slow.test.ts"`; on Linux (Modal, Render, CI) the quoted glob is a CLI filter that matches no file, so the slow suite reported "No test files found". It is now the substring filter `slow.test`, and the config switches to the slow include when argv has it. The Modal runner takes `--label` and writes run-<sha>-<label>.log, so parallel jobs on the shared volume never write the same file.
Tests: `npx vitest list slow.test --filesOnly` lists all 6 slow files; plain `npx vitest list` lists none of them.
