import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { OnlineOrderSchema, type MatchState, type TechOwnedProduct } from '@tc/contracts'
import { createInitialState, resolveWeek, roundCommands, startMatch, validateCommands } from '@tc/sim-core'
import { channelPlayer } from '../src/channel-player.ts'
import { servicePlayer } from '../src/service-player.ts'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import { experimentContent } from '../src/experiments/beta-common.ts'
import { arms, createExperiment, paybackWeek, runChannelArm, smallOrderEvidence, summarizeChannels } from '../src/experiments/beta-channels.ts'

const beta = experimentContent(loadContent('an-phu-beta'))
const config = matchConfig(1, beta, BETA_PRESET.model, 'utility-v3', 'off', 'neutral', 'integer', 'v2', 52)
function ready(content = beta): MatchState {
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  state.round = 5; state.companies[0].cash = 1_000_000_000
  const tech = state.techState!.companies[0]
  tech.shop.week = 5
  tech.everOwnedActiveFamilies = ['dms', 'erp']
  tech.products = (['dms', 'erp', 'tms', 'crm'] as const).map(familyId => {
    const product = content.tech!.products.find(row => row.familyId === familyId && row.enabled)!
    const family = content.tech!.families.find(row => row.id === familyId)!
    return { productId: product.id, familyId, vendorId: product.vendorId, stars: 2, equipped: true,
      purchasePaymentsVnd: [family.basePriceVnd, family.basePriceVnd * 2], lastUpkeepWeek: 4,
      suspendedFromWeek: null, arrears: [] } satisfies TechOwnedProduct
  })
  return state
}

