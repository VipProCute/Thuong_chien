# R30 — B-10 on "Hợp" seats: C19 online wins every seed, C18 marketplace loses ~0.5 bn, D2C idle on 6/7 seats

Read `AGENTS.md`, GDD row B-10 (§12.5), decision D18 and the online/D2C channel sections, `docs/reviews/r29-b10-channels.md`, `docs/tasks/T398-*.md`, `packages/test-harness/src/experiments/beta-channels.ts`, `packages/test-harness/src/channel-player.ts`, the online channel content in `packages/content/src/an-phu-beta.ts`, `packages/sim-core/src/channels/online.ts`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r30-b10-hop.md`; no code/content edits, no experiments, no match-simulating tests.

## Evidence (GitHub Actions `b10h-1d60150`, main 1d60150, `beta-channels --b10`, seeds 1–8 × 7 industrial Hợp seats, 52 weeks)
Merged summary: `I:/AnhTu/Side_Project/_tc_gha_out/b10h-1d60150/merged/{summary.json,rows.csv,weekly.csv,sites.csv}`; per-seed logs and runs in `b10h-1d60150-{0..7}/` (strip ANSI codes).
| seat | GT+marketplace wins vs GT / median incremental profit / online orders / small-order losses | GT+D2C |
|---|---|---|
| C03 | 0/8, −8.7M, 348, 162/191 | 0/8, 0, **0 orders** |
| C05 | 0/8, −7.8M, 41, 21/36 | 0 orders |
| C16 | 4/8, +6.2M, 600, 88/88 | 0 orders |
| C17 | 0/8, 0, 35, 13/13 | 0 orders |
| C18 | 1/8, **−490.6M**, 15,996, 2,782/2,782 | 0 orders |
| C19 | **8/8, +367.7M**, 47,505, 11,549/14,779 | **8/8, +361.8M**, 30,082 |
| C20 | 3/8, −14.8M, 1,982, 932/932 | 0 orders |
GDD gate: online profitable in Hợp categories, small orders lose, **no category where online beats GT on every seed**. Today: C19 breaks non-dominance; most other Hợp seats are not profitable online.

## Do
1. D2C: why 0 orders on 6/7 seats — the arm never opens D2C (gate DMS ≥1★ + CRM ≥1★ not bought? policy guard?), or it opens and gets no demand? Cite code and rows. Is that a harness bug?
2. C19: what makes online so strong there (SKU pack value vs freight/fees, demand share online, GT capacity limits)? Is GT-only under-serving C19 (lost sales, stock-outs) so online just fills unmet demand? Cite rows.
3. C18: where do −490M come from (16k orders, all small losing): price, freight, fees, cannibalized GT, spoilage? Should a sensible policy stop selling online there (policy fix) rather than content?
4. Smallest change (policy first, then one content number) so that: Hợp seats are profitable online on median, small orders still lose, and no seat has online winning 8/8. Name file:line and the numbers; say what it risks for B-1/B-2/B-8.

## Report
`docs/reviews/r30-b10-hop.md`, then the AGENTS.md report shape in your final message.
