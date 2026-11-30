# T65c — G4: a smarter news-reading player (user decision 2026-11-30)

Owner paths (touch nothing else): `packages/test-harness/src/experiments/g4-information.ts`, `packages/test-harness/test/g4-information.test.ts`, `docs/PLAN-MARKET.md` (G4 row), `docs/model/logit-v2.md` (only if you cite a parameter). Do NOT touch content, sim-core, `match.ts`, `experiment.ts`. No dependencies. Ponytail **full**.

## Why
G4.1 failed: the reads-news arm won only 12/50 paired seeds (24 %, target 55–70 %), ties 22. Its rule was crude (cover 14 ± 7 days for any own-seat UP/DOWN item). **The user chose to improve the player, not the content.** The player may use only what a real player sees: its own owner projection and weekly report (`marketNews` with `kind`, `demandDirection`, `regionIds`, `categoryIds`, `weeksLeft`; alerts; its own sales history). Never the hidden schedule or `eventRules` (public content no longer carries them).

## Do exactly this
1. Read `g4-information.ts` and the T65 results (`packages/test-harness/results/g4-information/`) to see why it lost: e.g. ordering more on a WARNING that turns out false (warnings are only partly reliable), stock arriving after the event ends (lead time vs `weeksLeft`), DOWN reactions cutting sales that were not lost, ties because the news never targets the seat.
2. Design a small, explainable rule (≤ ~40 lines, constants at the top with one-line why each), e.g.:
   - act on `EVENT` (confirmed) fully, on `WARNING` partially (a documented fraction);
   - size the extra cover to `weeksLeft` and the supplier lead time, and stop when `weeksLeft` reaches 0;
   - on UP: raise cover; optionally raise the price index one step (100→105 %) while the event lasts, since demand is higher; on DOWN: lower cover but never below the baseline safety stock;
   - supply-side news (PO cost / lead time up): order earlier at the current price.
   Keep the **ignore** arm byte-identical to today.
3. Run `npm run experiment -w packages/test-harness -- g4-information --seeds 50`; report G4.1 (wins / ties / losses / share) and G4.2. If G4.1 > 70 % the player is too strong for the target band: report it and soften one documented constant once. If < 55 %, iterate at most 3 rule variants, reporting each; then stop and report.
4. Update the test (fast: 2–3 seeds) for the new rule's key behaviours (WARNING partial vs EVENT full, stop at weeksLeft 0, no schedule access).
5. Update the G4 row in `docs/PLAN-MARKET.md` with the numbers and the rule in one sentence.

## Acceptance (run, paste summary lines)
- the 50-seed G4 run summary (each variant tried)
- `npx vitest run test/g4-information.test.ts` inside `packages/test-harness`
- `npm run typecheck -w packages/test-harness`
Do not commit. Final report in the AGENTS.md shape.

## Resume note (2026-11-30 15:20, coordinator)
The GPT usage limit stopped the previous run mid-task. Your partial changes are still in the working tree: run `git diff` on your owned paths first, keep what is right, and continue from there instead of starting over. Then do the acceptance steps.
