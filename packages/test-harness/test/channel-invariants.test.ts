import { describe, expect, it } from 'vitest'
import { fixtureBetaContent, fixtureContentMini, type Account, type OnlineOrder, type WeeklyReport } from '@tc/contracts'
import { createInitialState, setupPicks, startMatch } from '@tc/sim-core'
import { checkInvariants } from '../src/invariants.ts'
import { matchConfig, type MatchResult } from '../src/match.ts'

// Isolated stock/account transitions: replay returns the fixture, not a second engine simulation.
function fixture(): MatchResult {
  const content = structuredClone(fixtureContentMini), config = matchConfig(1, content)
  let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }])
  state = startMatch(state, setupPicks(state, config, content, { regionId: 'industrial', categoryId: 'C07' }), content, 30_000)
  state.gtOrders = []
  state.channelsState = { companies: [{ companyId: 'player', retailSites: [], onlineChannels: [], ownedShelfLots: [], onlineOrders: [], channelMix: [], onlinePrices: [] }] }
  const report: WeeklyReport = { matchId: state.matchId, companyId: 'player', round: 1,
    kpi: { cash: state.companies[0].cash, profitLastWeek: 0, marketShareBps: null }, alerts: [],
    clusterSku: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', delivered: 0, shelfSold: 0, warehouseStock: 100, shelfStock: 0, stockoutDays: 0 }],
    revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
  const result: MatchResult = { seed: 1, weeks: 12, stateRules: 'v2', content, states: [state, structuredClone(state)], reports: [report], ledger: [], commands: [[]], stateHashes: ['fixture'], rerun: () => result }
  return result
}

function move(result: MatchResult, index: number, kind: 'OWNED_SHELF' | 'IN_TRANSIT' | 'REFUSED', qty = 10) {
  const state = result.states[index], source = state.inventoryLots[0]
  const lot = { ...structuredClone(source), qty, id: `${kind}_${index}`, costRemainderVnd: 0 }
  source.qty -= qty
  const channels = state.channelsState!.companies[0]
  if (kind === 'OWNED_SHELF') {
    channels.ownedShelfLots.push({ ...lot, owner: { kind: 'COMPANY', companyId: 'player' }, supplierCompanyId: null,
      location: { kind, companyId: 'player', siteId: 'site' } })
    return
  }
  const order: OnlineOrder = { id: 'order', companyId: 'player', kind: 'D2C', payment: 'COD', status: kind,
    cohortId: 'factory_households', demandOriginId: 'origin',
    lines: [{ skuId: lot.skuId, qty, unitPriceVnd: 12_000 }], allocations: [{ lotId: lot.id, skuId: lot.skuId, qty }],
    transitLots: [{ ...lot, owner: { kind: 'COMPANY', companyId: 'player' }, location: { kind: 'WAREHOUSE', companyId: 'player', regionId: 'industrial' } }],
    placedDay: 0, dispatchedDay: 0, deliveredDay: null, refusedDay: kind === 'REFUSED' ? 0 : null, returnedDay: null,
    grossVnd: qty * 12_000, recognizedRevenueVnd: 0, settlement: null,
    fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 } }
  channels.onlineOrders.push(order)
}

function post(result: MatchResult, debit: Account, credit: Account, amount: number) {
  result.ledger.push({ txId: `tx_${result.ledger.length}`, companyId: 'player', week: 1, day: 1, cause: 'test',
    lines: [{ account: debit, debit: amount, credit: 0 }, { account: credit, debit: 0, credit: amount }] })
  const balances = result.states[1].ledgerBalances[0].balances
  balances[debit] = (balances[debit] ?? 0) + amount
  balances[credit] = (balances[credit] ?? 0) - amount
  result.states[1].companies[0].cash = balances.cash
}

const errors = (result: MatchResult) => checkInvariants(result)

