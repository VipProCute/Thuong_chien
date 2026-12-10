import { describe, expect, it } from 'vitest'
import {
  CompanyProfileSchema, PublicContentSchema, TechCompanyStateSchema, TechContentSchema, TechOwnedProductSchema,
  fixtureBetaContent, fixtureBetaMatchState,
  type TechCommand, type TechCompanyState, type TechOwnedProduct,
} from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { decideNpcTechCommands, type NpcTechPolicyInput } from '../src/npc/tech-policy.ts'
import { applyTechCommand, type TechContext } from '../src/tech/lifecycle.ts'

const { cohorts: _cohorts, market: _market, events: _events, eventRules: _rules, onlineReach: _reach, ...publicData } = fixtureBetaContent
const ctx: TechContext = { seed: 11, content: betaTech, durationWeeks: 52,
  business: { company: { ...structuredClone(fixtureBetaMatchState.companies[0]!), id: 'npc', profile: 'BALANCED' },
    content: PublicContentSchema.parse(publicData), channels: { companyId: 'npc', retailSites: [], onlineChannels: [] } } }
const profiles = CompanyProfileSchema.options.filter(profile => profile !== 'PLAYER')
const family = (productId: string) => betaTech.families.find(family => productId.endsWith(`_${family.id}`))!
function owned(productId: string, equipped = true, stars: 1 | 2 | 3 = 1): TechOwnedProduct {
  const product = betaTech.products.find(product => product.id === productId)!
  const price = family(productId).basePriceVnd
  return TechOwnedProductSchema.parse({ productId, familyId: product.familyId, vendorId: product.vendorId,
    stars, equipped, purchasePaymentsVnd: [price, price * 2, price * 3].slice(0, stars),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] })
}
function company(products: TechOwnedProduct[] = [], offers: string[] = [], week = 10): TechCompanyState {
  return TechCompanyStateSchema.parse({ companyId: 'npc', capacityLevel: 1, capacityUpgradeWeek: 0, products,
    everOwnedActiveFamilies: [...new Set(products.filter(product => ['dms', 'erp', 'hrms'].includes(product.familyId))
      .map(product => product.familyId))],
    shop: { week, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
      offers: [1, 2, 3, 4, 5].map(slot => {
        const productId = offers[slot - 1]
        const base = { offerId: `offer-${slot}`, slot, generatedWeek: week, refreshIndex: 0 }
        if (!productId) return { ...base, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }
        const targetStars = (products.find(product => product.productId === productId)?.stars ?? 0) + 1
        return { ...base, status: 'AVAILABLE', productId, targetStars, priceVnd: targetStars * family(productId).basePriceVnd }
      }) },
  })
}
const estimate = (productId: string, ...benefits: [number, number, number]): NpcTechPolicyInput['estimates'][number] =>
  ({ productId, grossWeeklyBenefitVnd: benefits })
const input = (state = company(), estimates: NpcTechPolicyInput['estimates'] = [], cashVnd = 100_000_000): NpcTechPolicyInput =>
  ({ company: state, estimates, cashVnd, profile: 'BALANCED' })
