# T398 — B-10 acceptance arms: GT / GT+marketplace / GT+D2C on "Hợp" categories

Work in the repository you were started in (your current directory). Read `AGENTS.md`, the coordinator's review `I:/AnhTu/Side_Project/thuong-chien-dms/.claude/worktrees/game-balance-vps-645669/docs/reviews/r29-b10-channels.md` (§3 is the spec), GDD row B-10 and the online-suitability table, `packages/test-harness/src/experiments/beta-channels.ts`, `packages/test-harness/src/channel-player.ts`. Ponytail full. Model: gpt-6.1-sol. **Owns only `packages/test-harness/**`.**

## Why
B-10 was measured on C07/C10/C11/C15: none is in the GDD "Hợp" group (three are large-pack-only, C15 is excluded), and the hybrid arm opens a store + marketplace + D2C with equal-share stock, paying for idle channels (R29).

## Do
1. `beta-channels --b10` (or a new arm set selected by a flag; the default command and outputs stay byte-identical): arms `gt-only`, `gt-marketplace`, `gt-d2c`; no compulsory store.
2. Default seats for `--b10`: offered seats in the GDD "Hợp" categories (C03, C05 large packs, C16–C20 where eligible in content), one region each, from public eligibility, not hard-coded if content exposes it.
3. Sensible online policy (R29 §3): open marketplace only on an eligible SKU; open D2C only when observed contribution after fulfilment/returns covers its fixed cost + setup over remaining weeks; allocate only surplus unexpired stock after GT commitments and forward cover; never let online starve GT. Public information only.
4. Summary per category: paired profit wins vs GT, median incremental profit, small-order loss rows (existing telemetry), and the GDD check "no category where online beats GT on every seed".
5. Tests: default unchanged; `--b10` picks the Hợp seats and the three arms; the surplus rule never allocates below GT commitments (small fixture). No 52-week matches.

## Checks (run exactly)
`npx vitest run --root packages/test-harness test/beta-channels.test.ts test/channel-player.test.ts` (whichever exist) and `npm run typecheck`.

## Report
AGENTS.md shape; give the exact cloud CLI.
