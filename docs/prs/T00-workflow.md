T00 Workflow: one task per branch, local PRs
Scope: docs/WORKFLOW.md, scripts/agents/accept-task.sh, docs/prs/
What: Defines task size and the branch -> accept -> merge --no-ff flow; script commits a task on task/<id> and merges it with this file as the PR description.
Tests: manual run of the script on this task
Limits: no remote; PR = local merge commit until the repo is pushed
Worker: coordinator (Opus) - Reviewer: user
