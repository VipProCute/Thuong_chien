import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, WeeklyReportSchema, fixtureContentMini, fixtureMatchConfig, isBalanced,
  type Command, type Content, type MatchState } from '@tc/contracts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek, resolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { availableCash, validateCommands } from '../src/validate.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { dispatchOnlineOrder } from '../src/channels/online.ts'
import { applyEntries } from '../src/ledger/index.ts'

// Synthetic resolved timings/costs; production Beta content deliberately leaves online fulfilment unresolved.
const fulfilment = { packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnHandlingPerOrderVnd: 100,
  returnRateBps: 0, returnDelayDays: 3, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 2 }
function catalogue(): Content {
  return ContentSchema.parse({ ...fixtureContentMini, channels: {
    openingRules: { gt: { startAvailable: true, receivableDays: 7 }, ownedStore: {
      requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true } },
    retailSites: [{ id: 'site', name: 'Shop', regionId: 'industrial', clusterId: 'factory_gate', position: { x: 100, y: 200 },
      shelfCapacityPacks: 100, dailyServiceCapacityPacks: 3, permittedHandling: ['ambient'], openingCostVnd: 0,
      weeklyRentVnd: 100, weeklyFixedCashCostVnd: 150, buildDays: 7 }],
    onlineChannels: [
      { kind: 'MARKETPLACE', requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0, weeklyFixedVnd: 200,
        platformFeeBps: 1800, settlementDays: 2, createsWebExposure: false, fulfilment },
      { kind: 'D2C', requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 1000, buildDays: 7, weeklyFixedVnd: 200,
        paymentFeeBps: 200, prepaidSettlementDays: 2, cod: { refusalBps: 0, settlementDaysAfterDelivery: 3 }, createsWebExposure: true, fulfilment },
    ], onlineSkuEligibility: [{ skuId: 'noodle_cup', categoryId: 'C07', handling: 'ambient', packClass: 'LARGE', onlineAllowed: true }],
  } })
}
const config = { ...fixtureMatchConfig, stateRules: 'v2' as const, marketModel: 'logit-v3' }
function opening(content = catalogue()): MatchState {
  const initial = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }])
  return startMatch(initial, [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
}
function ready(state: MatchState): MatchState { return { ...state, round: 2, phase: 'PREPARE', phaseDeadline: 60_000 } }
function signed(state: MatchState) {
  const channels = state.channelsState!.companies[0]!
  channels.retailSites = [{ siteId: 'site', companyId: 'player', status: 'BUILDING', signedWeek: 1, activationWeek: 2,
    closedWeek: null, openingCostVnd: 0, weeklyRentVnd: 100, weeklyFixedCashCostVnd: 150 }]
  channels.channelMix = [{ skuId: 'noodle_cup', gtBps: 0, ownedStoreBps: 10_000, marketplaceBps: 0, d2cBps: 0 }]
  return state
}
const net = (result: ReturnType<typeof resolveWeek>, account: string) => result.ledger.flatMap(row => row.lines)
  .filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0)
function invariants(before: MatchState, result: ReturnType<typeof resolveWeek>) {
  expect(result.ledger.every(isBalanced)).toBe(true)
  expect(result.state.companies[0].cash).toBe(before.companies[0].cash + net(result, 'cash'))
  const balances = result.state.ledgerBalances[0].balances
  expect(result.state.payables.reduce((sum, ap) => sum + ap.outstandingVnd, 0)).toBe(-balances.payable || 0)
  expect(result.state.receivables.reduce((sum, ar) => sum + ar.outstandingVnd, 0)).toBe(balances.receivable)
  const channels = result.state.channelsState!.companies[0]
  const lots = [...result.state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE'), ...channels.ownedShelfLots,
    ...channels.onlineOrders.filter(order => order.status === 'IN_TRANSIT' || (order.status === 'REFUSED' && order.returnedDay === null))
      .flatMap(order => order.transitLots ?? [])]
  expect(lots.reduce((sum, lot) => sum + lot.qty * lot.unitCostVnd + lot.costRemainderVnd, 0)).toBe(balances.inventory)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state)
  expect(() => WeeklyReportSchema.parse(result.report)).not.toThrow()
}

