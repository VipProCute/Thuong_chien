T00n Restore LF line endings
Scope: docs/PROGRESS.md, docs/contracts.md, packages/contracts/src/{state,content,report,api}.ts, scripts/agents/accept-task.sh
What: coordinator edits made with Python text mode on Windows wrote CRLF; back to LF so diffs show only real changes.
Tests: npm test -w packages/contracts -> 144 passed.
Limits: none.
Worker: Claude Opus (coordinator) · Reviewer: coordinator
