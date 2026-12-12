# R35 — B-6 diagnosis: why the week-4 ranking barely predicts the final one

Review only. Read:
- `AGENTS.md`. Never run test suites or experiments on this machine.
- GDD §12.5 rows B-6a and B-6b (search "B-6" in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`) and the scoring section they use.
- `docs/reviews/r27-*.md` (earlier B-6 review: pivots, recency).
- `packages/test-harness/src/experiments/beta-npc-strength.ts`: how B-6 ranks are computed, `rankTrace`, pivots.
- The v2 final scorer it uses (follow the imports).

Model: gpt-6.1-sol. Write **one file**: `docs/reviews/r35-b6-diagnosis.md`. Do not change code or content.

Small Python scripts that read **one `rows.csv` at a time** with `csv` streaming are fine; each file is about 30 MB. Keep only the columns you need and never load all shards at once. No `node`, no `npm`.

## Evidence
Both runs use `beta-npc-strength --player service2 --npc-model utility-v3 --rotate-profiles --player-seat public-best --events on`, with 16 seeds (one per shard) and 336 matches per seed.
- `I:/AnhTu/Side_Project/_tc_gha_out/b6v3-dc211d6/b6v3-dc211d6-<i>/b6v3/s<i>/rows.csv`: market model v3. Shards 9, 13 and 14 timed out and have no rows.
- `I:/AnhTu/Side_Project/_tc_gha_out/b6r-dc211d6/b6r-dc211d6-<i>/b6r/s<i>/rows.csv`: v3r, with less market noise. Shard 2 timed out.
- Each `run-<i>.log` ends with the B-6a and B-6b lines for its seed.

Columns include `arm, seed, week, companyId, profile, categoryId, scoreBps, finalRank, profitVnd, cashVnd, rankTrace` and the v2 score parts. `rankTrace` (weeks 1..52) appears on final rows only.

Results so far:
- B-6a Spearman (week-4 rank vs final rank) is 0.13–0.39 per seed. The target is 0.5–0.8.
- B-6b (the week-26 last place reaches the final top 2) is 0–6 %. The target is 10–25 %.
- v3r cut re-draw noise by more than half but did not raise B-6a: on 12 common seeds the mean went 0.23 → 0.18. So the reshuffle is structural, not luck.

## Questions
1. **Week-4 spread.** At week 4, how close are the 8 companies' scores (gap between neighbours, share of near-ties within 1 %)? If week-4 ranks are near-ties, B-6a is low by construction: say so with numbers. Also report the Spearman of week-8, week-13 and week-26 rank vs final rank, so the curve is visible.
2. **Who climbs and who falls between week 4 and the end.** Break it down by profile (PLAYER and each NPC profile), by category, and by whether the company pivoted sector. Is there a profile that starts last and always ends high (or the reverse), such as a slow builder with a delayed payoff? Give a table.
3. **What drives the final rank.** Which v2 score component (profit, seat share, capital, resilience) moves most between week 4 and 52? Do events (search the log or the rows for event weeks) explain big jumps?
4. **B-6b.** Why does the week-26 last place almost never reach the top 2? Is the gap at week 26 too large to close (score units per week needed vs the best observed climb rate), or does last place usually mean bankrupt or cash-starved?
5. **Levers.** Rank 2–3 concrete levers that would move B-6a into 0.5–0.8 and B-6b into 10–25 % without breaking B-1/B-2 profile balance. Examples: a profile whose payoff curve is too back-loaded, scoring parts that only accrue late, NPC pivot timing. For each, name the file or content number and the expected direction. Scoring changes that add recency are ruled out (coordinator decision): name them only to reject them.

## Report
Write `docs/reviews/r35-b6-diagnosis.md`:
- Verdict first, at most 8 bullets.
- One section per question, with tables and the Python you used (short).
- Then the recommended next task.

End with a final chat report in the AGENTS.md shape.
