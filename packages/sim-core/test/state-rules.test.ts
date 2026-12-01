import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, isBalanced, MatchStateSchema, WeeklyReportSchema } from '@tc/contracts'
import { makeResolveWeek, marketModels, validateCommands } from '../src/index.ts'

const config = { ...fixtureInventoryCase.config, stateRules: 'v2' as const }
const noTrade = { ...marketModels['logit-v1'], sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [] }
const resolve = makeResolveWeek({ 'logit-v1': noTrade })
const initial = () => {
  const state = structuredClone(fixtureInventoryCase.state)
  state.gtOrders = []
  state.companies[0].partnerOutletIds = []
  return state
}
const po = { id: 'blocked', companyId: fixtureInventoryCase.companyId, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10, unitCostVnd: 7000, placedDay: 0, etaDay: 1, payableId: null }
const next = (state: ReturnType<typeof initial>) => ({ ...state, round: state.round + 1, phase: 'PREPARE' as const, phaseDeadline: 30_000 })
const check = (result: ReturnType<typeof resolve>) => {
  expect(result.ledger.every(isBalanced)).toBe(true)
  expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
  expect(WeeklyReportSchema.safeParse(result.report).success).toBe(true)
  for (const row of result.state.ledgerBalances) {
    expect(Object.values(row.balances).reduce((sum, value) => sum + value, 0)).toBe(0)
    expect(row.balances.cash).toBe(result.state.companies.find(company => company.id === row.companyId)!.cash)
    expect(row.balances.receivable).toBe(result.state.receivables.filter(ar => ar.companyId === row.companyId).reduce((sum, ar) => sum + ar.outstandingVnd, 0))
    expect(row.balances.payable + result.state.payables.filter(ap => ap.companyId === row.companyId).reduce((sum, ap) => sum + ap.outstandingVnd, 0)).toBe(0)
  }
}

