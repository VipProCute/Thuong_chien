import { describe, expect, it } from 'vitest'
import {
  MatchStateSchema, TechCompanyStateSchema, fixtureMatchConfig, isBalanced,
  type Command, type LedgerEntry, type MatchState, type TechCommand,
} from '@tc/contracts'
import { anPhuBeta as content } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { roundCommands } from '../src/run-round.ts'
import { validateCommands } from '../src/validate.ts'
import { applyTechCommand, techEffects, type TechContext } from '../src/tech/lifecycle.ts'
import { getSupplyPassiveEffects } from '../src/tech/supply.ts'
import { decideNpcTechCommands } from '../src/npc/tech-policy.ts'

const config = { ...fixtureMatchConfig, seed: 321, weeks: 52 as const, stateRules: 'v2' as const,
  marketModel: 'logit-v3' as const, contentVersion: content.contentVersion }
const catalogue = content.tech!
const dmsPrice = catalogue.families.find(row => row.id === 'dms')!.basePriceVnd
const slice = (state: MatchState, id = 'player') => state.techState!.companies.find(row => row.companyId === id)!
const context = (state: MatchState, id = 'player'): TechContext => ({ seed: config.seed, content: catalogue, durationWeeks: 52,
  business: { company: state.companies.find(row => row.id === id)!, content,
    channels: state.channelsState?.companies.find(row => row.companyId === id) } })
const effects = (state: MatchState) => techEffects(context(state), slice(state))
const sum = (entries: LedgerEntry[], account: string, id = 'player') => entries.filter(row => row.companyId === id)
  .flatMap(row => row.lines).filter(line => line.account === account)
  .reduce((total, line) => total + line.debit - line.credit, 0)
const buy = (offerId: string): Command => ({ type: 'BUY_OFFER', offerId, equip: true })
const reroll: TechCommand = { type: 'REROLL_SHOP' }
const prepare = (state: MatchState, round: number): MatchState => ({ ...state, round, phase: 'PREPARE', phaseDeadline: 30_000 })
const saved = (state: MatchState) => MatchStateSchema.parse(JSON.parse(JSON.stringify(state)))

function opening(includeNpc = false) {
  const seats = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const },
    ...(includeNpc ? [{ id: 'rival', name: 'Rival', profile: 'BALANCED' as const }] : [])]
  const state = startMatch(createInitialState(config, content, seats),
    seats.map(row => ({ companyId: row.id, regionId: 'industrial', categoryId: 'C07' })), content, 30_000)
  // Isolate license accounting from GT income; the shared daily market still runs.
  state.gtOrders = []
  return state
}

// Seed offers, not purchases: every star/payment below must pass the real command path.
function offers(state: MatchState, ids: (string | null)[]) {
  const tech = slice(state)
  tech.shop.offers = tech.shop.offers.map((offer, index) => {
    const productId = ids[index]
    const provenance = { offerId: `t321_${tech.shop.week}_${index + 1}`, slot: index + 1,
      generatedWeek: tech.shop.week, refreshIndex: 0 }
    if (!productId) return { ...provenance, status: 'EMPTY', reason: 'INVALIDATED' }
    const product = catalogue.products.find(row => row.id === productId)!
    const stars = ((tech.products.find(row => row.productId === productId)?.stars ?? 0) + 1) as 1 | 2 | 3
    return { ...provenance, status: 'AVAILABLE', productId, targetStars: stars,
      priceVnd: catalogue.families.find(row => row.id === product.familyId)!.basePriceVnd * stars }
  })
  TechCompanyStateSchema.parse(tech)
  return state
}

const resolve = makeResolveWeek({ ...marketModels,
  'logit-v3': { ...marketModels['logit-v3'], outletReorderDay: () => [] } })
function play(state: MatchState, round: number, commands: Command[]) {
  const ready = prepare(state, round)
  const validation = validateCommands(ready, 'player', commands, content, config)
  const accepted = roundCommands(ready, config, content, commands)
  expect(accepted, `ERROR T321 command-path seed=321 week=${round}`).toEqual(validation.accepted)
  const result = resolve({ ...ready, phase: 'LOCKED', phaseDeadline: null }, accepted, config, content)
  expect(result.ledger.every(isBalanced), `ERROR T321 ledger seed=321 week=${round}`).toBe(true)
  expect(() => MatchStateSchema.parse(result.state), `ERROR T321 save-schema seed=321 week=${round}`).not.toThrow()
  return { ...result, validation }
}

