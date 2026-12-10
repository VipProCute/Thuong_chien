# T386 — utility-v3 NPCs can pivot sector when it pays (R23 L3, B-6)

Work in the repository you were started in (your current directory). Read `AGENTS.md`, `docs/ENGINE-INTEGRATION.md`, `docs/model/npc-utility-v1.md`, then the coordinator's review `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r23-rank-dynamics.md` (findings row "No deliberate pivot/recovery opportunity" and section L3), GDD §12.5 row B-6 ("Chuyển ngành có đáng?") and the sector-switch rules (search `SWITCH_SECTOR` / `chuyển ngành`). Ponytail full. Model: gpt-6.1-sol. **Owns only `packages/sim-core/src/npc/**` and `packages/sim-core/test/**`.** No contracts, content, harness or server edits; write needs under Requests.

## Why
B-6b: the company last at week 26 reaches the final top two in 0/112 matches (target 10–25 %). The sector policy `decideNpcSectorCommands` (`packages/sim-core/src/npc/sector-policy.ts`) already prices a switch, but `utility-v3-compose.ts` (~line 212) passes `candidates: []` and `stayWeeklyContributionVnd: 0`, and the composer's reservation throws for any spender it does not know (`No authoritative reservation for command`, ~line 110). So no NPC can ever pivot.

## Do
1. In the v3 composer, build `publicFacts` from information the NPC may legally see: its own recent weekly reports (stay contribution = trailing own operating contribution, e.g. last 4 weeks' mean, never another company's private data) and public category/region facts already in content (the SETUP public facts) plus the public switch quotes (`validateSectorSwitch` costs: fee, refit, storage) and a conservative liquidation-loss estimate for current stock. Target contribution must be an estimate from public facts only (e.g. public category margin × a demand proxy the NPC already uses); document the formula in one comment line. No hidden demand, no rival private state.
2. Add the authoritative cash reservation for `SWITCH_SECTOR` in the composer's reservation step (fee + refit + storage from the same quote), so a switch cannot double-spend cash already reserved by orders/tech/channels, and fails closed if the quote is missing.
3. Keep the policy's existing hysteresis (strictly positive gain after investment and foregone weeks, cooldown, horizon > preparation). Add only what is needed for midgame use: consider a pivot at most once every 4 weeks per company (deterministic, no new RNG draws), only when weeksRemaining ≥ 12.
4. Content without `sector` must behave byte-identically (no RNG draws, same commands). Profiles keep their own `paybackWeeks`.
5. Tests: composer proposes a switch when public target contribution clearly beats stay after costs; does not when it does not; reservation blocks a switch the remaining cash cannot fund; no-sector content unchanged (same command bytes). Small fixtures only, no 52-week matches.

Goldens will change (Beta tech-golden, beta-perf, v3-work, perishable bytes): do not edit pinned hashes in harness tests; list the failing pins in your report. Sim-core pins inside your owned tests may be updated only if the failure is the expected behaviour change, and say which.

## Checks (run exactly)
`npm test -w @tc/sim-core` and `npm run typecheck`. Do not run experiments (cloud only).

## Report
AGENTS.md shape. Under Known limits: the target-contribution estimate you used and how it could mislead an NPC.
