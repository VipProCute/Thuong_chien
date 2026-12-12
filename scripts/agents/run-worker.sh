#!/usr/bin/env bash
# Run a Claude Code headless worker whose model is served by the local CLIProxyAPI.
#   bash scripts/agents/run-worker.sh <model> <task-file> <log-file>
# Runs in the repo root. Keys come from the proxycli skill's proxy-env.sh; nothing secret lives here.
# The whole body is one function so bash parses the file before running it: editing this file
# while a worker runs no longer corrupts that run (it did on 2026-11-27).
main() {
  local MODEL="$1" TASK="$2" LOG="$3"
  local ROOT S CFG BASE UNSET CODE
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  S="$(cygpath -u "$USERPROFILE")/.claude/skills/proxycli/scripts"
  source "$S/proxy-env.sh" >/dev/null 2>&1 || { echo "proxy not reachable" >&2; return 1; }
  CFG="$(cygpath -u "$LOCALAPPDATA")/tc-agent-worker-config"; mkdir -p "$CFG"
  BASE="$CLIPROXY_BASE"
  case "$MODEL" in gemini-*)
    # The user switched Gemini off (accounts blocked/exhausted); only run it when they turn it back on.
    [ "${TC_ALLOW_GEMINI:-0}" = "1" ] || { echo "Gemini is off for this project (set TC_ALLOW_GEMINI=1 only with the user's OK)" >&2; return 1; }
    BASE="http://127.0.0.1:8318"
    # Gemini needs the system-prompt shim (see proxycli skill); start it once if the port is closed.
    curl -s -o /dev/null --max-time 2 "$BASE" || { node "$(cygpath -w "$S/system-shim.js")" >/dev/null 2>&1 & sleep 2; } ;;
  esac
  UNSET=$(env | grep -o '^CLAUDE[A-Z_]*' | sed 's/^/-u /' | tr '\n' ' ')
  cd "$ROOT" || return 1
  # Shell access: tests, typecheck, build, repo scripts under packages/. No node -e, no install, no commit.
  # No experiment/sweep/plan/tune-npc: balance runs go to Kaggle/Colab/Modal, never the user's PC (user, 2026-12-08).
  # No npm test (full suites froze the PC, 2026-12-11): workers run named files with npx vitest; suites run on Actions.
  env $UNSET ANTHROPIC_BASE_URL="$BASE" ANTHROPIC_AUTH_TOKEN="$CLIPROXY_KEY" CLAUDE_CONFIG_DIR="$CFG" \
    claude -p "Read the file $TASK and do the task it describes. Follow AGENTS.md. End with the final report it requires." \
    --model "$MODEL" --permission-mode acceptEdits \
    --allowedTools "Read" "Edit" "Write" "Glob" "Grep" "Bash(npm run typecheck*)" "Bash(npm run build*)" "Bash(npx vitest *)" "Bash(npx tsc *)" "Bash(node --test *)" "Bash(node packages/*)" "Bash(node --cpu-prof *)" "Bash(mkdir *)" "Bash(ls *)" "Bash(git status*)" "Bash(git diff*)" \
    --disallowedTools "WebFetch" "WebSearch" "PowerShell" "Bash(npm test*)" \
    --output-format stream-json --verbose --max-turns 120 > "$LOG.jsonl" 2>&1
  CODE=$?
  # Human-readable log: the final report plus every denied tool call.
  node -e '
const lines = require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean)
for (const l of lines) { let o; try { o = JSON.parse(l) } catch { continue }
  if (o.type === "result") { console.log(o.result || o.subtype); for (const d of o.permission_denials || []) console.log("DENIED", d.tool_name, JSON.stringify(d.tool_input).slice(0, 200)) } }
' "$LOG.jsonl" > "$LOG"
  echo "worker $MODEL exit $CODE log $LOG" >&2
  return $CODE
}
main "$@"; exit $?
