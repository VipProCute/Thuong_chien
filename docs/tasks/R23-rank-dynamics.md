# R23 — why is week-4 rank noise and why does nobody come back (B-6)?

Read `AGENTS.md`, GDD §12.5 row B-6 and the score section (search `Đề xuất rank cuối trận` in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`), `docs/content-beta/rank-smoke.md`, `docs/reviews/r19-c15-trap-and-seat-score.md`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r23-rank-dynamics.md`; no code edits, no experiments, no tests that simulate matches.

## Evidence (GitHub Actions `npcs-a9052e8`, `beta-npc-strength --seeds 16 --npc-model utility-v3 --player service2 --arms p100-c14 --rotate-profiles --player-seat public-best`, 52 weeks × 8 companies, scoring v2)
- B-6a week-4 rank vs final rank Spearman **0.15–0.17** per shard (target 0.5–0.8). Week-13 vs final 0.59–0.62 (in band).
- B-6b: the company last at week 26 reaches the final top two in **0 of 112** matches (target 10–25 %).
- Code: `packages/test-harness/src/experiments/beta-npc-strength.ts` (B-6 diagnostics, `rankTrace`), the weekly v2 canonical scorer it uses (find it from there), score parts: profit vs seat par, seat share, capital, resilience (`v2 profit vs par | v2 seat share | v2 capital | v2 resilience` columns).

## Do
1. Explain B-6a: what decides the week-4 ranking (which score part moves most in weeks 1–4: setup spend, opening stock, capital valuation of tech at 40 %, resilience caps…) and why it barely predicts the final rank. Cite file:line.
2. Explain B-6b: what makes the week-26 last company unable to climb (cumulative profit lock, capital compounding, par normalisation, clamp(metric/target, 0, 2) saturation, insolvency…). Estimate from the score formula how much a last-place company would need to out-earn the leaders in weeks 27–52 to reach top two.
3. Propose at most three levers, smallest first, each tagged content / scoring / engine, with the expected effect on both B-6a and B-6b and the risk to other gates (B-1 profile balance, B-7 score weights must not flip B-2). Scoring levers must stay inside the GDD formula (weights 45/30/15/10 or the B-7 alternatives, targets per scenario, clamp 0..2) unless you flag a GDD change for the PO.
4. Say which existing experiment flags on the cloud would confirm each lever.

## Report
`docs/reviews/r23-rank-dynamics.md`: findings table (cause, evidence file:line, effect size estimate, lever, confirm-with), then the AGENTS.md report shape in your final message.
