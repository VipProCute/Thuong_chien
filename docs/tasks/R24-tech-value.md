# R24 — why does buying technology win only ~31 % of pairs (B-2)?

Read `AGENTS.md`, GDD §12.5 row B-2 and §5 (tech shop, stars, synergy), `docs/content-beta/tech-catalog.md`, `docs/content-beta/tech-arms.md`, `docs/content-beta/tech-value-smoke.md`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r24-tech-value.md`; no code edits, no experiments, no tests that simulate matches.

## Evidence (GitHub Actions `tv-current-be3d4e1`, `beta-tech-value`, 8 seeds × 4 seats, 52 weeks, utility-v3 NPCs, merged with `--summarize`)
- B-2 reference P&L wins (tech vs none): **10/32, 11 ties, share 31 %** (target 55–70 %). Earlier (Modal 0d34d4c, v2): 20/64.
- `tech` arm: median total spend 20.3M, p90 97M; **no seat reaches 3★ in 52 weeks**; many pairs tie (the arm often buys nothing useful).
- `tech1` arm (tier-1 portfolio only): median spend 0, p90 29.7M; wins 11/32, 13 ties.
- GDD target also: tier-1 SKU payback median ≤ 6 weeks.
- Code: `packages/test-harness/src/experiments/beta-tech-value.ts` (arms, decisions), the tech player policy it uses, `packages/sim-core/src/tech/**` (benefit application, fees, equipment, lifecycle), content `packages/content/src/beta-tech.ts`; `--catalogue t367` is the T367 candidate catalogue (reroll 175,000 VND).

## Do
1. Is the low share a **policy** problem (the harness tech bot rarely buys, buys the wrong family, or never uses unlocked controls) or a **content** problem (benefits too small vs price + weekly fee)? Separate the two with numbers from content and code: for each tier-1 family, benefit per week for a typical seat vs purchase + fee per week → payback weeks.
2. Why so many ties: does the `tech` arm skip purchases (cash gate, offer availability, prerequisites) in most seats? Cite file:line.
3. Propose the smallest fix set, smallest first, tagged policy / content / engine, with expected B-2 share and tier-1 payback after it, and the risk to B-7 (scores must not flip), B-8 (security families also live in this catalogue; the B-8 candidate is reroll 175k + security at 12.5–25 % price) and NPC balance.
4. Say which cloud experiment flags confirm each fix.

## Report
`docs/reviews/r24-tech-value.md`: findings table (cause, evidence file:line, effect estimate, fix, confirm-with), then the AGENTS.md report shape in your final message.