function replay(view: NpcTechPolicyInput, commands: TechCommand[], context = ctx) {
  let state = view.company
  let cash = view.cashVnd
  for (const command of commands) {
    const step = applyTechCommand(context, state, command, cash)
    state = step.company
    cash = step.cashVnd
    expect(Number.isSafeInteger(cash)).toBe(true)
    expect(cash).toBeGreaterThanOrEqual(0)
  }
  return { company: state, cashVnd: cash }
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

// Synthetic owner estimates test the policy, not calibrated savings or future random outcomes.
describe('NPC public tech policy', () => {
  it('ERROR tech-public-exposure seed=11 week=10: public business facts gate benefits and purchases without private content', () => {
    const view = input(company([], ['', 'viettel_wms']), [estimate('viettel_wms', 6_000_000, 6_000_000, 6_000_000)])
    expect(ctx.business!.content).not.toHaveProperty('cohorts')
    expect(decideNpcTechCommands(ctx, view)).toEqual([{ type: 'BUY_OFFER', offerId: 'offer-2', equip: true }])
    expect(decideNpcTechCommands({ ...ctx, business: undefined }, view)).toEqual([])
    const noWarehouse = structuredClone(ctx)
    noWarehouse.business!.company.warehouseCapacityUnits = 0
    expect(decideNpcTechCommands(noWarehouse, view)).toEqual([])
    const foreign = structuredClone(ctx)
    foreign.business!.company.id = 'another-company'
    expect(() => decideNpcTechCommands(foreign, view)).toThrow('another company')
    const invalid = structuredClone(ctx)
    invalid.business!.company.warehouseCapacityUnits = -1
    expect(() => decideNpcTechCommands(invalid, view)).toThrow()
    const foreignChannel = structuredClone(ctx)
    foreignChannel.business!.channels!.onlineChannels = [{ companyId: 'another-company', kind: 'D2C', status: 'OPEN',
      openedWeek: 1, activationWeek: 2, closedWeek: null }]
    expect(() => decideNpcTechCommands(foreignChannel, view)).toThrow('another company')
  })

  it('ERROR tech-policy-research seed=11 week=17: Forecast preserves authoritative history and fails closed without it', () => {
    const view = input(company([owned('fpt_dwh')], ['', 'fpt_ai_forecast'], 17),
      [estimate('fpt_ai_forecast', 30_000_000, 30_000_000, 30_000_000)])
    const research: NonNullable<TechContext['research']> = {
      content: anPhuBeta.research!, state: { matchId: 'match', throughRound: 16,
        companies: [{ companyId: 'npc', throughRound: 16, history: [13, 14, 15, 16].map(round => ({
          companyId: 'npc', round, sectors: [], cashVnd: 0, inventoryCostVnd: 0,
          receivablesVnd: 0, payablesVnd: 0, wagesVnd: 0, profitVnd: 0,
        })) }] },
    }
    const context = { ...ctx, research }
    const before = structuredClone({ context, view })
    const commands = decideNpcTechCommands(context, view)
    expect(commands).toEqual([{ type: 'BUY_OFFER', offerId: 'offer-2', equip: true }])
    expect(replay(view, commands, context).company.products.find(row => row.familyId === 'ai_forecast')?.equipped).toBe(true)
    expect({ context, view }).toEqual(before)
    expect(decideNpcTechCommands(ctx, view)).toEqual([])
    const short = structuredClone(context)
    short.research.state.companies[0].history.shift()
    expect(decideNpcTechCommands(short, view)).toEqual([])
    const inactive = structuredClone(view)
    inactive.company.products[0].equipped = false
    expect(decideNpcTechCommands(context, inactive)).toEqual([])
  })

  it.each(profiles)('ERROR tech-policy-buy %s seed=11 week=10: all seven profiles buy and equip through the player lifecycle', profile => {
    const view = input(company([], ['', 'viettel_wms']), [estimate('viettel_wms', 6_000_000, 6_000_000, 6_000_000)])
    view.profile = profile
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands).toEqual([{ type: 'BUY_OFFER', offerId: 'offer-2', equip: true }])
    expect(replay(view, commands)).toMatchObject({ cashVnd: 80_000_000,
      company: { products: [{ productId: 'viettel_wms', stars: 1, equipped: true }] } })
  })

  it('ERROR tech-profile-payback seed=11 week=10: existing five/eight-week horizons change the same public opportunity', () => {
    const view = input(company([], ['', 'viettel_wms']), [estimate('viettel_wms', 4_000_000, 4_000_000, 4_000_000)])
    expect(decideNpcTechCommands(ctx, { ...view, profile: 'COST_LEADER' })).toEqual([])
    expect(decideNpcTechCommands(ctx, { ...view, profile: 'COVERAGE_BUILDER' })[0]?.type).toBe('BUY_OFFER')
    expect(decideNpcTechCommands(ctx, { ...view, profile: 'LEAN_OPERATOR' })[0]?.type).toBe('BUY_OFFER')
  })

  it('ERROR tech-profile-liquidity seed=11 week=10: safety windows reserve catalogue upkeep after purchases', () => {
    const view = input(company([], ['', 'viettel_wms']), [estimate('viettel_wms', 6_000_000, 6_000_000, 6_000_000)], 22_000_000)
    expect(decideNpcTechCommands(ctx, { ...view, profile: 'COST_LEADER' })).toEqual([])
    expect(decideNpcTechCommands(ctx, { ...view, profile: 'DIGITAL_OPTIMIZER' })[0]?.type).toBe('BUY_OFFER')
  })

  it('ERROR tech-reprice seed=11 week=10: duplicate offers upgrade one SKU at P/2P/3P and share the same cash', () => {
    const view = input(company([], ['', 'viettel_wms', 'viettel_wms', 'viettel_wms']),
      [estimate('viettel_wms', 10_000_000, 30_000_000, 60_000_000)], 130_000_000)
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands).toHaveLength(3)
    expect(commands.every(command => command.type === 'BUY_OFFER')).toBe(true)
    expect(replay(view, commands)).toMatchObject({ cashVnd: 10_000_000,
      company: { products: [{ stars: 3, equipped: true, purchasePaymentsVnd: [20_000_000, 40_000_000, 60_000_000] }] } })
    const tight = { ...view, cashVnd: 50_000_000 }
    expect(replay(tight, decideNpcTechCommands(ctx, tight)).company.products[0]?.stars).toBe(1)
  })

  it('ERROR tech-incremental-roi seed=11 week=10: no upgrade when incremental saving does not repay its price', () => {
    const view = input(company([owned('viettel_tms')], ['', 'viettel_tms']),
      [estimate('viettel_tms', 5_000_000, 6_000_000, 7_000_000)])
    // GDD §5.4: 40M upgrade cannot repay on only 0.5M/week incremental net benefit.
    expect(decideNpcTechCommands(ctx, view)).toEqual([])
  })

  it('ERROR tech-bench-equip seed=11 week=10: an owned benched license needs no second purchase', () => {
    const view = input(company([owned('viettel_wms', false)]), [estimate('viettel_wms', 6_000_000, 6_000_000, 6_000_000)])
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands).toEqual([{ type: 'EQUIP_TECH', productId: 'viettel_wms', sellReplaced: false }])
    expect(replay(view, commands).cashVnd).toBe(view.cashVnd)
  })

  it('ERROR tech-vendor-swap seed=11 week=10: compare incremental benefits and preserve displaced stars/payments', () => {
    const old = owned('viettel_wms', true, 2)
    const view = input(company([old, owned('vnpt_wms', false)]),
      [estimate('viettel_wms', 2_000_000, 4_000_000, 6_000_000), estimate('vnpt_wms', 8_000_000, 8_000_000, 8_000_000)])
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands).toEqual([{ type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: false }])
    expect(replay(view, commands).company.products[0]).toEqual({ ...old, equipped: false })
  })

  it('ERROR tech-full-slots seed=11 week=10: make room for a valuable bench family without selling anything', () => {
    const products = ['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms'].map(id => owned(id))
    const view = input(company([...products, owned('viettel_tms', false)]),
      [...products.map(product => estimate(product.productId, 2_000_000, 2_000_000, 2_000_000)),
        estimate('viettel_tms', 10_000_000, 10_000_000, 10_000_000)])
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands.map(command => command.type)).toEqual(['UNEQUIP_TECH', 'EQUIP_TECH'])
    const final = replay(view, commands).company
    expect(final.products).toHaveLength(5)
    expect(final.products.filter(product => product.equipped)).toHaveLength(4)
    expect(final.products.find(product => product.productId === 'viettel_tms')?.equipped).toBe(true)
  })

  it('ERROR tech-arrears seed=11 week=10: paying and re-equipping suspended bench tech is legal and budgeted atomically', () => {
    const suspended = { ...owned('viettel_wms', false), lastUpkeepWeek: 9, suspendedFromWeek: 10,
      arrears: [{ payableId: 'unpaid', week: 9, outstandingVnd: 500_000 }] }
    const view = input(company([suspended]), [estimate('viettel_wms', 6_000_000, 6_000_000, 6_000_000)])
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands).toEqual([{ type: 'PAY_TECH_ARREARS', productId: 'viettel_wms' },
      { type: 'EQUIP_TECH', productId: 'viettel_wms', sellReplaced: false }])
    expect(replay(view, commands)).toMatchObject({ cashVnd: 99_500_000, company: { products: [{ arrears: [], equipped: true }] } })
    expect(decideNpcTechCommands(ctx, { ...view, cashVnd: 499_999 })).toEqual([])
  })

  it('ERROR tech-scheduled-suspension seed=11 week=10: clear arrears before next-week benefits would disappear', () => {
    const suspended = { ...owned('viettel_wms'), lastUpkeepWeek: 10, suspendedFromWeek: 11,
      arrears: [{ payableId: 'unpaid', week: 10, outstandingVnd: 500_000 }] }
    const view = input(company([suspended]), [estimate('viettel_wms', 6_000_000, 6_000_000, 6_000_000)])
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands).toEqual([{ type: 'PAY_TECH_ARREARS', productId: 'viettel_wms' }])
    expect(replay(view, commands).company.products[0]?.arrears).toEqual([])
  })

  it('ERROR tech-tier-schedule seed=11 week=5: search opens tier 3 without changing legacy decisions', () => {
    const { shopTierWeightsByWeek: _schedule, ...legacy } = betaTech
    const estimates = [estimate('viettel_scm', 100_000_000, 100_000_000, 100_000_000)]
    for (const content of [betaTech, legacy]) {
      const context = { ...ctx, content }
      expect(decideNpcTechCommands(context, input(company([], [], 4), estimates))).toEqual([])
      const view = input(company([], [], 5), estimates)
      const commands = decideNpcTechCommands(context, view)
      expect(commands[0]).toEqual({ type: 'REROLL_SHOP' })
      replay(view, commands, context)
    }
  })

  it('ERROR tech-forecast-schedule seed=11 week=9: Beta searches earlier than legacy', () => {
    const { shopTierWeightsByWeek: _schedule, ...legacy } = betaTech
    const research: NonNullable<TechContext['research']> = {
      content: anPhuBeta.research!, state: { matchId: 'match', throughRound: 8,
        companies: [{ companyId: 'npc', throughRound: 8, history: [5, 6, 7, 8].map(round => ({
          companyId: 'npc', round, sectors: [], cashVnd: 0, inventoryCostVnd: 0,
          receivablesVnd: 0, payablesVnd: 0, wagesVnd: 0, profitVnd: 0,
        })) }] },
    }
    const view = input(company([owned('fpt_dwh')], [], 9), [estimate('fpt_ai_forecast', 100_000_000, 100_000_000, 100_000_000)])
    expect(decideNpcTechCommands({ ...ctx, content: legacy, research }, view)).toEqual([])
    const context = { ...ctx, research }
    const commands = decideNpcTechCommands(context, view)
    expect(commands[0]).toEqual({ type: 'REROLL_SHOP' })
    replay(view, commands, context)
  })

  it('ERROR tech-reroll-no-oracle seed=11 week=10: pay before observing fresh offers, even if the desired SKU misses', () => {
    const view = input(company(), [estimate('viettel_wms', 50_000_000, 50_000_000, 50_000_000)])
    for (const seed of [11, 12, 13]) {
      const context = { ...ctx, seed }
      const commands = decideNpcTechCommands(context, view)
      expect(commands[0], `ERROR first-reroll seed=${seed} week=10`).toEqual({ type: 'REROLL_SHOP' })
      expect(commands.filter(command => command.type === 'REROLL_SHOP').length).toBeLessThanOrEqual(3)
      expect(replay(view, commands, context).cashVnd).toBeLessThanOrEqual(view.cashVnd - context.content.rules.rerollCostVnd)
    }
  })

  it('ERROR tech-reroll-cost seed=11 week=10: search costs and existing reroll limits cannot be ignored', () => {
    const view = input(company(), [estimate('viettel_wms', 5_000_000, 5_000_000, 5_000_000)])
    const content = structuredClone(betaTech)
    content.rules.rerollCostVnd = 5_000_000
    const context = { ...ctx, content }
    // 4.5M net * 5 weeks = 22.5M: a 20M purchase plus a 5M search fails payback.
    expect(decideNpcTechCommands(context, view)).toEqual([])
    const exhausted = company()
    exhausted.shop.rerollsUsed = 3
    exhausted.shop.offers = exhausted.shop.offers.map(offer => ({ ...offer, refreshIndex: 3 }))
    const rich = input(exhausted, [estimate('viettel_wms', 50_000_000, 50_000_000, 50_000_000)])
    expect(decideNpcTechCommands(context, rich)).toEqual([])
  })

  it('ERROR tech-direct-active seed=11 week=10: first lifetime ACTIVE purchase uses the public premium', () => {
    const view = input(company(), [estimate('viettel_dms', 10_000_000, 10_000_000, 10_000_000)])
    const commands = decideNpcTechCommands(ctx, view)
    expect(commands).toEqual([{ type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }])
    expect(replay(view, commands).cashVnd).toBe(view.cashVnd
      - family('viettel_dms').basePriceVnd * betaTech.rules.directFirstActivePriceBps / 10_000)
  })

  it('ERROR tech-prerequisites seed=11 week=10: no purchase/reroll for unavailable forecasts, disabled content or unopened tiers', () => {
    const forecast = betaTech.products.find(product => product.familyId === 'ai_forecast')!.id
    const view = input(company(), [estimate(forecast, 100_000_000, 100_000_000, 100_000_000)])
    expect(decideNpcTechCommands(ctx, view)).toEqual([])
    const late = input(company([], [], 26), view.estimates)
    expect(decideNpcTechCommands(ctx, late)).toEqual([])
    const disabled = TechContentSchema.parse({ ...betaTech, products: betaTech.products.map(product =>
      product.id === 'viettel_wms' ? { ...product, enabled: false } : product) })
    const wms = input(company([], ['', 'viettel_wms']), [estimate('viettel_wms', 100_000_000, 100_000_000, 100_000_000)])
    expect(decideNpcTechCommands({ ...ctx, content: disabled }, wms)).toEqual([])
  })

  it('ERROR tech-horizon seed=11 week=52: next-week effects, not current-week gains, bound ROI for all durations', () => {
    for (const durationWeeks of [12, 26, 52] as const) {
      const context = { ...ctx, durationWeeks }
      const view = input(company([], ['', 'viettel_wms'], durationWeeks), [estimate('viettel_wms', 100_000_000, 100_000_000, 100_000_000)])
      expect(decideNpcTechCommands(context, view)).toEqual([])
      const short = { ...view, company: company([], ['', 'viettel_wms'], durationWeeks - 1),
        estimates: [estimate('viettel_wms', 10_000_000, 10_000_000, 10_000_000)] }
      expect(decideNpcTechCommands(context, short)).toEqual([])
    }
  })

  it('ERROR tech-zero-net seed=11 week=10: cash alone never justifies unknown, zero or fee-negative benefits', () => {
    for (const benefit of [0, 499_999, 500_000]) {
      const view = input(company([], ['', 'viettel_wms']), [estimate('viettel_wms', benefit, benefit, benefit)])
      expect(decideNpcTechCommands(ctx, view)).toEqual([])
    }
    const broke = input(company([], ['', 'viettel_wms']), [estimate('viettel_wms', 100_000_000, 100_000_000, 100_000_000)], 0)
    expect(decideNpcTechCommands(ctx, broke)).toEqual([])
  })

  it('ERROR tech-star-gate seed=11 week=9: no search for three stars before the duration-specific unlock week', () => {
    for (const [durationWeeks, week] of [[12, 5], [26, 9], [52, 9]] as const) {
      const view = input(company([owned('viettel_wms', true, 2)], [], week),
        [estimate('viettel_wms', 2_000_000, 5_000_000, 100_000_000)])
      expect(decideNpcTechCommands({ ...ctx, durationWeeks }, view)).toEqual([])
    }
  })

  it('ERROR tech-full-bench seed=11 week=10: owned upgrades stay legal but new first-star purchases cannot bypass the bench limit', () => {
    const equipped = ['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms'].map(id => owned(id))
    const bench = ['vnpt_wms', 'vnpt_dms', 'vnpt_hrms', 'vnpt_tms', 'misa_dms', 'misa_erp', 'misa_hrms', 'viettel_tms']
      .map(id => owned(id, false))
    const state = company([...equipped, ...bench], ['', 'viettel_wms', 'vnpt_crm'])
    const view = input(state, [...equipped.map(product => estimate(product.productId, 5_000_000, 30_000_000, 30_000_000)),
      estimate('vnpt_crm', 100_000_000, 100_000_000, 100_000_000)])
    const commands = decideNpcTechCommands(ctx, view)
    const final = replay(view, commands).company
    expect(final.products.find(product => product.productId === 'viettel_wms')?.stars).toBe(2)
    expect(final.products.some(product => product.productId === 'vnpt_crm')).toBe(false)
    expect(final.products.filter(product => !product.equipped)).toHaveLength(8)
  })

  it('ERROR tech-previous-search-cost seed=11 week=10: existing paid search remains part of acquisition payback', () => {
    const state = company([], ['', 'viettel_wms'])
    state.shop.rerollsUsed = 1
    state.shop.offers = state.shop.offers.map(offer => ({ ...offer, refreshIndex: 1 }))
    const view = input(state, [estimate('viettel_wms', 5_000_000, 5_000_000, 5_000_000)])
    const content = structuredClone(betaTech)
    // The prior search must push the visible purchase beyond its payback budget.
    content.rules.rerollCostVnd = 5_000_000
    expect(decideNpcTechCommands({ ...ctx, content }, view)).toEqual([])
  })

  it('ERROR tech-public-purity seed=11 week=10: frozen inputs, repeat calls and catalogue/estimate ordering have identical commands', () => {
    const view = freeze(input(company([], ['viettel_dms', 'viettel_wms']),
      [estimate('viettel_wms', 6_000_000, 6_000_000, 6_000_000), estimate('viettel_dms', 6_000_000, 6_000_000, 6_000_000)]))
    const context = freeze(structuredClone(ctx))
    const before = JSON.stringify({ context, view })
    const commands = decideNpcTechCommands(context, view)
    expect(decideNpcTechCommands(context, view)).toEqual(commands)
    expect(decideNpcTechCommands({ ...ctx, content: { ...betaTech, products: [...betaTech.products].reverse(),
      families: [...betaTech.families].reverse(), vendors: [...betaTech.vendors].reverse() } },
    { ...view, estimates: [...view.estimates].reverse() })).toEqual(commands)
    expect(JSON.stringify({ context, view })).toBe(before)
    expect(replay(view, commands).company.products).toHaveLength(2)
    expect(decideNpcTechCommands(ctx, input(company([], ['', 'viettel_wms'])))).toEqual([])
    expect(() => decideNpcTechCommands(ctx, { ...view, opponents: [] } as NpcTechPolicyInput)).toThrow()
  })

  it('ERROR tech-invalid-input seed=11 week=10: reject malformed public data and unsafe money rather than rounding', () => {
    const view = input()
    for (const cashVnd of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => decideNpcTechCommands(ctx, { ...view, cashVnd })).toThrow()
    }
    expect(() => decideNpcTechCommands(ctx, { ...view, profile: 'PLAYER' } as unknown as NpcTechPolicyInput)).toThrow()
    const row = estimate('viettel_wms', 1, 2, 3)
    expect(() => decideNpcTechCommands(ctx, { ...view, estimates: [row, row] })).toThrow('Duplicate')
    expect(() => decideNpcTechCommands(ctx, { ...view, estimates: [estimate('viettel_wms', 0.1, 2, 3)] })).toThrow()
    const over = input(company([owned('viettel_wms'), owned('viettel_tms')]),
      [estimate('viettel_wms', Number.MAX_SAFE_INTEGER, 0, 0), estimate('viettel_tms', Number.MAX_SAFE_INTEGER, 0, 0)])
    expect(() => decideNpcTechCommands(ctx, over)).toThrow('overflow')
  })
})
