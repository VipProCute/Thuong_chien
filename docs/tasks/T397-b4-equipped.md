# T397 — `beta-ablation --player b4-equipped`: an arm that actually owns WMS/TMS/synergy

Work in the repository you were started in (your current directory). Read `AGENTS.md`, the coordinator's review `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r28-b4-ablation.md` (§4 is the spec), `packages/test-harness/src/experiments/beta-ablation.ts`, `beta-common.ts`, `tech-player.ts`, `service2-player.ts`. Ponytail full. Model: gpt-6.1-sol. **Owns only `packages/test-harness/**`.**

## Why
B-4 fails because the techPlayer owns WMS in 3/8 base runs and TMS in none, so `no-wms`/`no-tms`/`no-synergy` are mostly no-ops (R28). We need an arm where the systems are live.

## Do
1. Add player `b4-equipped` (selectable in `beta-ablation` only; default player and every existing output unchanged): service2 operations + a predeclared legal paid tech schedule **Vin DMS 1★ + ERP 1★ + WMS 2★ + TMS 2★** (Vin-4 pick synergy, R28 §4), bought through real offers / focus upgrades / rerolls with real cash and upkeep (reuse tech-player buying helpers; no free grants, no contract change).
2. The same schedule runs in every ablation variant (so `no-tms` still owns TMS with its effect switched off). If the schedule cannot be completed (cash, offers), mark the run `exposure=incomplete` in rows and exclude it from the gate with a count, never silently fall back.
3. Rows: per week, owned/equipped family·vendor·stars and the week each item became active; the summary prints exposure counts per mechanism (runs where the system was live ≥ 26 weeks) next to the existing B-4 lines.
4. Tests: default ablation unchanged; the equipped schedule acquires the four items in a short fixture (or fails visibly with `incomplete`); no 52-week matches in tests.

## Checks (run exactly)
`npx vitest run --root packages/test-harness test/beta-ablation.test.ts` (add the file if missing) and `npm run typecheck`.

## Report
AGENTS.md shape; give the exact cloud CLI.
