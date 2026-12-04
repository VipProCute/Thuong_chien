# NPC strength under scoring v2 — Modal 32d1828 (2026-12-04)

Run: `beta-npc-strength --seeds 8 --seats 1 --npc-model utility-v3 --player service2 --arms p100-c14 --rotate-profiles --player-seat public-best` (56 matches × 52 weeks, 8 companies, ~14 min, cap 0.6 USD). Log `run-32d1828-v2-strength.log`, rows in volume `results/v2-strength`.
Seats in every match: residential-C11 (player + 1 NPC), central_market-C10, new_urban-C10, industrial-C11 (2 NPCs each).

## Winner by seat — the question scoring v2 had to answer
| Seat | v2 wins (shipped) | v1 re-scored on the same matches |
|---|---|---|
| residential-C11 | 28 (50 %) | 0 |
| central_market-C10 | 18 (32 %) | 0 |
| new_urban-C10 | 6 (11 %) | **56 (100 %)** |
| industrial-C11 | 4 (7 %) | 0 |

v1 is recomputed from the v1 weighted parts the rows still carry. new_urban-C10 earns the most (~840M vs ~670M) and won every match under v1; under v2 the winner comes from all four seats. The spread is not even: residential-C11 wins half, which points at its par (measured at 858f06f with one profile shift per seed) being low relative to new_urban-C10.

## Profiles and player
- Player (service2, p100-c14) wins 9/56 = 16.1 % (fair share 12.5 %). Final ranks 1–8: 9, 2, 3, 10, 8, 8, 11, 5.
- NPC win share: SERVICE_CHAMPION 39.3 %, BALANCED 16.1 %, COVERAGE_BUILDER 8.9 %, DIGITAL_OPTIMIZER 8.9 %, COST_LEADER 5.4 % — PASS (5–40 %); BRAND_BUILDER 1.8 %, LEAN_OPERATOR 3.6 % — FAIL. NPC bankruptcy 0 %.

## Known limits
- The log's "equity | profit score | share" columns and the CSV `*ScoreBps` part columns are **v1 parts**; only `scoreBps` and `finalRank` are v2. Tiers are not in the rows. Follow-up: harness records `v2.weightedPartsBps` and `tier`.
- One run, one arm, one seat sample. Next: re-measure seat par with more seeds per seat, then repeat this run.
