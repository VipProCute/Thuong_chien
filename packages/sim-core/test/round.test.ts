import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, isBalanced, MatchStateSchema, WeeklyReportSchema } from '@tc/contracts'
import { resolveWeek, validateCommands, decideNpcCommands, pickNpcSetup } from '../src/index.ts'
import { sellOutDay, outletReorderDay } from '../src/market/index.ts'
import { createRng, seedFor } from '../src/rng/index.ts'

vi.mock('../src/market/index.ts', { spy: true })
beforeEach(() => vi.resetAllMocks())

// The acceptance case has only its existing GT commitment, not autonomous follow-up orders.
const closedOrdersState = () => {
  const state = structuredClone(fixtureInventoryCase.state)
  state.companies[0].partnerOutletIds = []
  return state
}
const run = (limit = 60) => {
  const state = closedOrdersState()
  state.companies[0].policies.deliveryLimits[0].maxPacksPerDay = limit
  return resolveWeek(state, [], fixtureInventoryCase.config, fixtureContentMini)
}
const context = 'seed=1 week=1'

describe('weekly round with the real market', () => {
  it(`ERROR keeps sell-in, sell-out, receivables and inventory distinct ${context}`, () => {
    const result = run(), expected = fixtureInventoryCase.expected
    expect(result.report.clusterSku[0]).toMatchObject({ delivered: expected.delivered, shelfSold: expected.shelfSold, warehouseStock: expected.warehouseStock, shelfStock: expected.shelfStock })
    expect(result.report).toMatchObject({ revenue: 60 * expected.wholesalePriceVnd, shelfValueSold: 40 * expected.shelfPriceVnd, cashCollected: 0, receivablesOpen: expected.receivablesOpen })
    expect(result.ledger.every(isBalanced)).toBe(true)
    expect(result.state.companies[0].cash).toBeGreaterThanOrEqual(0)
    expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
    expect(WeeklyReportSchema.safeParse(result.report).success).toBe(true)
    expect(result.state.inventoryLots.reduce((n, l) => n + l.qty, 0) + expected.shelfSold).toBe(100)
    expect(result.state.ledgerBalances[0].balances).toMatchObject({ inventory: expected.warehouseInventoryValueVnd, cogs: expected.cogs, receivable: expected.receivablesOpen, revenue: -expected.revenue })
  })

  it(`ERROR replays deterministically without mutating inputs ${context}`, () => {
    const input = structuredClone(fixtureInventoryCase.state)
    const commands = fixtureInventoryCase.commands.map(command => ({ companyId: fixtureInventoryCase.companyId, command }))
    const before = structuredClone({ input, commands, config: fixtureInventoryCase.config, content: fixtureContentMini })
    const first = resolveWeek(input, commands, fixtureInventoryCase.config, fixtureContentMini)
    const second = resolveWeek(input, commands, fixtureInventoryCase.config, fixtureContentMini)
    expect(first.stateHash).toBe(second.stateHash)
    expect(first).toEqual(second)
    expect({ input, commands, config: fixtureInventoryCase.config, content: fixtureContentMini }).toEqual(before)
  })

  it.each([
    [9500, 9500, 11700], [9573, 9600, 11800], [10000, 10000, 12300], [11000, 11000, 13500],
  ])(`ERROR applies index %i to every SKU and floors wholesale prices to 100đ ${context}`, (indexBps, firstPrice, secondPrice) => {
    const input = structuredClone(fixtureInventoryCase.state)
    const content = structuredClone(fixtureContentMini)
    content.skus[0].wholesalePriceVnd = 10_059
    content.skus.push({ ...content.skus[0], id: 'second_sku', wholesalePriceVnd: 12_345 })
    input.companies[0].policies.prices = [{ skuId: 'noodle_cup', priceVnd: 1 }]
    const { accepted, rejected } = validateCommands(input, fixtureInventoryCase.companyId, [{ type: 'SET_PRICE_INDEX', indexBps }], content)
    expect(rejected).toEqual([])
    const result = resolveWeek(input, accepted, fixtureInventoryCase.config, content)
    expect(result.state.companies[0].policies.priceIndexBps).toBe(indexBps)
    expect(input.companies[0].policies.priceIndexBps).toBe(10000)
    expect(result.state.publicSignals[0].observedPrices).toEqual([
      { skuId: 'noodle_cup', priceVnd: firstPrice }, { skuId: 'second_sku', priceVnd: secondPrice },
    ])
    expect(vi.mocked(outletReorderDay).mock.calls[0][0].offers.length).toBeGreaterThan(0)
    for (const [call] of vi.mocked(outletReorderDay).mock.calls) {
      for (const offer of call.offers) expect(offer.wholesalePriceVnd).toBe(offer.skuId === 'noodle_cup' ? firstPrice : secondPrice)
    }
    for (const order of result.state.gtOrders) expect(order.wholesalePriceVnd).toBe(order.skuId === 'noodle_cup' ? firstPrice : secondPrice)
    // Existing commitments keep their agreed price even when this week's offers change.
    expect(result.state.receivables[0].amountVnd).toBe(60 * 10_000)
    expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
    const next = resolveWeek({ ...result.state, round: 2, phase: 'PREPARE', phaseDeadline: input.phaseDeadline }, [], fixtureInventoryCase.config, content)
    expect(next.state.publicSignals[0].observedPrices).toEqual(result.state.publicSignals[0].observedPrices)
  })

  it(`ERROR computes market share per category and region only ${context}`, () => {
    const withRival = () => {
      const state = closedOrdersState(), a = state.companies[0]
      state.companies.push({ ...structuredClone(a), id: 'company_rival', name: 'Đối thủ', profile: 'NPC' as never, partnerOutletIds: [] })
      state.inventoryLots.push({ ...structuredClone(state.inventoryLots[0]), id: 'lot_rival', owner: { kind: 'COMPANY', companyId: 'company_rival' }, location: { kind: 'WAREHOUSE', companyId: 'company_rival', regionId: 'industrial' } })
      state.gtOrders.push({ ...state.gtOrders[0], id: 'gt_order_rival', companyId: 'company_rival', outletId: 'gt_factory_02' })
      state.ledgerBalances.push({ ...structuredClone(state.ledgerBalances[0]), companyId: 'company_rival' })
      return state
    }
    const shares = (state: ReturnType<typeof withRival>) => resolveWeek(state, [], fixtureInventoryCase.config, fixtureContentMini).state.publicSignals.map(s => s.marketShareBps)
    const solo = resolveWeek(closedOrdersState(), [], fixtureInventoryCase.config, fixtureContentMini)
    expect(solo.report.kpi.marketShareBps).toBe(10000)
    const two = shares(withRival())
    expect(two[0]).toBeGreaterThan(0); expect(two[1]).toBeGreaterThan(0)
    expect(two[0]! + two[1]!).toBeLessThanOrEqual(10000); expect(two[0]! + two[1]!).toBeGreaterThanOrEqual(9999)
    const other = withRival(); other.companies[1].categoryId = 'C01' // different category: not a competitor
    expect(shares(other)).toEqual([10000, 10000])
    const idle = withRival(); idle.gtOrders.pop(); // rival sells nothing: 0, never null
    expect(shares(idle)).toEqual([10000, 0])
    const none = withRival(); none.companies[1].regionId = null
    expect(shares(none)[1]).toBeNull()
    expect(shares(withRival())).toEqual(two)
  })

  it(`ERROR suspends saved automatic replenishment without deleting it ${context}`, () => {
    const input = closedOrdersState()
    const policy = { skuId: 'noodle_cup', minQty: 1000, targetQty: 2000, maxSpendVnd: 100_000_000 }
    input.companies[0].policies.replenishment = [policy]
    const result = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(result.state.purchaseOrders).toEqual([])
    expect(result.state.companies[0].policies.replenishment).toEqual([policy])
  })

  it(`ERROR rejects overflow before a wholesale offer reaches the market ${context}`, () => {
    const content = structuredClone(fixtureContentMini)
    content.skus[0].wholesalePriceVnd = Number.MAX_SAFE_INTEGER
    expect(() => resolveWeek(fixtureInventoryCase.state, [{ companyId: fixtureInventoryCase.companyId, command: { type: 'SET_PRICE_INDEX', indexBps: 11000 } }], fixtureInventoryCase.config, content)).toThrow('overflow')
  })

  it(`ERROR rejects expansion when acquisition pricing is unavailable ${context}`, () => {
    expect(() => resolveWeek(fixtureInventoryCase.state, [{ companyId: fixtureInventoryCase.companyId, command: { type: 'EXPAND_OUTLETS', regionId: 'industrial', budgetVnd: 1000 } }], fixtureInventoryCase.config, fixtureContentMini)).toThrow('pricing')
  })

  it(`ERROR applies the cluster limit independently each day ${context}`, () => {
    const input = closedOrdersState()
    input.gtOrders[0].deliveryDay = 7
    const execute = (maxPacksPerDay: number) => {
      const state = structuredClone(input)
      state.companies[0].policies.deliveryLimits[0].maxPacksPerDay = maxPacksPerDay
      return resolveWeek(state, [], fixtureInventoryCase.config, fixtureContentMini)
    }
    expect(execute(60).report.clusterSku[0].delivered - execute(30).report.clusterSku[0].delivered).toBe(30)
    expect(run(30).report.clusterSku[0].delivered).toBe(60)
  })

  it(`ERROR retains zero-quantity known offers after their last lot is consumed ${context}`, () => {
    const input = closedOrdersState()
    input.gtOrders[0].qty = input.gtOrders[0].remainingQty = 5
    resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(vi.mocked(sellOutDay).mock.calls[0][0].shelves[0].qty).toBe(5)
    for (const [call] of vi.mocked(sellOutDay).mock.calls.slice(1)) {
      expect(call.shelves).toEqual([{ outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'company_player', qty: 0, shelfPriceVnd: 12_000 }])
    }
  })

  it(`ERROR uses delivered order prices after the order closes ${context}`, () => {
    const input = closedOrdersState()
    input.gtOrders[0].shelfPriceVnd = 9000
    const result = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(result.report.shelfValueSold).toBe(40 * 9000)
    expect(result.report.revenue).toBe(60 * 10_000)
    for (const [call] of vi.mocked(sellOutDay).mock.calls) expect(call.shelves[0].shelfPriceVnd).toBe(9000)
  })

  it(`ERROR retains a delivered lot's non-reference price into the next week ${context}`, () => {
    const input = closedOrdersState()
    input.gtOrders[0].shelfPriceVnd = 9000
    const first = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    const shelf = first.state.inventoryLots.find(lot => lot.location.kind === 'SHELF')!
    expect(shelf).toMatchObject({ qty: 20, shelfPriceVnd: 9000 })
    const second = resolveWeek({ ...first.state, round: 2, phase: 'PREPARE', phaseDeadline: input.phaseDeadline }, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(second.report.clusterSku[0].shelfSold).toBe(20)
    expect(second.report.shelfValueSold).toBe(20 * 9000)
    expect(first.state.inventoryLots.find(lot => lot.id === shelf.id)).toEqual(shelf)
  })

  it(`ERROR consumes day 7 deferred demand on day 8 ${context}`, () => {
    const input = closedOrdersState(), content = structuredClone(fixtureContentMini)
    content.regions[0].households = content.cohorts[0].count = 700
    input.gtOrders[0].qty = input.gtOrders[0].remainingQty = 1
    const first = resolveWeek(input, [], fixtureInventoryCase.config, content)
    const key = 'deferred:8:factory_households:noodle_cup'
    expect(first.state.marketCarry?.[key]).toBeGreaterThan(0)
    vi.mocked(sellOutDay).mockClear()
    const second = resolveWeek({ ...first.state, round: 2, phase: 'PREPARE', phaseDeadline: input.phaseDeadline }, [], fixtureInventoryCase.config, content)
    expect(vi.mocked(sellOutDay).mock.calls[0][0]).toMatchObject({ day: 8, carry: first.state.marketCarry })
    const day8 = vi.mocked(sellOutDay).mock.results[0].value
    expect(day8.unmet.reduce((sum: number, miss: { qty: number }) => sum + miss.qty, 0)).toBe(100 + first.state.marketCarry![key])
    expect(day8.carry[key]).toBeUndefined()
    expect(second.state.marketCarry?.[key]).toBeUndefined()
  })

  it(`ERROR keeps model carry bounded through 12 weeks seed=1 week=12`, () => {
    let state = closedOrdersState()
    for (let week = 1; week <= 12; week++) {
      state = resolveWeek({ ...state, round: week, phase: 'PREPARE', phaseDeadline: fixtureInventoryCase.state.phaseDeadline }, [], fixtureInventoryCase.config, fixtureContentMini).state
      const label = `ERROR bounded-carry seed=1 week=${week}`
      expect(Object.keys(state.marketCarry ?? {}).length, label).toBeLessThanOrEqual(4 * fixtureContentMini.cohorts.length * fixtureContentMini.skus.length)
      expect(Object.values(state.marketCarry ?? {}).every(Number.isSafeInteger), label).toBe(true)
      expect(Object.keys(state.marketCarry ?? {}).filter(key => key.startsWith('wallet:')), label).toEqual([`wallet:${week - 1}:factory_households:C07`])
    }
  })

  it(`ERROR deducts outstanding invoices before reorder reserves pending credit ${context}`, () => {
    const input = structuredClone(fixtureInventoryCase.state)
    input.gtOrders = []
    input.companies[0].partnerOutletIds = ['gt_factory_01']
    input.receivables = [{ id: 'existing_ar', companyId: 'company_player', outletId: 'gt_factory_01', invoiceId: 'existing_invoice', amountVnd: 9_990_000, outstandingVnd: 9_990_000, dueDay: 14 }]
    input.ledgerBalances[0].balances.receivable = 9_990_000
    input.ledgerBalances[0].balances.equity -= 9_990_000
    const result = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    const calls = vi.mocked(outletReorderDay).mock.calls
    expect(calls[0][0].content.outlets[0].creditLimitVnd).toBe(10_000)
    expect(calls[1][0].content.outlets[0].creditLimitVnd).toBe(0)
    expect(result.report.clusterSku[0].delivered).toBe(1)
    expect(result.report.receivablesOpen).toBe(10_000_000)
    expect(fixtureContentMini.outlets[0].creditLimitVnd).toBe(10_000_000)
  })

  it(`ERROR supplies daily sales history and one shared named RNG stream ${context}`, async () => {
    run()
    const sellCalls = vi.mocked(sellOutDay).mock.calls
    const reorderCalls = vi.mocked(outletReorderDay).mock.calls
    const sales = vi.mocked(sellOutDay).mock.results.map(result => result.value.sales)
    expect(sellCalls).toHaveLength(7)
    expect(reorderCalls).toHaveLength(7)
    for (let i = 0; i < 7; i++) {
      const expected = sales.slice(Math.max(0, i - 6), i + 1).flatMap((day, d) => day.map((s: object) => ({ ...s, day: Math.max(0, i - 6) + d + 1, shelfValueVnd: 0 })))
      expect(reorderCalls[i][0].recentSales).toEqual(expected)
      expect(reorderCalls[i][0].rng).toBe(sellCalls[0][0].rng)
      expect(sellCalls[i][0].rng).toBe(sellCalls[0][0].rng)
    }
    const { sellOutDay: actualSellOutDay } = await vi.importActual<typeof import('../src/market/index.ts')>('../src/market/index.ts')
    vi.mocked(sellOutDay).mockImplementationOnce(input => {
      expect(input.rng.nextU32()).toBe(createRng(seedFor(1, 'market', 1)).nextU32())
      return actualSellOutDay(input)
    })
    run()
  })

  it(`ERROR makes PO receipts available before the same day's delivery ${context}`, () => {
    const input = closedOrdersState()
    input.inventoryLots = []
    input.ledgerBalances[0].balances.inventory = 0
    input.ledgerBalances[0].balances.equity = -input.companies[0].cash
    input.purchaseOrders = [{ id: 'same_day_po', companyId: 'company_player', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 60, unitCostVnd: 7000, placedDay: 0, etaDay: 1, payableId: null }]
    const result = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(vi.mocked(sellOutDay).mock.calls[0][0].shelves[0].qty).toBe(60)
    expect(result.report.clusterSku[0]).toMatchObject({ delivered: 60, shelfSold: 40, warehouseStock: 0, shelfStock: 20 })
    expect(result.state.inventoryLots.reduce((sum, lot) => sum + lot.qty, 0) + result.report.clusterSku[0].shelfSold).toBe(60)
    expect(result.ledger.every(isBalanced)).toBe(true)
    expect(result.ledger.filter(item => item.lines.some(line => line.account === 'revenue'))[0].day).toBe(1)
  })

  it(`ERROR receives before delivery and conserves stock, expiry and fractional costs ${context}`, () => {
    const input = closedOrdersState()
    const opening = input.inventoryLots[0]
    input.inventoryLots = [
      { ...opening, id: 'expired_warehouse', qty: 10, expiryDay: 0 },
      { ...opening, qty: 90, costRemainderVnd: 1 },
      { ...opening, id: 'expired_shelf', qty: 3, expiryDay: 0, owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' }, supplierCompanyId: 'company_player' },
    ]
    input.ledgerBalances[0].balances.inventory++
    input.ledgerBalances[0].balances.equity--
    input.purchaseOrders = [{ id: 'incoming', companyId: 'company_player', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 20, unitCostVnd: 7000, placedDay: 0, etaDay: 1, payableId: null }]
    const result = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    const stock = result.state.inventoryLots.reduce((sum, lot) => sum + lot.qty, 0)
    const expired = 10 + 3
    expect(100 + 3 + 20).toBe(result.report.clusterSku[0].shelfSold + stock + expired)
    expect(result.ledger.length).toBeGreaterThan(0)
    expect(result.ledger.every(isBalanced)).toBe(true)
    expect(result.state.purchaseOrders).toEqual([])
    expect(result.state.payables[0].outstandingVnd).toBe(0)
    const balances = result.state.ledgerBalances[0].balances
    const warehouseValue = result.state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE').reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd + lot.costRemainderVnd, 0)
    expect(balances.inventory).toBe(warehouseValue)
    expect(balances.spoilage).toBe(10 * 7000)
    expect(balances.cash).toBe(result.state.companies[0].cash)
    expect(Object.values(balances).reduce((sum, value) => sum + value, 0)).toBe(0)
    expect(result.ledger.filter(item => item.lines.some(line => line.account === 'inventory' && line.debit > 0))).toHaveLength(1)
    expect(MatchStateSchema.safeParse(result.state).success).toBe(true)
  })

  it(`ERROR collects after reorder and pays due suppliers and wages ${context}`, () => {
    const input = structuredClone(fixtureInventoryCase.state)
    input.gtOrders = []
    input.companies[0].partnerOutletIds = ['gt_factory_01']
    input.receivables = [{ id: 'due_ar', companyId: 'company_player', outletId: 'gt_factory_01', invoiceId: 'old_invoice', amountVnd: 10_000_000, outstandingVnd: 10_000_000, dueDay: 1 }]
    input.payables = [{ id: 'due_ap', companyId: 'company_player', supplierId: 'noodle_supplier', purchaseOrderId: 'old_po', amountVnd: 70_000, outstandingVnd: 70_000, dueDay: 1 }]
    input.ledgerBalances[0].balances.receivable = 10_000_000
    input.ledgerBalances[0].balances.payable = -70_000
    input.ledgerBalances[0].balances.equity -= 9_930_000
    const result = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(vi.mocked(outletReorderDay).mock.results[0].value).toEqual([])
    expect(vi.mocked(outletReorderDay).mock.results[1].value[0].qty).toBe(1)
    expect(result.report.cashCollected).toBe(10_000_000)
    expect(result.report.wages).toBe(6_400_000)
    expect(result.state.companies[0].cash).toBe(500_000_000 + 10_000_000 - 70_000 - 6_400_000 - 1_000_000 - 18_000) // + region rent and 60 delivered packs x 300đ
    expect(result.state.receivables[0].outstandingVnd).toBe(0)
    expect(result.state.payables[0].outstandingVnd).toBe(0)
    expect(result.ledger.every(isBalanced)).toBe(true)
    expect(result.state.ledgerBalances[0].balances.cash).toBe(result.state.companies[0].cash)
  })

  it(`ERROR exports the NPC entry points ${context}`, () => {
    expect(decideNpcCommands(fixtureInventoryCase.state, fixtureInventoryCase.companyId, fixtureContentMini, createRng(1))).toEqual([])
    expect(pickNpcSetup(fixtureInventoryCase.state, 'npc', fixtureContentMini, createRng(1))).toEqual({ regionId: 'industrial', categoryId: 'C07' })
  })

  it(`ERROR reconciles revenue, new receivables, collections and ledger AR every week ${context}`, () => {
    const week1Input = closedOrdersState()
    const week1 = resolveWeek(week1Input, [], fixtureInventoryCase.config, fixtureContentMini)
    const week1LedgerRevenue = week1.ledger.filter(e => e.companyId === fixtureInventoryCase.companyId)
      .flatMap(e => e.lines).filter(l => l.account === 'revenue').reduce((s, l) => s + l.credit - l.debit, 0)
    const week1CreatedReceivables = week1.state.receivables.filter(r => r.companyId === fixtureInventoryCase.companyId)
      .reduce((s, r) => s + r.amountVnd, 0)
    expect(week1.report.revenue).toBe(week1LedgerRevenue)
    expect(week1CreatedReceivables).toBe(week1.report.revenue)
    expect(week1.report.receivablesOpen).toBe(week1.state.ledgerBalances[0].balances.receivable)
    expect(week1.report.receivablesOpen + week1.report.cashCollected).toBe(week1.report.revenue)

    const week2Input = { ...week1.state, round: 2, phase: 'PREPARE' as const, phaseDeadline: week1Input.phaseDeadline }
    const outlet = fixtureContentMini.outlets[0]
    week2Input.gtOrders = [{
      id: 'w2_order', companyId: fixtureInventoryCase.companyId, outletId: outlet.id, clusterId: outlet.clusterId,
      skuId: 'noodle_cup', qty: 10, remainingQty: 10, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
      orderedDay: 7, deliveryDay: 8, receivableDays: 14,
    }]
    const prevOpen = week1.report.receivablesOpen
    const prevIds = new Set(week1.state.receivables.map(r => r.id))
    const week2 = resolveWeek(week2Input, [], fixtureInventoryCase.config, fixtureContentMini)
    const week2LedgerRevenue = week2.ledger.filter(e => e.companyId === fixtureInventoryCase.companyId)
      .flatMap(e => e.lines).filter(l => l.account === 'revenue').reduce((s, l) => s + l.credit - l.debit, 0)
    const week2CreatedReceivables = week2.state.receivables
      .filter(r => r.companyId === fixtureInventoryCase.companyId && !prevIds.has(r.id))
      .reduce((s, r) => s + r.amountVnd, 0)
    expect(week2.report.revenue).toBe(100_000)
    expect(week2.report.revenue).toBe(week2LedgerRevenue)
    expect(week2CreatedReceivables).toBe(week2.report.revenue)
    expect(week2.report.cashCollected).toBe(0)
    expect(week2.report.receivablesOpen).toBe(700_000)
    expect(week2.report.receivablesOpen).toBe(week2.state.ledgerBalances[0].balances.receivable)
    expect(week2.report.receivablesOpen - prevOpen + week2.report.cashCollected).toBe(week2.report.revenue)

    const week3Input = { ...week2.state, round: 3, phase: 'PREPARE' as const, phaseDeadline: week1Input.phaseDeadline }
    const week2Ids = new Set(week2.state.receivables.map(r => r.id))
    const week3 = resolveWeek(week3Input, [], fixtureInventoryCase.config, fixtureContentMini)
    const week3LedgerRevenue = week3.ledger.filter(e => e.companyId === fixtureInventoryCase.companyId)
      .flatMap(e => e.lines).filter(l => l.account === 'revenue').reduce((s, l) => s + l.credit - l.debit, 0)
    const week3CreatedReceivables = week3.state.receivables
      .filter(r => r.companyId === fixtureInventoryCase.companyId && !week2Ids.has(r.id))
      .reduce((s, r) => s + r.amountVnd, 0)
    expect(week3.report.revenue).toBe(0)
    expect(week3.report.revenue).toBe(week3LedgerRevenue)
    expect(week3CreatedReceivables).toBe(0)
    expect(week3.report.cashCollected).toBe(600_000)
    expect(week3.report.receivablesOpen).toBe(100_000)
    expect(week3.report.receivablesOpen).toBe(week3.state.ledgerBalances[0].balances.receivable)
    expect(week3.report.receivablesOpen - week2.report.receivablesOpen + week3.report.cashCollected).toBe(week3.report.revenue)
  })

  const weekInput = (state: ReturnType<typeof closedOrdersState>, round: number) => ({ ...state, round, phase: 'PREPARE' as const, phaseDeadline: fixtureInventoryCase.state.phaseDeadline })
  const restock = (state: ReturnType<typeof closedOrdersState>) => { state.inventoryLots.push({ ...state.inventoryLots[0], id: 'lot_restock', qty: 5000 }); return state }

  it(`ERROR keeps 7-day sales history across weeks so week 2 day 1 is not a trial order ${context}`, () => {
    const week1Input = restock(structuredClone(fixtureInventoryCase.state))
    const week1 = resolveWeek(week1Input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(week1.state.recentSales.length).toBeGreaterThan(0)
    expect(week1.state.recentSales.every(s => s.day >= 1 && s.day <= 7)).toBe(true)
    vi.mocked(outletReorderDay).mockClear()
    const week2 = resolveWeek(weekInput(week1.state, 2), [], fixtureInventoryCase.config, fixtureContentMini)
    const [first] = vi.mocked(outletReorderDay).mock.calls[0]
    expect(first.day).toBe(8)
    expect(first.recentSales.length).toBeGreaterThan(0)
    const reorders = vi.mocked(outletReorderDay).mock.results[0].value as { outletId: string; skuId: string; qty: number }[]
    expect(reorders.some(r => r.qty > 1)).toBe(true)
    expect(week2.state.recentSales.every(s => s.day >= 8)).toBe(true)
  })

  it(`ERROR expires a stale GT order so another supplier can be ordered from ${context}`, () => {
    const input = structuredClone(fixtureInventoryCase.state)
    const player = input.companies[0]
    const rival = { ...structuredClone(player), id: 'company_rival', name: 'Rival', profile: 'COST_LEADER' as const }
    input.companies.push(rival)
    input.ledgerBalances.push({ ...structuredClone(input.ledgerBalances[0]), companyId: rival.id })
    const rivalLot = { ...input.inventoryLots[0], id: 'lot_rival', owner: { kind: 'COMPANY' as const, companyId: rival.id }, location: { kind: 'WAREHOUSE' as const, companyId: rival.id, regionId: 'industrial' } }
    input.inventoryLots = [rivalLot] // the player has nothing to ship, so gt_order_01 is stale
    const result = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(result.state.gtOrders.find(o => o.id === 'gt_order_01')).toBeUndefined()
    const day = (n: number) => vi.mocked(outletReorderDay).mock.results[n].value as { companyId: string; outletId: string }[]
    expect(day(1).some(r => r.outletId === 'gt_factory_01')).toBe(false) // blocked by the pending stale order
    expect(day(2).some(r => r.outletId === 'gt_factory_01' && r.companyId === rival.id)).toBe(true) // day 3: expired, rival ordered
    expect(result.state.receivables.some(r => r.companyId === rival.id && r.outletId === 'gt_factory_01')).toBe(true)
    expect(result.ledger.every(isBalanced)).toBe(true)
  })

  it(`ERROR offers a SKU only with warehouse stock or a PO due within 3 days ${context}`, () => {
    const offered = (state: ReturnType<typeof closedOrdersState>, week = 1) => {
      vi.mocked(outletReorderDay).mockClear()
      state.companies[0].partnerOutletIds = ['gt_factory_01']
      resolveWeek(weekInput(state, week), [], fixtureInventoryCase.config, fixtureContentMini)
      return vi.mocked(outletReorderDay).mock.calls.map(([call]) => call.offers.length)
    }
    const bare = structuredClone(fixtureInventoryCase.state)
    bare.inventoryLots = []; bare.gtOrders = []
    expect(offered(structuredClone(bare)).every(n => n === 0)).toBe(true)
    const withPo = structuredClone(bare)
    withPo.purchaseOrders = [{ id: 'po_x', companyId: 'company_player', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10, unitCostVnd: 7000, placedDay: 0, etaDay: 5, payableId: null }]
    const counts = offered(withPo)
    expect(counts[0]).toBe(0) // day 1: PO arrives on day 5, more than 3 days away
    expect(counts[2]).toBeGreaterThan(0) // day 3: within 3 days
  })

  it(`ERROR resolves the same input to the same stateHash across weeks ${context}`, () => {
    const hashes = [1, 2].map(() => {
      const w1 = resolveWeek(restock(structuredClone(fixtureInventoryCase.state)), [], fixtureInventoryCase.config, fixtureContentMini)
      return resolveWeek(weekInput(w1.state, 2), [], fixtureInventoryCase.config, fixtureContentMini).stateHash
    })
    expect(hashes[0]).toBe(hashes[1])
  })
  it(`ERROR keeps unpaid wages owed and pays them first when cash arrives ${context}`, () => {
    const input = closedOrdersState()
    input.gtOrders = []
    input.companies[0].cash = 1_000_000
    const week1 = resolveWeek(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(week1.report.wages).toBe(1_000_000)
    expect(week1.report.alerts.some(a => a.kind === 'CASH_SHORTFALL')).toBe(true)
    expect(week1.state.companies[0].cash).toBe(0)
    expect(week1.state.payables.filter(p => p.supplierId === 'wages').map(p => p.outstandingVnd)).toEqual([5_400_000])
    expect(week1.ledger.every(isBalanced)).toBe(true)
    expect(Object.values(week1.state.ledgerBalances[0].balances).reduce((s, v) => s + v, 0)).toBe(0)
    const next = { ...week1.state, round: 2, phase: 'PREPARE' as const }
    next.companies[0].cash = 7_000_000
    const week2 = resolveWeek(next, [], fixtureInventoryCase.config, fixtureContentMini)
    // 7.0M pays last week's 5.4M wages first, then 1.0M overdue rent; only 0.6M is left for this week's 6.4M wages.
    expect(week2.state.payables.filter(p => p.supplierId === 'wages').map(p => p.outstandingVnd)).toEqual([0, 5_800_000])
    expect(week2.state.companies[0].cash).toBe(0)
  })
  it(`ERROR posts rent once and logistics per delivered pack; profit is the sum of all costs ${context}`, () => {
    const result = run(), expected = fixtureInventoryCase.expected
    const posted = (account: string) => result.ledger.filter(e => e.companyId === 'company_player').flatMap(e => e.lines).filter(l => l.account === account).reduce((s, l) => s + l.debit - l.credit, 0)
    const rentEntries = result.ledger.filter(e => e.companyId === 'company_player' && e.lines.some(l => l.account === 'rent'))
    expect(rentEntries).toHaveLength(1)
    expect(posted('rent')).toBe(1_000_000)
    expect(posted('logistics')).toBe(result.report.clusterSku[0].delivered * 300)
    expect(result.report.clusterSku[0].delivered).toBe(60)
    const slow = run(5), slowCost = slow.ledger.flatMap(e => e.lines).filter(l => l.account === 'logistics').reduce((s, l) => s + l.debit, 0)
    expect(slow.report.clusterSku[0].delivered).toBeLessThan(60)
    expect(slowCost).toBe(slow.report.clusterSku[0].delivered * 300) // cost follows packs delivered
    expect(result.ledger.every(isBalanced)).toBe(true)
    const priced = resolveWeek(closedOrdersState(), [], fixtureInventoryCase.config, { ...fixtureContentMini, logisticsPerPackVnd: 500 })
    expect(priced.ledger.filter(e => e.companyId === 'company_player').flatMap(e => e.lines).filter(l => l.account === 'logistics').reduce((s, l) => s + l.debit, 0)).toBe(60 * 500) // content rate wins over the 300 default
    expect(result.report.kpi.profitLastWeek).toBe(60 * expected.wholesalePriceVnd - expected.cogs - result.report.wages - posted('rent') - posted('logistics'))
    expect(resolveWeek(closedOrdersState(), [], fixtureInventoryCase.config, fixtureContentMini).stateHash).toBe(run().stateHash)
  })
})
