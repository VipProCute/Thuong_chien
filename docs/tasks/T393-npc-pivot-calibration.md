# T393 — NPC sector pivots: calibrate the public target estimate by the NPC's own seat

Work in the repository you were started in (your current directory). Read `AGENTS.md`, `docs/prs/T386-npc-sector-recovery.md` and the T386 code in `packages/sim-core/src/npc/utility-v3-compose.ts` (sector block near the end of `composeV3`) and `packages/sim-core/src/npc/utility-v3-setup.ts` (`publicSeatContribution`). Ponytail full. Model: gpt-6.1-sol. **Owns only `packages/sim-core/src/npc/**` and `packages/sim-core/test/npc-v3-sector-recovery.test.ts`.**

## Why
GitHub Actions `npcs12-3b1281e` (16 seeds × 7 rotations, 52 weeks): **110–117 companies switched sector in 28 matches per shard, i.e. about 4 of 8 companies every match**. The target estimate (`publicSeatContribution`: SETUP public audience × margin, minus starter wages/rent) is compared with the stay value (own trailing 4-week net profit), so the target is systematically optimistic. A sector switch should be an occasional, well-founded move (GDD B-6 asks whether it is worth it), not the norm.

## Do
1. Calibrate: `calibration = clamp(ownTrailingContribution / publicSeatContribution(ownRegion, ownCategory), 0, 1)` (own data + public data only; if the own-seat proxy is ≤ 0 or missing, skip pivots). Target weekly contribution = `publicSeatContribution(target) × calibration`. One comment line for why.
2. Keep the existing hysteresis and add a margin of safety: propose a switch only when the computed gain also exceeds the total investment (fee + refit + storage + liquidation loss) itself, i.e. gain ≥ investment (payback within half the remaining evaluation horizon). Deterministic, no RNG.
3. Content without `sector` stays byte-identical.
4. Tests: a profitable NPC whose own seat earns only 40 % of its public proxy does **not** switch to a target whose raw proxy is 1.5× its own proxy; a loss-making NPC switches when the calibrated target clearly beats stay after costs; no-sector unchanged.

## Checks (run exactly)
`npx vitest run --root packages/sim-core test/npc-v3-sector-recovery.test.ts test/npc-utility-v3.test.ts test/npc-utility-v3-compose.test.ts` and `npm run typecheck`. Do not edit pinned hashes in other tests; list failures you see.

## Report
AGENTS.md shape.
