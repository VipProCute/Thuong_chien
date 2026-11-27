import { AccountSchema, isBalanced, LedgerBalancesSchema, LedgerEntrySchema } from '@tc/contracts'
import type { MatchState } from '@tc/contracts'
import { describe, expect, test } from 'vitest'
import { applyEntries, collect, costOfSale, entry, payLogistics, payRent, paySupplier, payWages, receiveGoods, saleOnCredit } from '../src/ledger/index.ts'

const company = 'company_1'
const start = (): MatchState['ledgerBalances'] => [LedgerBalancesSchema.parse({ companyId: company, balances: Object.fromEntries(AccountSchema.options.map(account => [account, account === 'inventory' ? 10000 : 0])) })]
const make = (posting: ReturnType<typeof saleOnCredit>, txId = 'tx_1') => entry(txId, 1, 1, 'test', posting)

describe('ledger', () => {
  test.each([
    [saleOnCredit, 'receivable', 'revenue'], [costOfSale, 'cogs', 'inventory'],
    [collect, 'cash', 'receivable'], [receiveGoods, 'inventory', 'payable'],
    [paySupplier, 'payable', 'cash'], [payWages, 'wages', 'cash'], [payRent, 'rent', 'cash'], [payLogistics, 'logistics', 'cash'],
  ] as const)('helper posts %s to %s and %s', (helper, debit, credit) => {
    const result = make(helper(company, 100))
    expect(isBalanced(result)).toBe(true)
    expect(LedgerEntrySchema.parse(result)).toEqual(result)
    expect(result.lines).toEqual([{ account: debit, debit: 100, credit: 0 }, { account: credit, debit: 0, credit: 100 }])
  })

  test('rejects unbalanced and invalid amounts', () => {
    expect(() => make({ companyId: company, lines: [{ account: 'cash', debit: 10, credit: 0 }, { account: 'revenue', debit: 0, credit: 9 }] })).toThrow('UNBALANCED tx_1')
    for (const amount of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1, NaN]) {
      expect(() => make(saleOnCredit(company, amount))).toThrow('UNBALANCED tx_1')
    }
  })

  test('records 60 packs sold on credit deterministically without mutating input', () => {
    const balances = start()
    const original = structuredClone(balances)
    const wholesale = 150
    const cost = 80
    const entries = [make(saleOnCredit(company, 60 * wholesale)), make(costOfSale(company, 60 * cost), 'tx_2')]
    const result = applyEntries(balances, entries, item => item.companyId)
    expect(result[0].balances).toMatchObject({ revenue: -9000, receivable: 9000, inventory: 5200, cogs: 4800 })
    expect(applyEntries(balances, entries, item => item.companyId)).toEqual(result)
    expect(balances).toEqual(original)
  })

  test('uses companyOf and rejects missing companies, invalid entries and overflow', () => {
    const invoice = make(saleOnCredit('other', 100))
    expect(applyEntries(start(), [invoice], () => company)[0].balances.receivable).toBe(100)
    expect(() => applyEntries(start(), [invoice], item => item.companyId)).toThrow('Missing ledger balances')
    expect(() => applyEntries(start(), [{ ...invoice, lines: [] }], () => company)).toThrow('UNBALANCED tx_1')
    const balances = start()
    balances[0].balances.receivable = Number.MAX_SAFE_INTEGER
    expect(() => applyEntries(balances, [invoice], () => company)).toThrow('Ledger overflow')
    expect(balances[0].balances.receivable).toBe(Number.MAX_SAFE_INTEGER)
  })
})
