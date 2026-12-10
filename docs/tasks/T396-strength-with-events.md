# T396 — `beta-npc-strength --events on`: measure B-1/B-6 with seasons and announced market events

Work in the repository you were started in (your current directory). Read `AGENTS.md`, the coordinator's `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r27-b6-after-pivots.md` §7 lever 3, GDD §8.1 (events) and row B-6. Ponytail full. Model: gpt-6.1-sol. **Owns only `packages/test-harness/**`.**

## Why
Every Beta experiment hard-codes `events: 'off'` and `experimentContent()` strips `seasons`, `events`, `scenarioStarts` (`packages/test-harness/src/experiments/beta-common.ts` ~27, 82, 85–88, 183). GDD B-6 is about real matches, where announced demand/supply/cost events every 3–5 rounds create comeback chances. R27 says the stationary run cannot tell whether B-6 passes with events.

## Do
1. Add an `--events on|off` option (default `off`, so every existing command and result stays byte-identical) to `beta-npc-strength` only. With `on`: keep the content's `seasons`, `events` and `scenarioStarts` (risks/cards/hazards stay off as today), pass `events: 'on'` to `matchConfig`, and record it in the manifest/summary header so results are never mixed up.
2. Keep the seeded start week behaviour the server uses for event matches (find how `startWeekOfYear` is chosen for Beta matches and reuse it; deterministic from the seed).
3. Tests: default stays off and content unchanged; `on` keeps seasons/events and sets the config; the manifest says which. No 52-week matches in tests.

## Checks (run exactly)
`npx vitest run --root packages/test-harness test/beta-npc-strength.test.ts test/beta-common.test.ts` (whichever of these exist; add a small test file if neither covers it) and `npm run typecheck`.

## Report
AGENTS.md shape; give the exact CLI to run on the cloud.
