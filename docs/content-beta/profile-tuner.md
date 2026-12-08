# T363 — utility-v3 profile tuning

## Status and compatibility

Tooling only: **no tuning run, tuned values, or strength acceptance is claimed**. Local verification uses small/mocked fixtures, not annual Beta matches. The provisional T343 BRAND/LEAN preferences remain the defaults.

`Content.npcV3ProfileTuning` is optional. Each of the seven NPC profile keys is optional and contains a partial, strict object. `v3Profile` applies overrides **after** existing v3 preferences, only to operations. Setup, frozen utility-v1/v2 parameters, downstream tech/channel/risk preferences and default content stay unchanged. Absent/empty tuning adds no RNG draws and yields identical decisions. Contracts patch: 0.12.11 → 0.12.12; coordinator synchronizes the lockfile. No new root exports are needed.

Allowed contract fields (the tuner searches a smaller grid below):

| Field | Valid bounds |
|---|---|
| carryingWeight | 0–1 |
| cashPenaltyWeight | 0–20 |
| safetyWeeks | integer 0–52 |
| shareWeight | 0–10,000 |
| lowPriceWeight | 0–10,000,000 |
| tau | 1–10,000,000 |
| priorElasticity | −8…−0.1 |
| newsTrust | 0–1 |
| warningCoverDays | integer 0–21 |
| covers | 1–4 integer choices, each 7–21 days |

No price grid, setup weights, inactive margin weight or new engine mechanism is added. Parsing content validates overrides at the trust boundary. Do not paste a result into an already frozen live content version: coordinator owns content adoption/version routing and any opted-in golden changes.

## Measurement and objective

The evaluator reuses `beta-npc-strength.createExperiment` and `runBetaExperiment`:

- 52 weeks; 8 companies; `utility-v3`, Beta `logit-v3` preset and **scoring v2** required.
- Sensible player: **service2 / p100-c14**, not the old baseline player policy.
- Canonical final ranks; first-place ties split one win equally; all eight shares sum to one.
- All seven profile-to-slot rotations on every seed, with the same public setup and company RNG streams as strength.
- Events, seasons and risks off through the shared `experimentContent` seam.
- Default one scheduled sample label and `public-best` player seat, matching the 32d1828/T343 strength setup. Multiple public-best labels would duplicate matches, so the tuner rejects them. `--player-seat fixed --seats N --seat-from K` instead uses the shared industry-major sampled seat order. Seat selection is frozen before training.

Training objective (linear distance, no reward inside a band):

`Σ NPC max(0, 0.05 − winShare, winShare − 0.40) + max(0, 0.20 − playerShare, playerShare − 0.40)`.

All seven profiles enter the objective even when only some are tuned. Bankruptcy shares are reported separately; they are **not** in this requested objective. This is not the full acceptance suite (best frozen plan ≤60%, bankruptcy ≤2%, seasonal/service/margin/coverage gates remain separate).

For each population (`training`, `heldout`), `result.json` reports wins, appearances, split share and 95% Wilson limits. Without ties these are ordinary binomial Wilson intervals. With fractional ties, the lower limit uses outright wins and the upper limit uses all co-wins, conservatively bracketing the split-share interval rather than pretending fractional wins are integer binomial hits. Rotations/seats sharing a seed are correlated: these are **marginal diagnostic intervals, not independent-seed acceptance evidence**. A separate, larger seed-cluster confirmation is still required.

## Successive halving and declared parameter space

1. Evaluate the existing content/default override on **all training seeds**. Identify NPC profiles outside [5%,40%] using training results only. Never inspect held-out results to pick profiles.
2. Keep the baseline candidate plus seven independently sampled candidates by default. Sample only failing profiles; retain all other overrides. If no NPC misses, the pool contains only the baseline (the sensible-player objective is still reported).
3. Evaluate each candidate on the first training seed. Keep the best half (round up).
4. Evaluate survivors on the first two training seeds; keep the best half.
5. Evaluate survivors on all training seeds. Compare the best survivor against the baseline measured on that same full set. Lower candidate index breaks exact objective ties, so an equally good baseline wins. Selection uses **no held-out data**.
6. Evaluate **only that frozen winner** on the declared, disjoint held-out seeds. Output its ready-to-paste `npcV3ProfileTuning` object, even if held-out results miss the bands. Do not automatically retune against the holdout.

Default training seeds: **1,2,3,4**. Held-out seeds: **1001,1002,1003,1004**. Both explicit lists are saved before the first evaluation; duplicates/overlap/uint32 overflow are rejected. Training prefixes are nested. Proposal RNG uses `createRng(seedFor(rngSeed, 'beta-tune-profiles', candidateIndex))`, default explicit search seed **363**. Fixed profile/field order and candidate-index tie breaks make scheduling/resume deterministic.

