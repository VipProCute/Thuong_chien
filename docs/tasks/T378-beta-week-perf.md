# T378 — a 52-week Beta match still takes ~3 min per core: halve it without changing any hash

Read `AGENTS.md`, `docs/tasks/T368-v3-npc-perf.md` (the last round of this work and what it already fixed), then the week loop: `packages/sim-core/src/round.ts`, `resolve*.ts`, `validate.ts`, `npc/utility-v3*.ts`, `risk/**`, `online*.ts`, `tech*.ts`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/sim-core/src/**`, `packages/sim-core/test/**` (regression test only). No contracts, content or harness edits.

## Problem
Every balance gate (seat par 291 jobs, risk arms, NPC strength, tech value) is bound by match speed. On Kaggle a 52-week × 8-company Beta match with utility-v3 NPCs, cards, hazards and tech takes ~3 min on one core; seat par is ~17 notebook-hours per seed. `packages/sim-core/test/beta-perf.test.ts` measures the same path in short form (~7.7 s alone on the user's PC).

## Do
1. Find what still grows with weeks, orders, SKUs, outlets or companies in one `resolveWeek` + NPC decisions (full-history scans, per-candidate re-validation, `structuredClone`/spread of whole state, zod `parse` of big objects inside loops, `find` inside loops over outlets×SKUs, re-sorting). One profile allowed: `node --cpu-prof` on **one** Beta match, `TC_THREADS=1`, **at most 8 weeks, at most 3 minutes**. Report the top 10 self-time functions before and after.
2. Fix the real hot paths with the smallest change (index once per week, memoise per week, avoid clones, parse once at the boundary). **Decisions, RNG draws, state bytes and every hash must not change.** Prove with `npx vitest run packages/sim-core/test/beta-perf.test.ts` (its pinned hashes) and the sim-core suite for the files you touch. If a fix would change a hash, drop it and say so.
3. One regression test that bounds work per week by an operation count, not wall clock.

## Hard limit from the user
Do **not** run `npm run experiment|sweep|plan|tune-npc` or the harness conformance/tech-golden suites: the user's PC must stay free. The coordinator measures the speed-up and the 52-week goldens on the cloud.

## Report
AGENTS.md final-report shape, plus the profile tables and beta-perf wall time before/after.
