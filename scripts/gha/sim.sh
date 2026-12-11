#!/usr/bin/env bash
# GitHub Actions balance runs (.github/workflows/sim.yml); the sha must be pushed.
#   bash scripts/gha/sim.sh push   <label> <sha> "<cmd with {i} {from}>" [shards=4] [start=1] [step=1] [threads=4]
#   bash scripts/gha/sim.sh status <label>
#   bash scripts/gha/sim.sh fetch  <label>        # -> I:/AnhTu/Side_Project/_tc_gha_out/<label>/<label>-<i>/
set -eu
op=$1 label=$2
run_id() { gh run list --workflow sim.yml --limit 100 --json databaseId,displayTitle --jq ".[] | select(.displayTitle | startswith(\"sim $label @\")) | .databaseId" | head -1; }
case $op in
  push)
    sha=$(git rev-parse --verify "$3^{commit}")
    gh workflow run sim.yml --ref main -f label="$label" -f ref="$sha" -f cmd="$4" \
      -f shards="${5:-4}" -f start="${6:-1}" -f step="${7:-1}" -f threads="${8:-4}"
    echo "dispatched sim $label @ $sha" ;;
  status)
    gh run view "$(run_id)" --json status,conclusion,jobs --jq '"\(.status) \(.conclusion // "")", (.jobs[] | "  \(.name) \(.status) \(.conclusion // "")")' ;;
  fetch)
    # An empty id makes gh download every run's artifacts (2.5 GB on 2026-12-11): stop instead.
    id=$(run_id); [ -n "$id" ] || { echo "no sim run for $label" >&2; exit 1; }
    out="I:/AnhTu/Side_Project/_tc_gha_out/$label"; mkdir -p "$out"
    gh run download "$id" -D "$out" && ls "$out" ;;
  *) echo "usage: sim.sh push|status|fetch <label> ..." >&2; exit 2 ;;
esac
