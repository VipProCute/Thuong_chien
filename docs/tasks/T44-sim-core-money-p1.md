# T44 — money correctness P1s from the independent review (owner: `packages/sim-core/src/{validate,round}.ts`, `packages/sim-core/test/{validate,round}.test.ts`)

Read `AGENTS.md` (Ponytail **full**: root cause, smallest fix, one test each) and `docs/reviews/architecture-qa-m1.md` findings **#6** (cash reservation ignores open POs, payables and wages) and **#7** (unpaid wages and payables are forgiven when cash is short). GDD §2.1 (119: draft budget is reserved to prevent double spend), §4.4 (230–238: profit is not cash; obligations stay).

## Do exactly this
1. `validate.ts`: the cash available to a draft = cash − payables due within this week − this week's wage bill − the cost of every PO command already accepted in the same draft. A PO that does not fit is rejected with a Vietnamese reason that names the shortfall. Test: two POs that each fit alone but not together → the second is rejected; a PO that fits only if wages are ignored → rejected.
2. `round.ts`: when cash is short on a due date, the unpaid part of wages and of supplier payables stays as an obligation (wages → a payable/accrual account that the next days settle first; supplier payables keep `outstandingVnd`) — nothing is written off. Ledger stays balanced. Test: a company with too little cash for wages ends the week with the unpaid wages still owed and pays them first when cash arrives the next week; `CASH_SHORTFALL` alert fires.
3. Keep every existing test green; if one asserted the old forgiving behaviour, update it and say so in the report.

Run `npx vitest run packages/sim-core`, `npm run typecheck -w packages/sim-core`, `npm test -w server`, `npm test -w packages/test-harness` (two acceptance tests may be red because the content task T32 is changing numbers — say whether your change affects them), and `node packages/test-harness/src/experiments/economy.ts` (paste the three median lines). Other agents edit content, the harness player and docs right now — do not touch them. Do not commit.
