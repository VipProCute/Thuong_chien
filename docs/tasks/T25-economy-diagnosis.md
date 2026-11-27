# T25 — diagnose the M1 economy: why the player always loses money and never gets an alert (owner: `docs/reviews/economy-m1.md`, `packages/test-harness/src/experiments/**` — read-only everywhere else)

Read `AGENTS.md` (Ponytail **full**), GDD §2.2 one-round example (123–126), §4.2–4.4 (203–238), §4.13 seeds (415–432), §11.1 (926–934), `docs/seed-rationale.md`, `packages/content/src/an-phu-m1.ts`, `packages/sim-core/src/round.ts` (report + alerts), `packages/sim-core/src/market/README.md`, `packages/test-harness/src/match.ts`.

Finding from the harness (`node packages/test-harness/src/cli.ts --seed 1 --weeks 12`): the scripted player loses ≈17.000.000đ **every** week for 12 weeks, market share swings 390 → 7831 bps week to week, and **every week has 0 alerts**, although stock-outs and receivables exist. The GDD expects a playable economy (a sensible player can be profitable; alerts guide the 30-second decision).

## Do exactly this (no changes to sim-core, content or contracts — this is a diagnosis)
1. `packages/test-harness/src/experiments/economy.ts` runnable as `node packages/test-harness/src/experiments/economy.ts`: for seed 1, print per week for the player: units delivered, units sold at shelf, revenue, COGS, wages, logistics, rent, other costs, profit, cash, stock-out days, alerts generated, and why each alert rule did or did not fire. Also run 3 player policies (current script, "price index 100% + PO to 7 days cover", "price index 95% + PO to 14 days") on 50 seeds and print median weekly profit for each.
2. `docs/reviews/economy-m1.md` (≤ 120 lines): the cost breakdown of the loss, which numbers in content or which formula drive it (with file:line), why alerts are always empty (file:line of the rule), whether share swings come from allocation noise or real stock-outs, and a ranked list of concrete fixes (each: change, expected effect, GDD reference, risk). Mark clearly which fixes are content numbers (balance) and which are code bugs.

Run your experiment script (`node packages/test-harness/src/experiments/economy.ts`) and paste its key lines in the review. Do not claim effects you did not measure.
