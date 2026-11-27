T00c Project status file and worker stop script
Scope: docs/PROGRESS.md, CLAUDE.md, scripts/agents/stop-worker.sh, docs/tasks/ (screen and T20 briefs)
What: PROGRESS.md is the single place to resume from (status, how work is done, in-flight tasks, next steps, decisions, open items); CLAUDE.md tells coordinator sessions to read it first. stop-worker.sh kills a worker process tree (a stopped wrapper left a Gemini worker editing files).
Tests: n/a (docs and a helper script)
Limits: PROGRESS.md must be updated by hand after each merge
Worker: coordinator (Opus) - Reviewer: user
