# R22 — why does the `service2` harness player beat every utility-v3 NPC in the same seat 48/48?

Read `AGENTS.md`, `docs/model/npc-utility-v1.md`, `docs/reviews/r16*.md` (v3 strength = setup order + harness player) and `docs/content-beta/npc-strength-32d1828-scoring-v2.md`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r22-npc-same-seat.md`; no code edits, no experiments, no tests that simulate matches.

## Evidence
Kaggle `tc-riskw2-0fbbb87` (`packages/test-harness/src/experiments/beta-risk.ts`, setup `same-sector`: all 8 companies in `industrial`/`C07`, 52 weeks, utility-v3 NPCs, cards on): the PLAYER (`service2`, priceIndex 10000, coverDays 14, see `arm` there) finishes first in **48/48** seeds; every NPC profile wins 0. Player operating profit ~80M/52 w. The PO wants NPCs "harder" (target: a sensible player wins 20–40 %).

## Do
1. Trace one week of decisions for the player (`servicePlayer`/`service2` in `packages/test-harness/src/**`) and for a utility-v3 NPC (`packages/sim-core/src/npc/utility-v3*.ts` and the policies it calls) in the same seat: price, order quantity/cover, outlets served, staff, tech, cards. Name each concrete difference that gives the player more profit or score (with file:line).
2. Check whether the player gets anything NPCs cannot (information, order timing, setup order, validation path, free research, ranking basis in beta-risk `finalRank`).
3. Rank the causes by likely profit impact and propose the smallest fix for each (NPC parameter vs NPC logic vs harness fairness), and which existing experiment on the cloud would confirm it (`beta-npc-strength` flags).

## Report
`docs/reviews/r22-npc-same-seat.md`: findings table (cause, evidence file:line, impact guess, fix, confirm-with), then the AGENTS.md report shape in your final message.