describe('T240b persisted order match-end coverage', () => {
  const outcomes = [
    { kind: 'MARKETPLACE' as const, payment: 'PLATFORM' as const, returns: false, refused: false, settlementDays: 12 },
    { kind: 'D2C' as const, payment: 'PREPAID' as const, returns: false, refused: false, settlementDays: 12 },
    { kind: 'MARKETPLACE' as const, payment: 'PLATFORM' as const, returns: true, refused: false, settlementDays: 2 },
    { kind: 'D2C' as const, payment: 'COD' as const, returns: false, refused: true, settlementDays: 2 },
  ]
  it.each(([12, 26, 52] as const).flatMap(weeks => outcomes.map(outcome => ({ weeks, ...outcome }))))(
    'ERROR online-match-end seed=1 week=$weeks kind=$kind payment=$payment returns=$returns refused=$refused: closed channels finish persisted orders within the horizon',
    ({ weeks, kind, payment, returns, refused, settlementDays }) => {
      const content = catalogue(), durationConfig = { ...config, weeks }, endDay = weeks * 7
      for (const terms of content.channels!.onlineChannels) {
        terms.fulfilment = { ...fulfilment, packingPerOrderVnd: 100, sellerShippingPerOrderVnd: 200,
          returnDelayDays: 12, returnRateBps: returns ? 10_000 : 0 }
        if (terms.kind === 'MARKETPLACE') terms.settlementDays = settlementDays
        else {
          terms.prepaidSettlementDays = settlementDays
          terms.cod = { refusalBps: refused ? 10_000 : 0, settlementDaysAfterDelivery: settlementDays }
        }
      }
      const initial = createInitialState(durationConfig, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }])
      const state = startMatch(initial, [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
      state.round = weeks - 1
      state.gtOrders = []; state.companies[0].partnerOutletIds = []
      for (const lot of state.inventoryLots) lot.expiryDay = endDay + 30
      const channels = state.channelsState!.companies[0]
      channels.onlineChannels = [{ companyId: 'player', kind, status: 'OPEN', openedWeek: 1,
        activationWeek: kind === 'D2C' ? 2 : 1, closedWeek: null }]
      channels.onlinePrices = [{ skuId: 'noodle_cup', kind, priceVnd: 12_000 }]
      const dispatch = {
        channels, inventoryLots: state.inventoryLots, channelContent: content.channels!.onlineChannels,
        eligibility: content.channels!.onlineSkuEligibility, order: { id: 'end-order', kind, payment,
          cohortId: 'factory_households', demandOriginId: 'end-need', lines: [{ skuId: 'noodle_cup', qty: 5 }], newCustomer: false },
        consumedDemandOriginIds: [], cashVnd: state.companies[0].cash, matchWeeks: weeks, pickingRemainingPacks: 5, rotation: 'FEFO' as const,
      }
      const beforeDispatch = structuredClone(dispatch)
      expect(dispatchOnlineOrder({ ...dispatch, day: endDay - 13 })).toEqual({ ok: false, reason: 'MATCH_BOUNDARY' })
      expect(dispatch).toEqual(beforeDispatch)
      const sent = dispatchOnlineOrder({ ...dispatch, day: endDay - 14 })
      if (!sent.ok) throw new Error(`ERROR online-match-end seed=1 week=${weeks}: ${sent.reason}`)
      expect(sent.order.fulfilmentEndDay).toBe(endDay)
      state.inventoryLots = sent.inventoryLots; state.channelsState!.companies[0] = sent.channels
      state.companies[0].cash -= 300
      state.ledgerBalances = applyEntries(state.ledgerBalances, sent.entries, row => row.companyId)
      expect(sent.entries.flatMap(entry => entry.lines).find(line => line.account === 'channel_fees')?.debit).toBe(300)
      let live = state, netRevenue = 0, netCogs = 0, fees = 300, collected = 0
      for (const week of [weeks - 1, weeks]) {
        const before = { ...live, round: week, phase: 'PREPARE' as const, phaseDeadline: 60_000 }
        const commands: Command[] = week === weeks - 1 ? [{ type: 'CLOSE_ONLINE_CHANNEL', kind }] : []
        const validated = validateCommands(before, 'player', commands, content, durationConfig)
        expect(validated.rejected).toEqual([])
        const result = resolveWeek(before, validated.accepted, durationConfig, content)
        invariants(before, result)
        expect(result.state.channelsState!.companies[0].onlineOrders).toHaveLength(1)
        expect(result.state.channelsState!.companies[0].onlineOrders[0].id).toBe('end-order')
        const persisted = MatchStateSchema.parse(JSON.parse(JSON.stringify(before)))
        const replay = resolveWeek(persisted, validated.accepted, durationConfig, content)
        expect(replay.stateHash).toBe(result.stateHash)
        expect(replay.ledger).toEqual(result.ledger)
        expect(replay.reports).toEqual(result.reports)
        netRevenue -= net(result, 'revenue'); netCogs += net(result, 'cogs')
        fees += net(result, 'channel_fees'); collected += result.report.cashCollected
        live = result.state
      }
      expect(live.phase).toBe('FINISHED')
      expect(live.channelsState!.companies[0].onlineChannels[0].status).toBe('CLOSED')
      const final = live.channelsState!.companies[0].onlineOrders[0]
      expect(final.status).toBe(refused ? 'REFUSED' : returns ? 'RETURNED' : 'DELIVERED')
      expect(final.returnedDay).toBe(returns || refused ? endDay : null)
      expect(final.settlement?.outstandingVnd ?? 0).toBe(0)
      expect(final.recognizedRevenueVnd).toBe(returns || refused ? 0 : 60_000)
      expect(live.channelsState!.companies[0]).not.toHaveProperty('onlineCustomerKeys')
      expect(live.receivables.every(row => row.outstandingVnd === 0)).toBe(true)
      expect(netRevenue).toBe(returns || refused ? 0 : 60_000)
      expect(netCogs).toBe(returns || refused ? 0 : 35_000)
      expect(fees).toBe(300 + (returns || refused ? 100 : kind === 'MARKETPLACE' ? 10_800 : 1200))
      expect(collected).toBe(refused ? 0 : kind === 'MARKETPLACE' ? 49_200 : 58_800)
    },
  )
})