describe('channel stock conservation', () => {
  it.each(['OWNED_SHELF', 'IN_TRANSIT', 'REFUSED'] as const)('ERROR channel-%s seed=1 week=1: transfers are not sales or losses', kind => {
    const result = fixture()
    move(result, 1, kind)
    expect(errors(result)).toEqual([])
    if (kind === 'OWNED_SHELF') result.states[1].channelsState!.companies[0].ownedShelfLots[0].qty++
    else result.states[1].channelsState!.companies[0].onlineOrders[0].transitLots![0].qty++
    expect(errors(result).some(error => error.startsWith('ERROR inventory seed=1 week=1'))).toBe(true)
    expect(errors(result).some(error => error.startsWith('ERROR inventory-ledger seed=1 week=1'))).toBe(true)
  })

  it('ERROR transit-stock seed=1 week=1: missing snapshots cannot silently hide unrecognized stock', () => {
    const result = fixture()
    move(result, 1, 'IN_TRANSIT')
    delete result.states[1].channelsState!.companies[0].onlineOrders[0].transitLots
    expect(errors(result)).toContain('ERROR transit-stock seed=1 week=1 company=player order=order missing snapshots')
  })

  it('ERROR owned-sale seed=1 week=1: owned checkout consumes stock once', () => {
    const result = fixture()
    move(result, 0, 'OWNED_SHELF')
    result.states[1].inventoryLots[0].qty -= 10
    result.reports[0].clusterSku[0].shelfSold = 10
    post(result, 'cogs', 'inventory', 70_000)
    expect(errors(result)).toEqual([])
  })

  it('ERROR transit-delivery seed=1 week=1: successful delivery consumes transit stock once', () => {
    const result = fixture()
    move(result, 0, 'IN_TRANSIT')
    result.states[1].inventoryLots[0].qty -= 10
    const order = structuredClone(result.states[0].channelsState!.companies[0].onlineOrders[0])
    order.status = 'DELIVERED'; order.deliveredDay = 2; order.recognizedRevenueVnd = order.grossVnd
    result.states[1].channelsState!.companies[0].onlineOrders.push(order)
    result.reports[0].clusterSku[0].shelfSold = 10
    post(result, 'cogs', 'inventory', 70_000)
    expect(errors(result)).toEqual([])
  })

  it('ERROR delivered-prior-return seed=1 week=1: a prior sale returns stock without a new gross sale', () => {
    const result = fixture()
    move(result, 0, 'IN_TRANSIT')
    const order = result.states[0].channelsState!.companies[0].onlineOrders[0]
    order.status = 'DELIVERED'; order.deliveredDay = 0; order.recognizedRevenueVnd = order.grossVnd
    const opening = result.states[0].ledgerBalances[0].balances
    opening.inventory -= 70_000; opening.cogs += 70_000
    result.states[1].ledgerBalances[0].balances = { ...opening }
    const returned = structuredClone(order)
    returned.status = 'RETURNED'; returned.returnedDay = 2; returned.recognizedRevenueVnd = 0
    result.states[1].channelsState!.companies[0].onlineOrders.push(returned)
    post(result, 'inventory', 'cogs', 70_000)
    expect(errors(result)).toEqual([])
  })

  it('ERROR refused-return seed=1 week=1: returned refusals no longer count the retained snapshot', () => {
    const result = fixture()
    move(result, 0, 'REFUSED')
    const returned = structuredClone(result.states[0].channelsState!.companies[0].onlineOrders[0])
    returned.returnedDay = 2
    result.states[1].channelsState!.companies[0].onlineOrders.push(returned)
    expect(errors(result)).toEqual([])
  })

  it('ERROR delivered-return seed=1 week=1: gross sales and a same-week return conserve packs', () => {
    const result = fixture()
    move(result, 1, 'IN_TRANSIT')
    const order = result.states[1].channelsState!.companies[0].onlineOrders[0]
    order.status = 'RETURNED'; order.deliveredDay = 2; order.returnedDay = 3
    result.states[1].inventoryLots[0].qty += 10
    result.reports[0].clusterSku[0].shelfSold = 10
    expect(errors(result)).toEqual([])
  })

  it.each(['RETURNED', 'REFUSED', 'CANCELLED', 'DELIVERED'] as const)('ERROR pruned-%s seed=1 week=2: final opening orders move no packs', status => {
    const result = fixture()
    result.content.channels = structuredClone(fixtureBetaContent.channels)
    for (const channel of result.content.channels!.onlineChannels) channel.fulfilment.returnRateBps = 0
    move(result, 0, 'IN_TRANSIT')
    result.states[0].inventoryLots[0].qty += 10
    const order = result.states[0].channelsState!.companies[0].onlineOrders[0]
    order.status = status
    order.deliveredDay = status === 'DELIVERED' || status === 'RETURNED' ? 0 : null
    order.refusedDay = status === 'REFUSED' ? 0 : null
    order.returnedDay = status === 'RETURNED' || status === 'REFUSED' ? 0 : null
    order.recognizedRevenueVnd = status === 'DELIVERED' ? order.grossVnd : 0
    order.settlement = order.deliveredDay === null ? null : { dueDay: 0, amountVnd: order.grossVnd, outstandingVnd: 0 }
    if (status === 'CANCELLED') { order.dispatchedDay = null; order.allocations = []; order.transitLots = [] }
    // The engine prunes only from week 2, so the pruned week follows one quiet week.
    result.states.unshift(structuredClone(result.states[0]))
    result.reports.unshift(structuredClone(result.reports[0])); result.reports[1].round = 2
    result.commands.unshift([]); result.stateHashes.unshift('fixture')
    expect(errors(result)).toEqual([])
    if (status === 'DELIVERED') {
      order.settlement!.outstandingVnd = 1
      expect(errors(result)).toContain('ERROR online-order seed=1 week=2 company=player order=order missing live order')
      order.settlement!.outstandingVnd = 0
      order.settlement!.dueDay = 8
      expect(errors(result)).toContain('ERROR online-order seed=1 week=2 company=player order=order missing live order')
      order.settlement!.dueDay = 0
      for (const channel of result.content.channels!.onlineChannels) {
        channel.fulfilment.returnRateBps = 10_000; channel.fulfilment.returnDelayDays = 8
      }
      expect(errors(result)).toContain('ERROR online-order seed=1 week=2 company=player order=order missing live order')
    }
  })

  it.each(['IN_TRANSIT', 'REFUSED'] as const)('ERROR missing-%s seed=1 week=1: even restored stock cannot justify dropping a live opening order', status => {
    const result = fixture()
    move(result, 0, status)
    expect(errors(result)).toContain('ERROR online-order seed=1 week=1 company=player order=order missing live order')
  })

  it('ERROR missing-placed seed=1 week=1: unshipped orders cannot disappear even without a pack imbalance', () => {
    const result = fixture()
    move(result, 0, 'IN_TRANSIT')
    result.states[0].inventoryLots[0].qty += 10
    const order = result.states[0].channelsState!.companies[0].onlineOrders[0]
    order.status = 'PLACED'; order.dispatchedDay = null; order.allocations = []; order.transitLots = []
    expect(errors(result)).toEqual(['ERROR online-order seed=1 week=1 company=player order=order missing live order'])
  })

  it('ERROR owned-expiry seed=1 week=1: expiring owned lots use the existing expiry bound', () => {
    const result = fixture()
    move(result, 0, 'OWNED_SHELF')
    result.states[0].channelsState!.companies[0].ownedShelfLots[0].expiryDay = 3
    result.states[1].inventoryLots[0].qty -= 10
    post(result, 'spoilage', 'inventory', 70_000)
    expect(errors(result)).toEqual([])
  })
})