| Coordinate | Sampled choices |
|---|---|
| carryingWeight | 0, 0.025, 0.05, 0.1 |
| cashPenaltyWeight | 1, 2, 3, 5 |
| safetyWeeks | 2, 3, 4, 5 |
| shareWeight | 0, 200, 600, 1300 |
| lowPriceWeight | 0, 500,000, 1,000,000 |
| tau | 250,000, 800,000, 1,100,000 |
| covers | [7], [7,10], [7,10,14], [7,14,21] |

These are **game assumptions, to measure**, not researched elasticities or guaranteed strength improvements. Endpoints/choices are from the existing v1/v2/v3 anchors and declared historical tuner bounds (`docs/model/npc-utility-v1.md`, T343 record); 0.025 is an interior point between zero and the existing 0.05 carrying penalty. Prior elasticity/news remain unchanged in this search to limit dimensions, especially since events are off. Eight candidates are deliberately a small exploratory search, not an exhaustive optimum. No parameters are automatically adopted.

## Durable checkpoints and resume

`checkpoint.jsonl` is created exclusively: a fresh run refuses an existing journal rather than overwriting it. The header freezes config, parameter-space version, effective content SHA-256 and source SHA-256. The source digest covers sorted contracts/content/sim-core/harness source trees, contracts package metadata and the lockfile, including dirty source bytes. A resume rejects changed config, source or content before evaluating candidates. Keep the same committed snapshot/dependency environment.

Every **completed candidate evaluation**, including baseline and final held-out evaluation, appends its tuning, exact seed list and validated win/bankruptcy counts, then **fsyncs** the journal. No candidate-level work is considered saved until fsync returns. On restart, completed records are validated/replayed without simulation; a partial final line is truncated and fsynced. A malformed complete line or unexpected evaluation order fails closed. An interruption loses at most the one in-flight candidate evaluation. Use one writer per directory; concurrent writers are not supported.

`--resume <dir>` restores all configuration from the journal. Only `--threads` may accompany it. `result.json` is a derived report; the journal, not that report, is the recovery source. A completed resume regenerates the report without re-evaluating held-out seeds. Download/archive the entire output directory before the cloud session's ephemeral filesystem is discarded; resume requires those bytes, not merely the directory name.

## Kaggle commands and budget (coordinator only; not run locally)

From the pinned project snapshot on Kaggle, **4 CPU**:

```sh
npm run experiment -w packages/test-harness -- beta-tune-profiles --threads 4 --candidates 8 --rng-seed 363 --train-seeds 1,2,3,4 --heldout-seeds 1001,1002,1003,1004 --seats 1 --player-seat public-best --output-dir /kaggle/working/t363-profiles
```

Through the existing uploader, after the coordinator commits/pushes the implementation:

```sh
python scripts/kaggle/run_kaggle.py push --label t363-profiles --ref <merged-sha> --cmd "npm run experiment -w packages/test-harness -- beta-tune-profiles --threads 4 --candidates 8 --rng-seed 363 --train-seeds 1,2,3,4 --heldout-seeds 1001,1002,1003,1004 --seats 1 --player-seat public-best --output-dir /kaggle/working/t363-profiles"
```

Resume after restoring the archived directory into the same path and checking out the same source:

```sh
npm run experiment -w packages/test-harness -- beta-tune-profiles --resume /kaggle/working/t363-profiles --threads 4
```

Maximum default work: baseline 4 seed-equivalents + 8×1 + 4×2 + 2×4 + final held-out 4 = **32 seed-equivalents × 7 rotations = 224 annual eight-company matches**. Reused baseline evaluations can reduce this. At the task's **2–3 core-minutes per match**, 448–672 core-minutes / 4 CPUs = **1.87–2.80 ideal hours**. Seven jobs per seed require two four-CPU waves, giving roughly **2.13–3.20 hours** before parsing/worker-start/I/O overhead; a 2× allowance remains **4.27–6.40 hours (<8 h)**. This is a sizing estimate, not measured tuner runtime or a hard deadline guarantee. Increased candidates/seats/seeds multiply work and can exceed the budget. The CLI limits workers to four and runs candidates sequentially; only independent matches inside one candidate use the existing pool. A 12-hour cut is recoverable from the journal.

Only focused Vitest, contracts tests and typechecks are authorized on the user's PC. Full Beta conformance/performance goldens, actual tuning, independent-seed confirmation and adoption remain coordinator/cloud work.
