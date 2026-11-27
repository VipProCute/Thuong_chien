#!/usr/bin/env bash
# Run a Claude Code headless worker whose model is served by the local CLIProxyAPI.
#   bash scripts/agents/run-worker.sh <model> <task-file> <log-file>
# Runs in the repo root. Keys come from the proxycli skill's proxy-env.sh; nothing secret lives here.
MODEL="$1"; TASK="$2"; LOG="$3"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
S="$(cygpath -u "$USERPROFILE")/.claude/skills/proxycli/scripts"
source "$S/proxy-env.sh" >/dev/null 2>&1 || { echo "proxy not reachable" >&2; exit 1; }
CFG="$(cygpath -u "$LOCALAPPDATA")/tc-agent-worker-config"; mkdir -p "$CFG"
BASE="$CLIPROXY_BASE"
case "$MODEL" in gemini-*)
  BASE="http://127.0.0.1:8318"
  # Gemini needs the system-prompt shim (see proxycli skill); start it once if the port is closed.
  curl -s -o /dev/null --max-time 2 "$BASE" || { node "$(cygpath -w "$S/system-shim.js")" >/dev/null 2>&1 & sleep 2; } ;;
esac
UNSET=$(env | grep -o '^CLAUDE[A-Z_]*' | sed 's/^/-u /' | tr '\n' ' ')
cd "$ROOT" || exit 1
# Shell access is limited to tests and typecheck: no node -e, no arbitrary npm scripts, no install/commit.
env $UNSET ANTHROPIC_BASE_URL="$BASE" ANTHROPIC_AUTH_TOKEN="$CLIPROXY_KEY" CLAUDE_CONFIG_DIR="$CFG" \
  claude -p "Read the file $TASK and do the task it describes. Follow AGENTS.md. End with the final report it requires." \
  --model "$MODEL" --permission-mode acceptEdits \
  --allowedTools "Read" "Edit" "Write" "Glob" "Grep" "Bash(npm test -w *)" "Bash(npm run typecheck*)" "Bash(npx vitest run *)" "Bash(node --test *)" "Bash(git status*)" "Bash(git diff*)" \
  --disallowedTools "WebFetch" "WebSearch" \
  --max-turns 120 > "$LOG" 2>&1
echo "worker $MODEL exit $? log $LOG" >&2
