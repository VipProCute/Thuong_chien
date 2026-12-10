# T395 — NPC pivot calibration floor 0.5, no extra investment margin

Work in the repository you were started in (your current directory). Read `AGENTS.md`, `docs/prs/T386-npc-sector-recovery.md`, `docs/prs/T393-npc-pivot-calibration.md`. Ponytail full. Model: gpt-6.1-sol. **Owns only** `packages/sim-core/src/npc/sector-policy.ts`, `packages/sim-core/src/npc/utility-v3-compose.ts`, `packages/sim-core/test/npc-v3-sector-recovery.test.ts`, `packages/sim-core/test/npc-sector-policy.test.ts`.

## Measured (GitHub Actions, 16 seeds × 7 rotations, 52 weeks)
| variant | pivots per match | sensible player wins |
|---|---|---|
| T386 (no calibration) | ~4 of 8 companies | 26.8 % |
| T393 (calibration clamp 0..1 + gain ≥ investment) | 0 | 16.5 % (fails 20–40 %) |
| calibration only (no margin) | 0 | 16.5 % |
| **floor 0.5, no margin** (exp `be93d9a`) | **~1** | **21.4 %** |
| floor 0.75, no margin | ~2.7 | 25 % (BRAND 43.8 %) |
| floor 0.75 + margin | ~1.1 | 19.6 % |
Coordinator decision: **floor 0.5, no investment margin.**

## Do
1. `utility-v3-compose.ts`: `calibration = Math.max(0.5, Math.min(1, stay / ownProxy))` (keep the skip when the own-seat proxy is ≤ 0 or missing); one comment line with the measurement above.
2. `sector-policy.ts`: remove the `gain >= investment` condition (back to strictly positive gain after investment and foregone weeks); restore its comment.
3. Tests: `npc-sector-policy.test.ts` thresholds back to the T386 values (16,250,000 break-even with 4 selling weeks; evaluation window 3 → none, 4 → one; loss-making break-even 14,000,000). Rewrite the T393 cases in `npc-v3-sector-recovery.test.ts` for the floor: a profitable NPC whose own seat earns 40 % of its proxy is scaled by 0.5 (not 0.4) and does not switch to a target whose raw proxy is only 1.5× its own; a clearly better calibrated target switches; no-sector unchanged.

## Checks (run exactly)
`npx vitest run --root packages/sim-core test/npc-sector-policy.test.ts test/npc-v3-sector-recovery.test.ts test/npc-utility-v3.test.ts test/npc-utility-v3-compose.test.ts` and `npm run typecheck`.

## Report
AGENTS.md shape.
