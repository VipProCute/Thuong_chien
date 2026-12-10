# R25 — why do 29 seat cells lose money for every NPC (suburban, C04/C09/C12/C17 at occupancy 2–3)?

Read `AGENTS.md`, `docs/content-beta/industries.md`, `docs/content-beta/map.md`, `docs/content-beta/values-C01-C10.md`, `docs/content-beta/values-C11-C20.md`, `docs/reviews/r18-c10-outlier.md`, `docs/reviews/r19-c15-trap-and-seat-score.md`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r25-losing-seats.md`; no code/content edits, no experiments, no tests that simulate matches.

## Evidence
`docs/content-beta/seat-par-4f0c5b6.csv` = mean 52-week profit of utility-v3 NPCs pinned to each region × industry seat, by occupancy (1, 2, 3 companies in the seat), 4 seeds, after T379. 29 of 291 cells are ≤ 0, e.g. suburban C12 occ 3 −343M, suburban C04 occ 3 −279M, industrial C04 occ 3 −280M, industrial C09 occ 3 −257M, central_market C14 occ 3 −195M; suburban loses at occupancy 2 for C02/C04/C09/C11/C12/C13/C17. Starting cash is 500M. A seat where two or three sensible companies all lose for a year is a trap for players and makes the scoring par meaningless.

## Do
1. From content (`packages/content/src/an-phu-beta.ts`, `beta-regions.ts`, `beta-industries*.ts` or wherever region audiences, outlets, category margins/prices, wages, rent, storage and logistics live) explain per pattern: (a) suburban at occupancy 2–3 for most categories, (b) C04/C09/C12/C17 across regions at occupancy 3. Name the binding economics with numbers: weekly demand pool vs fixed weekly cost of one company (wages, rent, tech fees, logistics), outlets per company, margin per pack, perishability/storage.
2. Check whether occupancy 1 is healthy in those seats (compare the CSV) so the issue is pool splitting, not a dead category.
3. Propose the smallest content levers (e.g. suburban outlet count or household audience, category margin, fixed-cost terms, a SETUP public fact warning that the seat holds fewer companies), each with expected par change for occ 2/3 and the risk to cells that are already strong (C08 is the top earner). Prefer levers that keep occupancy-1 par roughly unchanged. Say whether SETUP should simply cap a seat at 2 companies instead (GDD rules permitting; cite).
4. Which cloud run confirms each lever (`seat-par --seat-from/--seats` for the affected seats only).

## Report
`docs/reviews/r25-losing-seats.md`: findings table (pattern, cause with numbers and file:line, lever, expected effect, confirm-with), then the AGENTS.md report shape in your final message.