describe('T341 paired channel experiment', () => {
  it('ERROR selection seed=1 week=0: selects four offered categories and rejects invalid options', () => {
    const experiment = createExperiment({}, beta)
    expect(experiment.seats.map(row => row.categoryId)).toEqual(['C10', 'C11', 'C15', 'C07'])
    expect(experiment.seeds).toEqual([1])
    expect(createExperiment({ seeds: 2, seedFrom: 3, seats: [experiment.seats[0].id] }, beta).seeds).toEqual([3, 4])
    for (const input of [{ seeds: 0 }, { seedFrom: 0xffff_ffff, seeds: 2 }, { seats: ['missing'] },
      { seats: [experiment.seats[0].id, experiment.seats[0].id] }]) expect(() => createExperiment(input, beta)).toThrow()
  })

  it('ERROR arms seed=1 week=5: same pricing, service and prerequisite policy; only channel commands differ on the same funded state', () => {
    const content = beta, state = ready(content), snapshot = structuredClone(state)
    const commands = arms.map(arm => channelPlayer(state, content, undefined, arm))
    const nonChannel = (rows: typeof commands[number]) => rows.filter(row => !['OPEN_RETAIL_SITE', 'OPEN_ONLINE_CHANNEL', 'SET_ONLINE_PRICE', 'SET_CHANNEL_MIX'].includes(row.type))
    expect(nonChannel(commands[0])).toEqual(nonChannel(commands[1]))
    expect(nonChannel(commands[0])).toEqual(nonChannel(commands[2]))
    expect(commands[0].some(row => row.type === 'OPEN_RETAIL_SITE' || row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(commands[1]).toContainEqual(expect.objectContaining({ type: 'OPEN_RETAIL_SITE' }))
    expect(commands[1].some(row => row.type === 'OPEN_ONLINE_CHANNEL')).toBe(false)
    expect(commands[2].filter(row => row.type === 'OPEN_ONLINE_CHANNEL').map(row => row.kind)).toEqual(['MARKETPLACE', 'D2C'])
    for (const rows of commands) expect(validateCommands(state, 'player', rows, content, config).rejected).toEqual([])
    expect(state).toEqual(snapshot)
  })

  it('ERROR unresolved seed=1 week=5: explicit null fixtures still reject opening and fulfilment with resolved Beta defaults', () => {
    const content = structuredClone(beta), state = ready(content)
    const marketplace = content.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!
    expect(marketplace.weeklyFixedVnd).toBe(200_000)
    for (const field of ['weeklyFixedVnd', 'sellerShippingPerOrderVnd'] as const) {
      if (field === 'weeklyFixedVnd') marketplace.weeklyFixedVnd = null
      else {
        marketplace.weeklyFixedVnd = 200_000
        marketplace.fulfilment.sellerShippingPerOrderVnd = null
      }
      const checked = validateCommands(state, 'player', channelPlayer(state, content, undefined, 'hybrid'), content, config)
      expect(checked.rejected.map(row => row.reason)).toContainEqual(expect.stringContaining(field === 'weeklyFixedVnd'
        ? 'Unresolved online content: weeklyFixedVnd' : 'Online fulfilment content is unresolved'))
      if (field !== 'weeklyFixedVnd') expect(checked.accepted.some(row => row.command.type === 'OPEN_ONLINE_CHANNEL'
        && row.command.kind === 'MARKETPLACE')).toBe(true)
    }
    expect(beta.channels!.onlineChannels.find(row => row.kind === 'MARKETPLACE')!.fulfilment.sellerShippingPerOrderVnd).toBe(10_000)
  })

  it('ERROR crm-offer seed=1 week=5: all arms buy passive CRM through a real offer, never direct ACTIVE purchase', () => {
    const state = ready(), tech = state.techState!.companies[0]
    const crm = tech.products.find(row => row.familyId === 'crm')!
    tech.products = tech.products.filter(row => row.familyId !== 'crm')
    tech.shop.offers[1] = { offerId: 'crm-offer', slot: 2, generatedWeek: 5, refreshIndex: 0, status: 'AVAILABLE',
      productId: crm.productId, targetStars: 1, priceVnd: beta.tech!.families.find(row => row.id === 'crm')!.basePriceVnd }
    for (const arm of arms) {
      const commands = channelPlayer(state, beta, undefined, arm)
      expect(commands).toContainEqual({ type: 'BUY_OFFER', offerId: 'crm-offer', equip: true })
      expect(commands).not.toContainEqual(expect.objectContaining({ type: 'BUY_DIRECT_ACTIVE', productId: crm.productId }))
      expect(validateCommands(state, 'player', commands, beta, config).rejected.filter(row => row.command.type === 'BUY_OFFER')).toEqual([])
    }
  })

  it('ERROR staffing seed=1 week=5: forwards week and owner HRMS state to the shared service policy', () => {
    const state = ready(), player = state.companies[0]
    player.workforce = player.workforce.filter(row => row.role !== 'sales')
    state.hrmsState!.companies[0].groups = state.hrmsState!.companies[0].groups.filter(row => row.role !== 'sales')
    const expected = servicePlayer(state, beta, undefined, 14).filter(row => row.type === 'HIRE')
    expect(expected.length).toBeGreaterThan(0)
    expect(channelPlayer(state, beta, undefined, 'gt-only').filter(row => row.type === 'HIRE')).toEqual(expected)
  })

  it('ERROR mix seed=1 week=5: chain allocates owned-only while hybrid includes D2C with identical shelf pricing', () => {
    const content = beta, state = ready(content), channels = state.channelsState!.companies[0]
    const site = content.channels!.retailSites.find(row => row.regionId === 'industrial')!
    channels.retailSites = [{ siteId: site.id, companyId: 'player', status: 'OPEN', signedWeek: 3, activationWeek: 4,
      closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
    channels.onlineChannels = (['MARKETPLACE', 'D2C'] as const).map(kind => ({ kind, companyId: 'player', status: 'OPEN', openedWeek: 3,
      activationWeek: kind === 'D2C' ? 4 : 3, closedWeek: null }))
    const chain = channelPlayer(state, content, undefined, 'chain').filter(row => row.type === 'SET_CHANNEL_MIX')
    expect(chain.length).toBeGreaterThan(0)
    expect(chain.every(row => row.ownedStoreBps === 10_000 && row.gtBps === 0 && row.d2cBps === 0 && row.marketplaceBps === 0)).toBe(true)
    const hybrid = channelPlayer(state, content, undefined, 'hybrid')
    expect(hybrid).toContainEqual(expect.objectContaining({ type: 'SET_CHANNEL_MIX', gtBps: 2500, ownedStoreBps: 2500, marketplaceBps: 2500, d2cBps: 2500 }))
    for (const price of hybrid.filter(row => row.type === 'SET_ONLINE_PRICE')) {
      expect(price.priceVnd).toBe(content.skus.find(row => row.id === price.skuId)!.shelfPriceVnd)
    }
    expect(validateCommands(state, 'player', hybrid, content, config).rejected).toEqual([])
  })

  it('ERROR chain-deliveries seed=1 week=2: an active chain stops resolved GT shipments, not just the mix', () => {
    const state = ready(), channels = state.channelsState!.companies[0]
    state.round = 2
    state.researchState!.throughRound = 1
    state.researchState!.companies.forEach(row => { row.throughRound = 1 })
    state.techState!.companies[0].shop.week = 2
    state.techState!.companies[0].products.forEach(row => { row.lastUpkeepWeek = 1 })
    const site = beta.channels!.retailSites.find(row => row.regionId === 'industrial')!
    channels.retailSites = [{ siteId: site.id, companyId: 'player', status: 'BUILDING', signedWeek: 1, activationWeek: 2,
      closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
    expect(state.gtOrders.some(row => row.companyId === 'player' && row.remainingQty > 0)).toBe(true)
    const commands = channelPlayer(state, beta, undefined, 'chain')
    expect(commands.some(row => row.type === 'SET_GT_DELIVERY_LIMIT')).toBe(true)
    const resolved = resolveWeek(state, roundCommands(state, config, beta, commands), config, beta)
    expect(resolved.ledger.filter(row => row.companyId === 'player' && row.cause === 'Giao hàng GT')).toEqual([])
    expect(resolved.report.channelRevenue?.find(row => row.channel === 'GT')?.packs).toBe(0)
    expect(resolved.state.channelsState!.companies[0].ownedShelfLots.some(row => row.qty > 0)).toBe(true)
  }, 120_000)

  it('ERROR occupied-site seed=1 week=5: a publicly taken site never reserves nonexistent capex from service operations', () => {
    const state = ready(), site = beta.channels!.retailSites.find(row => row.regionId === 'industrial')!
    state.channelsState!.companies.push({ companyId: 'rival', retailSites: [{ siteId: site.id, companyId: 'rival', status: 'OPEN',
      signedWeek: 1, activationWeek: 2, closedWeek: null, openingCostVnd: site.openingCostVnd,
      weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }],
      onlineChannels: [], ownedShelfLots: [], onlineOrders: [], onlinePrices: [], channelMix: [] })
    const gt = channelPlayer(state, beta, undefined, 'gt-only')
    const chain = channelPlayer(state, beta, undefined, 'chain')
    expect(chain).toEqual(gt)
    expect(chain.some(row => row.type === 'OPEN_RETAIL_SITE')).toBe(false)
  })

  it('ERROR payback seed=1 week=4: unopened/unrecovered is null, threshold is inclusive, first crossing persists', () => {
    expect(paybackWeek(null, 1, false, 0, 0)).toBeNull()
    expect(paybackWeek(null, 4, true, 99, 100)).toBeNull()
    expect(paybackWeek(null, 4, true, 100, 100)).toBe(4)
    expect(paybackWeek(3, 4, true, -10, 100)).toBe(3)
    expect(paybackWeek(null, 1, true, 0, 0)).toBe(1)
  })

  it('ERROR freight seed=1 week=1: one-pack loss includes snapshot COGS, freight and returned-fee refunds', () => {
    const order = OnlineOrderSchema.parse({ id: 'order', companyId: 'player', kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'DELIVERED',
      cohortId: 'cohort', demandOriginId: 'need', lines: [{ skuId: 'sku', qty: 1, unitPriceVnd: 100 }],
      allocations: [{ lotId: 'lot', skuId: 'sku', qty: 1 }], transitLots: [{ id: 'lot', skuId: 'sku', qty: 1,
        owner: { kind: 'COMPANY', companyId: 'player' }, location: { kind: 'WAREHOUSE', companyId: 'player', regionId: 'industrial' },
        supplierCompanyId: null, unitCostVnd: 50, costRemainderVnd: 5, receivedDay: 0, expiryDay: 100 }],
      placedDay: 1, dispatchedDay: 1, deliveredDay: 2, refusedDay: null, returnedDay: null, grossVnd: 100, recognizedRevenueVnd: 100,
      fees: { platformVnd: 10, paymentVnd: 0, packingVnd: 10, sellerShippingVnd: 40, returnHandlingVnd: 0, marketingVnd: 0 },
      settlement: { dueDay: 9, amountVnd: 90, outstandingVnd: 90 } })
    expect(smallOrderEvidence([order])).toMatchObject({ onlineOrders: 1, smallOnlineOrders: 1, smallOnlineLosses: 1,
      worstSmallOrderProfitVnd: -15, worstSmallOrderFreightVnd: 40 })
    expect(smallOrderEvidence([{ ...order, status: 'RETURNED', recognizedRevenueVnd: 0, returnedDay: 4 }])).toMatchObject({ worstSmallOrderProfitVnd: -50 })
    expect(smallOrderEvidence([])).toMatchObject({ worstSmallOrderProfitVnd: null, worstSmallOrderFreightVnd: null })
  })

  it('ERROR smoke seed=1 week=4: runs production-cost paired arms, measures actual payback and counts summary pairs', () => {
    const seat = createExperiment({}, beta).seats[0]
    const results = arms.map(arm => runChannelArm(beta, seat, 1, arm, 4))
    expect(results.every(result => result.traces.length === 4 && result.row.weeks === 4)).toBe(true)
    for (const { row, traces } of results) {
      const recovered = traces.find(trace => [trace.ownedUnlockWeek, trace.marketplaceUnlockWeek, trace.d2cUnlockWeek]
        .some(week => week !== null) && trace.channelContributionVnd >= trace.channelCapexVnd)
      expect(row.paybackWeek).toBe(recovered?.week ?? null)
      expect(row.blockers).not.toContain('Unresolved online content')
      expect(row.blockers).not.toContain('Online fulfilment content is unresolved')
    }
    expect(results[0].row.paybackWeek).toBeNull()
    expect(results[2].row.marketplaceUnlockWeek).toBe(1)
    expect(results.every(result => result.row.scoreV2Bps === null && result.row.rank === null)).toBe(true)
    expect(results.every(result => result.row.minCashWeek >= 0 && result.row.minCashWeek <= 4)).toBe(true)
    const rows = results.map(result => result.row), summary = summarizeChannels(rows, 4)
    expect(summary).toHaveLength(6)
    expect(summary.every(group => group.runs === 1)).toBe(true)
    expect(summary.find(group => group.arm === 'gt-only')!.pairedWinWilson95).toBeNull()
    expect(summary.filter(group => group.arm !== 'gt-only').every(group => group.pairedWinWilson95?.length === 2)).toBe(true)
    expect(() => summarizeChannels(rows)).toThrow('Incomplete')
    expect(() => summarizeChannels(rows.slice(0, 2), 4)).toThrow('Missing paired')
    expect(() => summarizeChannels([...rows, rows[0]], 4)).toThrow('duplicate')
    const synthetic = rows.map((row, index) => ({ ...row, profitVnd: index === 0 ? 100 : index === 1 ? 200 : 100,
      bankrupt: index === 1, paybackWeek: index === 2 ? 3 : null }))
    const counted = summarizeChannels(synthetic, 4).filter(group => group.seat === 'ALL')
    expect(counted.map(group => group.viable)).toEqual([1, 0, 1])
    expect(counted.map(group => group.pairedWinsVsGt)).toEqual([null, 1, 0])
    expect(counted[2].medianPaybackWeek).toBe(3)
    expect(counted[2].realizedBuilds).toBe(0)
    expect(counted[1].pairedWinWilson95![0]).toBeCloseTo(0.2065, 4)
    expect(counted[1].pairedWinWilson95![1]).toBeCloseTo(1, 8)
    const twoSeeds = summarizeChannels([...synthetic, ...synthetic.map(row => ({ ...row, seed: 2, profitVnd: row.profitVnd + 200 }))], 4)
    expect(twoSeeds.find(group => group.seat === 'ALL' && group.arm === 'gt-only')!.profitVnd).toEqual({ median: 200, p10: 100, p90: 300 })
    const excluded = synthetic.map(row => ({ ...row, onlineEligible: false, ownedUnlockWeek: 2 }))
    expect(summarizeChannels(excluded, 4).find(group => group.seat === 'ALL' && group.arm === 'hybrid')!.realizedBuilds).toBe(1)
  }, 600_000)
})
