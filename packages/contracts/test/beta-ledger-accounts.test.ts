import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { AccountSchema, LedgerEntrySchema } from '../src/ledger.ts'
import { LedgerBalancesSchema, MatchStateSchema } from '../src/state.ts'
import { fixtureInventoryCase } from '../src/fixtures.ts'

const accounts = ['interest', 'loan', 'fixed_asset', 'channel_fees', 'tech_asset', 'tech_fees', 'insurance'] as const
const state = fixtureInventoryCase.state
const legacy = state.ledgerBalances[0]
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

describe('optional Beta ledger accounts', () => {
  it('ERROR missing or zero optional accounts preserve legacy bytes and state hash seed=1 week=1', () => {
    const before = JSON.stringify(state)
    const parsedLegacy = MatchStateSchema.parse(state)
    expect(JSON.stringify(LedgerBalancesSchema.parse(legacy))).toBe(JSON.stringify(legacy))
    const zeros = Object.fromEntries(accounts.map(account => [account, 0]))
    const withZeros = { ...state, ledgerBalances: state.ledgerBalances.map(row => ({ ...row, balances: { ...row.balances, ...zeros } })) }
    const parsed = MatchStateSchema.parse(withZeros)
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(parsedLegacy))
    expect(digest(parsed)).toBe(digest(parsedLegacy))
    expect(LedgerBalancesSchema.parse(legacy)).toEqual(legacy)
    expect(JSON.stringify(state)).toBe(before)
  })

  it.each(accounts)('ERROR %s accepts signed safe balances and balanced postings seed=1 week=1', account => {
    expect(AccountSchema.parse(account)).toBe(account)
    for (const amount of [0, -1, 1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) {
      const parsed = LedgerBalancesSchema.parse({ ...legacy, balances: { ...legacy.balances, [account]: amount } })
      if (amount === 0) expect(parsed.balances).not.toHaveProperty(account)
      else expect(parsed.balances[account]).toBe(amount)
    }
    expect(LedgerEntrySchema.parse({ txId: 'beta', companyId: legacy.companyId, week: 52, day: 7, cause: 'fixture',
      lines: [{ account, debit: 1, credit: 0 }, { account: 'cash', debit: 0, credit: 1 }] }).lines[0].account).toBe(account)
    for (const value of [0.5, Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER - 1, Infinity, NaN, '1', null]) {
      expect(LedgerBalancesSchema.safeParse({ ...legacy, balances: { ...legacy.balances, [account]: value } }).success).toBe(false)
    }
  })

  it('ERROR optional accounts coexist, retain deterministic order and do not weaken legacy validation seed=1 week=1', () => {
    const balances = { ...legacy.balances, insurance: 7, tech_fees: 6, loan: -2, fixed_asset: 3, interest: 1, tech_asset: 5, channel_fees: 4 }
    const parsed = LedgerBalancesSchema.parse({ ...legacy, balances })
    expect(Object.keys(parsed.balances).slice(-accounts.length)).toEqual(accounts)
    expect(LedgerBalancesSchema.parse(parsed)).toEqual(parsed)
    expect(LedgerBalancesSchema.safeParse({ ...legacy, balances: { ...balances, mystery: 0 } }).success).toBe(false)
    const { cash: _cash, ...withoutCash } = balances
    expect(LedgerBalancesSchema.safeParse({ ...legacy, balances: withoutCash }).success).toBe(false)
  })
})
