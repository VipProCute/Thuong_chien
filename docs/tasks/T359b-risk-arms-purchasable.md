# T359b — risk arms must actually buy defense / DR (B-8, B-9 were all UNMEASURED)

Read `AGENTS.md`, `docs/content-beta/risk-arms.md`, `packages/test-harness/src/experiments/beta-risk.ts` (T359 arms), the tech shop rules (`packages/sim-core/src/tech/**`: offers, rerolls, direct purchase, star gates), `packages/content/src/beta-tech.ts`. Ponytail full. Model: gpt-6.1-sol.
Owner paths: `packages/test-harness/src/experiments/beta-risk.ts`, `packages/test-harness/test/beta-risk*.test.ts`, `docs/content-beta/risk-arms.md` (append T359b).

## Evidence (Colab, main 2743275, `beta-risk --arms all`, 52 w × 8 seats, 244 of 272 matches recovered, merged with `--summarize`)
- `defense-1`: purchasedSeeds **0/16**, every seed `UNAVAILABLE` (the shop never offered the product at week 1). DR arms: compliantSeeds **0**. So B-8 defense break-even and B-9 insured-vs-DR gaps are UNMEASURED by construction.
- Useful already: max single-hazard loss **2.09 %** of week-opening cash; **0** hazard-coincident insolvency transitions.
- Raw recovery files (data only): `I:/AnhTu/Side_Project/_tc_colab_out/tc-riskarms/results/risk-arms/s0..s7`.

## Do
1. Treatment policy: buy the named defense / DR star **as soon as it is legally obtainable** (offered in the shop, or directly purchasable where the rules allow), using up to one reroll per week when the arm says so, from week 1 until a declared deadline (e.g. week 13); record the actual purchase week per seed. Keep the "not purchased" reasons, but `UNAVAILABLE` at week 1 alone must no longer void a seed.
2. Summaries compare paired seeds from the actual purchase week on (B-8 break-even = avoided loss vs purchase + fees over the remaining weeks; B-9 insured-no-tech vs DR score gap). Seeds where the treatment never became obtainable stay excluded and counted.
3. Add a short "evidence available today" line to the summary: number of paired seeds that bought, and the raw single-hazard loss / insolvency counts, so a reader sees something besides UNMEASURED.
4. Tests on fixtures: purchase happens the first week an offer exists; deadline respected; summaries use the actual week.

## Run
Only `cd packages/test-harness && npx vitest run test/beta-risk.test.ts test/beta-risk-arms.test.ts --maxWorkers=1` and `npm run typecheck -w @tc/test-harness`. Do **not** run `npm run experiment|sweep|plan|tune-npc`.
