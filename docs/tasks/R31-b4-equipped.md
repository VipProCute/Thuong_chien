# R31 — B-4 with an equipped player: TMS < 1 %, reallocation dominates and flips sign

Read `AGENTS.md`, GDD row B-4 (§12.5) and the WMS/TMS/synergy/pantry/stock-out reallocation sections, `docs/reviews/r28-b4-ablation.md`, `docs/tasks/T397-*.md`, `packages/test-harness/src/experiments/beta-ablation.ts`, `packages/test-harness/src/b4-equipped-player.ts`, the tech content in `packages/content/src/beta-tech.ts`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r31-b4-equipped.md`; no code/content edits, no experiments, no match-simulating tests.

## Evidence (GitHub Actions `b4eq-72c4116`, main 72c4116, `beta-ablation --player b4-equipped`, 8 shards × 2 seeds × 4 seats, 52 weeks)
Logs: `I:/AnhTu/Side_Project/_tc_gha_out/b4eq-72c4116/b4eq-72c4116-{0..7}/run-{0..7}.log` and result folders `.../b4eq/s{0..7}` (strip ANSI codes). Gate verdict lines: `B-4 >2% score rule` and the `| ALL |` rows.
- Median |score change| per shard (ALL row): no-wms 2.7–6.6 %, **no-tms 0.62–1.01 % (every shard < 2 %)**, no-synergy 2.2–5.7 %, no-pantry 1.7–9.6 %, no-reallocation 7.4–38.7 %.
- Signed deltas flip seat to seat (no-reallocation +4,819 bps central_market-C03, −2,513 industrial-C01 in shard 0); no-pantry is often *positive* (removing pantry helps).
- **Pantry exposure 0/48 runs in every shard**, yet no-pantry moves the score 2–10 %: the arm changes content for every company, so the change may be NPC/market noise, not the player's pantry.
- Reallocation dominance (> 50 % of summed |delta|) FAILs in 4/8 shards.

## Do
1. TMS: with TMS2 owned and replayed, why ≈ −80 bps / −10M per year? Cite the engine/content numbers (freight base, TMS savings %, upkeep). Smallest content change to > 2 % without breaking B-2 (tech beats none 55–70 %, now 56–59 %) or B-8.
2. Pantry: why is exposure 0 for the equipped player; what does no-pantry change for NPCs; is the 2–10 % move a measurement artefact? Should B-4 neutralise only the player's mechanism (and is that possible without engine changes)?
3. Reallocation: is its large, sign-flipping effect a real mechanism or chaotic divergence (paired runs drifting apart)? How to tell from the saved rows (e.g. week-by-week divergence)? What would bring it under 50 % share honestly.
4. Is "score change > 2 %" meaningful when unrelated perturbations already move scores by several %? Propose a noise floor (e.g. a null arm that perturbs nothing material) and how to use it in the gate.

## Report
`docs/reviews/r31-b4-equipped.md`, then the AGENTS.md report shape in your final message.
