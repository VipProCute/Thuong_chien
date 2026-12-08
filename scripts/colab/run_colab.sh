#!/usr/bin/env bash
# Run one heavy npm command on a Colab Pro high-RAM CPU VM (8 cores, ~0.26 compute units/h), from Git Bash:
#   bash scripts/colab/run_colab.sh <session> <pushed-sha> "<npm command>" [max-hours]
# Uses the owner's Colab CLI from the Zalo AI Challenge project (WSL, OAuth already done there).
# new session -> start the job in the background -> poll every 10 min -> download out.zip -> ALWAYS stop the session,
# so a finished or failed run never keeps burning compute units. Output: I:/AnhTu/Side_Project/_tc_colab_out/<session>.zip
set -u
S="$1"; CMD="$3"; MAX_H="${4:-12}"
# GitHub fetch needs the full SHA; a short one fails with "couldn't find remote ref".
SHA=$(git rev-parse --verify "$2^{commit}") || { echo "unknown sha $2"; exit 1; }
ZAIC="/i/AnhTu/Zalo AI Challenge 2026"
R="/mnt/i/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/continue-project-gpt-217d44/scripts/colab"
OUT_W="/mnt/i/AnhTu/Side_Project/_tc_colab_out"; mkdir -p /i/AnhTu/Side_Project/_tc_colab_out
C="--config /home/vipprocute/.config/colab-cli/tc-sessions.json"
B64=$(printf '%s' "$CMD" | base64 -w0)
colab() { (cd "$ZAIC" && timeout "${CT:-600}" powershell.exe -NoProfile -Command ".\\scripts\\colab.cmd $C $*" 2>&1 | grep -v '^\[colab\]'); }
stop() { colab "stop -s $S" | tail -1; colab usage | tail -3; }
trap 'stop' EXIT
echo "$(date +%H:%M) $S new"; colab "new -s $S ${TC_COLAB_NEW_FLAGS---high-mem}" | tail -1
for t in 1 2 3; do
  CT=300 colab "exec -s $S --timeout 120 --env TC_SHA=$SHA --env TC_CMD_B64=$B64 -f '$R/tc_start.py'" | grep -qE "started|already started" && break
  [ $t = 3 ] && { echo "start failed"; exit 1; }
done
echo "$(date +%H:%M) $S started: $CMD"
deadline=$(( $(date +%s) + MAX_H * 3600 ))
while [ "$(date +%s)" -lt "$deadline" ]; do
  sleep 600
  out=$(CT=300 colab "exec -s $S --timeout 120 -f '$R/tc_tail.py'")
  echo "$(date +%H:%M) $S $(echo "$out" | grep -E '^ROWS|job [0-9]+/' | tail -2 | tr '\n' ' ')"
  if echo "$out" | grep -q '^DONE'; then
    echo "$out" | tail -8
    CT=900 colab "download -s $S /content/out.zip '$OUT_W/$S.zip'" | tail -1
    exit 0
  fi
done
echo "$S hit the ${MAX_H} h cap: downloading partial output"
CT=300 colab "exec -s $S --timeout 300 --env TC_ZIP=1 -f '$R/tc_tail.py'" | tail -2
CT=900 colab "download -s $S /content/out.zip '$OUT_W/$S.zip'" | tail -1
