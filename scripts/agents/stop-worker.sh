#!/usr/bin/env bash
# Stop a running worker and its whole process tree.
#   bash scripts/agents/stop-worker.sh <task-file>
# Stopping only the bash wrapper leaves claude.exe running on Windows; it then keeps editing files (seen 2026-11-27).
TASK="$1"
[ -n "$TASK" ] || { echo "usage: stop-worker.sh <task-file>" >&2; exit 2; }
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='claude.exe'\" | Where-Object { \$_.CommandLine -like '*$TASK*' } | ForEach-Object { taskkill /PID \$_.ProcessId /T /F }"
