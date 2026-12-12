# R34 — B-10 after force-open: content or bot, and the smallest content change

Review only. Read:
- `AGENTS.md`. Never run test suites or experiments on this machine.
- `docs/reviews/r33-b10-content.md`, all of it.
- `docs/tasks/T408-b10-forced-open.md`.
- GDD row B-10 and the online-channel section it cites (search "B-10" in `docs/Thuong_Chien_Online_GDD_TDD_v1.3_Final.md`).
- Content:
  - `packages/content/src/beta-channels.ts` (online terms).
  - SKUs, prices, packs and the category demand split for C03 C05 C16 C17 C18 C19 C20 in `packages/content/src/`.
  - The warehouse capacity terms the player starts with.
- Code:
  - `packages/sim-core/src/channels/online.ts`.
  - How online demand is sized: `packages/sim-core/src/market/models/choice.ts` and whatever sets online reach or share.
  - `packages/test-harness/src/channel-player.ts`: forecast, the `no-stock-fit` rule, and T404 provisioning.

Model: gpt-6.1-sol. Write **one file**: `docs/reviews/r34-b10-forced.md`. Do not change code or content. Small Python reads of the CSV/JSON files are fine (each ≤ 17 MB). No `node`, no `npm`.

## Evidence
`b10f-67ffdb9`: T408 `--force-open`, 8 seeds × 7 Hợp seats × 3 arms × 52 weeks.
- Merged output: `I:/AnhTu/Side_Project/_tc_gha_out/b10f-67ffdb9/merged/{summary.json,rows.csv,weekly.csv}`.
- Normal run for comparison: `b10t-3d2020b/merged`.

Table columns: orders, paired wins vs GT-only out of 8, median incremental profit, and rejection-reason counts (weeks).

| Cat | Marketplace | D2C |
|---|---|---|
| C03 | 516, 7/8, **+7.1M**; no-stock-fit 71, payback 140 | 221, 0/8, −24.7M |
| C05 | 0, 0/8, −1.2M; no-demand 169, no-stock-fit 68, payback 123 | 11, 0/8, −32.0M |
| C16 | 0, 3/8, −5.0M; **no-stock-fit 345** | 97, 3/8, −32.0M |
| C17 | 0, 1/8, −1.2M; **no-stock-fit 355** | 0, 0/8, −31.9M |
| C18 | 31,057, 7/8, +235M | 32,589, 7/8, +193M |
| C19 | 46,959, **8/8, +479M** | 44,016, **8/8, +521M** |
| C20 | 0, 0/8, −1.2M; **unit-loss 312** | 37, 0/8, −32.0M |

Value-small orders (< 100,000 VND) do lose in C18/C19 (8,351/15,133 MP, 9,566/17,141 MP C19).

## Questions
1. **C05/C16/C17 `no-stock-fit`/`no-demand`.** Is this a real game constraint (warehouse capacity full with GT stock, supplier lead time, MOQ) or a bot artefact (the rule in `channel-player.ts`)? Show the numbers for one seed/week per category from `weekly.csv` or `rows.csv`. If it is a bot artefact, name the line and the minimal bot fix. If it is capacity, say what a sensible player would do (rent space, drop slow SKUs) and whether the bot should.
2. **C20 `unit-loss`.** C20 is a Hợp category but online loses per unit (static T406 test: C20-02 loses even as a two-pack). Which number is off (price, pack, shipping, fee)? Should C20 stay Hợp? Quote the GDD.
3. **C18/C19 dominance.** Why is online so much better here (demand share, price/pack value, fees)? Find the smallest content change (at most two numbers) that makes online lose to GT on at least 2/8 seeds while still winning on most. Show before/after per-order arithmetic. List what it could break: goldens, content tests, B-1/B-2 profile balance.
4. **C03 D2C, and D2C everywhere at −32M:** is the D2C setup plus fixed cost recoverable in 52 weeks anywhere except C18/C19? Should it be?
5. Rank the changes. Name a content set for one Actions rerun (normal and force-open) and the bot fix, if any, as separate tasks.

## Report
Write `docs/reviews/r34-b10-forced.md`:
- Verdict first, at most 8 bullets.
- One section per question, with file:line citations and the arithmetic.
- Then the recommended task list.

End with a final chat report in the AGENTS.md shape.
