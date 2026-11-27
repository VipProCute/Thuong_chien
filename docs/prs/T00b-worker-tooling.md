T00b Worker tooling: safer permissions, denial log, preview config
Scope: scripts/agents/run-worker.sh, AGENTS.md, .claude/launch.json
What: Workers may only run tests/typecheck/mkdir/ls/git status|diff (no node -e, no arbitrary npm scripts, PowerShell tool off). Log is stream-json plus a readable report listing every denied call. AGENTS.md tells workers not to pipe test output. launch.json serves docs/design, web and server for previews.
Tests: smoke run of T03a/b/c through the script; denials visible in logs/*.log
Limits: Gemini shim is started per run when port 8318 is closed
Worker: coordinator (Opus) - Reviewer: coordinator