describe('opt-in state rules', () => {
  it('ERROR oversized-po seed=1 week=1: uses pack capacity, not current free room, and preserves legacy acceptance', () => {
    const state = initial(), content = structuredClone(fixtureContentMini)
    content.skus[0].pack.capacityUnits = 3
    state.companies[0].warehouseCapacityUnits = 30
    const oversized = { type: 'PLACE_PO' as const, supplierId: po.supplierId, skuId: po.skuId, qty: 11 }
    const fits = { ...oversized, qty: 10 }
    const before = structuredClone(state)
    expect(validateCommands(state, po.companyId, [oversized, fits], content, config)).toEqual({
      accepted: [{ companyId: po.companyId, command: fits }], rejected: [{ command: oversized, reason: 'Số lượng đơn hàng vượt tổng sức chứa kho' }],
    })
    expect(validateCommands(state, po.companyId, [oversized], content, fixtureInventoryCase.config).accepted).toHaveLength(1)
    expect(validateCommands(state, po.companyId, [oversized], content).accepted).toHaveLength(1)
    content.skus[0].pack.capacityUnits = Number.MAX_SAFE_INTEGER
    expect(validateCommands(state, po.companyId, [fits], content, config).rejected[0].reason).toContain('sức chứa kho')
    expect(state).toEqual(before)
  })

  it('ERROR blocked-po seed=1 week=2: waits until ETA + 7, cancels once, alerts only its owner, and posts no refund', () => {
    const state = initial(), company = state.companies[0]
    company.warehouseCapacityUnits = 100 * fixtureContentMini.skus[0].pack.capacityUnits
    state.purchaseOrders = [po]
    const rival = { ...structuredClone(company), id: 'rival', name: 'Rival' }
    state.companies.push(rival)
    state.ledgerBalances.push({ ...structuredClone(state.ledgerBalances[0]), companyId: rival.id })
    const before = structuredClone(state)
    const first = resolve(state, [], config, fixtureContentMini)
    expect(first.state.purchaseOrders).toEqual([po])
    expect(first.report.alerts.some(alert => alert.kind === 'CAPACITY')).toBe(false)
    const second = resolve(next(first.state), [], config, fixtureContentMini)
    const withoutPo = resolve({ ...next(first.state), purchaseOrders: [] }, [], config, fixtureContentMini)
    expect(second.state.purchaseOrders).toEqual([])
    expect(second.state).toEqual(withoutPo.state)
    expect(second.ledger).toEqual(withoutPo.ledger)
    expect(second.report.alerts[0]).toMatchObject({ kind: 'CAPACITY', skuId: po.skuId })
    expect(second.report.alerts[0].message).toContain('hủy 1 đơn')
    expect(second.reports![1].alerts.some(alert => alert.kind === 'CAPACITY')).toBe(false)
    expect(resolve(next(second.state), [], config, fixtureContentMini).report.alerts.some(alert => alert.kind === 'CAPACITY')).toBe(false)
    expect(resolve(next(first.state), [], fixtureInventoryCase.config, fixtureContentMini).state.purchaseOrders).toEqual([po])
    expect(state).toEqual(before)
    expect(resolve(next(first.state), [], config, fixtureContentMini)).toEqual(second)
    check(first); check(second)
  })

  it('ERROR oversized-saved-po seed=1 week=1: safely cancels impossible saved quantities and summarizes multiple cancellations', () => {
    const state = initial(), content = structuredClone(fixtureContentMini)
    state.inventoryLots = []
    state.ledgerBalances[0].balances.inventory = 0
    state.ledgerBalances[0].balances.equity = -state.companies[0].cash
    content.skus[0].pack.capacityUnits = Number.MAX_SAFE_INTEGER
    state.purchaseOrders = [{ ...po, etaDay: 0 }, { ...po, id: 'second', etaDay: 0 }, { ...po, id: 'future', etaDay: 20 }]
    const result = resolve(state, [], config, content)
    expect(result.state.purchaseOrders).toEqual([{ ...po, id: 'future', etaDay: 20 }])
    expect(result.report.alerts[0].message).toContain('hủy 2 đơn')
    expect(result.state.payables).toEqual([])
    expect(resolve(state, [], config, content)).toEqual(result)
    expect(() => resolve(state, [], fixtureInventoryCase.config, content)).toThrow('overflow')
    check(result)
  })

  it('ERROR po-deadline seed=1 week=2: receives instead of cancelling if room frees on the deadline', () => {
    const state = initial()
    state.companies[0].warehouseCapacityUnits = 100 * fixtureContentMini.skus[0].pack.capacityUnits
    state.inventoryLots[0].expiryDay = 7
    state.purchaseOrders = [po]
    const first = resolve(state, [], config, fixtureContentMini)
    const second = resolve(next(first.state), [], config, fixtureContentMini)
    expect(second.state.purchaseOrders).toEqual([])
    expect(second.state.inventoryLots).toHaveLength(1)
    expect(second.state.inventoryLots[0]).toMatchObject({ qty: 10, receivedDay: 8 })
    expect(second.report.alerts.some(alert => alert.kind === 'CAPACITY')).toBe(false)
    expect(second.ledger.some(item => item.day === 1 && item.lines.some(line => line.account === 'inventory' && line.debit === 70_000))).toBe(true)
    expect(second.state.payables).toEqual([])
    check(second)
  })

  it('ERROR settled-invoices seed=1 week=1: prunes on settlement day, retains future/partial balances and cleans legacy zeros', () => {
    const state = initial(), company = state.companies[0]
    company.cash = 50
    const ar = { id: 'due_ar', companyId: company.id, outletId: 'gt_factory_01', invoiceId: 'invoice', amountVnd: 100, outstandingVnd: 100, dueDay: 1 }
    const ap = { id: 'due_ap', companyId: company.id, supplierId: 'noodle_supplier', purchaseOrderId: 'old_po', amountVnd: 50, outstandingVnd: 50, dueDay: 1 }
    state.receivables = [ar, { ...ar, id: 'future_ar', dueDay: 8 }, { ...ar, id: 'zero_ar', outstandingVnd: 0, dueDay: 8 }]
    state.payables = [ap, { ...ap, id: 'partial_ap', amountVnd: 200, outstandingVnd: 200 }, { ...ap, id: 'future_ap', dueDay: 8 }, { ...ap, id: 'zero_ap', outstandingVnd: 0, dueDay: 8 }]
    const balances = state.ledgerBalances[0].balances
    balances.cash = 50; balances.receivable = 200; balances.payable = -300
    balances.equity = -Object.entries(balances).filter(([account]) => account !== 'equity').reduce((sum, [, amount]) => sum + amount, 0)
    const observed = resolve(state, [], config, fixtureContentMini)
    expect(observed.state.receivables).toEqual([{ ...ar, id: 'future_ar', dueDay: 8 }])
    expect(observed.state.payables.filter(row => row.supplierId === ap.supplierId)).toEqual([
      { ...ap, id: 'partial_ap', amountVnd: 200, outstandingVnd: 100 }, { ...ap, id: 'future_ap', dueDay: 8 },
    ])
    expect(observed.report.cashCollected).toBe(100)
    expect(observed.ledger.filter(item => item.lines.some(line => line.account === 'receivable' && line.credit > 0)).map(item => item.day)).toEqual([1])
    const legacy = resolve(state, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(legacy.state.receivables.map(row => row.outstandingVnd)).toEqual([0, 100, 0])
    expect(legacy.state.payables.slice(0, 4).map(row => row.outstandingVnd)).toEqual([0, 100, 50, 0])
    expect(observed.state.ledgerBalances).toEqual(legacy.state.ledgerBalances)
    check(observed)
  })
})
