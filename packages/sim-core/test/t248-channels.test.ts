import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, OnlineSkuEligibilitySchema, fixtureBetaContent, fixtureContentMini,
  fixtureMatchConfig, isBalanced, type Command, type Content, type MatchState } from '@tc/contracts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek, resolveWeek } from '../src/round.ts'
import { validateCommands } from '../src/validate.ts'
import { marketModels } from '../src/market/index.ts'
import { dispatchOnlineOrder, deliverOnlineOrder } from '../src/channels/online.ts'
import { logitV3 } from '../src/market/models/logit-v3.ts'
import { chooseDay } from '../src/market/models/choice.ts'
import { lcg, scenario, shelf } from './market/fixtures.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { resolvePlatformEffects } from '../src/tech/platform.ts'

function equip(state: MatchState, families: string[], stars: 1 | 2) {
  const tech = state.techState!.companies[0]
  tech.shop.week = state.round
  tech.shop.offers = tech.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot, generatedWeek: state.round,
    refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }))
  tech.products = families.map(familyId => {
    const product = betaTech.products.find(row => row.familyId === familyId && row.enabled)!
    const price = betaTech.families.find(row => row.id === familyId)!.basePriceVnd
    return { productId: product.id, familyId: product.familyId, vendorId: product.vendorId, stars, equipped: true,
      purchasePaymentsVnd: [price, price * 2].slice(0, stars), lastUpkeepWeek: state.round - 1, suspendedFromWeek: null, arrears: [] }
  })
  tech.everOwnedActiveFamilies = tech.products.flatMap(row =>
    row.familyId === 'dms' || row.familyId === 'erp' || row.familyId === 'hrms' ? [row.familyId] : [])
  return tech
}

const config = { ...fixtureMatchConfig, stateRules: 'v2' as const, marketModel: 'logit-v3', priceMath: 'integer' as const }
// Resolved test-only terms from the existing channel fixtures, not production balance assumptions.
function catalogue(): Content {
  const content = structuredClone(fixtureContentMini)
  content.channels = structuredClone(fixtureBetaContent.channels!)
  content.onlineReach = [{ cohortId: 'factory_households', categoryId: 'C07', occasion: 'PLANNED', reachBps: 10_000 }]
  for (const terms of content.channels.onlineChannels) {
    terms.weeklyFixedVnd = 200
    terms.fulfilment = { packingPerOrderVnd: 3000, sellerShippingPerOrderVnd: 9000, returnHandlingPerOrderVnd: 4000,
      returnRateBps: 0, returnDelayDays: 3, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 2 }
    if (terms.kind === 'D2C') terms.cod = { refusalBps: 0, settlementDaysAfterDelivery: 3 }
  }
  return ContentSchema.parse(content)
}
function opening(content: Content): MatchState {
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  state.round = 2
  state.gtOrders = []
  return state
}
function commands(state: MatchState, content: Content, rows: Command[]) {
  const result = validateCommands(state, 'player', rows, content, config)
  expect(result.rejected, `ERROR channel-validation seed=1 week=${state.round}`).toEqual([])
  return result.accepted
}
const net = (result: ReturnType<typeof resolveWeek>, account: string) => result.ledger.flatMap(row => row.lines)
  .filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0)