function twoStarWms() {
  const state = offers(opening(), [null, 'viettel_wms', 'viettel_wms'])
  return play(state, 1, [buy(slice(state).shop.offers[1]!.offerId), buy(slice(state).shop.offers[2]!.offerId)])
}

function expectWms(state: MatchState, productId: string, stars: 1 | 2) {
  const active = effects(state)
  expect(active.slotsUsed).toBe(1)
  expect(active.activeProducts.map(row => row.productId)).toEqual([productId])
  expect(active.vendors.filter(row => row.count > 0).map(row => [row.vendorId, row.count]))
    .toEqual([[productId.split('_')[0], 1]])
  expect(active.activeProducts[0]!.stars).toBe(stars)
  expect(getSupplyPassiveEffects(catalogue, { wms: active.activeProducts[0]!.stars, tms: null, scm: null, rpa: null })
    .find(row => row.metric === 'process_loss')!.value).toBe(stars === 2 ? 3500 : 1500)
}

describe('T321 Beta shared-round shop acceptance', () => {
  it('S01 ERROR WMS repurchase pays 20M plus 40M for one two-star slot and 35 percent effect seed=321 week=1', () => {
    const initial = offers(opening(), [null, 'viettel_wms', 'viettel_wms'])
    const first = applyTechCommand(context(initial), slice(initial),
      { type: 'BUY_OFFER', offerId: slice(initial).shop.offers[1]!.offerId, equip: true }, initial.companies[0]!.cash)
    expect(first.company.shop.offers[2]).toMatchObject({ status: 'AVAILABLE', productId: 'viettel_wms',
      targetStars: 2, priceVnd: 40_000_000 })
    const result = twoStarWms()
    expect(result.validation.rejected).toEqual([])
    expect(slice(result.state).products).toMatchObject([{ productId: 'viettel_wms', stars: 2,
      purchasePaymentsVnd: [20_000_000, 40_000_000], equipped: true }])
    expect(sum(result.ledger, 'tech_asset')).toBe(60_000_000)
    expect(result.state.ledgerBalances[0]!.balances.tech_asset).toBe(60_000_000)
    expectWms(result.state, 'viettel_wms', 2)
  })

  it('S02 ERROR third star waits for week 10 pays 3P and is excluded after purchase seed=321 week=10', () => {
    let state = twoStarWms().state
    for (let week = 2; week < 9; week++) state = play(state, week, []).state
    expect(slice(state).shop.offers.some(row => row.status !== 'EMPTY' && row.targetStars === 3)).toBe(false)
    slice(state).shop = { ...slice(state).shop, focusProductId: 'viettel_wms', focusMisses: 3 }
    const forged = structuredClone(slice(state))
    forged.shop.offers[1] = { offerId: 'premature_third_star', slot: 2, generatedWeek: 9, refreshIndex: 0,
      status: 'AVAILABLE', productId: 'viettel_wms', targetStars: 3, priceVnd: 60_000_000 }
    expect(() => applyTechCommand(context(state), forged, { type: 'BUY_OFFER', offerId: 'premature_third_star', equip: true },
      state.companies[0]!.cash)).toThrow('Three-star offers are not yet available')
    const early = play(state, 9, [buy('missing_third_star')])
    expect(early.validation.accepted).toEqual([])
    expect(slice(state).shop.offers.some(row => row.status !== 'EMPTY' && row.targetStars === 3)).toBe(false)
    const target = slice(early.state).shop.offers[4]!
    expect(target).toMatchObject({ status: 'AVAILABLE', productId: 'viettel_wms', targetStars: 3, priceVnd: 60_000_000 })
    const bought = play(early.state, 10, [buy(target.offerId), buy(target.offerId), reroll])
    expect(bought.validation.accepted.map(row => row.command)).toEqual([buy(target.offerId), reroll])
    expect(bought.validation.rejected[0]!.reason).toContain('not available')
    expect(slice(bought.state).products).toMatchObject([{ stars: 3, equipped: true,
      purchasePaymentsVnd: [20_000_000, 40_000_000, 60_000_000] }])
    expect(effects(bought.state).slotsUsed).toBe(1)
    expect(sum(bought.ledger, 'tech_asset')).toBe(60_000_000)
    expect(bought.ledger.filter(row => row.cause.startsWith('Tech upkeep ')).flatMap(row => row.lines)
      .filter(line => line.account === 'tech_fees').reduce((total, line) => total + line.debit, 0)).toBe(2_000_000)
    expect(slice(bought.state).shop.offers.every(row => row.status === 'EMPTY' || row.productId !== 'viettel_wms')).toBe(true)
    expect(slice(play(bought.state, 11, [reroll]).state).shop.offers
      .every(row => row.status === 'EMPTY' || row.productId !== 'viettel_wms')).toBe(true)
  }, 60_000)

  it('S03 ERROR another vendor stays one star and swapping never doubles WMS or vendor stacks seed=321 week=2', () => {
    const state = offers(twoStarWms().state, [null, 'vnpt_wms'])
    const result = play(state, 2, [buy(slice(state).shop.offers[1]!.offerId)])
    expect(result.validation.rejected).toEqual([])
    expect(slice(result.state).products).toMatchObject([
      { productId: 'viettel_wms', stars: 2, equipped: true, purchasePaymentsVnd: [20_000_000, 40_000_000] },
      { productId: 'vnpt_wms', stars: 1, equipped: false, purchasePaymentsVnd: [20_000_000] },
    ])
    expectWms(result.state, 'viettel_wms', 2)
    const swapped = play(result.state, 3, [{ type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: false }])
    expect(swapped.validation.rejected).toEqual([])
    expectWms(swapped.state, 'vnpt_wms', 1)
    expect(slice(swapped.state).products.find(row => row.productId === 'viettel_wms'))
      .toMatchObject({ stars: 2, equipped: false })
    expect(sum(swapped.ledger, 'tech_asset')).toBe(0)
  })

  it('S09 ERROR SOLD retry after JSON reload cannot charge or upgrade while duplicate offers reprice seed=321 week=1', () => {
    const state = offers(opening(), ['viettel_dms', 'viettel_dms'])
    const id = slice(state).shop.offers[0]!.offerId
    const duplicate = slice(state).shop.offers[1]!.offerId
    const result = play(state, 1, [buy(id), buy(id), buy(duplicate)])
    const control = play(state, 1, [buy(id), buy(duplicate)])
    expect(result.validation.rejected.map(row => row.command)).toEqual([buy(id)])
    expect(result.stateHash).toBe(control.stateHash)
    expect(result.ledger).toEqual(control.ledger)
    expect(slice(result.state).products).toMatchObject([{ stars: 2, purchasePaymentsVnd: [dmsPrice, 2 * dmsPrice] }])
    expect(sum(result.ledger, 'tech_asset')).toBe(3 * dmsPrice)
    const locked = play(saved(result.state), 2, [buy(id)])
    const noRetry = play(result.state, 2, [])
    expect(locked.validation.accepted).toEqual([])
    expect(locked.stateHash).toBe(noRetry.stateHash)
    expect(locked.ledger).toEqual(noRetry.ledger)
  })

  it('S10 ERROR retained reroll survives purchase removal and JSON replay without a fee refund seed=321 week=1', () => {
    const state = opening()
    const committed = applyTechCommand(context(state), slice(state), reroll, state.companies[0]!.cash)
    const offer = committed.company.shop.offers.find(row => row.status === 'AVAILABLE')!
    const purchase = buy(offer.offerId)
    const preview = applyTechCommand(context(state), committed.company, purchase as TechCommand, committed.cashVnd)
    expect(preview.company.shop.rerollsUsed).toBe(1)
    expect(committed.company.shop.rerollsUsed).toBe(1)
    const retained = play(state, 1, [reroll])
    const resumed = play(saved(state), 1, [reroll])
    expect(resumed.stateHash).toBe(retained.stateHash)
    expect(resumed.ledger).toEqual(retained.ledger)
    expect(sum(retained.ledger, 'tech_fees')).toBe(catalogue.rules.rerollCostVnd)
    expect(slice(retained.state).products).toEqual([])
    expect(slice(saved(retained.state)).shop).toEqual(slice(retained.state).shop)
    // The shared round resets the weekly counter only when advancing to next week's shop.
    expect(slice(retained.state).shop).toMatchObject({ week: 2, rerollsUsed: 0 })
  })

  // S10 draft-replacement exploit is closed in the server: server/test/reroll-commit.test.ts (T323).

  it('S11 ERROR one-week lock preserves unsold IDs refills SOLD and expires before following shop seed=321 week=1', () => {
    const state = opening()
    const original = structuredClone(slice(state).shop)
    const offer = original.offers.find(row => row.status === 'AVAILABLE')!
    const result = play(state, 1, [buy(offer.offerId), { type: 'LOCK_SHOP', locked: true }])
    expect(result.validation.rejected).toEqual([])
    const next = slice(result.state).shop
    expect(next).toMatchObject({ week: 2, lockedForWeek: null })
    for (const row of original.offers) {
      if (row.status === 'AVAILABLE' && row.offerId !== offer.offerId) expect(next.offers[row.slot - 1]!.offerId).toBe(row.offerId)
    }
    expect(next.offers[offer.slot - 1]).toMatchObject({ generatedWeek: 2, status: 'AVAILABLE' })
    expect(next.offers[offer.slot - 1]!.offerId).not.toBe(offer.offerId)
    const following = slice(play(saved(result.state), 2, []).state).shop
    expect(following.offers.every(row => row.generatedWeek === 3)).toBe(true)
    expect(following.offers.map(row => row.offerId)).not.toEqual(next.offers.map(row => row.offerId))
  })

  it('S12 ERROR three real focus misses guarantee next slot five and changing focus resets pity seed=321 week=2', () => {
    const ids = ['viettel_dms', 'viettel_erp', 'viettel_hrms']
    const bought = play(opening(), 1, ids.map(productId => ({ type: 'BUY_DIRECT_ACTIVE', productId, equip: true })))
    expect(bought.validation.rejected).toEqual([])
    const state = bought.state
    const ctx = context(state)
    const trials = ids.map(productId => {
      let step = applyTechCommand(ctx, slice(state), { type: 'SET_TECH_FOCUS', productId }, state.companies[0]!.cash)
      const misses: number[] = []
      const targets: (string | undefined)[] = []
      for (let refresh = 1; refresh <= 3; refresh++) {
        step = applyTechCommand(ctx, step.company, reroll, step.cashVnd)
        misses.push(step.company.shop.focusMisses)
        const slot = step.company.shop.offers[4]!
        targets.push(slot.status === 'AVAILABLE' ? slot.productId : undefined)
      }
      return { productId, step, misses, targets }
    })
    const trial = trials.find(row => row.misses.join() === '1,2,3')!
    expect(trial, 'ERROR S12 real-miss-fixture seed=321 week=2').toBeDefined()
    expect(trial.targets.every(id => id !== trial.productId)).toBe(true)
    const focus: TechCommand = { type: 'SET_TECH_FOCUS', productId: trial.productId }
    const result = play(state, 2, [focus, reroll, reroll, reroll])
    expect(result.validation.rejected).toEqual([])
    expect(sum(result.ledger.filter(row => row.cause === 'Làm mới cửa hàng công nghệ'), 'cash')).toBe(-3 * catalogue.rules.rerollCostVnd)
    expect(slice(result.state).shop.offers[4]).toMatchObject({ status: 'AVAILABLE', productId: trial.productId, targetStars: 2 })
    expect(slice(result.state).shop.focusMisses).toBe(0)
    const other = ids.find(id => id !== trial.productId)!
    const changed = applyTechCommand(ctx, trial.step.company, { type: 'SET_TECH_FOCUS', productId: other }, trial.step.cashVnd)
    expect(changed.company.shop).toMatchObject({ focusProductId: other, focusMisses: 0, rerollsUsed: 3 })
    const reset = play(state, 2, [focus, reroll, reroll, reroll,
      { type: 'SET_TECH_FOCUS', productId: other }, { type: 'LOCK_SHOP', locked: true }])
    expect(reset.validation.rejected).toEqual([])
    expect(slice(reset.state).shop).toMatchObject({ focusProductId: other, focusMisses: 0 })
  })

  it('S14 ERROR repeated purchase upgrade sale cycles lose 60 percent and direct first buy never resets seed=321 week=10', () => {
    let state = opening()
    for (let week = 1; week < 10; week++) state = play(state, week, []).state
    offers(state, ['viettel_dms', 'viettel_dms', 'viettel_dms', 'viettel_dms', 'viettel_dms'])
    const ids = slice(state).shop.offers.map(row => row.offerId)
    const denied: Command[] = [
      { type: 'BUY_DIRECT_ACTIVE', productId: 'vnpt_dms', equip: true },
      { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true },
    ]
    const first = play(state, 10, [
      { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: false }, buy(ids[0]!), buy(ids[1]!),
      { type: 'SELL_TECH', productId: 'viettel_dms' }, ...denied,
    ])
    expect(first.validation.rejected.map(row => row.command)).toEqual(denied)
    expect(first.validation.rejected.every(row => row.reason.includes('first lifetime'))).toBe(true)
    const next = offers(saved(first.state), ['viettel_dms', 'viettel_dms', 'viettel_dms'])
    const result = play(next, 11, [...slice(next).shop.offers.filter(row => row.status === 'AVAILABLE').map(row => buy(row.offerId)),
      { type: 'SELL_TECH', productId: 'viettel_dms' }, ...denied])
    expect(result.validation.rejected.map(row => row.command)).toEqual(denied)
    const ledger = [...first.ledger, ...result.ledger]
    const purchases = ledger.filter(row => row.cause.startsWith('Mua công nghệ'))
    const sales = ledger.filter(row => row.cause.startsWith('Bán công nghệ'))
    expect(purchases).toHaveLength(6)
    expect(sales).toHaveLength(2)
    const firstCost = dmsPrice * (catalogue.rules.directFirstActivePriceBps / 10_000 + 2 + 3)
    const secondCost = dmsPrice * catalogue.rules.purchaseMultipliers.reduce((total, value) => total + value, 0)
    const refunds = [firstCost, secondCost].map(cost => Math.floor(cost * catalogue.rules.sellRefundBps / 10_000))
    const loss = firstCost + secondCost - refunds[0]! - refunds[1]!
    expect(sum(purchases, 'tech_asset')).toBe(firstCost + secondCost)
    expect(sales.map(row => sum([row], 'cash'))).toEqual(refunds)
    expect(sum([...purchases, ...sales], 'cash')).toBe(-loss)
    expect(sum([...purchases, ...sales], 'tech_fees')).toBe(loss)
    expect(sum([...purchases, ...sales], 'tech_asset')).toBe(0)
    expect(slice(result.state)).toMatchObject({ products: [], everOwnedActiveFamilies: ['dms'] })
    expect(result.state.ledgerBalances[0]!.balances.tech_asset ?? 0).toBe(0)
    expect(play(saved(result.state), 12, denied).validation.accepted).toEqual([])
  }, 60_000)

  it('S18 ERROR NPC and player pay identical catalogue upgrade prices and JSON replay matches seed=321 week=1', () => {
    const initial = offers(opening(true), [null, 'viettel_wms', 'viettel_wms'])
    expect(initial.techState!.companies.every(row => row.products.length === 0)).toBe(true)
    slice(initial, 'rival').shop.offers = slice(initial).shop.offers.map(row => ({ ...row, offerId: `rival_${row.offerId}` }))
    function resolveBoth(state: MatchState) {
      const ready = prepare(state, 1)
      // Synthetic public benefits isolate economics; production utility-v3 composition has separate regression coverage.
      const npc = decideNpcTechCommands(context(ready, 'rival'), { company: slice(ready, 'rival'),
        cashVnd: ready.companies.find(row => row.id === 'rival')!.cash, profile: 'BALANCED',
        estimates: [{ productId: 'viettel_wms', grossWeeklyBenefitVnd: [10_000_000, 30_000_000, 60_000_000] }] })
      const human = slice(ready).shop.offers.filter(row => row.status === 'AVAILABLE').map(row => buy(row.offerId))
      expect(npc).toEqual(slice(ready, 'rival').shop.offers.filter(row => row.status === 'AVAILABLE').map(row => buy(row.offerId)))
      const accepted = [{ id: 'player', commands: human }, { id: 'rival', commands: npc }].flatMap(({ id, commands }) => {
        const validation = validateCommands(ready, id, commands, content, config)
        expect(validation.rejected).toEqual([])
        return validation.accepted
      })
      const result = resolve({ ...ready, phase: 'LOCKED', phaseDeadline: null }, accepted, config, content)
      expect(result.ledger.every(isBalanced)).toBe(true)
      MatchStateSchema.parse(result.state)
      return result
    }
    const live = resolveBoth(initial)
    const resumed = resolveBoth(saved(initial))
    expect(resumed.stateHash).toBe(live.stateHash)
    expect(resumed.state).toEqual(live.state)
    expect(resumed.ledger).toEqual(live.ledger)
    for (const id of ['player', 'rival']) {
      expect(slice(live.state, id).products).toMatchObject([{ productId: 'viettel_wms', stars: 2, equipped: true,
        purchasePaymentsVnd: [20_000_000, 40_000_000] }])
      const purchases = live.ledger.filter(row => row.cause.startsWith('Mua công nghệ'))
      expect(sum(purchases, 'tech_asset', id)).toBe(60_000_000)
      expect(sum(purchases, 'cash', id)).toBe(-60_000_000)
      expect(sum(live.ledger.filter(row => row.cause.startsWith('Tech upkeep ')), 'tech_fees', id)).toBe(1_000_000)
    }
    expect(slice(live.state, 'rival').products).toEqual(slice(live.state).products)
  })

  // Repro: S19 needs actual paired focus/no-focus 52-week samples and median/p90/spend/abandonment output; a unit smoke cannot establish these, and BETA-COMMON assigns experiments to the coordinator.
  it.todo('S19 ERROR measure focused and unfocused 52-week three-star timing costs and abandonment seed=321 week=52')
})
