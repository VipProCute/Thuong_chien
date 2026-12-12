# R35 — B-6 diagnosis: early reshuffle, late lock-in

Review only, from code and docs. Read:
- `AGENTS.md`. Never run test suites or experiments on this machine.
- GDD §12.5 rows B-6a and B-6b, plus the scoring section they use (search "B-6" and the v2 score parts in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`). Also read the GDD text on tech recorded as assets ("ghi tài sản") and on any catch-up or comeback mechanics.
- `docs/reviews/r27-b6-after-pivots.md`.
- `packages/test-harness/src/experiments/beta-npc-strength.ts`: rank basis and `rankTrace`.
- The v2 scorer it calls (follow the imports, likely in `packages/sim-core/src/score*`).
- The NPC profiles in `packages/sim-core/src/npc/**`: what BRAND_BUILDER does differently.

Model: gpt-6.1-sol. Write **one file**: `docs/reviews/r35-b6-diagnosis.md`. Do not change code or content. Do not open the large CSV files; the coordinator has already computed the numbers below.

## Evidence (coordinator)
Both runs: `beta-npc-strength --player service2 --npc-model utility-v3 --rotate-profiles --player-seat public-best --events on`, 8 companies per match. The numbers come from `rankTrace` on final rows.
- v3: `b6v3-dc211d6`, 13 seeds, 4,368 matches.
- v3r (less market noise): `b6r-dc211d6`, 15 seeds, 5,040 matches.

Spearman of the week-w rank vs the final rank (mean over matches):

| w | 4 | 8 | 13 | 26 | 39 |
|---|---|---|---|---|---|
| v3 | 0.23 | 0.32 | 0.44 | 0.62 | 0.73 |
| v3r | 0.18 | 0.27 | 0.43 | 0.61 | 0.73 |

- There are no exact ties at week 4.
- Mean rank at week 4 → week 26 → final, v3 (v3r similar):

| Profile | Week 4 | Week 26 | Final |
|---|---|---|---|
| PLAYER | 2.13 | 3.29 | 2.77 |
| BRAND_BUILDER | 4.66 | 3.40 | **3.33** (climbs) |
| DIGITAL_OPTIMIZER | 4.70 | 4.19 | 4.31 |
| BALANCED | 4.49 | 4.72 | 4.75 |
| COVERAGE_BUILDER | 4.57 | 5.00 | 4.93 |
| COST_LEADER | 5.09 | 5.03 | 5.33 |
| LEAN_OPERATOR | 5.25 | 5.08 | 5.18 |
| SERVICE_CHAMPION | 5.11 | 5.30 | 5.40 |

- **Week-26 last place, final rank** (v3, n = 4,368): 1st 24, 2nd 48, 3rd 164, 4th 212, 5th 268, 6th 460, 7th 912, **8th 2,280 (52 %)**. B-6b is 1.6 % against a target of 10–25 %. None of these companies is bankrupt.
- Less noise (v3r) did not help B-6a. The pattern is **noisy early, locked late**; the GDD wants early ranks to mean something and late ranks to stay open.

## Questions
1. **Early noise (B-6a).** What does the score measure at week 4? Does it count investment (tech, stores, hires, marketing) as an expense, so that early investors look weak and recover later (a J-curve)? Does tech count as an asset, as the GDD says? Name the file:line where each score part is computed, and say which parts swing in weeks 1–8 for reasons that do not persist (opening stock sell-off, one-off setup fees, event timing).
2. **Late lock (B-6b).** What compounds the lead from week 26 on: market share snowball, outlet loyalty, cash for capacity, NPC strategy? Is there any catch-up or comeback mechanic in the GDD that the engine lacks or makes too weak? Cite both.
3. **NPC parity.** Six NPC profiles have mean ranks within 4.3–5.4. Is that intended (B-1/B-2 balance)? Does near-parity among NPCs by itself force a low Spearman (their order is close to a coin flip)? Estimate it: with 6 of 8 companies exchangeable, what is the best B-6a achievable?
4. **Levers.** Rank at most 3 changes that raise B-6a to 0.5 or more and B-6b to 10 % or more together. For each, give the file or content number, the direction, and what it risks (B-1/B-2, B-4, goldens). Recency in scoring is ruled out (coordinator decision).

## Report
Write `docs/reviews/r35-b6-diagnosis.md`:
- Verdict first, at most 8 bullets.
- One section per question, with file:line citations.
- Then the recommended next task.

End with a final chat report in the AGENTS.md shape.
