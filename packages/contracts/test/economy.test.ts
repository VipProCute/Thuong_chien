import { expect, it } from 'vitest'
import { AccountSchema, InventoryLotSchema, LedgerEntrySchema, MoneyVndSchema, QtySchema, SignedMoneyVndSchema, fixtureInventoryCase, isBalanced, mulDivFloor } from '../src/index.ts'
import type { LedgerEntry } from '../src/index.ts'

it('validates safe whole nonnegative VND and packs', () => {
  for (const schema of [MoneyVndSchema, QtySchema]) {
    expect(schema.parse(0)).toBe(0)
    expect(schema.parse(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER)
    for (const bad of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN, '100']) expect(schema.safeParse(bad).success).toBe(false)
  }
  expect(SignedMoneyVndSchema.parse(-100)).toBe(-100)
  expect(SignedMoneyVndSchema.safeParse(Number.MIN_SAFE_INTEGER - 1).success).toBe(false)
})
it('floors products exactly even when the intermediate product exceeds safe integers', () => {
  expect(mulDivFloor(10, 3, 4)).toBe(7)
  expect(mulDivFloor(Number.MAX_SAFE_INTEGER, 10_000, 10_000)).toBe(Number.MAX_SAFE_INTEGER)
  expect(mulDivFloor(Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER - 2, Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER - 3)
  expect(mulDivFloor(0, 100, 1)).toBe(0)
})
it('rejects invalid multiplication inputs, division by zero and result overflow', () => {
  for (const args of [[-1, 1, 1], [1, -1, 1], [1, 1, 0], [1, 1, -1], [1.5, 1, 1], [1, 1, 0.5], [Infinity, 1, 1], [Number.MAX_SAFE_INTEGER + 1, 1, 1], [Number.MAX_SAFE_INTEGER, 2, 1]]) {
    expect(() => mulDivFloor(args[0], args[1], args[2])).toThrow()
  }
})

const invoice: LedgerEntry = {
  txId: 'invoice_01', companyId: 'company_player', week: 1, day: 1, cause: 'GT delivery',
  lines: [{ account: 'receivable', debit: 600_000, credit: 0 }, { account: 'revenue', debit: 0, credit: 600_000 }],
}
it('balances invoices, inventory cost, collections and operating costs', () => {
  const entries: LedgerEntry[] = [
    invoice,
    { ...invoice, txId: 'cost_01', lines: [{ account: 'cogs', debit: 420_000, credit: 0 }, { account: 'inventory', debit: 0, credit: 420_000 }] },
    { ...invoice, txId: 'collect_01', lines: [{ account: 'cash', debit: 600_000, credit: 0 }, { account: 'receivable', debit: 0, credit: 600_000 }] },
  ]
  for (const account of ['wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance'] as const) entries.push({ ...invoice, lines: [{ account, debit: 100, credit: 0 }, { account: 'cash', debit: 0, credit: 100 }] })
  for (const entry of entries) {
    expect(isBalanced(entry)).toBe(true)
    expect(LedgerEntrySchema.parse(entry)).toEqual(entry)
  }
  expect(AccountSchema.safeParse('loan').success).toBe(true) // T276: loans have their own account (decisions.md)
})
it('balances huge journal totals without floating-point false positives', () => {
  const max = Number.MAX_SAFE_INTEGER
  const entry: LedgerEntry = { ...invoice, lines: [
    { account: 'cash', debit: max, credit: 0 }, { account: 'cash', debit: 2, credit: 0 },
    { account: 'equity', debit: 0, credit: max }, { account: 'equity', debit: 0, credit: 2 },
  ] }
  expect(isBalanced(entry)).toBe(true)
  entry.lines[3].credit = 1
  expect(isBalanced(entry)).toBe(false)
})
it('rejects empty, one-sided, unbalanced and unsafe journals', () => {
  for (const lines of [
    [], [{ account: 'cash' as const, debit: 1, credit: 1 }],
    [{ account: 'cash' as const, debit: 0, credit: 0 }, { account: 'equity' as const, debit: 0, credit: 0 }],
    [{ account: 'cash' as const, debit: 1, credit: 0 }, { account: 'equity' as const, debit: 0, credit: 2 }],
    [{ account: 'cash' as const, debit: -1, credit: 0 }, { account: 'equity' as const, debit: 0, credit: -1 }],
    [{ account: 'cash' as const, debit: 0.5, credit: 0 }, { account: 'equity' as const, debit: 0, credit: 0.5 }],
    [{ account: 'cash' as const, debit: Infinity, credit: 0 }, { account: 'equity' as const, debit: 0, credit: Infinity }],
    [{ account: 'cash' as const, debit: Number.MAX_SAFE_INTEGER + 1, credit: 0 }, { account: 'equity' as const, debit: 0, credit: Number.MAX_SAFE_INTEGER + 1 }],
  ]) {
    expect(isBalanced({ ...invoice, lines })).toBe(false)
    expect(LedgerEntrySchema.safeParse({ ...invoice, lines }).success).toBe(false)
  }
})
it('conserves warehouse, shelf, cost and receivables in the 100/60/40 acceptance fixture', () => {
  const { state, expected } = fixtureInventoryCase
  const lot = state.inventoryLots[0]
  const openingShelf = state.inventoryLots.filter(row => row.location.kind === 'SHELF').reduce((sum, row) => sum + row.qty, 0)
  expect(lot.qty).toBe(100)
  expect(openingShelf).toBe(0)
  expect(lot.qty - expected.delivered).toBe(expected.warehouseStock)
  expect(openingShelf + expected.delivered - expected.shelfSold).toBe(expected.shelfStock)
  expect(expected.warehouseStock + expected.shelfStock + expected.shelfSold).toBe(lot.qty)
  expect(mulDivFloor(expected.delivered, expected.wholesalePriceVnd, 1)).toBe(expected.revenue)
  expect(mulDivFloor(expected.shelfSold, expected.shelfPriceVnd, 1)).toBe(expected.shelfValueSold)
  expect(expected.revenue - expected.cashCollected).toBe(expected.receivablesOpen)
  expect(expected.cogs + expected.warehouseInventoryValueVnd).toBe(lot.qty * lot.unitCostVnd)
  expect(state.gtOrders[0].qty).toBe(expected.delivered)
  expect(state.gtOrders[0].deliveryDay + state.gtOrders[0].receivableDays).toBeGreaterThan(7)
  expect(state.ledgerBalances[0].balances.inventory).toBe(lot.qty * lot.unitCostVnd)
  expect(Object.values(state.ledgerBalances[0].balances).reduce((sum, value) => sum + BigInt(value), 0n)).toBe(0n)
})
it('models GT transfer of ownership and rejects impossible lot ownership or overflow', () => {
  const warehouse = fixtureInventoryCase.state.inventoryLots[0]
  const shelf = {
    ...warehouse, id: 'lot_shelf', qty: 20, supplierCompanyId: 'company_player',
    owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' },
  }
  expect(InventoryLotSchema.safeParse(shelf).success).toBe(true)
  for (const bad of [
    { ...warehouse, location: shelf.location }, { ...shelf, supplierCompanyId: null },
    { ...shelf, owner: { kind: 'OUTLET', outletId: 'other' } },
    { ...warehouse, receivedDay: 2, expiryDay: 1 }, { ...warehouse, qty: 0, costRemainderVnd: 1 },
    { ...warehouse, qty: 2, unitCostVnd: Number.MAX_SAFE_INTEGER },
    { ...warehouse, qty: 1, unitCostVnd: Number.MAX_SAFE_INTEGER, costRemainderVnd: 1 },
  ]) expect(InventoryLotSchema.safeParse(bad).success).toBe(false)
})
