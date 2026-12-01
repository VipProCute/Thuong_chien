T130 Modal runner resumes tune-npc after preemption
Scope: scripts/modal/tune_npc.py
What: Modal restarted a preempted tune container with the same input, and the tuner retrained from iteration 0 (lost 23 iterations, ~1 USD). The function now writes a run-<sha>-<label>.started marker; when it starts again with that marker and a checkpoint on the volume, it adds --resume. A fresh run needs a new --label (or deleting the marker).
Tests: relaunched the stopped run with --resume from the saved checkpoint (iteration 3/300).
