import { isBalanced } from '@tc/contracts'
import type { Account, LedgerEntry, MatchState } from '@tc/contracts'

type LedgerBalances = MatchState['ledgerBalances'][number]
type Posting = { companyId: string; lines: LedgerEntry['lines'] }

export function entry(txId: string, week: number, day: number, cause: string, posting: Posting): LedgerEntry {
  const result: LedgerEntry = { txId, companyId: posting.companyId, week, day, cause, lines: posting.lines.map(line => ({ ...line })) }
  if (!isBalanced(result)) throw new Error(`UNBALANCED ${txId}`)
  return result
}

export function applyEntries(balances: LedgerBalances[], entries: LedgerEntry[], companyOf: (entry: LedgerEntry) => string): LedgerBalances[] {
  const result = balances.map(balance => ({ ...balance, balances: { ...balance.balances } }))
  for (const item of entries) {
    if (!isBalanced(item)) throw new Error(`UNBALANCED ${item.txId}`)
    const balance = result.find(value => value.companyId === companyOf(item))
    if (!balance) throw new Error('Missing ledger balances')
    for (const line of item.lines) {
      // Balances are debit-positive, so credits decrease them.
      const next = BigInt(balance.balances[line.account]) + BigInt(line.debit) - BigInt(line.credit)
      if (next < BigInt(Number.MIN_SAFE_INTEGER) || next > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Ledger overflow')
      balance.balances[line.account] = Number(next)
    }
  }
  return result
}

function posting(companyId: string, amount: number, debit: Account, credit: Account): Posting {
  return { companyId, lines: [{ account: debit, debit: amount, credit: 0 }, { account: credit, debit: 0, credit: amount }] }
}

export const saleOnCredit = (company: string, amount: number) => posting(company, amount, 'receivable', 'revenue')
export const costOfSale = (company: string, cost: number) => posting(company, cost, 'cogs', 'inventory')
export const collect = (company: string, amount: number) => posting(company, amount, 'cash', 'receivable')
export const receiveGoods = (company: string, amount: number) => posting(company, amount, 'inventory', 'payable')
export const paySupplier = (company: string, amount: number) => posting(company, amount, 'payable', 'cash')
export const payWages = (company: string, amount: number) => posting(company, amount, 'wages', 'cash')
export const payRent = (company: string, amount: number) => posting(company, amount, 'rent', 'cash')
export const payLogistics = (company: string, amount: number) => posting(company, amount, 'logistics', 'cash')
