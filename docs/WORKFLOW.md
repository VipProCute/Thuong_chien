# Workflow: one task = one branch = one PR

No remote yet, so a PR is a local branch merged into `main` with `--no-ff`; the merge commit body is the PR description. When the repo goes to GitHub, every task shows as its own merge with its description, and `git log --first-parent main` reads like the PR list.

## Task size
- One concern per task (one module, one screen, one endpoint group), about ≤ 400 lines of logic plus its tests.
- Brief in `docs/tasks/Txx-<slug>.md`: owned paths, exact files, interface it must keep, acceptance tests with the command to run.

## Lifecycle
1. Coordinator writes the brief and creates the branch `task/Txx-<slug>` (parallel workers get their own worktree under `../tc-worktrees/Txx`).
2. Worker codes and runs its tests; it never commits or merges.
3. Coordinator accepts: reads the diff, runs the tests itself, then `bash scripts/agents/accept-task.sh`, which commits the owned paths on the task branch and merges into `main` with the PR description from `docs/prs/Txx.md`.
4. Rejected work goes back to the same worker with the findings; the branch stays open.

## PR description (docs/prs/Txx.md)
```
Txx <title>
Scope: <owned paths>
What: <2-4 lines>
Tests: <command> -> <summary line run by the coordinator>
Limits: <known shortcuts>
Worker: <model> · Reviewer: <who>
```
