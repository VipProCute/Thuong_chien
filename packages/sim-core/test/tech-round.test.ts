import { describe, expect, it } from 'vitest'
import {
  ContentSchema, MatchStateSchema, fixtureContentMini, fixtureMatchConfig, isBalanced,
  type Command, type Content, type LedgerEntry, type MatchConfig, type MatchState, type TechShopState,
} from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { applyTechCommand, createInitialState, resolveWeek, roundCommands, startMatch, techEffects, validateCommands, TECH_UPKEEP_SUPPLIER } from '../src/index.ts'
import { availableCash } from '../src/validate.ts'

const content: Content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech })
const config: MatchConfig = { ...fixtureMatchConfig, seed: 11, weeks: 52, stateRules: 'v2' }
const ctx = { seed: config.seed, content: betaTech, durationWeeks: 52 as const }
const seats = [{ id: 'player', name: 'Player', profile: 'PLAYER' as const }, { id: 'rival', name: 'Rival', profile: 'COST_LEADER' as const }]

function opening(): MatchState {
  const initial = createInitialState(config, content, seats)
  return startMatch(initial, seats.map(seat => ({ companyId: seat.id, regionId: 'industrial', categoryId: 'C07' })), content, 30_000)
}
const prepare = (state: MatchState, round: number): MatchState => ({ ...state, round, phase: 'PREPARE', phaseDeadline: round * 30_000 })
function play(state: MatchState, round: number, draft: Command[]) {
  const ready = prepare(state, round)
  const validation = validateCommands(ready, 'player', draft, content, config)
  return { validation, ...resolveWeek({ ...ready, phase: 'LOCKED', phaseDeadline: null }, roundCommands(ready, config, content, draft), config, content) }
}
const slice = (state: MatchState, id = 'player') => state.techState!.companies.find(row => row.companyId === id)!
const balance = (state: MatchState, account: 'tech_asset' | 'tech_fees' | 'cash' | 'payable') =>
  state.ledgerBalances.find(row => row.companyId === 'player')!.balances[account] ?? 0
const sum = (entries: LedgerEntry[], account: string) => entries.filter(row => row.companyId === 'player')
  .flatMap(row => row.lines).filter(line => line.account === account).reduce((total, line) => total + line.debit - line.credit, 0)
const available = (shop: TechShopState) => shop.offers.flatMap(offer => offer.status === 'AVAILABLE' ? [offer] : [])
const fee = (productId: string, stars = 1) => betaTech.families.find(family => productId.endsWith(`_${family.id}`))!.stars[stars - 1]!.weeklyFeeVnd
const withCash = (state: MatchState, availableVnd: number): MatchState => {
  const company = state.companies.find(row => row.id === 'player')!
  const reserved = BigInt(company.cash) - availableCash(state, company)
  return { ...state, companies: state.companies.map(row => row.id === 'player' ? { ...row, cash: availableVnd + Number(reserved) } : row) }
}