describe('all-account Beta ledger reconciliation', () => {
  it('ERROR beta-ledger seed=1 week=1: every Beta account participates without a legacy-only whitelist', () => {
    const result = fixture()
    for (const account of ['fixed_asset', 'channel_fees', 'tech_asset', 'tech_fees', 'interest', 'insurance'] as const) post(result, account, 'cash', 100)
    post(result, 'cash', 'loan', 1000)
    post(result, 'tech_fees', 'payable', 50)
    result.states[1].payables.push({ id: 'upkeep', companyId: 'player', supplierId: 'tech_upkeep', purchaseOrderId: 'upkeep', amountVnd: 50, outstandingVnd: 50, dueDay: 10 })
    expect(errors(result)).toEqual([])
  })

  it('ERROR beta-malformed-ledger seed=1 week=1: invalid amounts return diagnostics instead of throwing', () => {
    const result = fixture()
    post(result, 'tech_fees', 'cash', 100)
    result.ledger[0].lines[0].debit = 0.5
    expect(errors(result)).toContain('ERROR ledger seed=1 week=1 tx=tx_0 company=player')
  })

  it.each(['fixed_asset', 'channel_fees', 'tech_asset', 'tech_fees', 'loan', 'interest', 'insurance'] as const)('ERROR beta-%s seed=1 week=1: detects an unposted balance', account => {
    const result = fixture()
    result.states[1].ledgerBalances[0].balances[account] = 1
    expect(errors(result)).toContain(`ERROR account-ledger seed=1 week=1 company=player account=${account}`)
    expect(errors(result)).toContain('ERROR ledger-balances seed=1 week=1 company=player')
  })

  it('ERROR all-company seed=1 week=1: another reporting seat is reconciled too', () => {
    const result = fixture()
    for (const state of result.states) {
      state.companies.push({ ...structuredClone(state.companies[0]), id: 'other' })
      state.ledgerBalances.push({ ...structuredClone(state.ledgerBalances[0]), companyId: 'other' })
      state.inventoryLots.push({ ...structuredClone(state.inventoryLots[0]), id: 'other_stock',
        owner: { kind: 'COMPANY', companyId: 'other' }, location: { kind: 'WAREHOUSE', companyId: 'other', regionId: 'industrial' } })
    }
    expect(errors(result)).toEqual([])
    result.states[1].ledgerBalances[1].balances.insurance = 1
    expect(errors(result)).toContain('ERROR account-ledger seed=1 week=1 company=other account=insurance')
  })

  it('ERROR beta-payable seed=1 week=1: balanced entries still require invoice reconciliation', () => {
    const result = fixture()
    post(result, 'insurance', 'payable', 10)
    expect(errors(result)).toContain('ERROR payable-ledger seed=1 week=1 company=player')
  })
})
