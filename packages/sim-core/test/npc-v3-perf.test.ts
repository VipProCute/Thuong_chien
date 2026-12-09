import { createHash } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import {
  CompanyProfileSchema, fixtureBetaContent, fixtureBetaMatchState, fixtureContentMini, fixtureInventoryCase,
  fixtureMatchConfig, type Command,
} from '@tc/contracts'
import { composeV3 } from '../src/npc/utility-v3-compose.ts'
import { utilityV3 } from '../src/npc/utility-v3.ts'
import { createRng } from '../src/rng/index.ts'
import * as validation from '../src/validate.ts'

it('ERROR v3-reservation-precheck seed=7 week=1: impossible site and D2C candidates skip the full human validator', () => {
  const state = structuredClone(fixtureBetaMatchState), content = structuredClone(fixtureBetaContent)
  const company = state.companies[0]!
  company.profile = 'BALANCED'
  state.channelsState!.companies[0].onlineChannels = []
  for (const channel of content.channels!.onlineChannels) {
    channel.weeklyFixedVnd = 0
    channel.fulfilment = { packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnHandlingPerOrderVnd: 0,
      returnRateBps: 0, returnDelayDays: 1, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 1 }
  }
  for (const site of content.channels!.retailSites) { site.openingCostVnd = 0; site.weeklyRentVnd = 0; site.weeklyFixedCashCostVnd = 0 }
  const validator = vi.spyOn(validation, 'validateCommands')
  const transition = vi.spyOn(validation, 'applyChannelCommandValidated')
  try {
    const config = { ...fixtureMatchConfig, contentVersion: content.contentVersion, weeks: 52 as const, events: 'off' as const }
    const commands = composeV3(state, company.id, content, createRng(7), [{ type: 'SET_PRICE_INDEX', indexBps: 10000 }], config)
    expect(validator.mock.calls.length).toBeGreaterThan(0)
    expect(transition.mock.calls.some(([input]) => input.command.type === 'OPEN_RETAIL_SITE')).toBe(true)
    expect(transition.mock.calls.some(([input]) => input.command.type === 'OPEN_ONLINE_CHANNEL' && input.command.kind === 'D2C')).toBe(true)
    expect(validator.mock.calls.flatMap(call => call[2]).some(command => command.type === 'OPEN_RETAIL_SITE'
      || command.type === 'OPEN_ONLINE_CHANNEL' && command.kind === 'D2C')).toBe(false)
    expect(commands.some(command => command.type === 'OPEN_ONLINE_CHANNEL' && command.kind === 'MARKETPLACE')).toBe(true)
    expect(transition.mock.calls.filter(([input]) => input.command.type === 'OPEN_ONLINE_CHANNEL' && input.command.kind === 'MARKETPLACE')).toHaveLength(1)
    expect(validation.validateCommands(state, company.id, commands, content, config).rejected).toEqual([])
  } finally {
    vi.restoreAllMocks()
  }
})

it('ERROR v3-work seed=7 week=2,26,52: bounds draft validation and supplier scans without changing bytes or RNG', () => {
  const validator = vi.spyOn(validation, 'validateCommands')
  const bytes: string[] = []
  const validationCounts: number[] = [], supplierScans: number[] = []
  try {
    for (const count of [1, 40]) {
      const state = structuredClone(fixtureBetaMatchState), content = structuredClone(fixtureBetaContent)
      const company = state.companies[0]!
      company.profile = 'BALANCED'
      for (const channel of content.channels!.onlineChannels) {
        channel.weeklyFixedVnd = 0
        channel.fulfilment = { packingPerOrderVnd: 0, sellerShippingPerOrderVnd: 0, returnHandlingPerOrderVnd: 0,
          returnRateBps: 0, returnDelayDays: 1, newCustomerMarketingPerOrderVnd: 0, deliveryDays: 1 }
      }
      const config = { ...fixtureMatchConfig, contentVersion: content.contentVersion, weeks: 52 as const, events: 'off' as const }
      const base: Command[] = Array.from({ length: count }, () => ({ type: 'SET_PRICE_INDEX', indexBps: 10000 }))
      const before = JSON.stringify({ state, content, base })
      validator.mockClear()
      const rng = createRng(7)
      const commands = composeV3(state, company.id, content, rng, base, config)
      validationCounts.push(validator.mock.calls.length)
      bytes.push(JSON.stringify({ commands, nextDraw: rng.nextU32() }))
      expect(commands.slice(0, count)).toEqual(base)
      expect(JSON.stringify({ state, content, base })).toBe(before)
    }
    for (const week of [2, 26, 52]) for (const profile of CompanyProfileSchema.options.filter(row => row !== 'PLAYER')) {
      const state = structuredClone(fixtureInventoryCase.state), content = structuredClone(fixtureContentMini)
      const company = state.companies[0]!
      state.round = week; company.profile = profile
      content.skus.push({ ...content.skus[0]!, id: 'fresh', expiryDays: 5 })
      content.suppliers[0]!.offers.push({ ...content.suppliers[0]!.offers[0]!, skuId: 'fresh' })
      state.companyHistory = { [company.id]: Array.from({ length: week - 1 }, (_, index) => ({
        round: index + 1, priceIndexBps: 10000, packsSold: 70, revenueVnd: 700000, stockoutDays: 0,
      })) }
      state.recentSales = content.skus.map(sku => ({ day: (week - 1) * 7, outletId: company.partnerOutletIds[0]!,
        skuId: sku.id, supplierCompanyId: company.id, qty: 70 }))
      const before = JSON.stringify({ state, content })
      const scans = vi.spyOn(content.suppliers, 'flatMap')
      const rng = createRng(7)
      const commands = utilityV3.decide(state, company.id, content, rng,
        { ...fixtureMatchConfig, contentVersion: content.contentVersion, npcModel: 'utility-v3', events: 'off' })
      supplierScans.push(scans.mock.calls.length)
      scans.mockRestore()
      bytes.push(JSON.stringify({ commands, nextDraw: rng.nextU32() }))
      expect(JSON.stringify({ state, content })).toBe(before)
    }
    // Captured before T368 optimizations, including the RNG continuation and exact command property order.
    expect(createHash('sha256').update(bytes.join('\n')).digest('hex')).toMatchInlineSnapshot(`"b441190c033ffe51141f1958f17ef80f6ba5eb192aaa8be87f531e753a588b2e"`)
    expect(validationCounts[1]).toBeLessThanOrEqual(validationCounts[0]!)
    expect(Math.max(...validationCounts)).toBeLessThanOrEqual(6)
    expect(supplierScans).toEqual(Array(21).fill(2))
  } finally {
    vi.restoreAllMocks()
  }
})