describe('T240 supported channel round paths', () => {
  it('ERROR no-online-baseline seed=1 week=2: no open online channel preserves the pre-integration state hash', () => {
    const content = catalogue()
    const before = ready(signed(opening(content)))
    expect(resolveWeek(before, [], config, content).stateHash).toBe('12c069ab')
  })

  it('ERROR shared-wallet seed=1 week=2: GT and signed owned stores use one market pass and one household budget', () => {
    const content = catalogue()
    content.channels!.retailSites[0].permittedHandling = ['frozen', 'ambient']
    const before = ready(signed(opening(content)))
    let calls = 0
    const base = marketModels['logit-v3']!
    const resolve = makeResolveWeek({ test: { ...base, id: 'test', sellOutDay(input) { calls++; return base.sellOutDay(input) } } })
    const result = resolve(before, [], { ...config, marketModel: 'test' }, content)
    expect(calls).toBe(7)
    expect(result.state.channelsState!.companies[0].retailSites[0].status).toBe('OPEN')
    const owned = result.ledger.filter(row => row.cause === 'Owned store consumer sale')
    expect(owned.length).toBeGreaterThan(0)
    expect(result.report.clusterSku.reduce((sum, row) => sum + row.shelfSold, 0)).toBeLessThanOrEqual(40)
    expect(result.report.shelfValueSold).toBeLessThanOrEqual(480_000)
    expect(net(result, 'rent')).toBe(content.regions[0].weeklyRentVnd + 100)
    expect(net(result, 'channel_fees')).toBe(50)
    expect(result.report.revenue).toBe(-net(result, 'revenue'))
    invariants(before, result)
    const replay = resolveWeek(MatchStateSchema.parse(JSON.parse(JSON.stringify(before))), [], config, content)
    expect(replay.stateHash).toBe(result.stateHash)
  })

  it('ERROR channel-fixed-scoring seed=1 week=2: fixed channel fees count as mandatory OPEX, not just rent', () => {
    const content = catalogue()
    content.scoringTargets = { equityVnd: 1_000_000_000, cumulativeProfitVnd: 500_000_000, marketShareBps: 1250 }
    const week1 = resolveWeek(signed(opening(content)), [], config, content)
    const before = ready(week1.state)
    const validated = validateCommands(before, 'player', [{ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' }], content, config)
    expect(validated.rejected).toEqual([])
    const result = resolveWeek(before, validated.accepted, config, content)
    const wages = before.companies[0].workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0)
    expect(result.state.scoring!.weeks.at(-1)!.companies[0].mandatoryOpexVnd).toBe(wages + content.regions[0].weeklyRentVnd + 150 + 200)
    invariants(before, result)
  })

  it('ERROR owned-handling seed=1 week=2: incompatible category does not cancel a signed site or move its stock', () => {
    const content = catalogue()
    content.channels!.retailSites[0].permittedHandling = ['frozen']
    const before = ready(signed(opening(content)))
    before.gtOrders = []; before.companies[0].partnerOutletIds = []
    const result = resolveWeek(before, [], config, content)
    expect(result.state.channelsState!.companies[0].retailSites[0].status).toBe('OPEN')
    expect(result.state.channelsState!.companies[0].ownedShelfLots).toEqual([])
    expect(net(result, 'channel_fees')).toBe(50)
    invariants(before, result)
  })

  it('ERROR channel-validation seed=1 week=2: missing staffing/tech fail closed, resolved online mix opens and closes', () => {
    const content = catalogue(), before = ready(opening(content))
    const draft: Command[] = [
      { type: 'OPEN_RETAIL_SITE', siteId: 'site', maxWeeklyRentVnd: 100 },
      { type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 0, ownedStoreBps: 0, marketplaceBps: 10_000, d2cBps: 0 },
      { type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' },
      { type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' },
      { type: 'SET_ONLINE_PRICE', kind: 'MARKETPLACE', skuId: 'noodle_cup', priceVnd: 12_000 },
    ]
    const validated = validateCommands(before, 'player', draft, content, config)
    expect(validated.rejected).toHaveLength(2)
    expect(validated.accepted).toHaveLength(3)
    const result = resolveWeek(before, validated.accepted, config, content)
    expect(result.state.channelsState!.companies[0].onlineChannels[0].status).toBe('OPEN')
    expect(net(result, 'channel_fees')).toBe(200)
    invariants(before, result)
    const closed = resolveWeek(before, [...validated.accepted, { companyId: 'player', command: { type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' } }], config, content)
    expect(net(closed, 'channel_fees')).toBe(0)
    content.channels!.onlineChannels[0].weeklyFixedVnd = null
    expect(validateCommands(before, 'player', [draft[3]], content, config).rejected).toHaveLength(1)
  })

  it('ERROR channel-payable seed=1 week=2: signed weekly commitments survive missing tech and insufficient cash', () => {
    const content = catalogue(), before = ready(signed(opening(content)))
    before.companies[0].cash = 0
    before.ledgerBalances[0].balances.cash = 0
    before.ledgerBalances[0].balances.equity += content.startingCashVnd
    before.channelsState!.companies[0].channelMix = []
    before.gtOrders = []; before.companies[0].partnerOutletIds = []
    const result = resolveWeek(before, [], config, content)
    expect(result.state.companies[0].cash).toBe(0)
    expect(result.state.payables.some(ap => ap.supplierId === 'channel_fees' && ap.outstandingVnd > 0)).toBe(true)
    expect(net(result, 'channel_fees')).toBe(50)
    invariants(before, result)
    const empty = ready(signed(opening(content)))
    const validation = validateCommands(empty, 'player', [{ type: 'CLOSE_RETAIL_SITE', siteId: 'site' }], content, config)
    expect(validation.rejected).toEqual([])
    const closed = resolveWeek(empty, validation.accepted, config, content)
    expect(closed.state.channelsState!.companies[0].retailSites[0].status).toBe('CLOSED')
    expect(net(closed, 'channel_fees')).toBe(0)
  })

  it.each([0, 10_000])('ERROR online-runoff seed=1 week=2 returns=%s: existing transit delivers, settles once and reverses returns', returnRateBps => {
    const content = catalogue()
    content.channels!.onlineChannels[0].fulfilment.returnRateBps = returnRateBps
    const state = opening(content)
    state.gtOrders = []; state.companies[0].partnerOutletIds = []
    const channels = state.channelsState!.companies[0]
    channels.onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    channels.onlinePrices = [{ skuId: 'noodle_cup', kind: 'MARKETPLACE', priceVnd: 12_000 }]
    const sent = dispatchOnlineOrder({ channels, inventoryLots: state.inventoryLots, channelContent: content.channels!.onlineChannels,
      eligibility: content.channels!.onlineSkuEligibility, order: { id: 'order', kind: 'MARKETPLACE', payment: 'PLATFORM', cohortId: 'factory_households',
        demandOriginId: 'signed_need', lines: [{ skuId: 'noodle_cup', qty: 5 }], newCustomer: false }, consumedDemandOriginIds: [], day: 7,
      cashVnd: state.companies[0].cash, matchWeeks: config.weeks, pickingRemainingPacks: 5, rotation: 'FEFO' })
    if (!sent.ok) throw new Error(`ERROR dispatch seed=1 week=1: ${sent.reason}`)
    state.inventoryLots = sent.inventoryLots; state.channelsState!.companies[0] = sent.channels
    state.ledgerBalances = applyEntries(state.ledgerBalances, sent.entries, row => row.companyId)
    const before = ready(state)
    const result = resolveWeek(before, [], config, content)
    expect(result.state.channelsState!.companies[0].onlineOrders).toHaveLength(1)
    expect(result.state.channelsState!.companies[0].onlineOrders[0]).toMatchObject({
      id: 'order', status: returnRateBps ? 'RETURNED' : 'DELIVERED',
      settlement: { outstandingVnd: 0 }, recognizedRevenueVnd: returnRateBps ? 0 : 60_000,
    })
    expect(result.state.channelsState!.companies[0]).not.toHaveProperty('onlineCustomerKeys')
    expect(result.ledger.filter(row => row.cause === 'Delivered online order returned')).toHaveLength(returnRateBps ? 1 : 0)
    expect(result.state.receivables).toEqual([])
    expect(net(result, 'revenue')).toBe(returnRateBps ? 0 : -60_000)
    expect(net(result, 'cogs')).toBe(returnRateBps ? 0 : 35_000)
    expect(result.report.cashCollected).toBe(49_200)
    expect(result.report.revenue).toBe(60_000)
    invariants(before, result)
    const replay = resolveWeek(MatchStateSchema.parse(JSON.parse(JSON.stringify(before))), [], config, content)
    expect(replay.stateHash).toBe(result.stateHash)
    expect(replay.ledger).toEqual(result.ledger)
    const next = { ...result.state, round: 3, phase: 'PREPARE' as const }
    const pruned = resolveWeek(next, [], config, content)
    expect(pruned.state.channelsState!.companies[0].onlineOrders).toEqual([])
    expect(pruned.state.channelsState!.companies[0].onlineCustomerKeys).toEqual(['MARKETPLACE:factory_households'])
    expect(pruned.ledger.some(row => ['Online order delivered', 'Delivered online order returned', 'Online settlement collected'].includes(row.cause))).toBe(false)
    invariants(next, pruned)
  })
})

function siteReady(seats = ['player']) {
  const content = catalogue()
  content.tech = betaTech
  content.startingWorkforce.sales = 4
  content.channels!.retailSites = ['a', 'b', 'c'].map(id => ({ ...content.channels!.retailSites[0], id,
    staffRequired: 2, openingCostVnd: 10_000_000 }))
  const state = startMatch(createInitialState(config, content, seats.map(id => ({ id, name: id, profile: 'PLAYER' }))),
    seats.map(companyId => ({ companyId, regionId: 'industrial', categoryId: 'C07' })), content, 30_000)
  state.round = 2; state.gtOrders = []
  for (const tech of state.techState!.companies) {
    tech.everOwnedActiveFamilies = ['dms', 'erp']
    tech.products = (['dms', 'erp', 'tms'] as const).map(familyId => {
      const product = betaTech.products.find(row => row.id === `viettel_${familyId}`)!
      const price = betaTech.families.find(row => row.id === familyId)!.basePriceVnd
      return { productId: product.id, familyId, vendorId: product.vendorId, stars: 2, equipped: true,
        purchasePaymentsVnd: [price, price * 2], lastUpkeepWeek: 1, suspendedFromWeek: null, arrears: [] }
    })
    tech.shop.week = 2
    tech.shop.offers = tech.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot, generatedWeek: 2,
      refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }))
  }
  return { content, state }
}
const bid = (siteId: string, maxWeeklyRentVnd = 100): Command => ({ type: 'OPEN_RETAIL_SITE', siteId, maxWeeklyRentVnd })

describe('T240b2 site contests and reservations', () => {
  it('ERROR site-contest seed=1 week=2: reversing company/command order preserves winner, first-price rent and capex', () => {
    const { content, state } = siteReady(['player', 'rival'])
    const commands = [
      ...validateCommands(state, 'player', [bid('a', 200)], content, config).accepted,
      ...validateCommands(state, 'rival', [bid('a', 300)], content, config).accepted,
    ]
    expect(validateCommands(state, 'player', [bid('a', 200)], content, config).rejected).toEqual([])
    expect(commands).toHaveLength(2)
    const result = resolveWeek(state, commands, config, content)
    const reversed = structuredClone(state)
    reversed.companies.reverse(); reversed.channelsState!.companies.reverse(); reversed.techState!.companies.reverse()
    const replay = resolveWeek(reversed, [...commands].reverse(), config, content)
    for (const resolved of [result, replay]) {
      expect(resolved.state.channelsState!.companies.find(row => row.companyId === 'player')!.retailSites).toEqual([])
      expect(resolved.state.channelsState!.companies.find(row => row.companyId === 'rival')!.retailSites[0])
        .toMatchObject({ siteId: 'a', status: 'BUILDING', weeklyRentVnd: 300, weeklyFixedCashCostVnd: 350, activationWeek: 3 })
      expect(resolved.ledger.filter(row => row.cause === 'Retail site opening capex').map(row => row.companyId)).toEqual(['rival'])
      expect(net(resolved, 'fixed_asset')).toBe(10_000_000)
      expect(resolved.ledger.every(isBalanced)).toBe(true)
    }
    const persisted = resolveWeek(MatchStateSchema.parse(JSON.parse(JSON.stringify(state))), commands, config, content)
    expect(persisted).toEqual(result)
    const next = resolveWeek({ ...result.state, round: 3, phase: 'PREPARE' }, [], config, content)
    expect(next.state.channelsState!.companies.find(row => row.companyId === 'rival')!.retailSites[0].status).toBe('OPEN')
  })

  it('ERROR site-tie seed=1 week=2: tied rents resolve by seeded identity, not company order', () => {
    const { content, state } = siteReady(['player', 'rival'])
    const commands = state.companies.flatMap(company => validateCommands(state, company.id, [bid('a', 200)], content, config).accepted)
    expect(commands).toHaveLength(2)
    const first = resolveWeek(state, commands, config, content)
    const reversed = structuredClone(state)
    reversed.companies.reverse(); reversed.channelsState!.companies.reverse(); reversed.techState!.companies.reverse()
    const second = resolveWeek(reversed, [...commands].reverse(), config, content)
    const sites = (result: ReturnType<typeof resolveWeek>) => result.state.channelsState!.companies.flatMap(company => company.retailSites)
    expect(sites(first)).toEqual(sites(second))
    expect(sites(first)).toHaveLength(1)
    expect(sites(first)[0].weeklyRentVnd).toBe(200)
    expect(net(first, 'fixed_asset')).toBe(net(second, 'fixed_asset'))
  })

  it('ERROR site-tech-reservation seed=1 week=2: capex and tech purchases share the same draft cash in either order', () => {
    const { content, state } = siteReady()
    const company = state.companies[0]
    const reserved = BigInt(company.cash) - availableCash(state, company)
    const directPrice = content.tech!.families.find(row => row.id === 'hrms')!.basePriceVnd
      * content.tech!.rules.directFirstActivePriceBps / 10_000
    company.cash = Number(reserved) + content.channels!.retailSites[0].openingCostVnd + directPrice - 1
    const buy: Command = { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_hrms', equip: true }
    expect(validateCommands(state, 'player', [bid('a'), buy], content, config).accepted.map(row => row.command.type)).toEqual(['OPEN_RETAIL_SITE'])
    expect(validateCommands(state, 'player', [buy, bid('a')], content, config).accepted.map(row => row.command.type)).toEqual(['BUY_DIRECT_ACTIVE'])
    const accepted = validateCommands(state, 'player', [bid('a'), buy], content, config).accepted
    const result = resolveWeek(state, accepted, config, content)
    expect(net(result, 'fixed_asset')).toBe(10_000_000)
    expect(result.state.companies[0].cash).toBeGreaterThanOrEqual(0)
    expect(result.ledger.every(isBalanced)).toBe(true)
  })

  it('ERROR site-close-draft seed=1 week=2: a bid closed in the same draft releases staff even when its site sorts last', () => {
    const { content, state } = siteReady()
    const validation = validateCommands(state, 'player', [bid('c'), { type: 'CLOSE_RETAIL_SITE', siteId: 'c' }, bid('a'), bid('b')], content, config)
    expect(validation.rejected).toEqual([])
    const result = resolveWeek(state, validation.accepted, config, content)
    expect(result.state.channelsState!.companies[0].retailSites.map(row => [row.siteId, row.status]))
      .toEqual([['a', 'BUILDING'], ['b', 'BUILDING'], ['c', 'CLOSED']])
    expect(result.ledger.filter(row => row.cause === 'Retail site opening capex')).toHaveLength(3)
    expect(net(result, 'fixed_asset')).toBe(20_000_000)
    invariants(state, result)
  })

  it('ERROR site-staff seed=1 week=2: pending/open sites commit staff, a third site waits until closure', () => {
    const { content, state } = siteReady()
    const validation = validateCommands(state, 'player', [bid('a'), bid('b'), bid('c')], content, config)
    expect(validation.accepted).toHaveLength(2)
    expect(validation.rejected[0].reason).toContain('STAFF')
    const result = resolveWeek(state, validation.accepted, config, content)
    invariants(state, result)
    const next: MatchState = { ...result.state, round: 3, phase: 'PREPARE', phaseDeadline: 30_000 }
    expect(validateCommands(next, 'player', [bid('c')], content, config).rejected[0].reason).toContain('STAFF')
    expect(validateCommands(next, 'player', [{ type: 'LAYOFF', role: 'sales', count: 1 }], content, config).rejected).toHaveLength(1)
    const release = validateCommands(next, 'player', [{ type: 'CLOSE_RETAIL_SITE', siteId: 'a' }, bid('c')], content, config)
    expect(release.rejected).toEqual([])
    const reopened = resolveWeek(next, release.accepted, config, content)
    expect(reopened.state.channelsState!.companies[0].retailSites.map(row => [row.siteId, row.status]))
      .toEqual([['a', 'CLOSED'], ['b', 'OPEN'], ['c', 'BUILDING']])
    invariants(next, reopened)
  })
})

function enableOnline(content: Content) {
  content.onlineReach = [{ cohortId: 'factory_households', categoryId: 'C07', occasion: 'PLANNED', reachBps: 10_000 }]
}

describe('T240b2 demand-created online orders', () => {
  it('ERROR shared-three-channels seed=1 week=2: GT, owned and online share one need and wallet per daily call', () => {
    const content = catalogue(); enableOnline(content)
    const before = ready(signed(opening(content)))
    const channels = before.channelsState!.companies[0]
    channels.channelMix[0] = { skuId: 'noodle_cup', gtBps: 0, ownedStoreBps: 5000, marketplaceBps: 5000, d2cBps: 0 }
    channels.onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    channels.onlinePrices = [{ skuId: 'noodle_cup', kind: 'MARKETPLACE', priceVnd: 12_000 }]
    let calls = 0, bought = 0, spent = 0
    const base = marketModels['logit-v3']!
    const resolve = makeResolveWeek({ test: { ...base, id: 'test', sellOutDay(input) {
      calls++
      const online = input.online
      const result = base.sellOutDay({ ...input, ...(online ? { online: { ...online, admit(order) {
        const ok = online.admit(order)
        if (ok) { bought += order.qty; spent += order.qty * order.offer.priceVnd }
        return ok
      } } } : {}) })
      bought += result.sales.reduce((sum, row) => sum + row.qty, 0)
      spent += result.sales.reduce((sum, row) => sum + row.shelfValueVnd, 0)
      return result
    } } })
    const result = resolve(before, [], { ...config, marketModel: 'test' }, content)
    expect(calls).toBe(7)
    expect(bought).toBeLessThanOrEqual(40); expect(spent).toBeLessThanOrEqual(480_000)
    expect(result.state.channelsState!.companies[0].onlineOrders.length).toBeGreaterThan(0)
    expect(result.report.channelRevenue!.find(row => row.channel === 'GT')!.packs).toBeGreaterThan(0)
    expect(result.report.channelRevenue!.find(row => row.channel === 'OWNED_STORE')!.packs).toBeGreaterThan(0)
    expect(result.report.channelRevenue!.find(row => row.channel === 'MARKETPLACE')!.packs).toBeGreaterThan(0)
    expect(result.report.channelRevenue!.reduce((sum, row) => sum + row.revenueVnd, 0)).toBe(result.report.revenue)
    invariants(before, result)
    const replay = resolveWeek(MatchStateSchema.parse(JSON.parse(JSON.stringify(before))), [], config, content)
    expect(replay).toEqual(result)
  })

  it.each(([12, 26, 52] as const).flatMap(weeks => (['MARKETPLACE', 'D2C'] as const).flatMap(kind => [false, true].map(returns => ({ weeks, kind, returns })))))
    ('ERROR round-online-end seed=1 week=$weeks kind=$kind returns=$returns: demand dispatch crosses weeks and finishes by match end', ({ weeks, kind, returns }) => {
      const content = catalogue(); enableOnline(content)
      for (const terms of content.channels!.onlineChannels) {
        terms.fulfilment = { ...fulfilment, packingPerOrderVnd: 100, sellerShippingPerOrderVnd: 200, returnRateBps: returns ? 10_000 : 0 }
        if (terms.kind === 'MARKETPLACE') terms.settlementDays = 5
        else terms.prepaidSettlementDays = 5
      }
      const durationConfig = { ...config, weeks }
      const before = startMatch(createInitialState(durationConfig, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
        [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
      before.round = weeks - 1; before.gtOrders = []; before.companies[0].partnerOutletIds = []
      for (const lot of before.inventoryLots) lot.expiryDay = weeks * 7 + 30
      if (kind === 'D2C') before.channelsState!.companies[0].onlineChannels = [{ companyId: 'player', kind, status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null }]
      const commands: Command[] = [
        ...(kind === 'MARKETPLACE' ? [{ type: 'OPEN_ONLINE_CHANNEL' as const, kind }] : []),
        { type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 0, ownedStoreBps: 0, marketplaceBps: kind === 'MARKETPLACE' ? 10_000 : 0, d2cBps: kind === 'D2C' ? 10_000 : 0 },
        { type: 'SET_ONLINE_PRICE', kind, skuId: 'noodle_cup', priceVnd: 12_000 },
      ]
      const validated = validateCommands(before, 'player', commands, content, durationConfig)
      expect(validated.rejected).toEqual([])
      const first = resolveWeek(before, validated.accepted, durationConfig, content)
      invariants(before, first)
      const orders = first.state.channelsState!.companies[0].onlineOrders
      expect(orders.length).toBeGreaterThan(0)
      expect(orders.some(order => order.status === 'IN_TRANSIT')).toBe(true)
      expect(orders.every(order => order.fulfilmentEndDay === weeks * 7)).toBe(true)
      expect(orders.reduce((sum, order) => sum + order.lines[0].qty, 0)).toBeLessThanOrEqual(40)
      const next: MatchState = { ...first.state, round: weeks, phase: 'PREPARE', phaseDeadline: 30_000 }
      const stillOpen = resolveWeek(next, [], durationConfig, content)
      const finalOrders = stillOpen.state.channelsState!.companies[0].onlineOrders
      expect(finalOrders.map(order => order.id)).toEqual(orders.map(order => order.id))
      expect(finalOrders.every(order => order.status === (returns ? 'RETURNED' : 'DELIVERED')
        && order.settlement?.outstandingVnd === 0 && order.deliveredDay! + 5 <= weeks * 7)).toBe(true)
      expect(stillOpen.state.channelsState!.companies[0]).not.toHaveProperty('onlineCustomerKeys')
      invariants(next, stillOpen)
      const closed = validateCommands(next, 'player', [{ type: 'CLOSE_ONLINE_CHANNEL', kind }], content, durationConfig)
      const result = resolveWeek(next, closed.accepted, durationConfig, content)
      invariants(next, result)
      expect(result.state.phase).toBe('FINISHED')
      expect(result.state.channelsState!.companies[0].onlineOrders).toEqual(finalOrders)
      expect(result.state.channelsState!.companies[0]).not.toHaveProperty('onlineCustomerKeys')
      const allEntries = [...first.ledger, ...result.ledger]
      expect(allEntries.filter(row => row.cause === 'Online order delivered')).toHaveLength(orders.length)
      expect(allEntries.filter(row => row.cause === 'Delivered online order returned')).toHaveLength(returns ? orders.length : 0)
      expect(allEntries.filter(row => row.cause === 'Online settlement collected')).toHaveLength(returns ? 0 : orders.length)
      expect(result.state.receivables).toEqual([])
      expect(net(first, 'channel_fees') + net(result, 'channel_fees')).toBeGreaterThan(0)
      for (const [state, cmds, live] of [[before, validated.accepted, first], [next, closed.accepted, result]] as const) {
        expect(resolveWeek(MatchStateSchema.parse(JSON.parse(JSON.stringify(state))), cmds, durationConfig, content)).toEqual(live)
      }
    })
})
