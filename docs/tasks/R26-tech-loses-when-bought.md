# R26 — after T385 the tech bot always buys, and buying loses: which purchases, by how much?

Read `AGENTS.md`, `docs/reviews/r24-tech-value.md`, `docs/prs/T385-tech-player-dms-crm.md`, GDD §5 and row B-2 of §12.5. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r26-tech-loses.md`; no code/content edits, no experiments, no match-simulating tests. You may read files outside the repo listed below.

## Evidence (GitHub Actions at 69770a4 = T385 bot + T386/T387, 4 seeds × 4 seats × 52 weeks, `--decisions`)
Results (ANSI-free logs `run-*.log`, per-match rows `rows.csv` with `techDecisions` JSON, `techInvestmentVnd`, `techFeesVnd`, `ownedTech`, `equippedTech`, weekly `profitVnd`; `.match.json` checkpoints):
- `I:/AnhTu/Side_Project/_tc_gha_out/tv12-current-69770a4/` — current catalogue: tech beats none **4/16**, 0 ties; tech spend median 35–109M per shard, never 3★.
- `I:/AnhTu/Side_Project/_tc_gha_out/tv12-t367-69770a4/` — T367 catalogue: **5/16**, 0 ties; spend ~22–25M; 3★ median week 11.5–26 in some shards.
- `I:/AnhTu/Side_Project/_tc_gha_out/tv12-t367-crm-69770a4/` — CRM-only discount: **5/16**.
Before T385 (R24): 10/32 with 11 no-purchase ties. Target 55–70 %. Note: the main content has since changed (T388: consultant fee 175k, security at 12.5 %), not in these runs.

## Do
1. Per arm and seat, from the rows/decisions: which families/stars the `tech` bot bought and when, total acquisition + fees, and the paired profit delta vs `none` (same seed/seat). Find the purchases that drive the losses (e.g. DMS expansion path costs — sales hires/wages — vs realized extra deliveries; WMS/TMS upkeep vs savings; ERP).
2. For the biggest loss drivers decide: bot misvaluation (estimated gain in the decision ≫ realized gain → policy fix in `packages/test-harness/src/tech-player.ts`, file:line) or content (realized gain < cost even when valued right → price/fee/effect change in `packages/content/src/beta-tech.ts`, with numbers).
3. Propose the smallest set of changes, ranked, with expected B-2 share (show the arithmetic from the observed deltas), and risks to B-3 (3★ not before the week-10 release), B-7 and NPC balance (NPCs buy from the same catalogue).

## Report
`docs/reviews/r26-tech-loses.md`: per-family table (bought n, cost, estimated vs realized gain, verdict, fix), then the AGENTS.md report shape in your final message.
