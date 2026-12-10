# R27 — B-6 still fails with last-4-week share and ~1 NPC pivot per match: what would move it?

Read `AGENTS.md`, `docs/reviews/r23-rank-dynamics.md`, `docs/prs/T387-seat-share-last4.md`, `docs/prs/T395-pivot-floor.md`, GDD row B-6 (§12.5) and the score section. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r27-b6-after-pivots.md`; no code/content edits, no experiments, no match-simulating tests. You may read the files outside the repo listed below.

## Evidence (GitHub Actions `npcs16-c016d3e` = main 7ed90eb engine, 16 seeds × 7 rotations, 52 weeks, scoring v2 with seatShareWeeks 4)
`I:/AnhTu/Side_Project/_tc_gha_out/npcs16-c016d3e/npcs16-c016d3e-{0..3}/npcs/s{0..3}/rows.csv` (weekly rows per company: profit, cash, score parts `v2ProfitScoreBps`, `v2SeatShareScoreBps`, `v2CapitalScoreBps`, `v2ResilienceScore…`, `finalRank`, `rankTrace` on final rows, sector `categoryId` per week) and logs `npcs16-c016d3e-{0..3}/run-{0..3}.log`.
- B-6a week-4 vs final Spearman 0.22–0.34 (band 0.5–0.8); week-13 ~0.6.
- B-6b week-26 last → final top two: 2 of 112 (band 10–25 %).
- ~1 sector pivot per match; sensible player wins 21.4 %; 0 bankruptcies.

## Do
1. From the rows: for the week-26 last companies, which score part keeps them down by week 52 (profit vs par, seat share, capital, resilience) and how large is the gap to second place in bps; do they pivot, and what happens after.
2. For B-6a: which part reorders companies between week 4 and the end (e.g. early share swings vs later profit).
3. Propose at most three levers inside the approved v2 scoring and the GDD (no rank subsidies, no hidden information), smallest first, with the expected change on both B-6 numbers computed from these rows (e.g. a different par proration for early weeks, NPC behaviour when last, content), and the risk to B-1 (profile shares 5–40 %, player 20–40 %) and B-2/B-7. Say plainly if the B-6 band looks unreachable without a GDD change, and which change.

## Report
`docs/reviews/r27-b6-after-pivots.md`, then the AGENTS.md report shape in your final message.
