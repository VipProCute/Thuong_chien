# R32 — Why does a market re-draw move a 52-week score by 8–25 %?

Review only. Read `AGENTS.md`, `docs/reviews/r31-b4-equipped.md`, `docs/ENGINE-INTEGRATION.md`, then the code you need under `packages/sim-core/src/` (`round.ts`, `market/**`, `choice.ts`, NPC policy) and `packages/test-harness/src/experiments/beta-ablation.ts`. Model: gpt-6.1-sol. Write **one file**: `docs/reviews/r32-market-noise.md`. Do not change code or content, do not run experiments or match-simulating tests. Python/PowerShell to read CSVs is fine; no `node -e`.

## Evidence
`b4c-4154c08` (commit 4154c08, T400): B-4 with `--controls`, 8 shards × 2 seeds × 4 seats (C01–C04), 52 weeks, events/risks off.
- `I:/AnhTu/Side_Project/_tc_gha_out/b4c-4154c08/b4c-4154c08-<i>/b4c/s<i>/{rows.csv,summary.md,summary.json,manifest.json}` and `…/run-<i>.log`, i = 0…7.
- `rows.csv`: one row per arm × seed × week × company, with `stateHash`, `scoreBps`, `revenueVnd`, `profitVnd`, `cashVnd`, `fillBps`, `gtPacksSold`, `finalRank`, …
- Arms: `base`, `null` (identical to base; confirmed), `jitter-1..3` (same content, `MatchConfig.rngSalt` salts only the `market` and `capacity:*` RNG streams), and five mechanism switch-offs.
- Result: per-shard ALL noise n (q95 of |jitter − base| / base score) = 13.0, 7.6, 8.2, 20.4, 9.7, 24.7, 15.2, 19.2 %. WMS/synergy/pantry effects (2–7 %) sit below it; TMS < 1 %; only reallocation clears it in 7/8 shards.
- Related: B-5 `b5-3cfb84f` fails 26–37 % of rows on every arm in both directions; B-6 (week-4 rank vs final rank) fails.

## Questions
1. **Shape of divergence.** For jitter vs base, per company: how does |Δ revenue|, |Δ profit|, |Δ score| grow week by week? Linear (independent weekly noise adding up), or exponential (feedback)? From which week? Player vs NPCs; per seat.
2. **Which loop amplifies it?** Trace, in code, how one different household draw propagates: stockouts/fill → lost or switched customers → cohort loyalty/memory → cash → orders, staffing, expansion, NPC pivots. Name the files and lines. Rank the loops by evidence in the rows (e.g. does divergence start where `fillBps` differs?).
3. **Is it the score formula?** How much of n comes from score components that are ratios or ranks with small denominators (share, par profit, resilience), versus raw profit?
4. **Luck vs skill.** With this noise, how often does a re-draw change `finalRank` of the player, and of NPCs? Compare with the rank gaps between strategies the gates care about.
5. **Recommendation.** Is this level of path noise a design defect for a 52-week competitive game, or acceptable? If a defect, the smallest engine/content levers that damp it (name them, with expected effect and what they could break, incl. goldens and determinism), and how B-4/B-5/B-6 should then be measured (seeds needed, paired statistics). Separate fact (rows, code) from inference.

## Report
`docs/reviews/r32-market-noise.md`: Verdict first (5–8 bullets), then one section per question with file/line and CSV citations, then the recommendation. Final chat report in the AGENTS.md shape.
