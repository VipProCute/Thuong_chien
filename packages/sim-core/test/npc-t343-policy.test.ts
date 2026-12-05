import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig, type Command } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { decideNpcCommands } from '../src/npc/index.ts'
import { createRng } from '../src/rng/index.ts'
import { v3Profile } from '../src/npc/utility-v3.ts'
import { npcParams, profilePolicy } from '../src/npc/utility-v2.ts'
import type { NpcProfile } from '../src/npc/utility-v1.ts'
import { validateCommands } from '../src/validate.ts'

const companyId = fixtureInventoryCase.companyId
const config = { ...fixtureMatchConfig, npcModel: 'utility-v3', stateRules: 'v2' as const }
function fixture() {
  const state = structuredClone(fixtureInventoryCase.state), content = structuredClone(fixtureContentMini)
  state.round = 2
  state.companies[0]!.profile = 'LEAN_OPERATOR'
  state.inventoryLots = []; state.gtOrders = []; state.purchaseOrders = []
  state.recentSales = Array.from({ length: 7 }, (_, index) => ({ day: index + 1, outletId: 'gt_factory_01',
    skuId: 'noodle_cup', supplierCompanyId: companyId, qty: 100 }))
  state.companyHistory = { [companyId]: [{ round: 1, priceIndexBps: 10000, packsSold: 700, revenueVnd: 7000000, stockoutDays: 0 }] }
  content.skus[0]!.expiryDays = 3
  content.suppliers = [{ id: 'fresh', name: 'Fresh', offers: [{ skuId: 'noodle_cup', leadTimeDays: 0, unitCostVnd: 7000, moq: 10 }] }]
  return { state, content }
}
const purchases = (commands: Command[]) => commands.filter(row => row.type === 'PLACE_PO')
function decide(input: ReturnType<typeof fixture>, seed = 7) {
  return decideNpcCommands(input.state, companyId, input.content, createRng(seed), 'utility-v3', config)
}

