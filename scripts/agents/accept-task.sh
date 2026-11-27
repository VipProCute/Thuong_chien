#!/usr/bin/env bash
# Accept a task as a local PR: commit its paths on task/<id> and merge into main with --no-ff.
#   bash scripts/agents/accept-task.sh <Txx-slug> <path>...
# The PR description is read from docs/prs/<Txx-slug>.md (first line = title) and committed with the task.
set -euo pipefail
ID="$1"; shift
DESC="docs/prs/$ID.md"
[ -f "$DESC" ] || { echo "missing $DESC" >&2; exit 1; }
[ "$(git branch --show-current)" = "main" ] || { echo "run from main" >&2; exit 1; }
TITLE="$(head -1 "$DESC")"; BODY="$(tail -n +2 "$DESC")"  # read now: the file is not on main until the merge
TRAILER="Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git switch -q -c "task/$ID" 2>/dev/null || git switch -q "task/$ID"
git add -- "$DESC" "$@"
git commit -q -m "$TITLE" -m "$BODY" -m "$TRAILER"
git switch -q main
git merge -q --no-ff "task/$ID" -m "Merge task/$ID: $TITLE" -m "$BODY" -m "$TRAILER"
git log --oneline -1
