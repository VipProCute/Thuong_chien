import { describe, expect, it } from 'vitest'
import { CommandSchema, TechCommandSchema, TechCompanyStateSchema, type Command } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { applyTechCommand, createInitialState, resolveWeek, riskFixedReserve, startMatch, validateCommands } from '@tc/sim-core'
import { experimentContent } from '../src/experiments/beta-common.ts'
import { BETA_PRESET, matchConfig } from '../src/match.ts'
import { service2Player } from '../src/service2-player.ts'
import { techPlayer } from '../src/tech-player.ts'

function fixture(seed = 1) {
  const content = experimentContent(loadContent('an-phu-beta'))
  const config = matchConfig(seed, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', BETA_PRESET.capacityRule, BETA_PRESET.priceMath, BETA_PRESET.stateRules, 52)
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C01' }], content, 30_000)
  return { content, config, state, player: state.companies[0]! }
}
const purchases = (commands: Command[]) => commands.filter(row => row.type === 'BUY_DIRECT_ACTIVE' || row.type === 'BUY_OFFER')

function ownedFixture(stars: 1 | 2 | 3) {
  const fixtureData = fixture()
  const { state, content, player } = fixtureData
  state.round = 10
  let tech = state.techState!.companies[0]!
  tech.shop.week = 10
  for (const familyId of ['dms', 'erp', 'hrms'] as const) {
    const step = applyTechCommand({ seed: 1, content: content.tech!, durationWeeks: 52 }, tech,
      { type: 'BUY_DIRECT_ACTIVE', productId: `misa_${familyId}`, equip: true }, player.cash)
    tech = step.company
    player.cash = step.cashVnd
  }
  tech.products = tech.products.map(row => ({ ...row, stars,
    purchasePaymentsVnd: Array.from({ length: stars }, (_, index) => content.tech!.families.find(family => family.id === row.familyId)!.basePriceVnd * (index + 1)) }))
  tech.shop.offers = tech.shop.offers.map(row => row.status !== 'EMPTY' && tech.products.some(product => product.productId === row.productId)
    ? { offerId: row.offerId, slot: row.slot, generatedWeek: row.generatedWeek, refreshIndex: row.refreshIndex, status: 'EMPTY' as const, reason: 'INVALIDATED' as const } : row)
  state.techState!.companies[0] = TechCompanyStateSchema.parse(tech)
  return fixtureData
}

describe('T346 techPlayer', () => {
  it.each([1, 2])('ERROR tech-player-valid seed=%i week=1: buys usable active families without mutating state or changing prices', seed => {
    const { state, content, config } = fixture(seed)
    const before = structuredClone(state)
    const commands = techPlayer(state, content, undefined, 14, config)
    expect(commands.every(command => CommandSchema.safeParse(command).success)).toBe(true)
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
    expect(purchases(commands).length).toBeGreaterThan(0)
    expect(commands.some(row => ['SET_PRICE', 'SET_PRICE_INDEX', 'SET_REGION_PRICE', 'SET_DISCOUNT'].includes(row.type))).toBe(false)
    expect(state).toEqual(before)
  })

  it('ERROR tech-player-tier1 seed=1 week=10: isolates DMS1, HRMS1 and usable CRM1 while excluding visible higher tiers', () => {
    const { state, content, config, player } = fixture()
    state.round = 10
    const tech = state.techState!.companies[0]!
    tech.shop.week = 10
    const products = ['misa_erp', 'vnpt_crm', 'vnpt_wms', 'misa_dms', 'misa_hrms'] as const
    tech.shop.offers = tech.shop.offers.map((offer, index) => {
      const productId = products[index]!
      const product = content.tech!.products.find(row => row.id === productId)!
      return { offerId: offer.offerId, slot: offer.slot, generatedWeek: 10, refreshIndex: 0,
        status: 'AVAILABLE' as const, productId, targetStars: 1 as const,
        priceVnd: content.tech!.families.find(row => row.id === product.familyId)!.basePriceVnd }
    })
    const before = structuredClone(state)
    const commands = techPlayer(state, content, undefined, 14, config, true)
    expect(commands.every(command => CommandSchema.safeParse(command).success)).toBe(true)
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    expect(purchases(commands)).toEqual([3, 4, 1].map(index => ({ type: 'BUY_OFFER', offerId: tech.shop.offers[index]!.offerId, equip: true })))
    expect(commands.some(row => row.type === 'SET_TECH_FOCUS' || row.type === 'UPGRADE_IT_CAPACITY')).toBe(false)
    expect(state).toEqual(before)
    const full = techPlayer(state, content, undefined, 14, config)
    expect(full).toEqual(techPlayer(state, content, undefined, 14, config, false))
    expect(full).toContainEqual({ type: 'BUY_OFFER', offerId: tech.shop.offers[0]!.offerId, equip: true })
  })

  it.each([true, false])('ERROR tech-player-tier1-repurchase seed=1 week=10: never upgrades or swaps an owned family (equipped=%s)', equipped => {
    const { state, content, config } = ownedFixture(1)
    const tech = state.techState!.companies[0]!
    tech.products.push({ productId: 'vnpt_crm', familyId: 'crm', vendorId: 'vnpt', stars: 1,
      purchasePaymentsVnd: [content.tech!.families.find(row => row.id === 'crm')!.basePriceVnd],
      equipped: true, lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] })
    tech.products = tech.products.map(row => ({ ...row, equipped }))
    const products = ['misa_dms', 'misa_hrms', 'vnpt_crm', 'misa_erp', 'vnpt_dms'] as const
    tech.shop.offers = tech.shop.offers.map((offer, index) => {
      const productId = products[index]!
      const product = content.tech!.products.find(row => row.id === productId)!
      const targetStars = index === 4 ? 1 : 2
      return { offerId: offer.offerId, slot: offer.slot, generatedWeek: 10, refreshIndex: 0,
        status: 'AVAILABLE' as const, productId, targetStars,
        priceVnd: content.tech!.families.find(row => row.id === product.familyId)!.basePriceVnd * targetStars }
    })
    state.techState!.companies[0] = TechCompanyStateSchema.parse(tech)
    const commands = techPlayer(state, content, undefined, 14, config, true)
    expect(purchases(commands)).toEqual([])
    expect(commands.some(row => row.type === 'SET_TECH_FOCUS')).toBe(false)
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
  })

  it.each([false, true])('ERROR tech-player-reserve seed=1 week=1: cash-constrained policy never spends the payroll reserve on technology (tier1Only=%s)', tier1Only => {
    const { state, player, content, config } = fixture()
    player.cash = player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0) * 2
    const commands = techPlayer(state, content, undefined, 14, config, tier1Only)
    expect(purchases(commands)).toEqual([])
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
  })

  it.each([false, true])('ERROR tech-player-fee-reserve seed=1 week=1: a purchase must also fund its new upkeep (tier1Only=%s)', tier1Only => {
    const { state, player, content, config } = fixture()
    const tech = state.techState!.companies[0]!
    tech.shop.offers = tech.shop.offers.map(offer => ({ offerId: offer.offerId, slot: offer.slot,
      generatedWeek: 1, refreshIndex: 0, status: 'EMPTY' as const, reason: 'NO_ELIGIBLE_PRODUCT' as const }))
    const family = content.tech!.families.find(row => row.id === 'dms')!
    const price = family.basePriceVnd * content.tech!.rules.directFirstActivePriceBps / 10_000
    const wages = player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    const reserve = 2 * wages + Number(riskFixedReserve(state, player, content))
    player.cash = reserve + price
    expect(purchases(techPlayer(state, content, undefined, 0, config, tier1Only))).toEqual([])
    player.cash += family.stars[0].weeklyFeeVnd
    const commands = techPlayer(state, content, undefined, 0, config, tier1Only)
    expect(purchases(commands)).toEqual([{ type: 'BUY_DIRECT_ACTIVE', productId: 'fpt_dms', equip: true }])
    expect(validateCommands(state, player.id, commands, content, config).rejected).toEqual([])
    expect(player.cash - price - family.stars[0].weeklyFeeVnd).toBe(reserve)
  })

  it('ERROR tech-player-funded seed=1 week=1: purchases leave two payrolls, rent, fees, pending POs and operating orders funded', () => {
    const { state, player, content, config } = fixture()
    const commands = techPlayer(state, content, undefined, 14, config)
    let cash = player.cash, tech = state.techState!.companies[0]!
    for (const command of commands) {
      if (TechCommandSchema.safeParse(command).success) {
        const step = applyTechCommand({ seed: 1, content: content.tech!, durationWeeks: 52 }, tech, TechCommandSchema.parse(command), cash)
        cash = step.cashVnd; tech = step.company
      } else if (command.type === 'PLACE_PO') {
        cash -= command.qty * content.suppliers.find(row => row.id === command.supplierId)!.offers.find(row => row.skuId === command.skuId)!.unitCostVnd
      }
    }
    const wages = player.workforce.reduce((sum, row) => sum + row.headcount * row.weeklyWageVnd, 0)
    const fees = tech.products.filter(row => row.equipped).reduce((sum, row) => sum + content.tech!.families.find(family => family.id === row.familyId)!.stars[row.stars - 1]!.weeklyFeeVnd, 0)
    expect(cash).toBeGreaterThanOrEqual(2 * wages + fees + content.regions.find(row => row.id === player.regionId)!.weeklyRentVnd)
  })

  it.each([false, true])('ERROR tech-player-used seed=1 week=2: real purchases unlock controls on the next opening snapshot (tier1Only=%s)', tier1Only => {
    const { state, content, config } = fixture()
    const first = techPlayer(state, content, undefined, 14, config, tier1Only)
    const resolved = resolveWeek(state, first.map(command => ({ companyId: 'player', command })), config, content)
    const next = { ...resolved.state, round: 2, phase: 'PREPARE' as const }
    next.companies[0]!.workforce.find(row => row.role === 'warehouse')!.headcount = 1
    next.hrmsState!.companies[0]!.groups.find(row => row.role === 'warehouse')!.headcount = 1
    const commands = techPlayer(next, content, resolved.report, 14, config, tier1Only)
    expect(validateCommands(next, 'player', commands, content, config).rejected).toEqual([])
    expect(commands.some(row => ['SET_SALES_ASSIGNMENT', 'SET_CREDIT_LIMITS', 'PLACE_CREDIT_PO'].includes(row.type))).toBe(true)
    expect(commands.some(row => row.type === 'SET_SALES_ASSIGNMENT')).toBe(true)
    expect(commands.some(row => row.type === 'EXPAND_OUTLETS')).toBe(true)
    expect(commands).toContainEqual({ type: 'HIRE', role: 'warehouse', count: 1, regionId: next.companies[0]!.regionId })
    if (tier1Only) expect(commands.some(row => ['SET_CREDIT_LIMITS', 'PLACE_CREDIT_PO', 'TRAIN_STAFF'].includes(row.type))).toBe(false)
  })

  it.each([2, 3] as const)('ERROR tech-player-advanced seed=1 week=10: uses unlocked star-%i controls with valid commands', stars => {
    const { state, content, config } = ownedFixture(stars)
    const commands = techPlayer(state, content, undefined, 14, config)
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
    expect(commands.some(row => row.type === 'TRAIN_STAFF')).toBe(true)
    expect(commands.some(row => row.type === 'PLACE_CREDIT_PO')).toBe(true)
    if (stars === 3) expect(commands.some(row => row.type === 'SET_ERP_CASH_FLOOR')).toBe(true)
  })

  it('ERROR tech-player-passive seed=1 week=1: buys an applicable CRM offer but no security with risks off', () => {
    const { state, content, config } = fixture()
    const shop = state.techState!.companies[0]!.shop
    const offer = shop.offers[1]!
    shop.offers[1] = { offerId: offer.offerId, slot: 2, generatedWeek: 1, refreshIndex: 0,
      status: 'AVAILABLE', productId: 'vnpt_crm', targetStars: 1,
      priceVnd: content.tech!.families.find(row => row.id === 'crm')!.basePriceVnd }
    const commands = techPlayer(state, content, undefined, 14, config)
    expect(commands).toContainEqual({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
  })

  it('ERROR tech-player-upgrade seed=1 week=10: upgrades a visible owned offer only after the policy gate', () => {
    const { state, content, config } = ownedFixture(1)
    const shop = state.techState!.companies[0]!.shop
    const offer = shop.offers[0]!
    shop.offers[0] = { offerId: offer.offerId, slot: 1, generatedWeek: 10, refreshIndex: 0,
      status: 'AVAILABLE', productId: 'misa_hrms', targetStars: 2,
      priceVnd: content.tech!.families.find(row => row.id === 'hrms')!.basePriceVnd * 2 }
    const commands = techPlayer(state, content, undefined, 14, config)
    expect(commands).toContainEqual({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
    expect(commands.some(row => row.type === 'TRAIN_STAFF')).toBe(false)
    expect(validateCommands(state, 'player', commands, content, config).rejected).toEqual([])
    state.round = 9; shop.week = 9; shop.offers[0].generatedWeek = 9
    expect(techPlayer(state, content, undefined, 14, config)).not.toContainEqual({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
  })

  it('ERROR tech-player-gate seed=1 week=9: holds upgrades until week 10 and falls back without tech', () => {
    const { state, content, config } = ownedFixture(1)
    state.round = 9; state.techState!.companies[0]!.shop.week = 9
    const commands = techPlayer(state, content, undefined, 14, config)
    expect(commands.filter(row => row.type === 'BUY_OFFER').every(row => {
      const offer = state.techState!.companies[0]!.shop.offers.find(offer => offer.offerId === row.offerId)
      return offer?.status !== 'EMPTY' && offer?.targetStars === 1
    })).toBe(true)
    const { tech: _tech, ...noTech } = content
    expect(techPlayer({ ...state, techState: undefined }, noTech, undefined, 14, config)).toEqual(service2Player(state, noTech, undefined, 14))
  })
})