function check(name: string, run: () => void, week = 2) {
  it(name, () => { try { run() } catch (error) { console.error(`ERROR ${name} seed=1 week=${week}`); throw error } })
}
const onlineCommands: Command[] = [
  { type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' },
  { type: 'SET_ONLINE_PRICE', kind: 'MARKETPLACE', skuId: 'noodle_cup', priceVnd: 12_000 },
  { type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 5000, ownedStoreBps: 0, marketplaceBps: 5000, d2cBps: 0 },
]

describe('O01', () => {
  check('O01 reopening and repricing online cannot sell a household need or recognize delivery twice', () => {
    const content = catalogue(), state = opening(content)
    const draft: Command[] = [...onlineCommands,
      { type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' }, ...onlineCommands]
    const accepted = commands(state, content, draft)
    const first = resolveWeek(state, accepted, config, content)
    const orders = first.state.channelsState!.companies[0].onlineOrders
    expect(orders.length).toBeGreaterThan(0)
    expect(new Set(orders.map(order => order.demandOriginId)).size).toBe(orders.length)
    const onlinePacks = orders.reduce((sum, order) => sum + order.lines.reduce((n, line) => n + line.qty, 0), 0)
    const physical = first.report.clusterSku.reduce((sum, row) => sum + row.shelfSold, 0)
      - orders.filter(order => order.status === 'DELIVERED').reduce((sum, order) => sum + order.lines[0].qty, 0)
    expect(physical + onlinePacks).toBeLessThanOrEqual(40)
    expect((physical + onlinePacks) * 12_000).toBeLessThanOrEqual(480_000)
    const next = { ...first.state, round: 3, phase: 'PREPARE' as const, phaseDeadline: 90_000 }
    next.companies[0].partnerOutletIds = []
    const close = commands(next, content, [{ type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' }])
    const second = resolveWeek(next, close, config, content)
    const delivered = second.state.channelsState!.companies[0].onlineOrders
    expect(delivered.every(order => order.status === 'DELIVERED')).toBe(true)
    expect(delivered.map(order => order.id)).toEqual(orders.map(order => order.id))
    expect(second.state.channelsState!.companies[0]).not.toHaveProperty('onlineCustomerKeys')
    const settlements = [...first.ledger, ...second.ledger].filter(row => row.cause === 'Online settlement collected')
    const settled = delivered.filter(order => order.settlement!.outstandingVnd === 0)
    expect(settlements).toHaveLength(settled.length)
    expect(settlements.flatMap(row => row.lines).filter(line => line.account === 'cash').reduce((sum, line) => sum + line.debit, 0))
      .toBe(settled.reduce((sum, order) => sum + order.settlement!.amountVnd, 0))
    const onlineRevenue = [...first.ledger, ...second.ledger].filter(row => row.cause === 'Online order delivered')
      .flatMap(row => row.lines).filter(line => line.account === 'revenue').reduce((sum, line) => sum + line.credit, 0)
    expect(onlineRevenue).toBe(orders.reduce((sum, order) => sum + order.grossVnd, 0))
    expect([...first.ledger, ...second.ledger].every(isBalanced)).toBe(true)
    const third = resolveWeek({ ...second.state, round: 4, phase: 'PREPARE' }, [], config, content)
    expect(third.state.channelsState!.companies[0].onlineOrders.map(order => order.id))
      .toEqual(delivered.filter(order => order.settlement!.outstandingVnd > 0).map(order => order.id))
    expect(third.state.channelsState!.companies[0].onlineCustomerKeys).toEqual(['MARKETPLACE:factory_households'])
    expect(third.ledger.some(row => row.cause === 'Online order delivered')).toBe(false)
    expect(third.ledger.every(isBalanced)).toBe(true)
  })
})

describe('O02', () => {
  check('O02 removing CRM after D2C signing preserves activation and fees but drops retention rights', () => {
    const content = catalogue(); content.tech = structuredClone(betaTech)
    const state = opening(content)
    const tech = equip(state, ['dms', 'crm'], 1)
    const crm = tech.products.find(row => row.familyId === 'crm')!
    const context = { content: content.tech, company: tech, durationWeeks: 12 as const,
      historyWeeks: 0, applicabilityKeys: ['repeat_customers'] }
    expect(resolvePlatformEffects(context).some(row => row.metric === 'retention')).toBe(true)
    const opened = resolveWeek(state, commands(state, content, [{ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' }]), config, content)
    const next = { ...opened.state, round: 3, phase: 'PREPARE' as const, phaseDeadline: 90_000 }
    const removed = resolveWeek(next, commands(next, content, [{ type: 'UNEQUIP_TECH', productId: crm.productId }]), config, content)
    expect(removed.state.channelsState!.companies[0].onlineChannels[0].status).toBe('OPEN')
    expect(net(removed, 'channel_fees')).toBe(200)
    expect(resolvePlatformEffects({ ...context, company: removed.state.techState!.companies[0] })).toEqual([])
    const week4 = { ...removed.state, round: 4, phase: 'PREPARE' as const, phaseDeadline: 120_000 }
    const retained = resolveWeek(week4, [], config, content)
    expect(retained.state.channelsState!.companies[0].onlineChannels[0].status).toBe('OPEN')
    expect(net(retained, 'channel_fees')).toBe(200)
  })
})

describe('M06', () => {
  check('M06 missing each individual two-star gate rejects opening and signed construction survives complete unequip', () => {
    const content = catalogue(); content.tech = structuredClone(betaTech)
    content.channels!.retailSites[0].staffRequired = 1
    const state = opening(content), site = content.channels!.retailSites[0]
    equip(state, ['dms', 'erp', 'tms'], 2)
    const bid: Command = { type: 'OPEN_RETAIL_SITE', siteId: site.id, maxWeeklyRentVnd: site.weeklyRentVnd }
    for (const family of ['dms', 'erp', 'tms']) {
      const missing = structuredClone(state)
      missing.techState!.companies[0].products.find(row => row.familyId === family)!.equipped = false
      expect(validateCommands(missing, 'player', [bid], content, config).rejected).toHaveLength(1)
    }
    const signed = resolveWeek(state, commands(state, content, [bid]), config, content)
    const next = { ...signed.state, round: 3, phase: 'PREPARE' as const, phaseDeadline: 90_000 }
    const unequip: Command[] = next.techState!.companies[0].products.map(row => ({ type: 'UNEQUIP_TECH', productId: row.productId }))
    const activated = resolveWeek(next, commands(next, content, unequip), config, content)
    expect(activated.state.channelsState!.companies[0].retailSites[0].status).toBe('OPEN')
    expect(net(activated, 'rent')).toBe(content.regions[0].weeklyRentVnd + site.weeklyRentVnd)
    expect(net(activated, 'channel_fees')).toBe(site.weeklyFixedCashCostVnd - site.weeklyRentVnd)
    const resumed = resolveWeek(MatchStateSchema.parse(JSON.parse(JSON.stringify(next))), commands(next, content, unequip), config, content)
    expect(resumed.stateHash).toBe(activated.stateHash)
  })
})

describe('O04', () => {
  check('O04 committed GT 90 and attempted online 90 share 100 daily picks without stealing GT stock', () => {
    const content = catalogue()
    content.roles.find(row => row.role === 'warehouse')!.dailyCapacity = 100
    content.startingWorkforce.warehouse = 1
    content.startingInventory[0].qty = 180
    const state = opening(content)
    state.gtOrders = [{ id: 'committed', companyId: 'player', outletId: 'gt_factory_01', clusterId: 'factory_gate',
      skuId: 'noodle_cup', qty: 90, remainingQty: 90, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
      orderedDay: 7, deliveryDay: 8, receivableDays: 14 }]
    let attempted = false
    const base = marketModels['logit-v3']!
    const resolve = makeResolveWeek({ capacity: { ...base, id: 'capacity', outletReorderDay: () => [], sellOutDay(input) {
      if (input.day === 8) {
        const offer = input.online!.offers[0]
        const checkout = { offer, cohortId: 'factory_households', demandOriginId: 'over-capacity', qty: 90 }
        expect(input.online!.admit(checkout)).toBe(false)
        expect(input.online!.admit({ ...checkout, demandOriginId: 'remaining-ten', qty: 10 })).toBe(true)
        expect(input.online!.admit({ ...checkout, demandOriginId: 'one-too-many', qty: 1 })).toBe(false)
        attempted = true
      }
      return { sales: [], unmet: [], carry: input.carry }
    } } })
    const accepted = commands(state, content, [
      { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 90 }, ...onlineCommands,
    ])
    const result = resolve(state, accepted, { ...config, marketModel: 'capacity' }, content)
    expect(attempted).toBe(true)
    const channels = result.state.channelsState!.companies[0]
    expect(channels.onlineOrders).toHaveLength(1)
    expect(channels.onlineOrders[0].lines[0].qty).toBe(10)
    const gt = result.state.inventoryLots.filter(lot => lot.owner.kind === 'OUTLET')
    expect(gt.reduce((sum, lot) => sum + lot.qty, 0)).toBe(90)
    expect(channels.onlineOrders[0].transitLots!.every(lot => lot.owner.companyId === 'player')).toBe(true)
    expect(result.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(100)
    expect(result.ledger.every(isBalanced)).toBe(true)
  })
})

describe('M08', () => {
  check('M08 committed GT stock has priority over a 90-pack owned allocation under the same 100-pick cap', () => {
    const content = catalogue()
    content.roles.find(row => row.role === 'warehouse')!.dailyCapacity = 100
    content.startingWorkforce.warehouse = 1
    content.startingInventory[0].qty = 180
    const state = opening(content), channels = state.channelsState!.companies[0], site = content.channels!.retailSites[0]
    site.shelfCapacityPacks = 90
    channels.retailSites = [{ siteId: site.id, companyId: 'player', status: 'OPEN', signedWeek: 1, activationWeek: 2,
      closedWeek: null, openingCostVnd: 0, weeklyRentVnd: 0, weeklyFixedCashCostVnd: 0 }]
    state.gtOrders = [{ id: 'committed', companyId: 'player', outletId: 'gt_factory_01', clusterId: 'factory_gate',
      skuId: 'noodle_cup', qty: 90, remainingQty: 90, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
      orderedDay: 7, deliveryDay: 8, receivableDays: 14 }]
    let observed = false
    const base = marketModels['logit-v3']!
    const resolve = makeResolveWeek({ capacity: { ...base, id: 'capacity', outletReorderDay: () => [], sellOutDay(input) {
      if (input.day === 8) {
        expect(input.shelves.filter(row => row.outletId === 'gt_factory_01').reduce((sum, row) => sum + row.qty, 0)).toBe(90)
        expect(input.shelves.filter(row => row.outletId.startsWith('owned_')).reduce((sum, row) => sum + row.qty, 0)).toBe(10)
        observed = true
      }
      return { sales: [], unmet: [], carry: input.carry }
    } } })
    const accepted = commands(state, content, [
      { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 90 },
      { type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 0, ownedStoreBps: 10_000, marketplaceBps: 0, d2cBps: 0 },
    ])
    const result = resolve(state, accepted, { ...config, marketModel: 'capacity' }, content)
    expect(observed).toBe(true)
    expect(result.state.inventoryLots.filter(lot => lot.owner.kind === 'OUTLET').reduce((sum, lot) => sum + lot.qty, 0)).toBe(90)
    expect(result.ledger.every(isBalanced)).toBe(true)
  })
})

describe('M03', () => {
  check('M03 a single identified need ends once as buy, cross-industry substitute, drop or defer without a new wallet', () => {
    for (const outcome of ['buy', 'substitute', 'drop', 'defer'] as const) {
      const content = scenario(1)
      content.cohorts[0].weeklyWalletVnd = 12_000
      content.cohorts[0].weeklyEnvelopeVnd.C07 = 12_000
      content.skus[0].choice = { comparisonGroupId: 'meal', brandId: 'brand', mixWeight: 1, qualityBps: 0 }
      content.categories.push({ ...content.categories[0], id: 'C01' })
      content.skus.push({ ...content.skus[0], id: 'substitute', categoryId: 'C01',
        choice: { ...content.skus[0].choice, comparisonGroupId: 'drink' } })
      content.cohorts[0].weeklyDemandUnits.C01 = 0
      content.cohorts[0].weeklyEnvelopeVnd.C01 = 0
      content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 0, supplierBetaBps: 10_000, substitution: {
        sameOutletBps: outcome === 'substitute' ? 10_000 : 0, otherOutletBps: 0,
        deferBps: outcome === 'defer' ? 10_000 : 0, abandonBps: ['buy', 'drop'].includes(outcome) ? 10_000 : 0, maxDeferralDays: 2,
      } }], localSupply: [], substitutions: [{ fromGroupId: 'meal', toGroupId: 'drink', weightBps: 10_000 }] }
      const result = chooseDay({ day: 1, content: ContentSchema.parse(content), carry: {}, rng: lcg(1), priceMath: 'integer',
        shelves: [shelf({ qty: outcome === 'buy' ? 1 : 0 }), shelf({ skuId: 'substitute', qty: outcome === 'substitute' ? 1 : 0 })] })
      const sold = result.sales.reduce((sum, row) => sum + row.qty, 0)
      expect(sold).toBe(outcome === 'buy' || outcome === 'substitute' ? 1 : 0)
      expect(result.memory.deferredNeeds).toHaveLength(outcome === 'defer' ? 1 : 0)
      expect(result.unmet.reduce((sum, row) => sum + row.qty, 0)).toBe(sold ? 0 : 1)
      expect(result.sales.reduce((sum, row) => sum + row.shelfValueVnd, 0)).toBe(sold * 12_000)
      expect(Object.values(result.carry).every(value => value >= 0)).toBe(true)
      if (outcome === 'substitute') expect(result.sales[0].skuId).toBe('substitute')
    }
  }, 1)
})

describe('M07', () => {
  check('M07 co-located stores split traffic while separated clusters still conserve the same households and wallets', () => {
    const content = scenario(50)
    content.regions[0].households = 2
    content.cohorts[0].count = 2
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 600_000
    content.cohorts[0].weeklyWalletVnd = 600_000
    content.outlets[1].position = { ...content.outlets[0].position }
    const run = (data: Content, shelves = [shelf(), shelf({ outletId: 'gt_factory_02', supplierCompanyId: 'company_b' })]) => logitV3.sellOutDay({
      day: 1, content: data, shelves, carry: {}, rng: lcg(1), priceMath: 'integer',
    })
    const nearby = run(content)
    expect(nearby.sales.reduce((sum, row) => sum + row.qty, 0)).toBe(100)
    expect(nearby.sales.reduce((sum, row) => sum + row.qty, 0)).toBe(run(content, [shelf()]).sales[0].qty)
    const distant = structuredClone(content)
    distant.clusters.push({ id: 'separated', regionId: 'industrial', name: 'Separated' })
    distant.outlets[1].clusterId = 'separated'
    distant.cohorts[0].count = 1
    distant.cohorts[0].weeklyDemandUnits.C07 = 350
    distant.cohorts[0].weeklyEnvelopeVnd.C07 = 600_000
    distant.cohorts[0].weeklyWalletVnd = 600_000
    distant.cohorts.push({ ...structuredClone(distant.cohorts[0]), id: 'other-half', clusterId: 'separated' })
    const separated = run(ContentSchema.parse(distant))
    expect(separated.sales.map(row => row.qty)).toEqual([50, 50])
    for (const result of [nearby, separated]) {
      expect(result.sales.reduce((sum, row) => sum + row.qty, 0)).toBe(100)
      expect(result.sales.reduce((sum, row) => sum + row.shelfValueVnd, 0)).toBe(1_200_000)
      expect(Object.values(result.carry).every(value => value >= 0)).toBe(true)
    }
  }, 1)
})

describe('O03', () => {
  check('O03 one small online order loses money after freight and excluded categories cannot gain eligibility', () => {
    const content = catalogue(), state = opening(content)
    const channels = state.channelsState!.companies[0]
    channels.onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    channels.onlinePrices = [{ skuId: 'noodle_cup', kind: 'MARKETPLACE', priceVnd: 12_000 }]
    const sent = dispatchOnlineOrder({ channels, inventoryLots: state.inventoryLots, channelContent: content.channels!.onlineChannels,
      eligibility: content.channels!.onlineSkuEligibility, order: { id: 'small', kind: 'MARKETPLACE', payment: 'PLATFORM',
        cohortId: 'factory_households', demandOriginId: 'small-need', lines: [{ skuId: 'noodle_cup', qty: 1 }], newCustomer: false },
      consumedDemandOriginIds: [], day: 8, cashVnd: state.companies[0].cash, pickingRemainingPacks: 100, rotation: 'FEFO', matchWeeks: 12 })
    if (!sent.ok) throw new Error(sent.reason)
    const delivered = deliverOnlineOrder({ order: sent.order, channelContent: content.channels!.onlineChannels, day: 10, seed: 1 })
    const entries = [...sent.entries, ...delivered.entries]
    const amount = (account: string) => entries.flatMap(row => row.lines).filter(line => line.account === account)
      .reduce((sum, line) => sum + line.debit - line.credit, 0)
    expect(-amount('revenue') - amount('cogs') - amount('channel_fees')).toBeLessThan(0)
    for (const categoryId of ['C06', 'C14', 'C15']) expect(OnlineSkuEligibilitySchema.safeParse({
      ...content.channels!.onlineSkuEligibility[0], categoryId, onlineAllowed: true,
    }).success).toBe(false)
  })
})

describe('B-10', () => {
  check('B-10 channel ablation removes only online dispatch, and save/resume preserves both command-driven arms', () => {
    const content = catalogue(), state = opening(content)
    const online = commands(state, content, onlineCommands)
    const gtOnly = commands(state, content, [...onlineCommands.slice(0, 2),
      { type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 10_000, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 0 }])
    const first = resolveWeek(state, online, config, content)
    const ablated = resolveWeek(state, gtOnly, config, content)
    expect(first.state.channelsState!.companies[0].onlineOrders.length).toBeGreaterThan(0)
    expect(ablated.state.channelsState!.companies[0].onlineOrders).toEqual([])
    expect(first.stateHash).not.toBe(ablated.stateHash)
    for (const [accepted, result] of [[online, first], [gtOnly, ablated]] as const) {
      const saved = MatchStateSchema.parse(JSON.parse(JSON.stringify(state)))
      expect(resolveWeek(saved, accepted, config, content)).toEqual(result)
      const next = { ...result.state, round: 3, phase: 'PREPARE' as const, phaseDeadline: 90_000 }
      const close = commands(next, content, [{ type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' }])
      const live = resolveWeek(next, close, config, content)
      const resumed = resolveWeek(MatchStateSchema.parse(JSON.parse(JSON.stringify(next))), close, config, content)
      expect(resumed.stateHash).toBe(live.stateHash)
      expect(resumed.ledger).toEqual(live.ledger)
      expect(live.state.companies[0].cash).toBe(next.companies[0].cash + net(live, 'cash'))
    }
  })
})
