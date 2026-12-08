# T363 — Beta utility-v3 profile tuning: content seam + cloud tuner

Read `AGENTS.md`, `docs/tasks/BETA-COMMON.md`, `docs/content-beta/decisions.md` (R13 NPC strength targets line ~72, T340 `npcCardTuning` precedent, T343 weak-profile record), `docs/content-beta/npc-strength-32d1828-scoring-v2.md`, `docs/model/npc-utility-v1.md`, `packages/sim-core/src/npc/utility-v3.ts` (`v3Profile`, ~line 53), `npcParams`/`profilePolicy`, `packages/test-harness/src/experiments/beta-npc-strength.ts`, `beta-common.ts`, and the M1 `packages/test-harness/src/tune-npc.ts` (idea only: it leaks seeds between training and evaluation; do not copy that). Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/contracts/src/**` (one optional field + version bump 0.12.11 → 0.12.12 + its test), `packages/sim-core/src/npc/utility-v3.ts` (read the field), `packages/sim-core/test/**` (new test), `packages/test-harness/src/experiments/beta-tune-profiles.ts` (new), `packages/test-harness/test/beta-tune-profiles.test.ts` (new), `packages/test-harness/src/experiment-cli.ts` (one dispatch line), `docs/content-beta/profile-tuner.md` (new).

## Why
Scoring v2 strength run (32d1828, before T343): BRAND_BUILDER won 1.8 %, LEAN_OPERATOR 3.6 % (floor 5 %), SERVICE_CHAMPION 39.3 % (cap 40 %). T343 hand-tuned BRAND/LEAN on one seed. A fresh measurement comes tonight; this task builds the tool so that, if profiles still miss the band, a tuned set can be searched on the cloud the same night.

## Coordinator ruling (contract change approved)
Optional `Content.npcV3ProfileTuning`: per profile, a partial override of the existing v3 operational params (only numeric fields that `v3Profile` already sets or reads: e.g. `carryingWeight`, `cashPenaltyWeight`, `safetyWeeks`, `shareWeight`, `lowPriceWeight`, `tau`, cover choices), zod-validated with sane bounds. Absent field ⇒ today's behaviour byte for byte (golden hashes unchanged; prove it with the existing conformance/perf goldens). Same pattern as `npcCardTuning`.

## Do
1. Contracts field + sim-core read in `v3Profile` (override applied last). Tests: absent = identical decisions; present = only the named profile's params change; bounds rejected.
2. `beta-tune-profiles` experiment: search over a small declared parameter space for the profiles that miss the band.
   - Objective on **training seeds**: distance of each profile's win share from [5 %, 40 %] plus distance of the sensible player's win share from [20 %, 40 %], using the same scoring (v2) and seat sampling as `beta-npc-strength`.
   - Method: cross-entropy method or successive halving (cheap candidates on few seeds, survivors on more). Fixed RNG from `sim-core/rng` with an explicit seed.
   - **Held-out seeds** (disjoint, declared up front) evaluate only the final candidate; report train vs held-out shares with Wilson CIs.
   - **Checkpoint after every evaluated candidate** (JSONL, fsync) and `--resume <dir>`, so a 12 h Kaggle cut loses at most one candidate.
   - Output: the best override as a ready-to-paste `npcV3ProfileTuning` object.
3. Tests on tiny fixtures (few weeks, 1–2 seeds, mocked evaluations where possible): objective arithmetic, candidate sampling determinism, train/held-out disjointness, checkpoint/resume round-trip.
4. `profile-tuner.md`: method, parameter space, and the Kaggle command (4 CPU, < 8 h, sized from: one 52-week 8-company Beta match ≈ 2–3 core-minutes).

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc` or the new tuner here: the user's PC must stay free. Only focused `npx vitest run <file>`, `npm test -w @tc/contracts`, `npm run typecheck`.
