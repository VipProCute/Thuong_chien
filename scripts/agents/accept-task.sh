#!/usr/bin/env bash
# Accept a task as a local PR: commit its paths on task/<id> and merge into the current branch (main, or a session worktree branch later fast-forwarded into main) with --no-ff.
#   bash scripts/agents/accept-task.sh <Txx-slug> <path>...
# The PR description is read from docs/prs/<Txx-slug>.md (first line = title) and committed with the task.
set -euo pipefail
ID="$1"; shift
DESC="docs/prs/$ID.md"
[ -f "$DESC" ] || { echo "missing $DESC" >&2; exit 1; }
TARGET="$(git branch --show-current)"
case "$TARGET" in main|claude/*) ;; *) echo "run from main or a claude/* session branch" >&2; exit 1 ;; esac
TITLE="$(head -1 "$DESC")"; BODY="$(tail -n +2 "$DESC")"  # read now: the file is not on the target until the merge
TRAILER="Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
# Never check out another branch: workers keep editing this working tree, and a checkout would
# briefly remove or overwrite their files. Commit on the task branch and build the merge with plumbing.
# R08-01: build the tree in a private index from the target, so unrelated staged changes never leak in.
OLD=$(git rev-parse "refs/heads/$TARGET")
IDX="$(git rev-parse --git-dir)/accept-index.$$"; trap 'rm -f "$IDX"' EXIT
GIT_INDEX_FILE="$IDX" git read-tree "$OLD"
GIT_INDEX_FILE="$IDX" git add -- "$DESC" "$@"
TASK=$(git commit-tree "$(GIT_INDEX_FILE="$IDX" git write-tree)" -p "$OLD" -m "$TITLE" -m "$BODY" -m "$TRAILER")
git branch -f "task/$ID" "$TASK"
MERGE=$(git commit-tree "$TASK^{tree}" -p "$OLD" -p "$TASK" -m "Merge task/$ID: $TITLE" -m "$BODY" -m "$TRAILER")
# R08-02: compare-and-swap, abort if the target moved meanwhile.
git update-ref "refs/heads/$TARGET" "$MERGE" "$OLD"
git reset -q -- "$DESC" "$@"  # keep the shared index in step with the new HEAD for these paths
git log --oneline -1