describe('tech lifecycle in the shared round', () => {
  it('ERROR tech-setup seed=11 week=0: tech content opts every seat in; legacy content stays off and rejects tech commands', () => {
    const state = opening()
    expect(state.techState).toMatchObject({ profile: 'BETA', durationWeeks: 52 })
    for (const seat of seats) {
      expect(slice(state, seat.id)).toMatchObject({ capacityLevel: 1, capacityUpgradeWeek: 0, products: [], everOwnedActiveFamilies: [] })
      expect(slice(state, seat.id).shop).toMatchObject({ week: 1, rerollsUsed: 0, lockedForWeek: null })
      expect(slice(state, seat.id).shop.offers[0]!.status).toBe('AVAILABLE')
    }
    const legacy = createInitialState(fixtureMatchConfig, fixtureContentMini, seats)
    expect(legacy.techState).toBeUndefined()
    const started = startMatch(legacy, seats.map(seat => ({ companyId: seat.id, regionId: 'industrial', categoryId: 'C07' })), fixtureContentMini, 30_000)
    expect(validateCommands(started, 'player', [{ type: 'REROLL_SHOP' }], fixtureContentMini, fixtureMatchConfig).rejected[0]!.reason).toContain('chưa mở')
  })

  it('ERROR tech-buy seed=11 week=2: purchase is an asset, upkeep a fee, effects start the week after lock, NPCs untouched', () => {
    const state = opening()
    const offer = available(slice(state).shop)[0]!
    expect(techEffects(ctx, slice(state)).activeProducts).toEqual([])
    const week1 = play(state, 1, [{ type: 'BUY_OFFER', offerId: offer.offerId, equip: true }])
    expect(week1.validation.rejected).toEqual([])
    expect(() => MatchStateSchema.parse(week1.state)).not.toThrow()
    expect(week1.ledger.every(isBalanced)).toBe(true)
    expect(slice(week1.state).products).toMatchObject([{ productId: offer.productId, stars: 1, equipped: true, lastUpkeepWeek: 1, suspendedFromWeek: null }])
    expect(sum(week1.ledger, 'tech_asset')).toBe(offer.priceVnd)
    expect(sum(week1.ledger, 'tech_fees')).toBe(fee(offer.productId))
    expect(balance(week1.state, 'tech_asset')).toBe(offer.priceVnd)
    expect(slice(week1.state).shop.week).toBe(2)
    expect(techEffects(ctx, slice(week1.state)).activeProducts.map(row => row.productId)).toEqual([offer.productId])
    expect(slice(week1.state, 'rival')).toMatchObject({ products: [], shop: { week: 2 } })

    // Sale: 40 % back in cash, the rest is a fee, the asset leaves at cost (a zero optional balance is dropped).
    const week2 = play(week1.state, 2, [{ type: 'SELL_TECH', productId: offer.productId }])
    expect(week2.validation.rejected).toEqual([])
    const refund = Math.floor(offer.priceVnd * 4 / 10)
    const sale = week2.ledger.find(row => row.companyId === 'player' && row.cause.startsWith('Bán công nghệ'))!
    expect(sale.lines).toEqual([{ account: 'cash', debit: refund, credit: 0 }, { account: 'tech_fees', debit: offer.priceVnd - refund, credit: 0 },
      { account: 'tech_asset', debit: 0, credit: offer.priceVnd }])
    expect(sum(week2.ledger, 'tech_fees')).toBe(offer.priceVnd - refund)
    expect(week2.state.ledgerBalances.find(row => row.companyId === 'player')!.balances.tech_asset).toBeUndefined()
    expect(slice(week2.state).products).toEqual([])
  })

  it('ERROR tech-double-spend seed=11 week=1: several buys share reserved cash; a sold offer and a duplicate SKU never charge twice', () => {
    const base = opening()
    const price = content.tech!.families.find(row => row.id === 'dms')!.basePriceVnd
    const offers = [1, 2, 3, 4, 5].map(slot => slot <= 2
      ? { offerId: `dup_${slot}`, slot, generatedWeek: 1, refreshIndex: 0, status: 'AVAILABLE' as const, productId: 'viettel_dms', targetStars: 1 as const, priceVnd: price }
      : { offerId: `none_${slot}`, slot, generatedWeek: 1, refreshIndex: 0, status: 'EMPTY' as const, reason: 'NO_ELIGIBLE_PRODUCT' as const })
    const crafted: MatchState = { ...base, techState: { ...base.techState!, companies: base.techState!.companies.map(row =>
      row.companyId === 'player' ? { ...row, shop: { ...row.shop, offers } } : row) } }
    const buy = (offerId: string): Command => ({ type: 'BUY_OFFER', offerId, equip: true })
    // The duplicate reprices to 2P after the first buy; one VND short must reject the upgrade.
    const tight = validateCommands(withCash(crafted, 3 * price - 1), 'player', [buy('dup_1'), buy('dup_2')], content, config)
    expect(tight.accepted).toHaveLength(1)
    expect(tight.rejected[0]!.reason).toContain('Insufficient cash')
    const poCost = content.suppliers.find(row => row.id === 'noodle_supplier')!.offers.find(row => row.skuId === 'noodle_cup')!.unitCostVnd * 4000
    const placed = validateCommands(withCash(crafted, poCost + price - 1), 'player', [{ type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 4000 }, buy('dup_1')], content, config)
    expect(placed.rejected.map(row => row.command.type)).toEqual(['BUY_OFFER'])
    expect(validateCommands(crafted, 'player', [buy('dup_1'), buy('dup_1')], content, config).rejected[0]!.reason).toContain('not available')
    const rich = withCash(crafted, 3 * price)
    const week1 = play(rich, 1, [buy('dup_1'), buy('dup_2'), buy('dup_1')])
    expect(week1.validation.accepted).toHaveLength(2)
    expect(slice(week1.state).products).toMatchObject([{ productId: 'viettel_dms', stars: 2, purchasePaymentsVnd: [price, 2 * price] }])
    expect(sum(week1.ledger, 'tech_asset')).toBe(3 * price)
    expect(week1.state.companies.find(row => row.id === 'player')!.cash).toBeGreaterThanOrEqual(0)
  })

  it('ERROR tech-reroll seed=11 week=2: three paid rerolls, a fourth is rejected; stale offers die and a lock keeps unsold ids', () => {
    const state = opening()
    const rerolls: Command[] = [1, 2, 3, 4].map(() => ({ type: 'REROLL_SHOP' }))
    const checked = validateCommands(state, 'player', rerolls, content, config)
    expect(checked.accepted).toHaveLength(3)
    expect(checked.rejected[0]!.reason).toContain('reroll limit')
    const original = available(slice(state).shop)[0]!
    expect(validateCommands(state, 'player', [{ type: 'REROLL_SHOP' }, { type: 'BUY_OFFER', offerId: original.offerId, equip: true }], content, config).rejected).toHaveLength(1)
    const rerolled = applyTechCommand(ctx, slice(state), { type: 'REROLL_SHOP' }, 100_000_000).company.shop
    const fresh = available(rerolled)[0]!
    expect(validateCommands(state, 'player', [{ type: 'REROLL_SHOP' }, { type: 'BUY_OFFER', offerId: fresh.offerId, equip: true }], content, config).rejected).toEqual([])

    const week1 = play(state, 1, rerolls)
    expect(sum(week1.ledger, 'tech_fees')).toBe(3 * content.tech!.rules.rerollCostVnd)
    expect(slice(week1.state).shop).toMatchObject({ week: 2, rerollsUsed: 0 })

    const shop = slice(state).shop
    const week1Locked = play(state, 1, [{ type: 'BUY_OFFER', offerId: original.offerId, equip: true }, { type: 'LOCK_SHOP', locked: true }])
    const next = slice(week1Locked.state).shop
    shop.offers.forEach((offer, index) => {
      if (offer.status === 'AVAILABLE' && offer.offerId !== original.offerId) expect(next.offers[index]!.offerId).toBe(offer.offerId)
    })
    expect(next.offers[original.slot - 1]!.offerId).not.toBe(original.offerId)
    expect(next.lockedForWeek).toBeNull()
  })

  it('ERROR tech-focus-star3 seed=11 week=20: focus pity carries across weeks and the third star waits for week 10', () => {
    let state = opening()
    let focus = ''
    let star3Week = 0
    for (let round = 1; round <= 20 && !star3Week; round++) {
      const shop = slice(state).shop
      expect(shop.week).toBe(round)
      if (round < 10) expect(shop.offers.some(offer => offer.status !== 'EMPTY' && offer.targetStars === 3), `ERROR star3-early seed=11 week=${round}`).toBe(false)
      const draft: Command[] = []
      if (!focus) {
        const offer = available(shop)[0]!
        focus = offer.productId
        draft.push({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true }, { type: 'SET_TECH_FOCUS', productId: focus })
      } else {
        const offer = available(shop).find(row => row.productId === focus)
        if (offer) draft.push({ type: 'BUY_OFFER', offerId: offer.offerId, equip: true })
      }
      const result = play(state, round, draft)
      expect(result.validation.rejected, `ERROR focus-draft seed=11 week=${round}`).toEqual([])
      state = result.state
      const owned = slice(state).products.find(row => row.productId === focus)!
      if (owned.stars === 3) star3Week = round
      const next = slice(state).shop
      // Three real misses guarantee slot 5 next week unless the focus is not drawable yet (2★ before the 3★ week).
      expect(next.focusMisses, `ERROR focus-pity-bound seed=11 week=${next.week}`).toBeLessThanOrEqual(3)
      if (shop.focusMisses === 3 && owned.stars < 3 && !(owned.stars === 2 && next.week < 10)) {
        expect(next.offers[4], `ERROR focus-pity seed=11 week=${next.week}`).toMatchObject({ status: 'AVAILABLE', productId: focus })
      }
      if (round === 1) {
        // Exercise the guarantee from a valid persisted miss counter, not an accidental seed-specific streak.
        const due: MatchState = { ...state, techState: { ...state.techState!, companies: state.techState!.companies.map(row =>
          row.companyId === 'player' ? { ...row, shop: { ...row.shop, focusMisses: 3 } } : row) } }
        const guaranteed = play(due, next.week, [])
        expect(guaranteed.validation.rejected).toEqual([])
        expect(slice(guaranteed.state).shop.offers[4]).toMatchObject({ status: 'AVAILABLE', productId: focus })
        expect(slice(guaranteed.state).shop.focusMisses).toBe(0)
      }
    }
    expect(star3Week).toBeGreaterThanOrEqual(10)
  })

  it('ERROR tech-arrears seed=11 week=4: unpaid upkeep is one payable and a suspension; paying reactivates next lock, never billed twice', () => {
    const week1 = play(opening(), 1, [{ type: 'BUY_OFFER', offerId: available(slice(opening()).shop)[0]!.offerId, equip: true }])
    const productId = slice(week1.state).products[0]!.productId
    const short = { ...week1.state, companies: week1.state.companies.map(row => row.id === 'player' ? { ...row, cash: fee(productId) - 1 } : row) }
    const week2 = play(short, 2, [])
    const arrear = slice(week2.state).products[0]!
    expect(arrear).toMatchObject({ lastUpkeepWeek: 2, suspendedFromWeek: 3, arrears: [{ week: 2, outstandingVnd: fee(productId) }] })
    expect(week2.state.payables.filter(row => row.supplierId === TECH_UPKEEP_SUPPLIER)).toMatchObject([{ companyId: 'player', purchaseOrderId: arrear.arrears[0]!.payableId, outstandingVnd: fee(productId) }])
    expect(week2.ledger.filter(row => row.companyId === 'player' && row.lines.some(line => line.account === 'tech_fees'))
      .map(row => row.lines.map(line => line.account))).toEqual([['tech_fees', 'payable']])
    expect(techEffects(ctx, slice(week2.state)).activeProducts).toEqual([])

    const funded = { ...week2.state, companies: week2.state.companies.map(row => row.id === 'player' ? { ...row, cash: 100_000_000 } : row) }
    // Explicit payment at lock: the payable closes, the product is reactivated and billed for its next effective week.
    const paid = play(funded, 3, [{ type: 'PAY_TECH_ARREARS', productId }])
    expect(paid.validation.rejected).toEqual([])
    expect(slice(paid.state).products[0]).toMatchObject({ arrears: [], suspendedFromWeek: null, lastUpkeepWeek: 3 })
    expect(paid.state.payables.filter(row => row.supplierId === TECH_UPKEEP_SUPPLIER)).toEqual([])
    expect(sum(paid.ledger, 'tech_fees')).toBe(fee(productId))
    expect(techEffects(ctx, slice(paid.state)).activeProducts.map(row => row.productId)).toEqual([productId])

    // Without the command the AP loop settles the arrear on day 1 of week 3; the suspension lifts at the week-4 lock.
    const auto = play(funded, 3, [])
    expect(slice(auto.state).products[0]).toMatchObject({ arrears: [], suspendedFromWeek: 3, lastUpkeepWeek: 2 })
    expect(sum(auto.ledger, 'tech_fees')).toBe(0)
    expect(techEffects(ctx, slice(auto.state)).activeProducts).toEqual([])
    const week4 = play(auto.state, 4, [])
    expect(slice(week4.state).products[0]).toMatchObject({ suspendedFromWeek: null, lastUpkeepWeek: 4 })
    expect(sum(week4.ledger, 'tech_fees')).toBe(fee(productId))
    expect(validateCommands(prepare(week4.state, 5), 'player', [{ type: 'PAY_TECH_ARREARS', productId }], content, config).rejected[0]!.reason).toContain('no arrears')
  })

  it('ERROR tech-parity seed=11 week=6: JSON-persisted replay gives the same hashes; ledger balances match the tech slice', () => {
    const drafts = (state: MatchState, round: number): Command[] => {
      const company = slice(state)
      if (round === 1) return [{ type: 'BUY_OFFER', offerId: available(company.shop)[0]!.offerId, equip: true }]
      if (round === 2) return [{ type: 'REROLL_SHOP' }, { type: 'UPGRADE_IT_CAPACITY' }]
      if (round === 5) return [{ type: 'UPGRADE_IT_CAPACITY' }]
      if (round === 6) return [{ type: 'UNEQUIP_TECH', productId: company.products[0]!.productId }]
      return []
    }
    let live = opening(), persisted = JSON.parse(JSON.stringify(live)) as MatchState
    let fees = 0
    for (let round = 1; round <= 6; round++) {
      const a = play(live, round, drafts(live, round)), b = play(persisted, round, drafts(persisted, round))
      expect(b.stateHash, `ERROR tech-parity seed=11 week=${round}`).toBe(a.stateHash)
      if (round === 2) expect(a.validation.rejected.map(row => row.reason).join()).toContain('not unlocked')
      fees += sum(a.ledger, 'tech_fees')
      live = a.state
      persisted = JSON.parse(JSON.stringify(b.state))
    }
    const company = slice(live)
    expect(company).toMatchObject({ capacityLevel: 2, capacityUpgradeWeek: 5 })
    expect(company.products[0]!.equipped).toBe(false)
    expect(balance(live, 'tech_asset')).toBe(company.products.flatMap(row => row.purchasePaymentsVnd).reduce((total, vnd) => total + vnd, 0))
    expect(balance(live, 'tech_fees')).toBe(fees)
    expect(fees).toBe(50_000_000 + content.tech!.rules.rerollCostVnd + 5 * fee(company.products[0]!.productId))
  })
})