describe('T343 public perishable replenishment', () => {
  it.each(['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED'] as const)(
    'ERROR %s C15 SKUs respect observed sell-out life caps and seed determinism seed=7 week=2', profile => {
      const input = fixture(), beta = loadContent('an-phu-beta'), { state, content } = input
      state.companies[0]!.profile = profile
      state.companies[0]!.categoryId = 'C15'
      content.categories[0]!.id = 'C15'
      content.skus = beta.skus.filter(sku => sku.categoryId === 'C15').map(sku => structuredClone(sku))
      content.suppliers = beta.suppliers.filter(supplier => supplier.offers.some(offer => content.skus.some(sku => sku.id === offer.skuId)))
      state.recentSales = content.skus.flatMap(sku => Array.from({ length: 7 }, (_, index) => ({ day: index + 1,
        outletId: 'gt_factory_01', supplierCompanyId: companyId, skuId: sku.id, qty: 100 })))
      state.companyHistory![companyId]![0]!.packsSold = 2100
      state.companyHistory![companyId]![0]!.stockoutDays = 7
      const commands = decide(input), index = commands.find(row => row.type === 'SET_PRICE_INDEX')!.indexBps
      expect(purchases(commands).length).toBeGreaterThan(0)
      for (const po of purchases(commands)) {
        const sku = content.skus.find(row => row.id === po.skuId)!
        const daily = 100 * (index / 10000) ** v3Profile(profile).params.priorElasticity
        expect(po.qty).toBeLessThanOrEqual(Math.ceil(daily * sku.expiryDays))
      }
      expect(decide(input)).toEqual(commands)
    })

  it('ERROR fresh delivery stays available when the PREPARE snapshot has no requests seed=7 week=2', () => {
    const commands = decide(fixture())
    expect(commands.filter(row => row.type === 'SET_GT_DELIVERY_LIMIT')).toEqual([])
  })

  it('ERROR fixed sell-out history bounds buys by SKU life despite an unfilled wholesale backlog seed=7 week=2', () => {
    const input = fixture(), { state, content } = input
    state.companyHistory![companyId]![0]!.stockoutDays = 7
    state.gtOrders = [{ id: 'backlog', companyId, outletId: 'gt_factory_01', clusterId: content.outlets[0]!.clusterId,
      skuId: 'noodle_cup', qty: 50000, remainingQty: 50000, wholesalePriceVnd: 10000, shelfPriceVnd: 12000,
      orderedDay: 7, deliveryDay: 8, receivableDays: 7 }]
    const before = structuredClone(input), commands = decide(input)
    const index = commands.find(row => row.type === 'SET_PRICE_INDEX')!.indexBps
    const daily = 100 * (index / 10000) ** -1.5
    expect(purchases(commands)[0]!.qty).toBeLessThanOrEqual(Math.ceil(daily * 3))
    expect(purchases(commands)[0]!.qty).toBeGreaterThan(0)
    expect(validateCommands(state, companyId, commands, content, config).rejected).toEqual([])
    expect(decide(input)).toEqual(commands)
    expect(input).toEqual(before)
  })

  it('ERROR a short sold-out week uses observed selling days instead of treating closed days as zero demand seed=7 week=2', () => {
    const input = fixture()
    input.state.recentSales = input.state.recentSales.slice(0, 3)
    input.state.companyHistory![companyId]![0]!.packsSold = 300
    input.state.companyHistory![companyId]![0]!.stockoutDays = 4
    const commands = decide(input), index = commands.find(row => row.type === 'SET_PRICE_INDEX')!.indexBps
    const daily = 100 * (index / 10000) ** -1.5
    expect(purchases(commands)[0]!.qty).toBeGreaterThan(Math.floor(daily * 2))
    expect(purchases(commands)[0]!.qty).toBeLessThanOrEqual(Math.ceil(daily * 3))
  })

  it('ERROR a share bonus cannot induce a purchase below landed unit cost seed=7 week=2', () => {
    const input = fixture()
    input.state.companies[0]!.profile = 'BRAND_BUILDER'
    input.content.suppliers[0]!.offers[0]!.unitCostVnd = 12000
    expect(purchases(decide(input))).toEqual([])
  })

  it('ERROR shelf clearing cannot force a fresh price below landed cost seed=7 week=2', () => {
    const input = fixture()
    input.content.suppliers[0]!.offers[0]!.unitCostVnd = 9800
    input.state.inventoryLots.push({ ...structuredClone(fixtureInventoryCase.state.inventoryLots[0]!), id: 'shelf', qty: 10000,
      owner: { kind: 'OUTLET', outletId: 'gt_factory_01' }, location: { kind: 'SHELF', outletId: 'gt_factory_01' },
      supplierCompanyId: companyId, expiryDay: 20 })
    const commands = decide(input)
    const index = commands.find(row => row.type === 'SET_PRICE_INDEX')!.indexBps
    expect(Math.floor(input.content.skus[0]!.wholesalePriceVnd * index / 10000 / 100) * 100)
      .toBeGreaterThan(9800 + (input.content.logisticsPerPackVnd ?? 300))
  })

  it('ERROR v3 profile changes stay bounded and leave all strong profiles and historical params unchanged', () => {
    const profiles: NpcProfile[] = ['COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER', 'SERVICE_CHAMPION', 'BRAND_BUILDER', 'LEAN_OPERATOR', 'BALANCED']
    const before = profiles.map(profile => structuredClone({ params: npcParams(profile), policy: profilePolicy(profile) }))
    for (const profile of profiles) {
      const { params, policy } = v3Profile(profile)
      // Same declared bounds as the offline tuner, without importing its worker/CLI entry point.
      const bounds = { priorElasticity: [-8, -0.1], shareWeight: [0, 3000], marginWeight: [0, 2000],
        lowPriceWeight: [0, 5_000_000], cashPenaltyWeight: [0, 8], carryingWeight: [0, 0.5], tau: [10_000, 2_000_000],
        safetyWeeks: [0, 6], paybackWeeks: [1, 8], setupOutletWeight: [0, 2000], setupMarginWeight: [0, 2000],
        setupCreditWeight: [0, 0.1], setupRentWeight: [0, 3], setupNoise: [0, 10_000_000], newsTrust: [0, 0.6], warningCoverDays: [0, 7] } as const
      for (const key of Object.keys(bounds) as (keyof typeof bounds)[]) {
        expect(params[key]).toBeGreaterThanOrEqual(bounds[key][0]); expect(params[key]).toBeLessThanOrEqual(bounds[key][1])
      }
      expect(policy.prices.every(price => price >= 9500 && price <= 11000 && price % 250 === 0)).toBe(true)
      expect(policy.covers.every(cover => [7, 10, 14, 21].includes(cover))).toBe(true)
      if (profile !== 'BRAND_BUILDER' && profile !== 'LEAN_OPERATOR') expect({ params, policy }).toEqual(before[profiles.indexOf(profile)])
    }
    expect(profiles.map(profile => ({ params: npcParams(profile), policy: profilePolicy(profile) }))).toEqual(before)
  })
})
