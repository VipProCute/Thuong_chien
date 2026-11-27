# T03b — double-entry ledger (owner: `packages/sim-core/src/ledger/index.ts`, `packages/sim-core/test/ledger.test.ts`)

Read `AGENTS.md` and `packages/contracts/src/ledger.ts` (Account enum, LedgerEntry, `isBalanced`) and `state.ts` (`LedgerBalancesSchema`). GDD §4.4 lines 230–238 for which accounts move on sell-in, sell-out, PO receipt, payment, wages. Ponytail level **full**. Touch only your two files.

Write `src/ledger/index.ts` exporting:
- `entry(txId, week, day, cause, lines)` — returns a `LedgerEntry`, throws `Error('UNBALANCED <txId>')` if not balanced, or if any amount is negative/non-integer/unsafe.
- `applyEntries(balances: LedgerBalances[], entries: LedgerEntry[], companyOf: (entry) => string)` — pure, returns new balances (debit-positive convention, one line comment saying so).
- Helpers that build the M1 entries, each one function: `saleOnCredit(company, amount)` (receivable / revenue), `costOfSale(company, cost)` (cogs / inventory), `collect(company, amount)` (cash / receivable), `receiveGoods(company, amount)` (inventory / payable), `paySupplier(company, amount)` (payable / cash), `payWages(company, amount)` (wages / cash).

Test `test/ledger.test.ts`: every helper is balanced; unbalanced throws; GDD §12.3 case (sell 60 packs on credit at wholesale, cost of 60) leaves revenue = 60×wholesale, receivable = same, inventory down by cost; applying entries twice from the same start gives the same result.
Run `npx vitest run packages/sim-core/test/ledger.test.ts`.
