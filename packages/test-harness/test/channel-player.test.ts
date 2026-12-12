import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { CommandSchema, MatchStateSchema, mulDivFloor, type Command, type Content, type MatchState, type TechOwnedProduct, type WeeklyReport } from '@tc/contracts'
import { createInitialState, startMatch, validateCommands } from '@tc/sim-core'
import { activateSites, resolveSiteOpenings } from '../../sim-core/src/channels/sites.ts'
import { applyHrmsDraft, settleHrmsWeek } from '../../sim-core/src/tech/hrms.ts'
import { canonicalChannelBuild, channelPlayer, recordOnlineHistory, type ChannelBuild, type OnlinePolicyDecision, type OnlinePolicyHistory } from '../src/channel-player.ts'
import { BETA_PRESET, matchConfig, playerCommands } from '../src/match.ts'

const beta = loadContent('an-phu-beta')
const config = matchConfig(1, beta, BETA_PRESET.model, BETA_PRESET.npc, 'off', 'neutral', 'integer', 'v2', 52)
function initial(content = beta): MatchState {
  const state = startMatch(createInitialState({ ...config, contentVersion: content.contentVersion }, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  state.companies[0].cash = 1_000_000_000
  state.techState?.companies[0].shop.offers.forEach((row, index, offers) => {
    offers[index] = { offerId: row.offerId, slot: row.slot, generatedWeek: row.generatedWeek,
      refreshIndex: row.refreshIndex, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }
  })
  return state
}
function portfolio(state: MatchState, stars: 1 | 2 = 2) {
  const tech = state.techState!.companies[0]
  tech.shop.week = state.round
  tech.products = (['dms', 'erp', 'tms'] as const).map(familyId => {
    const product = beta.tech!.products.find(row => row.familyId === familyId && row.enabled)!
    const family = beta.tech!.families.find(row => row.id === familyId)!
    return { productId: product.id, familyId, vendorId: product.vendorId, stars, equipped: true,
      purchasePaymentsVnd: Array.from({ length: stars }, (_, index) => family.basePriceVnd * (index + 1)),
      lastUpkeepWeek: state.round - 1, suspendedFromWeek: null, arrears: [] } satisfies TechOwnedProduct
  })
  tech.everOwnedActiveFamilies = ['dms', 'erp']
  return tech
}
function sign(state: MatchState, signedWeek = 1) {
  const site = beta.channels!.retailSites.find(row => row.regionId === 'industrial')!
  state.channelsState!.companies[0].retailSites = [{ siteId: site.id, companyId: 'player', status: 'BUILDING',
    signedWeek, activationWeek: signedWeek + 1, closedWeek: null, openingCostVnd: site.openingCostVnd,
    weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
}
function unresolvedCatalogue(): Content {
  const content = structuredClone(beta)
  const marketplace = content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
  marketplace.weeklyFixedVnd = null
  marketplace.fulfilment = { packingPerOrderVnd: null, sellerShippingPerOrderVnd: null, returnHandlingPerOrderVnd: null,
    returnRateBps: null, returnDelayDays: null, newCustomerMarketingPerOrderVnd: null, deliveryDays: null }
  return content
}
// Unit-only fixture copied from sim-core/test/t240-channels-round.test.ts; never used for a Beta match/calibration.
function resolvedCatalogue(): Content {
  const content = structuredClone(beta)
  const marketplace = content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
  marketplace.weeklyFixedVnd = 200
  marketplace.fulfilment = { packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnHandlingPerOrderVnd: 100,
    returnRateBps: 0, returnDelayDays: 3, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 2 }
  return content
}
function policy(state: MatchState, content = beta) {
  const commands = channelPlayer(state, content)
  expect(commands.every(row => CommandSchema.safeParse(row).success)).toBe(true)
  const rejected = validateCommands(state, 'player', commands, content, config).rejected
  const unresolvedOpening = content.channels?.onlineChannels.some(row => row.kind === 'MARKETPLACE' && row.weeklyFixedVnd === null)
  if (unresolvedOpening && commands.some(row => row.type === 'OPEN_ONLINE_CHANNEL')) expect(rejected).toEqual([
    { command: { type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' }, reason: expect.stringContaining('Unresolved online content: weeklyFixedVnd') },
  ])
  else expect(rejected.map(row => `${row.command.type}: ${row.reason}`)).toEqual([])
  return commands
}

// Exercise authoritative staffing/site slices, not demand, replenishment or a full match resolver.
function buildFixture(build: ChannelBuild, delay = 7) {
  const content = structuredClone(beta), state = initial(content), player = state.companies[0]
  const staffing = content.operations!.hrms!
  staffing.advancedContent.churnBpsByRole = { sales: 0, warehouse: 0, admin: 0 }
  staffing.staffingRules.find(row => row.role === 'sales')!.hireDelayDays = delay
  portfolio(state)
  const routeGroups = structuredClone(player.workforce.filter(row => row.role === 'sales'))
  const sites = content.channels!.retailSites.filter(row => row.regionId === player.regionId)
    .sort((a, b) => a.openingCostVnd - b.openingCostVnd || a.id.localeCompare(b.id))
  const context = () => ({ company: player, state: state.hrmsState!.companies[0], regions: content.regions,
    roles: content.roles, operatingRegionIds: [player.regionId!], activeHrmsStars: null, ...staffing,
    regionLimits: staffing.regionLimits.filter(row => row.regionId === player.regionId) })
  const syncWorkforce = () => {
    player.workforce = state.hrmsState!.companies[0].groups.map(({ role, headcount, weeklyWageVnd, effectiveDay }) =>
      ({ role, headcount, weeklyWageVnd, effectiveDay }))
  }
  const activeSales = () => player.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= (state.round - 1) * 7 + 1)
    .reduce((sum, row) => sum + row.headcount, 0)
  function step(week: number) {
    state.round = week
    state.techState!.companies[0].shop.week = week
    const commands = channelPlayer(state, content, undefined, build)
    const label = `ERROR T361-${build} seed=1 week=${week}`
    expect(commands.every(row => CommandSchema.safeParse(row).success), label).toBe(true)
    expect(validateCommands(state, player.id, commands, content, config).rejected, label).toEqual([])
    const available = activeSales() - content.startingWorkforce.sales - state.channelsState!.companies[0].retailSites
      .filter(row => row.status !== 'CLOSED').reduce((sum, row) => sum + sites.find(site => site.id === row.siteId)!.staffRequired!, 0)
    const hires = commands.filter(row => row.type === 'HIRE')
    const hired = applyHrmsDraft({ ...context(), round: week, phase: 'PREPARE', commands: hires, reservedCashVnd: 0 })
    state.hrmsState!.companies[0] = hired.state
    player.cash = hired.cashVnd
    syncWorkforce()
    const bids = commands.filter(row => row.type === 'OPEN_RETAIL_SITE')
    expect(bids.length, label).toBeLessThanOrEqual(1)
    if (bids.length) {
      const opened = resolveSiteOpenings({ seed: 1, week, rules: content.channels!.openingRules, sites,
        openRegionIds: [player.regionId!], state: state.channelsState!,
        companies: [{ companyId: player.id, activeStars: { DMS: 2, ERP: 2, TMS: 2 }, cashVnd: player.cash,
          staffAvailable: Math.max(0, available), staffRequired: sites.find(row => row.id === bids[0].siteId)!.staffRequired!,
          requiredHandling: ['ambient'] }],
        bids: bids.map(({ type: _type, ...row }) => ({ ...row, companyId: player.id })) })
      expect(opened.rejected, label).toEqual([])
      expect(opened.signed, label).toHaveLength(1)
      state.channelsState = opened.state
      player.cash -= sites.find(row => row.id === bids[0].siteId)!.openingCostVnd
    }
    for (const command of commands) {
      if (command.type === 'SET_CHANNEL_MIX') {
        const own = state.channelsState!.companies[0]
        own.channelMix = [...own.channelMix.filter(row => row.skuId !== command.skuId),
          { skuId: command.skuId, gtBps: command.gtBps, ownedStoreBps: command.ownedStoreBps,
            marketplaceBps: command.marketplaceBps, d2cBps: command.d2cBps }]
      }
      if (command.type === 'SET_GT_DELIVERY_LIMIT') player.policies.deliveryLimits = [
        ...player.policies.deliveryLimits.filter(row => row.clusterId !== command.clusterId || row.skuId !== command.skuId),
        { clusterId: command.clusterId, skuId: command.skuId, maxPacksPerDay: command.maxPacksPerDay },
      ]
    }
    state.channelsState = activateSites(state.channelsState!, week)
    const settled = settleHrmsWeek({ ...context(), week, reservedCashVnd: 0, observations: [] })
    expect(settled.unpaidPayrollVnd, label).toBe(0)
    state.hrmsState!.companies[0] = settled.state
    player.cash = settled.cashVnd
    syncWorkforce()
    return { commands, hires, bids, payrollVnd: settled.payrollVnd }
  }
  return { content, state, player, sites, routeGroups, step, activeSales, syncWorkforce }
}

function expectMixes(commands: Command[], gtBps: number, ownedStoreBps: number) {
  const mixes = commands.filter(row => row.type === 'SET_CHANNEL_MIX')
  expect(mixes).toHaveLength(beta.skus.filter(row => row.categoryId === 'C07').length)
  for (const mix of mixes) expect(mix).toMatchObject({ gtBps, ownedStoreBps, marketplaceBps: 0, d2cBps: 0 })
}


describe('T361 channel builds (bounded command/lifecycle fixtures)', () => {
  it('ERROR T361-gt-owned seed=1 week=1..6: hires extra sales with HRMS delay, opens the cheapest free site and keeps GT', () => {
    const { content, state, player, sites, routeGroups, step, activeSales } = buildFixture('gt-owned', 14)
    expect(sites.length).toBeGreaterThanOrEqual(2)
    const occupied = sites[0], chosen = sites[1]
    const expensive = { ...chosen, id: 't361_expensive', openingCostVnd: chosen.openingCostVnd + 1_000_000 }
    content.channels!.retailSites.push(expensive)
    sites.push(expensive)
    state.companies.push({ ...structuredClone(player), id: 'rival', profile: 'COST_LEADER' })
    state.ledgerBalances.push({ ...structuredClone(state.ledgerBalances[0]), companyId: 'rival' })
    state.channelsState!.companies.push({ companyId: 'rival', retailSites: [{ siteId: occupied.id, companyId: 'rival',
      status: 'OPEN', signedWeek: 1, activationWeek: 2, closedWeek: null, openingCostVnd: occupied.openingCostVnd,
      weeklyRentVnd: occupied.weeklyRentVnd, weeklyFixedCashCostVnd: occupied.weeklyFixedCashCostVnd }],
      onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] })
    const startingSales = content.startingWorkforce.sales
    const baselinePayroll = player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    const weeks = []
    for (let week = 1; week <= 6; week++) {
      const row = step(week)
      weeks.push(row)
      expect(row.commands.some(command => command.type === 'OPEN_ONLINE_CHANNEL' || command.type === 'SET_ONLINE_PRICE'
        || command.type === 'LAYOFF' || command.type === 'TRANSFER_STAFF')).toBe(false)
      expect(row.commands.filter(command => command.type === 'SET_GT_DELIVERY_LIMIT' && command.maxPacksPerDay === 0)).toEqual([])
      expect(player.workforce.filter(group => group.role === 'sales').slice(0, routeGroups.length)).toEqual(routeGroups)
      if (week <= 2) expect(activeSales()).toBe(startingSales)
      if (week >= 3) expect(activeSales()).toBe(startingSales + chosen.staffRequired!)
      if (week <= 4) expect(row.commands.filter(command => command.type === 'SET_CHANNEL_MIX')).toEqual([])
    }
    expect(weeks[0].hires).toEqual([{ type: 'HIRE', role: 'sales', count: chosen.staffRequired }])
    expect(state.hrmsState!.companies[0].groups.filter(row => row.role === 'sales' && row.effectiveDay === 15))
      .toEqual([expect.objectContaining({ headcount: chosen.staffRequired, payrollFromDay: 15 })])
    expect(weeks.flatMap(row => row.hires)).toHaveLength(1)
    expect(weeks.flatMap(row => row.bids)).toEqual([
      { type: 'OPEN_RETAIL_SITE', siteId: chosen.id, maxWeeklyRentVnd: chosen.weeklyRentVnd },
    ])
    expect(weeks[0].bids).toEqual([])
    expect(weeks[1].bids).toEqual([])
    expect(weeks[2].bids).toHaveLength(1)
    expect(weeks[0].payrollVnd).toBe(baselinePayroll)
    const wage = state.hrmsState!.companies[0].groups.find(row => row.role === 'sales' && row.effectiveDay === 15)!.weeklyWageVnd
    expect(weeks[2].payrollVnd).toBe(baselinePayroll + chosen.staffRequired! * wage)
    expectMixes(weeks[4].commands, 5000, 5000)
    expect(state.channelsState!.companies[0].retailSites).toHaveLength(1)
    expect(state.channelsState!.companies[0].retailSites[0]).toMatchObject({ siteId: chosen.id, status: 'OPEN' })
  })

  it('ERROR T361-cluster-chain seed=1 week=1..8: staffs each cluster sequentially, switches only after all OPEN, and restores GT on shortage', () => {
    const { content, state, player, sites, routeGroups, step, activeSales, syncWorkforce } = buildFixture('cluster-chain')
    const homeClusters = content.clusters.filter(row => row.regionId === player.regionId).map(row => row.id).sort()
    expect(sites).toHaveLength(2)
    expect(sites.map(row => row.clusterId).sort()).toEqual(homeClusters)
    const weeks = []
    for (let week = 1; week <= 6; week++) {
      const row = step(week)
      weeks.push(row)
      expect(row.commands.some(command => command.type === 'OPEN_ONLINE_CHANNEL' || command.type === 'LAYOFF'
        || command.type === 'TRANSFER_STAFF')).toBe(false)
      expect(player.workforce.filter(group => group.role === 'sales').slice(0, routeGroups.length)).toEqual(routeGroups)
      if (week < 6) expect(row.commands.filter(command => command.type === 'SET_GT_DELIVERY_LIMIT' && command.maxPacksPerDay === 0)).toEqual([])
      if (week === 4) expect(state.channelsState!.companies[0].retailSites.map(site => site.status)).toEqual(['OPEN', 'BUILDING'])
      if (week === 5) {
        expect(state.channelsState!.companies[0].retailSites.map(site => site.status)).toEqual(['OPEN', 'OPEN'])
        expect(state.channelsState!.companies[0].channelMix).toHaveLength(3)
        expect(state.channelsState!.companies[0].channelMix.every(mix => mix.gtBps > 0)).toBe(true)
      }
    }
    expect(weeks.map(row => row.hires)).toEqual([
      [{ type: 'HIRE', role: 'sales', count: sites[0].staffRequired }], [],
      [{ type: 'HIRE', role: 'sales', count: sites[1].staffRequired }], [], [], [],
    ])
    expect(weeks.map(row => row.bids.map(bid => bid.siteId))).toEqual([[], [sites[0].id], [], [sites[1].id], [], []])
    expect(activeSales()).toBe(content.startingWorkforce.sales + sites.reduce((sum, site) => sum + site.staffRequired!, 0))
    expectMixes(weeks[3].commands, 5000, 5000)
    expectMixes(weeks[5].commands, 0, 10_000)
    const zeroCaps = player.policies.deliveryLimits.filter(row => row.maxPacksPerDay === 0)
    expect(zeroCaps.length).toBeGreaterThan(0)
    expect(new Set(zeroCaps.map(row => row.clusterId))).toEqual(new Set(content.outlets
      .filter(outlet => player.partnerOutletIds.includes(outlet.id)).map(outlet => outlet.clusterId)))
    expect(state.channelsState!.companies[0].retailSites.map(row => sites.find(site => site.id === row.siteId)!.clusterId).sort()).toEqual(homeClusters)
    const groups = state.hrmsState!.companies[0].groups
    const lastHire = groups.find(row => row.role === 'sales' && row.effectiveDay === 22)!
    expect(lastHire).toBeDefined()
    lastHire.headcount--
    state.hrmsState!.companies[0].groups = groups.filter(row => row.headcount > 0)
    syncWorkforce()
    const shortage = step(7)
    expect(shortage.hires).toEqual([{ type: 'HIRE', role: 'sales', count: 1 }])
    expectMixes(shortage.commands, 10_000, 0)
    const restored = shortage.commands.filter(row => row.type === 'SET_GT_DELIVERY_LIMIT')
    expect(restored.map(row => `${row.clusterId}:${row.skuId}`).sort()).toEqual(
      zeroCaps.map(row => `${row.clusterId}:${row.skuId}`).sort())
    expect(restored.every(row => row.maxPacksPerDay > 0)).toBe(true)
    expect(player.policies.deliveryLimits.some(row => row.maxPacksPerDay === 0)).toBe(false)
    const recovered = step(8)
    expectMixes(recovered.commands, 0, 10_000)
    expect(recovered.hires).toEqual([])
  })

  it('ERROR T361-hybrid-control seed=1 week=1..4: hybrid adds eligible online to GT-owned, while GT-only never opens channels', () => {
    const { content, state, step } = buildFixture('gt-owned')
    for (let week = 1; week <= 3; week++) step(week)
    state.round = 4
    state.techState!.companies[0].shop.week = 4
    const hybrid = channelPlayer(state, content, undefined, 'hybrid')
    expect(validateCommands(state, 'player', hybrid, content, config).rejected).toEqual([])
    expect(hybrid).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    const mixes = hybrid.filter(row => row.type === 'SET_CHANNEL_MIX')
    expect(mixes).toHaveLength(content.skus.filter(row => row.categoryId === 'C07').length)
    for (const mix of mixes) {
      const eligible = content.channels!.onlineSkuEligibility.some(row => row.skuId === mix.skuId && row.onlineAllowed)
      expect(mix).toMatchObject(eligible
        ? { gtBps: 3334, ownedStoreBps: 3333, marketplaceBps: 3333, d2cBps: 0 }
        : { gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 })
    }
    expect(mixes.some(row => row.marketplaceBps > 0)).toBe(true)
    expect(hybrid.some(row => row.type === 'SET_GT_DELIVERY_LIMIT' && row.maxPacksPerDay === 0)).toBe(false)
    const control = initial(); portfolio(control)
    const commands = channelPlayer(control, content, undefined, 'gt-only')
    expect(validateCommands(control, 'player', commands, content, config).rejected).toEqual([])
    expect(commands.some(row => row.type === 'OPEN_RETAIL_SITE' || row.type === 'OPEN_ONLINE_CHANNEL'
      || row.type === 'SET_CHANNEL_MIX' || row.type === 'SET_GT_DELIVERY_LIMIT')).toBe(false)
  })

  it('ERROR T361-chain-alias seed=1 week=5: chain aliases historical replace-one, not the additive cluster chain', () => {
    const state = initial(); state.round = 5; portfolio(state); sign(state)
    expect(canonicalChannelBuild('chain')).toBe('replace-one')
    expect(canonicalChannelBuild('cluster-chain')).toBe('cluster-chain')
    const commands = channelPlayer(state, beta, undefined, 'chain')
    expect(commands).toEqual(channelPlayer(state, beta, undefined, 'replace-one'))
    expectMixes(commands, 0, 10_000)
    expect(commands.filter(row => row.type === 'SET_GT_DELIVERY_LIMIT' && row.maxPacksPerDay === 0).length).toBeGreaterThan(0)
    expect(commands.some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
    const additive = channelPlayer(state, beta, undefined, 'cluster-chain')
    expect(additive.some(row => row.type === 'SET_GT_DELIVERY_LIMIT' && row.maxPacksPerDay === 0)).toBe(false)
  })
})


describe('T398 isolated online policy (no match resolver)', () => {
  function fixture(categoryId = 'C07') {
    const content = structuredClone(beta), state = initial(content), player = state.companies[0]
    state.round = 5; player.categoryId = categoryId
    const sector = state.sectorState!.companies[0]
    sector.currentCategoryId = categoryId
    sector.recognition = [{ ...sector.recognition[0], categoryId }]
    const sku = content.skus.filter(row => row.categoryId === categoryId && content.channels!.onlineSkuEligibility
      .some(eligible => eligible.skuId === row.id && eligible.onlineAllowed)).sort((a, b) => b.shelfPriceVnd - a.shelfPriceVnd)[0]
    const source = state.inventoryLots.find(row => row.location.kind === 'WAREHOUSE')!
    const unitCostVnd = Math.max(...content.suppliers.flatMap(row => row.offers.filter(offer => offer.skuId === sku.id).map(offer => offer.unitCostVnd)))
    state.inventoryLots = [{ ...source, skuId: sku.id, qty: 10_000, unitCostVnd, costRemainderVnd: 0, expiryDay: 1000 }]
    player.warehouseCapacityUnits = 10_000 * sku.pack.capacityUnits
    content.startingInventory = content.startingInventory.map(row => ({ ...row, qty: row.skuId === sku.id ? 100 : 0 }))
    const order = state.gtOrders[0]
    state.gtOrders = [{ ...order, skuId: sku.id, qty: 100, remainingQty: 100 }]
    const tech = portfolio(state)
    const crm = content.tech!.products.find(row => row.familyId === 'crm' && row.enabled)!
    tech.products.push({ productId: crm.id, familyId: 'crm', vendorId: crm.vendorId, stars: 1, equipped: true,
      purchasePaymentsVnd: [content.tech!.families.find(row => row.id === 'crm')!.basePriceVnd],
      lastUpkeepWeek: 4, suspendedFromWeek: null, arrears: [] })
    const previous: WeeklyReport = { matchId: state.matchId, companyId: player.id, round: 4,
      kpi: { cash: player.cash, profitLastWeek: 0, marketShareBps: null }, alerts: [],
      clusterSku: [{ clusterId: order.clusterId, skuId: sku.id, delivered: 100, shelfSold: 100,
        warehouseStock: 10_000, shelfStock: 0, stockoutDays: 0 }], revenue: 0, shelfValueSold: 0,
      cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
    return { content, state, player, sku, previous }
  }

  function provisioningFixture() {
    const result = fixture('C19'), { content, state, sku } = result
    content.skus = [sku]
    content.suppliers = [{ id: 'online-stock', name: 'Online stock', offers: [{ skuId: sku.id, unitCostVnd: 1000, moq: 1, leadTimeDays: 0 }] }]
    content.operations!.hrms!.advancedContent.churnBpsByRole = { sales: 0, warehouse: 0, admin: 0 }
    state.inventoryLots[0].qty = 300
    state.inventoryLots[0].unitCostVnd = 1000
    return result
  }

  it('ERROR T410-pack-floor seed=1 week=5: reserves measured sale packs, with a one-pack minimum independent of pack contents', () => {
    const { content, state, sku, previous } = provisioningFixture()
    sku.pack.standardUnits = 108
    previous.clusterSku[0].shelfSold = 3
    state.inventoryLots[0].qty = 110
    state.companies[0].warehouseCapacityUnits = 110 * sku.pack.capacityUnits
    let decision: OnlinePolicyDecision | undefined
    const run = () => channelPlayer(state, content, previous, 'gt-marketplace', { observe: row => { decision = row } })
    expect(run()).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(decision).toMatchObject({ provisionedPacks: 3, stockFit: `${sku.id}:110/100/3/0/0/3/3` })
    previous.clusterSku[0].shelfSold = 0
    content.startingInventory = []
    run()
    expect(decision).toMatchObject({ openingRejection: 'no-demand', stockFit: `${sku.id}:110/100/1/0/0/0/0` })
  })

  it('ERROR T410-partial-fit seed=1 week=5: credits inbound plus a partial PO, and prices payback at the allocation rather than the requested week', () => {
    const { content, state, player, sku, previous } = provisioningFixture()
    content.techOperatingBases = undefined
    const terms = content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    terms.platformFeeBps = 0; terms.weeklyFixedVnd = 5000
    terms.fulfilment = { ...terms.fulfilment, packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnRateBps: 0 }
    sku.shelfPriceVnd = 100; state.inventoryLots[0].unitCostVnd = 0
    content.suppliers[0].offers[0].unitCostVnd = 0
    state.purchaseOrders = [{ id: 'incoming', companyId: player.id, supplierId: 'online-stock', skuId: sku.id,
      qty: 20, unitCostVnd: 0, placedDay: 28, etaDay: 29, payableId: null }]
    player.warehouseCapacityUnits = 350 * sku.pack.capacityUnits
    let decision: OnlinePolicyDecision | undefined
    const run = () => channelPlayer(state, content, previous, 'gt-marketplace', { observe: row => { decision = row } })
    const commands = run()
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.filter(row => row.type === 'PLACE_PO')).toEqual([{ type: 'PLACE_PO', supplierId: 'online-stock', skuId: sku.id, qty: 30 }])
    expect(decision).toMatchObject({ admittedSkus: [sku.id], provisionedPacks: 50, stockFit: `${sku.id}:300/100/100/20/30/100/50` })
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    terms.weeklyFixedVnd = 5001
    expect(run().some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(decision).toMatchObject({ openingRejection: 'payback', provisionedPacks: 0, stockFit: `${sku.id}:300/100/100/20/30/100/50` })
  })

  it.each(['zero', 'negative', 'moq'] as const)('ERROR T410-no-stock-fit-%s seed=1 week=5: rejects zero feasible stock and preserves MOQ/capacity limits', constraint => {
    const { content, state, player, sku, previous } = provisioningFixture()
    const stock = constraint === 'negative' ? 299 : 300
    state.inventoryLots[0].qty = stock
    player.warehouseCapacityUnits = (stock + (constraint === 'moq' ? 19 : 0)) * sku.pack.capacityUnits
    if (constraint === 'moq') content.suppliers[0].offers[0].moq = 20
    let decision: OnlinePolicyDecision | undefined
    const commands = channelPlayer(state, content, previous, 'gt-marketplace', { observe: row => { decision = row } })
    expect(commands.some(row => row.type === 'OPEN_ONLINE_CHANNEL' || row.type === 'PLACE_PO' || row.type === 'BUY_ERP_ASSET')).toBe(false)
    expect(decision).toMatchObject({ openingRejection: 'no-stock-fit', admittedSkus: [], provisionedPacks: 0,
      stockFit: `${sku.id}:${stock}/100/100/0/0/100/0` })
  })

  it('ERROR T410-stockFit seed=1 week=5: formats admitted and rejected SKU operands in catalogue order without spaces', () => {
    const { content, state, sku, previous } = provisioningFixture()
    const rejected = { ...sku, id: 'C19-99', shelfPriceVnd: 1, pack: { ...sku.pack, standardUnits: 1 } }
    content.skus.push(rejected)
    content.suppliers[0].offers.push({ ...content.suppliers[0].offers[0], skuId: rejected.id })
    content.channels!.onlineSkuEligibility.push({ ...content.channels!.onlineSkuEligibility.find(row => row.skuId === sku.id)!, skuId: rejected.id })
    state.inventoryLots.push({ ...state.inventoryLots[0], id: 'rejected-stock', skuId: rejected.id, qty: 12 })
    previous.clusterSku.push({ ...previous.clusterSku[0], skuId: rejected.id, shelfSold: 5 })
    let decision: OnlinePolicyDecision | undefined
    channelPlayer(state, content, previous, 'gt-marketplace', { observe: row => { decision = row } })
    expect(decision).toMatchObject({ admittedSkus: [sku.id],
      stockFit: `${sku.id}:300/100/100/0/100/100/100;${rejected.id}:12/0/5/0/3/5/0` })
  })

  it('ERROR T408-default-bytes seed=1 week=5: preserves default commands and matches telemetry with force-open omitted or false', () => {
    const { content, state, previous } = provisioningFixture()
    const run = (forceOpen?: boolean) => {
      let decision: OnlinePolicyDecision | undefined
      const commands = channelPlayer(state, content, previous, 'gt-marketplace', {
        ...(forceOpen === undefined ? {} : { forceOpen }), observe: row => { decision = row },
      })
      return JSON.stringify({ commands, decision })
    }
    expect(run()).toMatchInlineSnapshot(`"{"commands":[{"type":"OPEN_ONLINE_CHANNEL","kind":"MARKETPLACE"},{"type":"PLACE_PO","supplierId":"online-stock","skuId":"C19-02","qty":100}],"decision":{"openingRejection":null,"admittedSkus":["C19-02"],"stockFit":"C19-02:300/100/100/0/100/100/100","provisionedPacks":100,"trialWeeks":0,"closedAfterTrial":false}}"`)
    expect(run(false)).toBe(run())
  })

  it.each((['gt-marketplace', 'gt-d2c'] as const).flatMap(build => (['unit-loss', 'no-demand'] as const).map(reason => ({ build, reason }))))(
    'ERROR T408-surplus-$build-$reason seed=1 week=1..2: force-opens but buys no extra stock for unprofitable or unobserved demand', ({ build, reason }) => {
      const { content, state, sku } = provisioningFixture()
      const kind = build === 'gt-d2c' ? 'D2C' as const : 'MARKETPLACE' as const
      state.round = 1; state.techState!.companies[0].shop.week = 1
      state.techState!.companies[0].products.forEach(row => { row.lastUpkeepWeek = 0 })
      state.inventoryLots[0].qty = 10_000
      if (reason === 'unit-loss') sku.shelfPriceVnd = 1
      let decision: OnlinePolicyDecision | undefined
      const run = (forceOpen: boolean) => channelPlayer(state, content, undefined, build, { forceOpen, observe: row => { decision = row } })
      const baseline = run(false)
      expect(decision).toHaveProperty('openingRejection', reason)
      const forced = run(true)
      expect(forced).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind })
      expect(decision).toMatchObject({ openingRejection: null, forcedOpen: true, provisionedPacks: 0 })
      expect(forced.filter(row => row.type === 'PLACE_PO')).toEqual(baseline.filter(row => row.type === 'PLACE_PO'))
      expect(validateCommands(state, 'player', forced, content, config).rejected).toEqual([])
      if (kind === 'D2C') {
        expect(forced.some(row => row.type === 'SET_CHANNEL_MIX' && row.d2cBps > 0)).toBe(false)
        state.channelsState!.companies[0].onlineChannels = [{ companyId: 'player', kind, status: 'OPEN',
          openedWeek: 1, activationWeek: 2, closedWeek: null }]
        state.round = 2; state.techState!.companies[0].shop.week = 2
      }
      const active = kind === 'D2C' ? run(true) : forced
      expect(decision).toMatchObject({ admittedSkus: [sku.id], provisionedPacks: 0 })
      const mix = active.find(row => row.type === 'SET_CHANNEL_MIX')!
      if (mix.type !== 'SET_CHANNEL_MIX') throw new Error(`ERROR T408-surplus-mix seed=1 week=${state.round}`)
      const bps = kind === 'D2C' ? mix.d2cBps : mix.marketplaceBps
      expect(bps).toBeGreaterThan(0)
      let remaining = 10_000
      for (let day = 0; day < 7; day++) remaining -= Math.floor(remaining * bps / 10_000)
      expect(remaining).toBeGreaterThanOrEqual(100 + 2 * 100)
      state.inventoryLots[0].qty = 300
      expect(run(true).some(row => row.type === 'SET_CHANNEL_MIX' && (row.marketplaceBps > 0 || row.d2cBps > 0))).toBe(false)
    })

  it('ERROR T408-force-no-stock-fit seed=1 week=5: opens without inventing warehouse space or online stock', () => {
    const { content, state, sku, previous } = provisioningFixture()
    state.companies[0].warehouseCapacityUnits = 300 * sku.pack.capacityUnits
    let decision: OnlinePolicyDecision | undefined
    const commands = channelPlayer(state, content, previous, 'gt-marketplace', { forceOpen: true, observe: row => { decision = row } })
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.some(row => row.type === 'PLACE_PO' || row.type === 'SET_CHANNEL_MIX')).toBe(false)
    expect(decision).toMatchObject({ openingRejection: null, forcedOpen: true, admittedSkus: [], provisionedPacks: 0 })
  })

  it.each(['no-tech', 'cash', 'procurement', 'unresolved'] as const)(
    'ERROR T408-force-gates-%s seed=1 week=5: forcing never bypasses tech, known terms or full procurement reserves', gate => {
      const { content, state, player, previous } = provisioningFixture()
      const terms = content.channels!.onlineChannels.find(row => row.kind === 'D2C')!
      if (gate === 'no-tech') state.techState!.companies[0].products.find(row => row.familyId === 'crm')!.suspendedFromWeek = 5
      if (gate === 'cash') player.cash = 0
      if (gate === 'unresolved') terms.fulfilment.sellerShippingPerOrderVnd = null
      if (gate === 'procurement') {
        terms.weeklyFixedVnd = 100_000_000
        const wages = player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
        const upkeep = state.techState!.companies[0].products.reduce((sum, row) => sum
          + content.tech!.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd, 0)
        player.cash = 2 * wages + upkeep + content.regions.find(row => row.id === player.regionId)!.weeklyRentVnd
          + terms.setupVnd + terms.weeklyFixedVnd + 100_000 - 1
      }
      let decision: OnlinePolicyDecision | undefined
      const run = () => channelPlayer(state, content, previous, 'gt-d2c', { forceOpen: true, observe: row => { decision = row } })
      expect(run().some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
      expect(decision).toMatchObject({ openingRejection: gate === 'no-tech' ? 'no-tech' : 'cash', forcedOpen: true, provisionedPacks: 0 })
      if (gate === 'procurement') {
        player.cash++
        const commands = run()
        expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
        expect(commands).toContainEqual(expect.objectContaining({ type: 'PLACE_PO', qty: 100 }))
      } else {
        player.cash = 1_000_000_000
        state.techState!.companies[0].products.find(row => row.familyId === 'crm')!.suspendedFromWeek = null
        terms.fulfilment.sellerShippingPerOrderVnd = 16_000
        state.round++; previous.round++; state.techState!.companies[0].shop.week = state.round
        expect(run(), `ERROR T408-unblocked-${gate} seed=1 week=${state.round}`).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
      }
    })

  it.each((['gt-marketplace', 'gt-d2c'] as const).flatMap(build => [false, true].map(forceOpen => ({ build, forceOpen }))))(
    'ERROR T408-basket-trial-$build-forced=$forceOpen seed=1 week=5..13: preserves the bounded trial and own-history close rule', ({ build, forceOpen }) => {
    const { content, state, sku, previous } = provisioningFixture()
    const kind = build === 'gt-d2c' ? 'D2C' as const : 'MARKETPLACE' as const
    const terms = content.channels!.onlineChannels.find(row => row.kind === kind)!
    content.techOperatingBases = undefined
    terms.weeklyFixedVnd = 1
    if (terms.kind === 'D2C') { terms.setupVnd = 0; terms.paymentFeeBps = 0 }
    else terms.platformFeeBps = 0
    terms.fulfilment = { ...terms.fulfilment, packingPerOrderVnd: 15, sellerShippingPerOrderVnd: 0,
      newCustomerMarketingPerOrderVnd: 0, returnHandlingPerOrderVnd: 0, returnRateBps: 5000 }
    sku.shelfPriceVnd = 100; state.inventoryLots[0].unitCostVnd = 80
    content.suppliers[0].offers[0].unitCostVnd = 80
    expect(100 * .5 - 80 - 15).toBeLessThan(0)
    expect((2 * 100 - 2 * 80) * .5 - 15).toBeGreaterThan(0)
    let decision: OnlinePolicyDecision | undefined
    const history: OnlinePolicyHistory = new Map()
    const run = () => channelPlayer(state, content, previous, build, { history, forceOpen, observe: row => { decision = row } })
    if (forceOpen) {
      terms.weeklyFixedVnd = 1_000_000
      expect(channelPlayer(state, content, previous, build).some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    }
    expect(run()).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind })
    if (forceOpen) { expect(decision).toHaveProperty('forcedOpen', true); terms.weeklyFixedVnd = 1 }
    expect(decision).toMatchObject({ trialWeeks: 0, closedAfterTrial: false, admittedSkus: [sku.id] })
    const activationWeek = kind === 'D2C' ? 6 : 5
    const channel = { companyId: 'player', kind, status: kind === 'D2C' ? 'BUILDING' as const : 'OPEN' as const,
      openedWeek: 5, activationWeek, closedWeek: null }
    state.channelsState!.companies[0].onlineChannels = [channel]
    history.set(`${kind}:${sku.id}`, { orders: 100n, packs: 100n, cogsVnd: 8000n, newCustomers: 100n, firstDay: 29 })
    for (let week = 5; week < activationWeek + 6; week++) {
      state.round = week; previous.round = week - 1; state.techState!.companies[0].shop.week = week
      if (week >= activationWeek) channel.status = 'OPEN'
      expect(run().some(row => row.type === 'CLOSE_ONLINE_CHANNEL'), `ERROR T406-trial-${kind} seed=1 week=${week}`).toBe(false)
      expect(decision).toMatchObject({ trialWeeks: Math.max(0, week - activationWeek), closedAfterTrial: false })
    }
    state.round = activationWeek + 6; previous.round = state.round - 1; state.techState!.companies[0].shop.week = state.round
    const snapshot = structuredClone(state)
    expect(run()).toContainEqual({ type: 'CLOSE_ONLINE_CHANNEL', kind })
    expect(decision).toMatchObject({ trialWeeks: 6, closedAfterTrial: true, admittedSkus: [], provisionedPacks: 0 })
    expect(state).toEqual(snapshot)
    history.get(`${kind}:${sku.id}`)!.packs = 200n
    history.get(`${kind}:${sku.id}`)!.cogsVnd = 16_000n
    expect(run().some(row => row.type === 'CLOSE_ONLINE_CHANNEL')).toBe(false)
    expect(decision).toMatchObject({ trialWeeks: 6, closedAfterTrial: false })
    if (forceOpen) {
      history.get(`${kind}:${sku.id}`)!.packs = 100n
      history.get(`${kind}:${sku.id}`)!.cogsVnd = 8000n
      state.channelsState!.companies[0].onlineChannels = [{ ...channel, status: 'CLOSED', closedWeek: state.round }]
      state.round++; previous.round++; state.techState!.companies[0].shop.week = state.round
      expect(run().some(row => row.type === 'OPEN_ONLINE_CHANNEL'), `ERROR T408-no-retrial seed=1 week=${state.round}`).toBe(false)
      expect(decision).toMatchObject({ openingRejection: 'unit-loss', forcedOpen: true })
    }
  })

  it.each(['gt-marketplace', 'gt-d2c'] as const)('ERROR T404-zero-surplus-%s seed=1 week=5: opens from provisioned forecast and buys one online week above GT cover', build => {
    const { content, state, sku, previous } = provisioningFixture()
    const snapshot = structuredClone(state)
    let decision: OnlinePolicyDecision | undefined
    const commands = channelPlayer(state, content, previous, build, { observe: row => { decision = row } })
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: build === 'gt-d2c' ? 'D2C' : 'MARKETPLACE' })
    expect(commands.filter(row => row.type === 'PLACE_PO')).toEqual([{ type: 'PLACE_PO', supplierId: 'online-stock', skuId: sku.id, qty: 100 }])
    expect(commands.some(row => row.type === 'SET_CHANNEL_MIX' && (row.d2cBps || row.marketplaceBps))).toBe(false)
    expect(decision).toEqual({ stockFit: expect.any(String), openingRejection: null, admittedSkus: [sku.id], provisionedPacks: 100, trialWeeks: 0, closedAfterTrial: false })
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
    expect(state).toEqual(snapshot)
    state.inventoryLots[0].qty = 400
    state.channelsState!.companies[0].onlineChannels = [{ companyId: 'player', kind: build === 'gt-d2c' ? 'D2C' : 'MARKETPLACE',
      status: 'OPEN', openedWeek: build === 'gt-d2c' ? 4 : 5, activationWeek: 5, closedWeek: null }]
    const arrived = channelPlayer(state, content, previous, build)
    const mix = arrived.find(row => row.type === 'SET_CHANNEL_MIX')!
    if (mix.type !== 'SET_CHANNEL_MIX') throw new Error('ERROR T404-arrival-mix seed=1 week=5')
    const bps = build === 'gt-d2c' ? mix.d2cBps : mix.marketplaceBps
    expect(Math.floor(400 * bps / 10_000)).toBeGreaterThan(0)
    let stock = 400
    for (let day = 0; day < 7; day++) stock -= Math.floor(stock * bps / 10_000)
    expect(stock).toBeGreaterThanOrEqual(300)
    expect(arrived.some(row => row.type === 'CLOSE_ONLINE_CHANNEL')).toBe(false)
    state.channelsState!.companies[0].onlineChannels = []
    state.inventoryLots[0].qty = 0
    content.suppliers[0].offers[0].unitCostVnd = sku.shelfPriceVnd * 2
    channelPlayer(state, content, previous, build, { observe: row => { decision = row } })
    expect(decision).toEqual({ stockFit: expect.any(String), openingRejection: 'unit-loss', admittedSkus: [], provisionedPacks: 0, trialWeeks: 0, closedAfterTrial: false })
  })

  it.each(['capacity', 'supplier-cost', 'history-cost'] as const)('ERROR T404-feasible-%s seed=1 week=5: refuses infeasible or newly losing provisioned stock, including with cheap old lots/history', constraint => {
    const { content, state, sku, previous } = provisioningFixture()
    const history: OnlinePolicyHistory = new Map()
    if (constraint === 'capacity') state.companies[0].warehouseCapacityUnits = 300 * sku.pack.capacityUnits
    else content.suppliers[0].offers[0].unitCostVnd = 500_000
    if (constraint === 'history-cost') history.set(`MARKETPLACE:${sku.id}`, { orders: 100n, packs: 100n,
      cogsVnd: 100_000n, newCustomers: 100n, firstDay: 22 })
    let decision: OnlinePolicyDecision | undefined
    const run = () => channelPlayer(state, content, previous, 'gt-marketplace', { history, observe: row => { decision = row } })
    expect(run().some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(decision).toEqual({ stockFit: expect.any(String), openingRejection: constraint === 'capacity' ? 'no-stock-fit' : 'unit-loss',
      admittedSkus: [], provisionedPacks: 0, trialWeeks: 0, closedAfterTrial: false })
    state.channelsState!.companies[0].onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN',
      openedWeek: 1, activationWeek: 1, closedWeek: null }]
    state.round = 7; previous.round = 6; state.techState!.companies[0].shop.week = 7
    expect(run()).toContainEqual({ type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(decision).toMatchObject({ admittedSkus: [], provisionedPacks: 0, trialWeeks: 6, closedAfterTrial: true })
  })

  it('ERROR T404-cash seed=1 week=5: setup and full provisioning must fit after due payables, wages and upkeep', () => {
    const { content, state, player, sku, previous } = provisioningFixture()
    const terms = content.channels!.onlineChannels.find(row => row.kind === 'D2C')!
    const wages = player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    const upkeep = state.techState!.companies[0].products.reduce((sum, row) => sum
      + content.tech!.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd, 0)
    const due = 10_000_000
    state.payables.push({ id: 'due', companyId: player.id, supplierId: 'online-stock', purchaseOrderId: 'old',
      dueDay: 35, amountVnd: due, outstandingVnd: due })
    const reserve = due + 2 * wages + upkeep + content.regions.find(row => row.id === player.regionId)!.weeklyRentVnd
    player.cash = reserve + terms.setupVnd + terms.weeklyFixedVnd! + 100 * 1000 - 1
    let decision: OnlinePolicyDecision | undefined
    const run = () => channelPlayer(state, content, previous, 'gt-d2c', { observe: row => { decision = row } })
    expect(run().some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(decision).toEqual({ stockFit: expect.any(String), openingRejection: 'cash', admittedSkus: [], provisionedPacks: 0, trialWeeks: 0, closedAfterTrial: false })
    player.cash++
    const commands = run()
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    expect(commands).toContainEqual({ type: 'PLACE_PO', supplierId: 'online-stock', skuId: sku.id, qty: 100 })
    const procurement = commands.reduce((sum, row) => sum + (row.type === 'PLACE_PO' ? row.qty * 1000 : 0), 0)
    expect(player.cash - procurement - terms.setupVnd - terms.weeklyFixedVnd!).toBe(reserve)
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
  })

  it('ERROR T404-close seed=1 week=7..8: closes without online stock targets and does not order them next week', () => {
    const { content, state, sku, previous } = provisioningFixture()
    state.round = 7; previous.round = 6; state.techState!.companies[0].shop.week = 7
    const channels = state.channelsState!.companies[0]
    channels.onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    let decision: OnlinePolicyDecision | undefined
    const run = () => channelPlayer(state, content, previous, 'gt-marketplace', { observe: row => { decision = row } })
    expect(run()).toContainEqual({ type: 'PLACE_PO', supplierId: 'online-stock', skuId: sku.id, qty: 100 })
    sku.shelfPriceVnd = 1
    const closed = run()
    expect(closed).toContainEqual({ type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(closed.filter(row => row.type === 'PLACE_PO')).toEqual([])
    expect(decision).toMatchObject({ provisionedPacks: 0, admittedSkus: [] })
    channels.onlineChannels[0].status = 'CLOSED'; channels.onlineChannels[0].closedWeek = 7
    state.round = 8; previous.round = 7; state.techState!.companies[0].shop.week = 8
    expect(run().filter(row => row.type === 'PLACE_PO' || row.type === 'OPEN_ONLINE_CHANNEL')).toEqual([])
    expect(decision).toEqual({ stockFit: expect.any(String), openingRejection: 'unit-loss', provisionedPacks: 0, admittedSkus: [], trialWeeks: 0, closedAfterTrial: false })
  })

  it('ERROR T398-surplus seed=1 week=5: seven daily allocations and incoming stock cannot consume GT commitments or forward cover', () => {
    const { content, state, player, sku, previous } = fixture('C19')
    const supplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === sku.id))!
    state.purchaseOrders.push({ id: 'incoming', companyId: player.id, supplierId: supplier.id, skuId: sku.id,
      qty: 500, unitCostVnd: 1000, placedDay: 28, etaDay: 29, payableId: null })
    state.inventoryLots.push({ ...state.inventoryLots[0], id: 'expired', qty: 1000, expiryDay: 28 })
    const snapshot = structuredClone(state)
    const commands = channelPlayer(state, content, previous, 'gt-marketplace')
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.some(row => row.type === 'OPEN_RETAIL_SITE' || row.type === 'SET_GT_DELIVERY_LIMIT'
      || (row.type === 'OPEN_ONLINE_CHANNEL' && row.kind === 'D2C'))).toBe(false)
    const mix = commands.find(row => row.type === 'SET_CHANNEL_MIX' && row.skuId === sku.id)!
    expect(mix.type).toBe('SET_CHANNEL_MIX')
    if (mix.type !== 'SET_CHANNEL_MIX') throw new Error('ERROR T398-missing-mix seed=1 week=5')
    expect(mix.marketplaceBps).toBeGreaterThan(0)
    expect(mix).toMatchObject({ ownedStoreBps: 0, d2cBps: 0, gtBps: 10_000 - mix.marketplaceBps })
    let stock = 10_500, online = 0
    const cover = 2 * 100
    for (let day = 1; day <= 7; day++) {
      const allocated = Math.floor(stock * mix.marketplaceBps / 10_000)
      stock -= allocated; online += allocated
      expect(stock).toBeGreaterThanOrEqual(100 + cover)
    }
    expect(online).toBeLessThanOrEqual(10_000 - 100 - cover)
    expect(state).toEqual(snapshot)
    state.inventoryLots = [state.inventoryLots[0]]
    state.inventoryLots[0].qty = 100 + cover
    state.channelsState!.companies[0].channelMix = [{ skuId: sku.id, gtBps: 5000, ownedStoreBps: 0, marketplaceBps: 5000, d2cBps: 0 }]
    expect(channelPlayer(state, content, previous, 'gt-marketplace')).toContainEqual({ type: 'SET_CHANNEL_MIX', skuId: sku.id,
      gtBps: 10_000, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 0 })
    state.inventoryLots[0].qty = 10_000; state.inventoryLots[0].expiryDay = 35
    expect(channelPlayer(state, content, previous, 'gt-marketplace').filter(row => row.type === 'SET_CHANNEL_MIX'))
      .toEqual([expect.objectContaining({ marketplaceBps: 0 })])
  })

  it('ERROR T398-d2c seed=1 week=5: needs observed profitable fulfilment, real rights and enough weeks to recover setup', () => {
    const { content, state, previous } = fixture('C19')
    const opening = () => channelPlayer(state, content, previous, 'gt-d2c').filter(row => row.type === 'OPEN_ONLINE_CHANNEL')
    expect(opening()).toEqual([{ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' }])
    expect(validateCommands(state, 'player', channelPlayer(state, content, previous, 'gt-d2c'), content, config).rejected).toEqual([])
    const crm = state.techState!.companies[0].products.find(row => row.familyId === 'crm')!
    crm.suspendedFromWeek = 5
    expect(opening()).toEqual([])
    crm.suspendedFromWeek = null
    expect(channelPlayer(state, content, undefined, 'gt-d2c').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(channelPlayer(state, content, { ...previous, companyId: 'rival' }, 'gt-d2c').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    const terms = content.channels!.onlineChannels.find(row => row.kind === 'D2C')!
    terms.fulfilment.returnRateBps = 10_000
    expect(opening()).toEqual([])
    terms.fulfilment.returnRateBps = 200
    terms.fulfilment.sellerShippingPerOrderVnd = null
    expect(opening()).toEqual([])
    terms.fulfilment.sellerShippingPerOrderVnd = 16_000
    state.round = 51; previous.round = 50
    state.techState!.companies[0].shop.week = 51
    expect(opening()).toEqual([])
    state.round = 52; previous.round = 51
    state.techState!.companies[0].shop.week = 52
    expect(opening()).toEqual([])
    const cheap = fixture()
    expect(channelPlayer(cheap.state, cheap.content, cheap.previous, 'gt-d2c').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
  })

  it('ERROR T398-eligibility seed=1 week=5: marketplace needs eligible stock and C05 requires LARGE', () => {
    const { content, state, sku, previous } = fixture('C05')
    sku.shelfPriceVnd *= 10 // Isolate eligibility from the separate production basket payback gate.
    expect(channelPlayer(state, content, previous, 'gt-marketplace')).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    const eligibility = content.channels!.onlineSkuEligibility.filter(row => row.categoryId === 'C05')
    eligibility.forEach(row => { row.packClass = 'STANDARD' })
    expect(channelPlayer(state, content, previous, 'gt-marketplace').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    eligibility.forEach(row => { row.packClass = 'LARGE'; row.onlineAllowed = false })
    expect(channelPlayer(state, content, previous, 'gt-marketplace').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
  })

  it('ERROR T398-replenishment seed=1 week=5: recent fulfilled online demand reaches the extra stock target once', () => {
    const { content, state, sku, previous } = fixture('C19')
    state.inventoryLots[0].qty = 0
    const channels = state.channelsState!.companies[0]
    channels.onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    const quantities = () => channelPlayer(state, content, previous, 'gt-marketplace')
      .reduce((sum, row) => sum + (row.type === 'PLACE_PO' && row.skuId === sku.id ? row.qty : 0), 0)
    const baseline = quantities()
    channels.onlineOrders = [{ id: 'delivered', companyId: 'player', kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'DELIVERED',
      cohortId: 'unused', demandOriginId: 'unused', lines: [{ skuId: sku.id, qty: 500, unitPriceVnd: sku.shelfPriceVnd }],
      allocations: [{ lotId: state.inventoryLots[0].id, skuId: sku.id, qty: 500 }],
      placedDay: 23, dispatchedDay: 23, deliveredDay: 25, refusedDay: null, returnedDay: null,
      grossVnd: 500 * sku.shelfPriceVnd, recognizedRevenueVnd: 500 * sku.shelfPriceVnd,
      fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
      settlement: { dueDay: 32, amountVnd: 500 * sku.shelfPriceVnd, outstandingVnd: 0 } }]
    expect(quantities()).toBeGreaterThan(baseline)
    channels.onlineOrders[0].deliveredDay = 21
    expect(quantities()).toBe(baseline)
    channels.onlineOrders[0].deliveredDay = 25
    channels.onlineOrders[0].status = 'RETURNED'
    expect(quantities()).toBe(baseline)
  })

  it('ERROR T401-admission seed=1 week=5: excludes the losing SKU without poisoning profitable offers in either kind', () => {
    for (const build of ['gt-marketplace', 'gt-d2c'] as const) {
      const { content, state, sku, previous } = fixture('C18')
      const losing = content.skus.find(row => row.categoryId === 'C18' && row.id !== sku.id && row.shelfPriceVnd < 10_000)!
      state.inventoryLots.push({ ...state.inventoryLots[0], id: 'negative', skuId: losing.id, qty: 10_000, unitCostVnd: 152 })
      previous.clusterSku[0].shelfSold = 1000
      previous.clusterSku.push({ ...previous.clusterSku[0], skuId: losing.id, shelfSold: 1000 })
      const commands = channelPlayer(state, content, previous, build)
      expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: build === 'gt-d2c' ? 'D2C' : 'MARKETPLACE' })
      expect(commands.filter(row => row.type === 'SET_ONLINE_PRICE').map(row => row.skuId)).not.toContain(losing.id)
      expect(commands.some(row => row.type === 'SET_CHANNEL_MIX' && row.skuId === losing.id
        && (row.marketplaceBps > 0 || row.d2cBps > 0))).toBe(false)
      if (build === 'gt-marketplace') expect(commands).toContainEqual(expect.objectContaining({ type: 'SET_CHANNEL_MIX', skuId: sku.id, marketplaceBps: expect.any(Number) }))
    }
  })

  it('ERROR T404-stock-forecast seed=1 week=5: hypothetical provisioned demand drives payback, not current stock or warehouse capacity', () => {
    const { content, state, sku, previous } = fixture('C19')
    content.techOperatingBases = undefined
    const terms = content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    terms.platformFeeBps = 0
    terms.fulfilment = { ...terms.fulfilment, packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnRateBps: 0 }
    terms.weeklyFixedVnd = 200_000
    sku.shelfPriceVnd = 100; state.inventoryLots[0].unitCostVnd = 0
    content.suppliers.forEach(supplier => supplier.offers.forEach(offer => { if (offer.skuId === sku.id) offer.unitCostVnd = 0 }))
    previous.clusterSku[0].shelfSold = 3000
    const bps = Math.floor((10_000 - 100 - 6000) * 10_000 / (7 * 10_000))
    expect(Math.floor((10_000 - 100 - 6000) * bps / 10_000) * 7 * 100).toBeLessThan(200_000)
    expect(channelPlayer(state, content, previous, 'gt-marketplace')).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    state.inventoryLots[0].qty = 7000
    state.companies[0].cash = 10_000_000_000
    state.companies[0].warehouseCapacityUnits *= 100
    expect(channelPlayer(state, content, previous, 'gt-marketplace')).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
  })

  it('ERROR T401-history seed=1 week=5: own finalized baskets, new/repeat fees and actual snapshot COGS replace the cold-start basket', () => {
    const { content, state, sku, previous } = fixture('C05')
    content.techOperatingBases = undefined
    const terms = content.channels!.onlineChannels.find(row => row.kind === 'D2C')!
    if (terms.kind !== 'D2C') throw new Error('ERROR T401-terms seed=1 week=5')
    terms.setupVnd = 0; terms.weeklyFixedVnd = 150; terms.paymentFeeBps = 0
    terms.fulfilment = { ...terms.fulfilment, packingPerOrderVnd: 70, sellerShippingPerOrderVnd: 0,
      newCustomerMarketingPerOrderVnd: 70, returnRateBps: 0 }
    sku.shelfPriceVnd = 100; state.inventoryLots[0].unitCostVnd = 900
    const history: OnlinePolicyHistory = new Map()
    const orders = [70, 0].map((marketingVnd, index) => ({ id: `history${index}`, companyId: 'player', kind: 'D2C' as const,
      payment: 'PREPAID' as const, status: 'DELIVERED' as const, cohortId: `private${index}`, demandOriginId: `private${index}`,
      lines: [{ skuId: sku.id, qty: 4, unitPriceVnd: 100 }], allocations: [{ lotId: `snapshot${index}`, skuId: sku.id, qty: 4 }],
      transitLots: [{ ...state.inventoryLots[0], id: `snapshot${index}`, qty: 4, unitCostVnd: 50, costRemainderVnd: 0,
        owner: { kind: 'COMPANY' as const, companyId: 'player' },
        location: { kind: 'WAREHOUSE' as const, companyId: 'player', regionId: 'industrial' } }],
      placedDay: 22, dispatchedDay: 22, deliveredDay: 24, refusedDay: null, returnedDay: null, grossVnd: 400, recognizedRevenueVnd: 400,
      fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 70, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd },
      settlement: { dueDay: 24, amountVnd: 400, outstandingVnd: 0 } }))
    orders.forEach(order => Object.defineProperty(order, 'cohortId', { get: () => { throw new Error('ERROR T401-cohort seed=1 week=5') } }))
    recordOnlineHistory(history, orders)
    expect(history.get(`D2C:${sku.id}`)).toMatchObject({ orders: 2n, packs: 8n, cogsVnd: 400n, newCustomers: 1n })
    expect(channelPlayer(state, content, previous, 'gt-d2c').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(channelPlayer(state, content, previous, 'gt-d2c', { history })).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    history.get(`D2C:${sku.id}`)!.newCustomers = 2n
    expect(channelPlayer(state, content, previous, 'gt-d2c', { history }).some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    history.get(`D2C:${sku.id}`)!.newCustomers = 1n
    history.get(`D2C:${sku.id}`)!.cogsVnd = 4000n
    expect(channelPlayer(state, content, previous, 'gt-d2c', { history }).some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    history.clear(); state.channelsState!.companies[0].onlineOrders = orders
    expect(channelPlayer(state, content, previous, 'gt-d2c')).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    recordOnlineHistory(history, orders)
    terms.weeklyFixedVnd = 199
    terms.fulfilment = { ...terms.fulfilment, packingPerOrderVnd: 0, newCustomerMarketingPerOrderVnd: 0,
      returnHandlingPerOrderVnd: 0, returnRateBps: 5000 }
    expect(channelPlayer(state, content, previous, 'gt-d2c', { history })).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    terms.fulfilment.returnRateBps = 10_000
    expect(channelPlayer(state, content, previous, 'gt-d2c', { history }).some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
  })

  it('ERROR T401-admin seed=1 week=5: includes applicable admin workload and cost reductions before admitting a marginal SKU', () => {
    const { content, state, sku, previous } = fixture('C19')
    const terms = content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    terms.platformFeeBps = 0; terms.weeklyFixedVnd = 1
    terms.fulfilment = { ...terms.fulfilment, packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnRateBps: 0 }
    sku.shelfPriceVnd = 2400; state.inventoryLots[0].unitCostVnd = 0
    content.techOperatingBases!.adminMinutesPerOrder = 10
    content.techOperatingBases!.variableAdminVndPerMinute = 500
    // Remove vendor bonuses to isolate RPA's workload reduction.
    content.tech!.vendors.forEach(vendor => vendor.thresholds.forEach(threshold => { threshold.enabled = false }))
    expect(channelPlayer(state, content, previous, 'gt-marketplace').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    const product = content.tech!.products.find(row => row.familyId === 'rpa' && row.enabled)!
    const family = content.tech!.families.find(row => row.id === 'rpa')!
    state.techState!.companies[0].products = state.techState!.companies[0].products.filter(row => row.familyId !== 'tms')
    state.techState!.companies[0].products.push({ productId: product.id, familyId: 'rpa', vendorId: product.vendorId, stars: 2,
      equipped: true, purchasePaymentsVnd: [family.basePriceVnd, family.basePriceVnd * 2],
      lastUpkeepWeek: 4, suspendedFromWeek: null, arrears: [] })
    expect(channelPlayer(state, content, previous, 'gt-marketplace')).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
  })

  it('ERROR T401-active seed=1 week=5..7: zeros a newly losing SKU, then closes when no continuing offer pays fixed fees', () => {
    const { content, state, sku, previous } = fixture('C18')
    const other = content.skus.find(row => row.categoryId === 'C18' && row.id !== sku.id && row.shelfPriceVnd > 10_000)!
    state.inventoryLots.push({ ...state.inventoryLots[0], id: 'other', skuId: other.id, unitCostVnd: 1000 })
    previous.clusterSku.push({ ...previous.clusterSku[0], skuId: other.id })
    const channels = state.channelsState!.companies[0]
    channels.onlineChannels = [{ kind: 'MARKETPLACE', companyId: 'player', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
    channels.channelMix = [sku, other].map(row => ({ skuId: row.id, gtBps: 9000, ownedStoreBps: 0, marketplaceBps: 1000, d2cBps: 0 }))
    sku.shelfPriceVnd = 1
    const first = channelPlayer(state, content, previous, 'gt-marketplace')
    expect(first).toContainEqual({ type: 'SET_CHANNEL_MIX', skuId: sku.id, gtBps: 10_000, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 0 })
    expect(first.some(row => row.type === 'CLOSE_ONLINE_CHANNEL')).toBe(false)
    expect(validateCommands(state, 'player', first, content, config).rejected).toEqual([])
    state.round = 7; previous.round = 6; state.techState!.companies[0].shop.week = 7
    other.shelfPriceVnd = 1
    const next = channelPlayer(state, content, previous, 'gt-marketplace')
    expect(next).toContainEqual({ type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(next.filter(row => row.type === 'SET_CHANNEL_MIX').every(row => row.marketplaceBps === 0)).toBe(true)
    expect(next.findIndex(row => row.type === 'CLOSE_ONLINE_CHANNEL')).toBeGreaterThan(next.findIndex(row => row.type === 'SET_CHANNEL_MIX'))
    expect(validateCommands(state, 'player', next, content, config).rejected).toEqual([])
  })

  it('ERROR T401-sunk-setup seed=1 week=51: continuation covers fixed fees without recovering setup again', () => {
    const { content, state, previous } = fixture('C19')
    state.round = 51; previous.round = 50; previous.clusterSku[0].shelfSold = 20
    state.techState!.companies[0].shop.week = 51
    expect(channelPlayer(state, content, previous, 'gt-d2c').some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    state.channelsState!.companies[0].onlineChannels = [{ kind: 'D2C', companyId: 'player', status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null }]
    const commands = channelPlayer(state, content, previous, 'gt-d2c')
    expect(commands.some(row => row.type === 'CLOSE_ONLINE_CHANNEL')).toBe(false)
    expect(commands.some(row => row.type === 'SET_CHANNEL_MIX' && row.d2cBps > 0)).toBe(true)
  })

  it.each(['no-tech', 'unit-loss', 'no-demand', 'no-stock-fit', 'payback', 'cash'] as const)(
    'ERROR T408-rejection-%s seed=1 week=5: records the first failing opening term', reason => {
      const { content, state, sku, previous } = provisioningFixture()
      if (reason === 'no-tech') state.techState!.companies[0].products.find(row => row.familyId === 'crm')!.suspendedFromWeek = 5
      if (reason === 'unit-loss') { sku.shelfPriceVnd = 1; previous.clusterSku[0].shelfSold = 0 }
      if (reason === 'no-demand') previous.clusterSku[0].shelfSold = 0
      if (reason === 'no-stock-fit') state.companies[0].warehouseCapacityUnits = 300 * sku.pack.capacityUnits
      if (reason === 'payback') content.channels!.onlineChannels.find(row => row.kind === 'D2C')!.weeklyFixedVnd = 100_000_000
      if (reason === 'cash' || reason === 'no-tech') state.companies[0].cash = 0
      let decision: OnlinePolicyDecision | undefined
      channelPlayer(state, content, previous, 'gt-d2c', { observe: row => { decision = row } })
      expect(decision, `ERROR T408-${reason} seed=1 week=5`).toEqual({ stockFit: expect.any(String), openingRejection: reason,
        admittedSkus: [], provisionedPacks: 0, trialWeeks: 0, closedAfterTrial: false })
    })

  it('ERROR T408-legacy seed=1 week=5: diagnostic does not change other builds', () => {
    const state = initial(); state.round = 5; portfolio(state); sign(state)
    for (const build of [undefined, 'gt-only', 'gt-owned', 'cluster-chain', 'hybrid'] as const) {
      const content = structuredClone(beta), expected = channelPlayer(state, content, undefined, build)
      content.channels!.onlineChannels.forEach(row => { row.fulfilment.packingPerOrderVnd = 1_000_000_000 })
      expect(channelPlayer(state, content, undefined, build, { forceOpen: true,
        observe: () => { throw new Error('ERROR T408-legacy-observe seed=1 week=5') } })).toEqual(expected)
    }
  })

  it('ERROR T398-online-public seed=1 week=5: isolated modes ignore hidden demand and rival finances', () => {
    const { content, state, previous } = fixture('C19')
    const expected = channelPlayer(state, content, previous, 'gt-d2c')
    const hidden = () => { throw new Error('ERROR T398-private-read seed=1 week=5') }
    for (const key of ['cohorts', 'market', 'events', 'onlineReach']) Object.defineProperty(content, key, { get: hidden })
    for (const key of ['marketCarry', 'marketMemory', 'researchState', 'riskState', 'publicSignals', 'recentSales']) {
      Object.defineProperty(state, key, { get: hidden })
    }
    state.companies.push({ ...state.companies[0], id: 'rival', profile: 'COST_LEADER' })
    Object.defineProperty(state.companies[1], 'cash', { get: hidden })
    expect(channelPlayer(state, content, previous, 'gt-d2c')).toEqual(expected)
  })
})

describe('H01 channelPlayer (policy units only; no match resolver)', () => {
  it('ERROR channel-legacy seed=1 week=1: returns the unchanged baseline without channel state/content', () => {
    const content = loadContent('an-phu-m1'), state = initial(content)
    expect(channelPlayer(state, content)).toEqual(playerCommands(state, content))
    expect(channelPlayer({ ...initial(), channelsState: undefined }, beta)).toEqual(playerCommands(initial(), beta))
  })

  it('ERROR channel-public seed=1 week=1: is deterministic, pure and ignores hidden demand and rival private state', () => {
    const state = initial(), snapshot = structuredClone(state), content = structuredClone(beta)
    const first = channelPlayer(state, content)
    expect(channelPlayer(state, content)).toEqual(first)
    expect(state).toEqual(snapshot)
    expect(content).toEqual(beta)
    const hidden = () => { throw new Error('Hidden information was read') }
    for (const key of ['cohorts', 'market', 'events', 'eventRules', 'onlineReach']) Object.defineProperty(content, key, { get: hidden })
    for (const key of ['marketCarry', 'marketMemory', 'researchState', 'riskState', 'publicSignals', 'recentSales']) {
      Object.defineProperty(state, key, { get: hidden })
    }
    state.companies.push({ ...state.companies[0], id: 'rival', profile: 'COST_LEADER' })
    Object.defineProperty(state.companies[1], 'cash', { get: hidden })
    const rivalTech = { ...state.techState!.companies[0], companyId: 'rival' }
    Object.defineProperty(rivalTech, 'products', { get: hidden })
    state.techState!.companies.push(rivalTech)
    const rivalChannels = { ...state.channelsState!.companies[0], companyId: 'rival' }
    Object.defineProperty(rivalChannels, 'retailSites', { get: hidden })
    state.channelsState!.companies.push(rivalChannels)
    expect(channelPlayer(state, content)).toEqual(first)
  })

  it('ERROR channel-tech-first seed=1 week=1: buys first ACTIVE families directly and focuses a needed upgrade, not TMS directly', () => {
    const commands = policy(initial())
    expect(commands.filter(row => row.type === 'BUY_DIRECT_ACTIVE')).toEqual([
      expect.objectContaining({ productId: expect.stringMatching(/_dms$/), equip: true }),
      expect.objectContaining({ productId: expect.stringMatching(/_erp$/), equip: true }),
    ])
    expect(commands.filter(row => row.type === 'SET_TECH_FOCUS')).toHaveLength(1)
    expect(commands.some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
  })

  it('ERROR channel-tech-upgrade seed=1 week=5: repurchases offered two-star upgrades and waits for locked rights', () => {
    const state = initial(); state.round = 5
    const tech = portfolio(state, 1)
    tech.products.forEach((row, index) => {
      tech.shop.offers[index] = { status: 'AVAILABLE', offerId: `upgrade_${index}`, slot: index + 1, generatedWeek: 5,
        refreshIndex: 0, productId: row.productId, targetStars: 2,
        priceVnd: beta.tech!.families.find(family => family.id === row.familyId)!.basePriceVnd * 2 }
    })
    const commands = policy(state)
    expect(commands.filter(row => row.type === 'BUY_OFFER')).toHaveLength(3)
    expect(commands.some(row => row.type === 'BUY_DIRECT_ACTIVE' || row.type === 'OPEN_RETAIL_SITE')).toBe(false)
  })

  it('ERROR channel-tech-shop seed=1 week=1: buys an offered passive TMS and never buys another vendor instead of upgrading', () => {
    const state = initial(), tech = state.techState!.companies[0]
    const product = beta.tech!.products.find(row => row.familyId === 'tms')!
    tech.shop.offers[1] = { status: 'AVAILABLE', offerId: 'tms_offer', slot: 2, generatedWeek: 1, refreshIndex: 0,
      productId: product.id, targetStars: 1, priceVnd: beta.tech!.families.find(row => row.id === 'tms')!.basePriceVnd }
    expect(policy(state)).toContainEqual({ type: 'BUY_OFFER', offerId: 'tms_offer', equip: true })
    portfolio(state, 1)
    const other = beta.tech!.products.find(row => row.familyId === 'tms' && row.id !== tech.products[2].productId)!
    tech.shop.offers[1] = { ...tech.shop.offers[1], productId: other.id }
    expect(policy(state).some(row => row.type === 'BUY_OFFER')).toBe(false)
  })

  it('ERROR channel-site seed=1 week=5: opens exactly one affordable regional site after all three active gates', () => {
    const content = structuredClone(beta)
    // Isolate store activation/downgrade from independently available online mixes.
    content.channels!.onlineSkuEligibility.forEach(row => { row.onlineAllowed = false })
    const state = initial(content); state.round = 5; portfolio(state)
    const site = content.channels!.retailSites.find(row => row.regionId === 'industrial')!
    const commands = policy(state, content)
    expect(commands.filter(row => row.type === 'OPEN_RETAIL_SITE')).toEqual([
      { type: 'OPEN_RETAIL_SITE', siteId: site.id, maxWeeklyRentVnd: site.weeklyRentVnd },
    ])
    expect(commands.some(row => row.type === 'SET_CHANNEL_MIX')).toBe(false)
    sign(state, 5)
    expect(policy(state, content).some(row => row.type === 'OPEN_RETAIL_SITE' || row.type === 'SET_CHANNEL_MIX')).toBe(false)
    state.round = 6; state.techState!.companies[0].shop.week = 6
    state.techState!.companies[0].products.forEach(row => { row.suspendedFromWeek = 6 })
    const mixes = policy(state, content).filter(row => row.type === 'SET_CHANNEL_MIX')
    expect(mixes.length).toBeGreaterThan(0)
    expect(mixes.every(row => row.ownedStoreBps === 5000 && row.gtBps === 5000 && row.marketplaceBps === 0 && row.d2cBps === 0)).toBe(true)
  })

  it('ERROR channel-site-gates seed=1 week=5: respects suspension, staffing, handling, undefined staff, funds and last week', () => {
    for (const gate of ['suspended', 'staff', 'handling', 'undefined-staff', 'funds', 'last-week'] as const) {
      const state = initial(), content = structuredClone(beta); state.round = 5; portfolio(state)
      if (gate === 'suspended') state.techState!.companies[0].products[0].suspendedFromWeek = 5
      if (gate === 'staff') state.companies[0].workforce = state.companies[0].workforce.filter(row => row.role !== 'sales')
      if (gate === 'handling') content.channels!.retailSites.forEach(row => { row.permittedHandling = ['frozen'] })
      if (gate === 'undefined-staff') content.channels!.retailSites.forEach(row => { delete row.staffRequired })
      if (gate === 'funds') state.companies[0].cash = 0
      if (gate === 'last-week') { state.round = 52; state.techState!.companies[0].shop.week = 52 }
      expect(policy(state, content).some(row => row.type === 'OPEN_RETAIL_SITE'), gate).toBe(false)
    }
  })

  it('ERROR channel-affordability seed=1 week=1: reserves due payables, baseline POs and recurring costs before investments', () => {
    const state = initial(), player = state.companies[0]
    const wages = player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    state.payables.push({ id: 'due', companyId: player.id, supplierId: 'wages', purchaseOrderId: 'due',
      dueDay: 7, amountVnd: 100_000_000, outstandingVnd: 100_000_000 })
    player.cash = 100_000_000 + 2 * wages + beta.regions.find(row => row.id === player.regionId)!.weeklyRentVnd
    expect(policy(state).some(row => row.type.startsWith('BUY_'))).toBe(false)
    const dms = beta.tech!.families.find(row => row.id === 'dms')!
    player.cash += mulDivFloor(dms.basePriceVnd, beta.tech!.rules.directFirstActivePriceBps, 10_000)
    expect(policy(state).some(row => row.type.startsWith('BUY_'))).toBe(false)
    player.cash += dms.stars[0].weeklyFeeVnd
    expect(policy(state).filter(row => row.type === 'BUY_DIRECT_ACTIVE')).toHaveLength(1)
    expect(policy(state).filter(row => row.type === 'PLACE_PO')).toEqual([])
  })

  it('ERROR channel-unresolved seed=1 week=1: reports explicit unresolved marketplace blockers without filling null costs', () => {
    const content = unresolvedCatalogue(), snapshot = structuredClone(content), state = initial(content)
    const commands = policy(state, content)
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    expect(commands.some(row => row.type === 'SET_ONLINE_PRICE')).toBe(false)
    const skuId = content.channels!.onlineSkuEligibility.find(row => row.categoryId === 'C07' && row.onlineAllowed)!.skuId
    const rejected = validateCommands(state, 'player', [
      { type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' },
      { type: 'SET_CHANNEL_MIX', skuId, gtBps: 5000, ownedStoreBps: 0, marketplaceBps: 5000, d2cBps: 0 },
    ], content, config).rejected
    expect(rejected.map(row => row.reason)).toEqual([
      expect.stringContaining('Unresolved online content: weeklyFixedVnd'),
      expect.stringContaining('Online fulfilment content is unresolved'),
    ])
    expect(content).toEqual(snapshot)
    expect(beta.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!.weeklyFixedVnd).toBe(200_000)
  })

  it('ERROR channel-partial-online seed=1 week=5: unresolved fulfilment rejects online mix without suppressing the store mix', () => {
    const content = unresolvedCatalogue(), state = initial(content); state.round = 5; portfolio(state); sign(state)
    content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!.weeklyFixedVnd = 200
    const commands = channelPlayer(state, content)
    const checked = validateCommands(state, 'player', commands, content, config)
    expect(checked.accepted.some(row => row.command.type === 'OPEN_ONLINE_CHANNEL')).toBe(true)
    const storeMixes = checked.accepted.filter(row => row.command.type === 'SET_CHANNEL_MIX')
    expect(storeMixes.length).toBeGreaterThan(0)
    expect(storeMixes.every(row => row.command.type === 'SET_CHANNEL_MIX' && row.command.ownedStoreBps === 5000
      && row.command.gtBps === 5000 && row.command.marketplaceBps === 0 && row.command.d2cBps === 0)).toBe(true)
    expect(checked.rejected.length).toBeGreaterThan(0)
    expect(checked.rejected.every(row => row.command.type === 'SET_CHANNEL_MIX'
      && row.reason.includes('Online fulfilment content is unresolved'))).toBe(true)
  })

  it('ERROR channel-existing-unresolved seed=1 week=5: preserves store allocation but cannot spend unknown online fixed costs', () => {
    const content = unresolvedCatalogue(), state = initial(content); state.round = 5; portfolio(state); sign(state)
    state.channelsState!.companies[0].onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN',
      openedWeek: 1, activationWeek: 1, closedWeek: null }]
    const commands = channelPlayer(state, content), checked = validateCommands(state, 'player', commands, content, config)
    expect(commands.some(row => row.type === 'PLACE_PO' || row.type.startsWith('BUY_'))).toBe(false)
    expect(checked.accepted.some(row => row.command.type === 'SET_CHANNEL_MIX' && row.command.ownedStoreBps > 0)).toBe(true)
    expect(checked.rejected.length).toBeGreaterThan(0)
    expect(checked.rejected.every(row => row.command.type === 'SET_CHANNEL_MIX'
      && row.reason.includes('Online fulfilment content is unresolved'))).toBe(true)
  })

  it('ERROR channel-marketplace seed=1 week=5: when terms are supplied, opens, prices eligible SKUs and sets shared channel mixes', () => {
    const content = resolvedCatalogue(), state = initial(content); state.round = 5
    portfolio(state); sign(state)
    const commands = policy(state, content)
    expect(commands).toContainEqual({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    const eligible = content.channels!.onlineSkuEligibility.filter(row => row.categoryId === 'C07' && row.onlineAllowed)
    const prices = commands.filter(row => row.type === 'SET_ONLINE_PRICE')
    expect(prices.map(row => row.skuId)).toEqual(eligible.map(row => row.skuId))
    for (const price of prices) expect(price.priceVnd).toBe(content.skus.find(row => row.id === price.skuId)!.shelfPriceVnd)
    for (const mix of commands.filter(row => row.type === 'SET_CHANNEL_MIX')) {
      expect(mix.gtBps + mix.ownedStoreBps + mix.marketplaceBps + mix.d2cBps).toBe(10_000)
      expect(mix).toMatchObject(eligible.some(row => row.skuId === mix.skuId)
        ? { gtBps: 3334, ownedStoreBps: 3333, marketplaceBps: 3333, d2cBps: 0 }
        : { gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 })
    }
    const own = state.channelsState!.companies[0]
    own.onlineChannels = [{ companyId: 'player', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 5, activationWeek: 5, closedWeek: null }]
    own.onlinePrices = prices.map(({ type: _type, ...row }) => row)
    own.channelMix = commands.filter(row => row.type === 'SET_CHANNEL_MIX').map(({ type: _type, ...row }) => row)
    expect(policy(state, content).some(row => row.type === 'OPEN_ONLINE_CHANNEL' || row.type === 'SET_ONLINE_PRICE' || row.type === 'SET_CHANNEL_MIX')).toBe(false)
    expect(MatchStateSchema.safeParse(state).success).toBe(true)
  })
})
