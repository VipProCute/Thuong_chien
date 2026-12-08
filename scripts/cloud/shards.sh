#!/usr/bin/env bash
# Run N shards of one seeded command in parallel on a cloud box; {i} -> shard index, {from} -> START + i*STEP.
#   bash scripts/cloud/shards.sh 16 1 1 node packages/test-harness/src/experiments/beta-tech-value.ts --seeds 1 --seed-from {from} --output-dir packages/test-harness/results/x/s{i}
# Logs go to packages/test-harness/results/shard-logs (the results volume on Modal/Kaggle). Exit 1 if any shard failed.
set -u
n=$1 start=$2 step=$3; shift 3
logs=packages/test-harness/results/shard-logs; mkdir -p "$logs"
pids=()
for i in $(seq 0 $((n - 1))); do
  from=$((start + i * step)); args=()
  for a in "$@"; do a=${a//\{i\}/$i}; args+=("${a//\{from\}/$from}"); done
  "${args[@]}" > "$logs/shard$i.log" 2>&1 &
  pids+=($!)
done
fail=0
for p in "${pids[@]}"; do wait "$p" || fail=1; done
tail -n 5 "$logs"/shard*.log
exit $fail
