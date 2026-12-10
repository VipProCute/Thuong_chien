# R29 — B-10: extra channels never beat GT-only

Read `AGENTS.md`, GDD row B-10 (§12.5) and the channel sections (owned stores, marketplace, D2C, online eligibility), `docs/content-beta/channels-smoke.md` (T341/T347), `packages/test-harness/src/experiments/beta-channels.ts`, the channel content in `packages/content/src/an-phu-beta.ts`. Ponytail full. Model: gpt-6.1-sol. **Read-only review:** write only `docs/reviews/r29-b10-channels.md`; no code/content edits, no experiments, no match-simulating tests.

## Evidence (GitHub Actions `b10-7ed90eb`, main 7ed90eb, seeds 1–4 × seats industrial-C07/C10/C11/C15, 52 weeks)
Logs and CSVs: `I:/AnhTu/Side_Project/_tc_gha_out/b10-7ed90eb/b10-7ed90eb-{0..3}/` (strip ANSI codes).
- Paired wins vs GT-only: gt-owned 0/16, cluster-chain 0/16, hybrid 0/16.
- Median annual profit: GT-only 381–695M, gt-owned 271–564M, hybrid 95–299M, chain −275…215M.
- Per seat: C15 GT 1.37–1.40 bn vs hybrid 0.58–1.05 bn; C10 everything loses (−0.2…−0.5 bn); hybrid "payback week 2" yet total far below GT.
- GDD gate: online profitable in the "Hợp" (suitable) categories, losing on small orders; no category where online beats GT on every seed.

## Do
1. Where does hybrid lose its 100–800M versus GT-only: lost GT volume (equal-share mix starves GT?), online fees, owned-store fixed cost, stock split/spoilage? Decompose from the CSVs for one C07 and one C11 seed.
2. Is the loss the policy (the experiment's fixed equal-share mix) or the content economics? What would a sensible player do (e.g. online share only for surplus stock)?
3. Smallest content or policy change that makes online/owned profitable in suitable categories without online beating GT on every seed; what it risks for B-1/B-2/B-8.
4. Is C10 (all arms lose ~0.2–0.5 bn) a seat problem (crowding / par, see R25) rather than a channel problem?

## Report
`docs/reviews/r29-b10-channels.md`, then the AGENTS.md report shape in your final message.
