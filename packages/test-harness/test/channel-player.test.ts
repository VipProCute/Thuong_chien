import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { CommandSchema, MatchStateSchema, mulDivFloor, type Content, type MatchState, type TechOwnedProduct } from '@tc/contracts'
import { createInitialState, startMatch, validateCommands } from '@tc/sim-core'
import { channelPlayer } from '../src/channel-player.ts'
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
