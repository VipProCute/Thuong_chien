import {
  CommandSchema, CompanyChannelStateSchema, MatchChannelStateSchema, RetailSiteContentSchema,
  fixtureBetaContent, fixtureContentMini, fixtureMatchConfig,
  type ChannelCommand, type Command, type CompanyChannelState, type OnlineOrder,
} from '@tc/contracts'
import { afterEach, expect, it, vi } from 'vitest'
import {
  activateSites, activateSitesValidated, closeSite, closeSiteValidated,
  resolveSiteOpenings, resolveSiteOpeningsValidated, weeklySiteCosts, weeklySiteCostsValidated,
  type SiteOpeningInput,
} from '../src/channels/sites.ts'
import { applyChannelCommand, applyChannelCommandValidated, validateCommands } from '../src/validate.ts'
import { createInitialState, startMatch } from '../src/setup.ts'

const companyId = 'player'
function fixture() {
  const channels = structuredClone(fixtureBetaContent.channels!)
  channels.retailSites = Array.from({ length: 3 }, (_, i) => ({ ...channels.retailSites[0], id: `site_${i}`,
    openingCostVnd: 100, weeklyRentVnd: 10, weeklyFixedCashCostVnd: 20, staffRequired: 1 }))
  for (const row of channels.onlineChannels) {
    row.weeklyFixedVnd = 10
    row.fulfilment = { packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnHandlingPerOrderVnd: 0,
      returnRateBps: 0, returnDelayDays: 1, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 1 }
  }
  const content = { ...fixtureContentMini, channels }
  const state = startMatch(createInitialState(fixtureMatchConfig, content, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  const own = state.channelsState!.companies[0]
  own.onlineChannels = [{ companyId, kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }]
  own.onlineOrders = Array.from({ length: 16 }, (_, i): OnlineOrder => ({
    id: `order_${i}`, companyId, kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'CANCELLED',
    cohortId: 'factory_households', demandOriginId: `need_${i}`, lines: [{ skuId: 'noodle_cup', qty: 1, unitPriceVnd: 12_000 }],
    allocations: [], placedDay: 1, dispatchedDay: null, deliveredDay: null, refusedDay: null, returnedDay: null,
    grossVnd: 12_000, recognizedRevenueVnd: 0, settlement: null,
    fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 },
  }))
  state.channelsState!.companies[0] = CompanyChannelStateSchema.parse(own)
  return { content, state, own: state.channelsState!.companies[0], company: state.companies[0] }
}
function siteInput(): SiteOpeningInput {
  const { content, state, company } = fixture()
  return { seed: 7, week: 1, rules: content.channels.openingRules, sites: content.channels.retailSites,
    openRegionIds: ['industrial'], state: state.channelsState!,
    companies: [{ companyId, activeStars: { DMS: 2, ERP: 2, TMS: 2 }, cashVnd: company.cash,
      staffAvailable: 2, staffRequired: 1, requiredHandling: ['ambient'] }],
    bids: content.channels.retailSites.map(site => ({ companyId, siteId: site.id, maxWeeklyRentVnd: site.weeklyRentVnd })) }
}
function message(run: () => unknown): string {
  try { run() } catch (error) { return (error as Error).message }
  throw new Error('ERROR expected validation failure seed=7 week=1')
}
afterEach(() => vi.restoreAllMocks())

it('ERROR trusted site transitions preserve contest bytes, staff releases and inputs seed=7 week=1', () => {
  const input = siteInput(), rival = 'rival'
  input.state.companies.push({ ...input.state.companies[0], companyId: rival, onlineChannels: [], onlineOrders: [] })
  input.companies = [...input.companies, { ...input.companies[0], companyId: rival }]
  input.bids = [...input.bids, { ...input.bids[0], companyId: rival }].reverse()
  const before = JSON.stringify(input)
  for (let seed = 1; seed <= 20; seed++) {
    const args = { ...input, seed }
    const actual = resolveSiteOpeningsValidated(args), expected = resolveSiteOpenings(args)
    expect(JSON.stringify(actual)).toBe(JSON.stringify(expected))
    const opened = activateSitesValidated(actual.state, 2)
    expect(JSON.stringify(opened)).toBe(JSON.stringify(activateSites(expected.state, 2)))
    expect(JSON.stringify(weeklySiteCostsValidated(opened, 2))).toBe(JSON.stringify(weeklySiteCosts(opened, 2)))
    const winner = actual.signed[0]
    expect(JSON.stringify(closeSiteValidated(opened, winner.companyId, winner.siteId, 2)))
      .toBe(JSON.stringify(closeSite(opened, winner.companyId, winner.siteId, 2)))
  }
  expect(JSON.stringify(input)).toBe(before)
})

it('ERROR trusted channel commands preserve transition bytes and input immutability seed=7 week=1', () => {
  const { content, own, company } = fixture()
  const commands: ChannelCommand[] = [
    { type: 'OPEN_RETAIL_SITE', siteId: 'site_0', maxWeeklyRentVnd: 10 },
    { type: 'CLOSE_RETAIL_SITE', siteId: 'site_0' },
    { type: 'OPEN_RETAIL_SITE', siteId: 'site_0', maxWeeklyRentVnd: 10 },
    { type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' },
    { type: 'SET_ONLINE_PRICE', kind: 'D2C', skuId: 'noodle_cup', priceVnd: 13_000 },
    { type: 'SET_CHANNEL_MIX', skuId: 'noodle_cup', gtBps: 5000, ownedStoreBps: 0, marketplaceBps: 0, d2cBps: 5000 },
    { type: 'CLOSE_ONLINE_CHANNEL', kind: 'D2C' },
  ]
  let channels = own
  for (const command of commands) {
    const input = { channels, company, command, content, week: 1,
      activeStars: { DMS: 2, CRM: 2, ERP: 2, TMS: 2 }, cashVnd: BigInt(company.cash), seed: 7 }
    const before = JSON.stringify(channels)
    const expected = applyChannelCommand(input), actual = applyChannelCommandValidated(input)
    expect(JSON.stringify(actual)).toBe(JSON.stringify(expected))
    expect(JSON.stringify(channels)).toBe(before)
    channels = actual.channels
  }
})

it('ERROR public boundaries retain schema errors for invalid history, catalogue and commands seed=7 week=1', () => {
  const input = siteInput()
  const badSite = { ...input.sites[0], shelfCapacityPacks: -1 }
  expect(message(() => resolveSiteOpenings({ ...input, sites: [badSite] })))
    .toBe(message(() => RetailSiteContentSchema.parse(badSite)))
  const badState = structuredClone(input.state)
  badState.companies[0].onlineOrders[0].grossVnd++
  const stateError = message(() => MatchChannelStateSchema.parse(badState))
  expect(message(() => resolveSiteOpenings({ ...input, state: badState }))).toBe(stateError)
  expect(message(() => activateSites(badState, 2))).toBe(stateError)
  expect(message(() => weeklySiteCosts(badState, 2))).toBe(stateError)
  expect(message(() => closeSite(badState, companyId, 'site_0', 2))).toBe(stateError)
  const { content, own, company } = fixture()
  const args = { channels: own, company, content, week: 1,
    activeStars: { DMS: 2, CRM: 2, ERP: 2, TMS: 2 }, cashVnd: BigInt(company.cash) }
  const command = { type: 'SET_ONLINE_PRICE', kind: 'MARKETPLACE', skuId: 'noodle_cup', priceVnd: -1 } as ChannelCommand
  expect(message(() => applyChannelCommand({ ...args, command }))).toBe(message(() => CommandSchema.parse(command)))
  const bid: ChannelCommand = { type: 'OPEN_RETAIL_SITE', siteId: 'site_0', maxWeeklyRentVnd: 10 }
  content.channels.retailSites[0].shelfCapacityPacks = -1
  expect(message(() => applyChannelCommand({ ...args, command: bid })))
    .toBe(message(() => RetailSiteContentSchema.parse(content.channels.retailSites[0])))
  const badOwn = { ...own, onlineOrders: badState.companies[0].onlineOrders }
  expect(message(() => applyChannelCommand({ ...args, channels: badOwn, command: bid })))
    .toBe(message(() => CompanyChannelStateSchema.parse(badOwn)))
})

it('ERROR candidate draft parses channel history once and never reparses catalogue per command seed=7 week=1', () => {
  const { content, state } = fixture()
  const history = vi.spyOn(MatchChannelStateSchema, 'parse')
  const company = vi.spyOn(CompanyChannelStateSchema, 'parse')
  const catalogue = vi.spyOn(RetailSiteContentSchema, 'parse')
  const commands: Command[] = Array.from({ length: 16 }, (_, i) => ({
    type: 'SET_ONLINE_PRICE', kind: 'MARKETPLACE', skuId: 'noodle_cup', priceVnd: 12_000 + i,
  }))
  commands.push(...content.channels.retailSites.map(site => ({
    type: 'OPEN_RETAIL_SITE' as const, siteId: site.id, maxWeeklyRentVnd: site.weeklyRentVnd,
  })))
  commands.push({ type: 'SET_ONLINE_PRICE', kind: 'MARKETPLACE', skuId: 'noodle_cup', priceVnd: -1 })
  const result = validateCommands(state, companyId, commands, content)
  expect(result.accepted).toHaveLength(16)
  expect(result.rejected.map(row => row.reason)).toEqual([
    ...Array(3).fill('Lệnh kênh bán bị từ chối: Site opening rejected: TECH_GATE'), 'Lệnh không hợp lệ',
  ])
  expect(history).toHaveBeenCalledTimes(1)
  expect(company).not.toHaveBeenCalled()
  expect(catalogue).not.toHaveBeenCalled()
})

it('ERROR trusted site openings retain scalar, gate and bid boundary errors seed=7 week=1', () => {
  const input = siteInput()
  const invalid = [
    { ...input, seed: 1.5 }, { ...input, week: 53 },
    { ...input, companies: [{ ...input.companies[0], staffAvailable: -1 }] },
    { ...input, bids: [{ ...input.bids[0], maxWeeklyRentVnd: -1 }] },
    { ...input, bids: [input.bids[0], input.bids[0]] },
  ]
  for (const args of invalid) {
    expect(message(() => resolveSiteOpeningsValidated(args))).toBe(message(() => resolveSiteOpenings(args)))
  }
})

it('ERROR trusted site opening still rejects generated site count overflow seed=7 week=1', () => {
  const input = siteInput()
  input.state.companies[0].retailSites = Array.from({ length: 1000 }, (_, i) => ({
    companyId, siteId: `closed_${i}`, status: 'CLOSED', signedWeek: 1, activationWeek: 2, closedWeek: 1,
    openingCostVnd: 0, weeklyRentVnd: 0, weeklyFixedCashCostVnd: 0,
  }))
  input.bids = [input.bids[0]]
  const expected: CompanyChannelState = { ...input.state.companies[0], retailSites: [
    ...input.state.companies[0].retailSites, { companyId, siteId: 'site_0', status: 'BUILDING', signedWeek: 1,
      activationWeek: 2, closedWeek: null, openingCostVnd: 100, weeklyRentVnd: 10, weeklyFixedCashCostVnd: 20 },
  ] }
  expect(message(() => resolveSiteOpeningsValidated(input)))
    .toBe(message(() => MatchChannelStateSchema.parse({ companies: [expected] })))
})
