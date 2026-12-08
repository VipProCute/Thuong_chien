T362 rank traces only when scoring v2 inputs exist (fixes 12 H04/H05 failures since T356)
`runBetaJob` collects weekly rank traces only with `scoringV2`, `scoringTargets` and scoring state; otherwise B-6 reports unavailable traces instead of the job throwing. Real Beta runs unchanged. New H04 regression for content without scoring v2.
Tests: beta-h04 + beta-h05 + beta-npc-strength 3 files / 30 passed (coordinator rerun; baseline 12 failed); harness typecheck 0 (worker).
