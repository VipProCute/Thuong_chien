import { describe, expect, it } from 'vitest'
import {
  MatchStateSchema, TechCompanyStateSchema, fixtureMatchConfig, isBalanced,
  type Command, type LedgerEntry, type MatchState, type TechOwnedProduct,
} from '@tc/contracts'
import { anPhuBeta as content } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { roundCommands } from '../src/run-round.ts'
import { validateCommands } from '../src/validate.ts'
import { techEffects, TECH_UPKEEP_SUPPLIER } from '../src/tech/lifecycle.ts'

const config = { ...fixtureMatchConfig, seed: 317, weeks: 52 as const, stateRules: 'v2' as const,
  marketModel: 'logit-v3' as const, contentVersion: content.contentVersion }
const catalogue = content.tech!
const dmsPrice = catalogue.families.find(row => row.id === 'dms')!.basePriceVnd
const sku = content.skus.find(row => row.id === 'C07-01')!
const slice = (state: MatchState) => state.techState!.companies[0]!
const prepare = (state: MatchState, round: number): MatchState =>
  ({ ...state, round, phase: 'PREPARE', phaseDeadline: 30_000 })
const effects = (state: MatchState) => techEffects({ seed: config.seed, content: catalogue, durationWeeks: config.weeks,
  business: { company: state.companies[0]!, content, channels: state.channelsState?.companies[0] } }, slice(state))
const sum = (entries: LedgerEntry[], account: string) => entries.flatMap(row => row.lines)
  .filter(line => line.account === account).reduce((total, line) => total + line.debit - line.credit, 0)
const upkeep = (entries: LedgerEntry[]) => entries.filter(row => row.cause.startsWith('Tech upkeep ')
  || row.cause.startsWith('Unpaid tech upkeep '))
const techPayables = (state: MatchState) => state.payables.filter(row => row.supplierId === TECH_UPKEEP_SUPPLIER)

function opening(): MatchState {
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  // Isolate license economics from unrelated GT income; the shared daily market still runs.
  state.gtOrders = []
  return state
}

function play(state: MatchState, round: number, commands: Command[]) {
  const ready = prepare(state, round)
  const validation = validateCommands(ready, 'player', commands, content, config)
  const accepted = roundCommands(ready, config, content, commands)
  expect(accepted, `ERROR T317 command-path seed=317 week=${round}`).toEqual(validation.accepted)
  const quotes: { day: number; priceVnd: number }[] = []
  const resolve = makeResolveWeek({ ...marketModels, 'logit-v3': { ...marketModels['logit-v3'], outletReorderDay: input => {
    const offer = input.offers.find(row => row.companyId === 'player' && row.skuId === sku.id)
    if (offer) quotes.push({ day: input.day, priceVnd: offer.wholesalePriceVnd })
    return []
  } } })
  const result = resolve({ ...ready, phase: 'LOCKED', phaseDeadline: null }, accepted, config, content)
  expect(result.ledger.every(isBalanced), `ERROR T317 balanced-ledger seed=317 week=${round}`).toBe(true)
  expect(() => MatchStateSchema.parse(result.state), `ERROR T317 save-schema seed=317 week=${round}`).not.toThrow()
  return { ...result, validation, quotes }
}

function owned(productId: string, equipped: boolean): TechOwnedProduct {
  const product = catalogue.products.find(row => row.id === productId)!
  return { productId, familyId: product.familyId, vendorId: product.vendorId, stars: 1, equipped,
    purchasePaymentsVnd: [catalogue.families.find(row => row.id === product.familyId)!.basePriceVnd],
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }
}

function fullBench(): MatchState {
  const state = opening()
  const tech = slice(state)
  tech.products = [
    ...['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms'].map(id => owned(id, true)),
    ...['vnpt_dms', 'fpt_erp', 'vnpt_hrms', 'vnpt_wms', 'vnpt_tms', 'misa_dms', 'misa_erp', 'misa_hrms']
      .map(id => owned(id, false)),
  ]
  tech.everOwnedActiveFamilies = ['dms', 'erp', 'hrms']
  tech.shop.offers = tech.shop.offers.map(({ offerId, slot }) => slot <= 2
    ? { offerId, slot, generatedWeek: 1, refreshIndex: 0, status: 'AVAILABLE',
      productId: slot === 1 ? 'viettel_dms' : 'vnpt_crm', targetStars: slot === 1 ? 2 : 1,
      priceVnd: slot === 1 ? 2 * dmsPrice : catalogue.families.find(row => row.id === 'crm')!.basePriceVnd }
    : { offerId, slot, generatedWeek: 1, refreshIndex: 0, status: 'EMPTY', reason: 'INVALIDATED' })
  // Seed the opening portfolio at cost, preserving double-entry balances without replaying unrelated shop weeks.
  const cost = tech.products.flatMap(row => row.purchasePaymentsVnd).reduce((total, value) => total + value, 0)
  state.companies[0]!.cash -= cost
  const balances = state.ledgerBalances[0]!.balances
  balances.cash -= cost
  balances.tech_asset = cost
  TechCompanyStateSchema.parse(tech)
  return state
}

function withCash(state: MatchState, cash: number): MatchState {
  const next = structuredClone(state)
  const delta = cash - next.companies[0]!.cash
  next.companies[0]!.cash = cash
  next.ledgerBalances[0]!.balances.cash += delta
  next.ledgerBalances[0]!.balances.equity -= delta
  return MatchStateSchema.parse(next)
}

const paidPrice: Command = { type: 'SET_PRICE', skuId: sku.id, priceVnd: sku.wholesalePriceVnd + 100 }
const priceIndex: Command = { type: 'SET_PRICE_INDEX', indexBps: 9500 }
const fallbackPrice = Math.floor(Math.floor(sku.wholesalePriceVnd * 9500 / 10_000) / 100) * 100
function expectDailyPrice(result: ReturnType<typeof play>, round: number, priceVnd: number) {
  expect(result.quotes, `ERROR S20 daily-price seed=317 week=${round}`).toEqual(
    Array.from({ length: 7 }, (_, day) => ({ day: (round - 1) * 7 + day + 1, priceVnd })))
}

const invalidUnequip: Command = { type: 'UNEQUIP_TECH', productId: 'viettel_hrms' }
const upgrade = (state: MatchState): Command => ({ type: 'BUY_OFFER', offerId: slice(state).shop.offers[0]!.offerId, equip: false })

describe('T317 Beta shared-round acceptance', () => {
  it('S13 ERROR full-bench rejected operations preserve cash stars slots and ledger; a legal swap still works seed=317 week=1', () => {
    const initial = fullBench()
    const before = structuredClone(initial)
    const commands: Command[] = [invalidUnequip,
      { type: 'EQUIP_TECH', productId: 'vnpt_tms', sellReplaced: false },
      { type: 'BUY_OFFER', offerId: slice(initial).shop.offers[1]!.offerId, equip: true }]
    const rejected = play(initial, 1, commands)
    const control = play(initial, 1, [])
    expect(rejected.validation.accepted).toEqual([])
    expect(rejected.validation.rejected.map(row => row.command)).toEqual(commands)
    expect(rejected.validation.rejected.map(row => row.reason)).toEqual([
      'Lệnh công nghệ bị từ chối: Tech bench is full',
      'Lệnh công nghệ bị từ chối: IT capacity exceeded',
      'Lệnh công nghệ bị từ chối: Tech bench is full',
    ])
    expect(initial).toEqual(before)
    expect(rejected.stateHash).toBe(control.stateHash)
    expect(rejected.state.companies[0]!.cash).toBe(control.state.companies[0]!.cash)
    expect(slice(rejected.state)).toEqual(slice(control.state))
    expect(effects(rejected.state)).toMatchObject({ slotsUsed: 4, slotsTotal: 4 })
    expect(rejected.ledger).toEqual(control.ledger)
    expect(rejected.state.ledgerBalances).toEqual(control.state.ledgerBalances)

    const valid = play(initial, 1, [
      { type: 'EQUIP_TECH', productId: 'vnpt_dms', sellReplaced: false }, upgrade(initial),
    ])
    expect(valid.validation.rejected).toEqual([])
    expect(slice(valid.state).products).toHaveLength(12)
    expect(slice(valid.state).products.filter(row => !row.equipped)).toHaveLength(8)
    expect(slice(valid.state).products.find(row => row.productId === 'vnpt_dms')).toMatchObject({ equipped: true, stars: 1 })
    expect(slice(valid.state).products.find(row => row.productId === 'viettel_dms'))
      .toMatchObject({ equipped: false, stars: 2, purchasePaymentsVnd: [dmsPrice, 2 * dmsPrice] })
    expect(effects(valid.state)).toMatchObject({ slotsUsed: 4, slotsTotal: 4 })
    expect(sum(valid.ledger, 'tech_asset')).toBe(2 * dmsPrice)
  })

  // Coordinator ruling (T317): S13 atomicity is per command, as validation has always been; a rejected swap adds nothing.
  it('S13 ERROR a rejected no-space swap in a mixed batch leaves exactly the valid upgrade applied seed=317 week=1', () => {
    const initial = fullBench()
    const before = structuredClone(initial)
    const result = play(initial, 1, [upgrade(initial), invalidUnequip])
    const onlyUpgrade = play(initial, 1, [upgrade(initial)])
    expect(result.validation.accepted.map(row => row.command)).toEqual([upgrade(initial)])
    expect(result.validation.rejected.map(row => row.command)).toEqual([invalidUnequip])
    expect(initial).toEqual(before)
    expect(result.state.companies[0]!.cash).toBe(onlyUpgrade.state.companies[0]!.cash)
    expect(slice(result.state)).toEqual(slice(onlyUpgrade.state))
    expect(result.ledger).toEqual(onlyUpgrade.ledger)
    expect(result.stateHash).toBe(onlyUpgrade.stateHash)
  })

  it('S20 ERROR failed upkeep suspends effects and stack at next-week day 1; free operation repayment and JSON resume work seed=317 week=5', () => {
    const ids = ['viettel_dms', 'viettel_erp', 'viettel_hrms']
    const bought = play(opening(), 1, ids.map(productId => ({ type: 'BUY_DIRECT_ACTIVE', productId, equip: true })))
    expect(bought.validation.rejected).toEqual([])
    expect(effects(bought.state).activeProducts.map(row => row.productId)).toEqual(ids)
    expect(effects(bought.state).vendors.find(row => row.vendorId === 'viettel')).toMatchObject({ count: 3, activeThreshold: 3 })

    const short = withCash(bought.state, 0)
    const failed = play(short, 2, [paidPrice])
    expect(failed.validation.rejected).toEqual([])
    expectDailyPrice(failed, 2, sku.wholesalePriceVnd + 100)
    const failedFees = upkeep(failed.ledger)
    expect(failedFees).toHaveLength(3)
    expect(failedFees.every(row => row.day === 1 && row.lines[1]!.account === 'payable')).toBe(true)
    const grossFee = ids.reduce((total, id) => total + catalogue.families.find(row => id.endsWith(`_${row.id}`))!.stars[0].weeklyFeeVnd, 0)
    const discount = catalogue.vendors.find(row => row.id === 'viettel')!.thresholds[0]!.effects[0]!.value
    const arrearsTotal = Math.floor(grossFee * (10_000 - discount) / 10_000)
    expect(sum(failedFees, 'tech_fees')).toBe(arrearsTotal)
    expect(sum(failedFees, 'payable')).toBe(-arrearsTotal)
    expect(sum(failedFees, 'cash')).toBe(0)
    const arrears = slice(failed.state).products.flatMap(row => row.arrears)
    expect(arrears).toHaveLength(3)
    expect(new Set(arrears.map(row => row.payableId)).size).toBe(3)
    for (const product of slice(failed.state).products) {
      expect(product).toMatchObject({ equipped: true, stars: 1, lastUpkeepWeek: 2, suspendedFromWeek: 3 })
      expect(product.arrears).toEqual([{ payableId: `tech_upkeep_${product.productId}_w2`, week: 2,
        outstandingVnd: failedFees.find(row => row.cause.endsWith(product.productId))!.lines[0]!.debit }])
    }
    expect(techPayables(failed.state).map(row => ({ payableId: row.purchaseOrderId, outstandingVnd: row.outstandingVnd })))
      .toEqual(arrears.map(({ payableId, outstandingVnd }) => ({ payableId, outstandingVnd })))
    expect(effects(failed.state)).toMatchObject({ slotsUsed: 3, activeProducts: [] })
    expect(effects(failed.state).vendors.find(row => row.vendorId === 'viettel')).toMatchObject({ count: 0, activeThreshold: null, effects: [] })

    const denied: Command[] = [paidPrice, { type: 'SET_WAGE', role: 'sales', weeklyVnd: 1_500_000 },
      { type: 'SET_REPLENISHMENT', skuId: sku.id, minQty: 1, targetQty: 2, maxSpendVnd: 1_000_000 }]
    const checked = validateCommands(prepare(failed.state, 3), 'player', [priceIndex, ...denied], content, config)
    expect(checked.accepted.map(row => row.command)).toEqual([priceIndex])
    expect(checked.rejected.map(row => row.command)).toEqual(denied)
    const suspended = play(failed.state, 3, [priceIndex])
    const resumed = play(MatchStateSchema.parse(JSON.parse(JSON.stringify(failed.state))), 3, [priceIndex])
    expect(resumed.stateHash).toBe(suspended.stateHash)
    expect(resumed.state).toEqual(suspended.state)
    expect(resumed.ledger).toEqual(suspended.ledger)
    expectDailyPrice(suspended, 3, fallbackPrice)
    expect(upkeep(suspended.ledger)).toEqual([])
    expect(slice(suspended.state).products.flatMap(row => row.arrears)).toEqual(arrears)
    expect(techPayables(suspended.state)).toEqual(techPayables(failed.state))
    expect(effects(suspended.state).activeProducts).toEqual([])

    const supplier = content.suppliers.find(row => row.offers.some(offer => offer.skuId === sku.id))!
    const offer = supplier.offers.find(row => row.skuId === sku.id)!
    const free: Command[] = [priceIndex,
      { type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty: offer.moq },
      { type: 'HIRE', role: 'admin', count: 1 }]
    const pay: Command[] = ids.map(productId => ({ type: 'PAY_TECH_ARREARS', productId }))
    const funded = withCash(suspended.state, 100_000_000)
    const stillSuspended = validateCommands(prepare(funded, 4), 'player', [...pay, ...free, ...denied], content, config)
    expect(stillSuspended.accepted.map(row => row.command)).toEqual([...pay, ...free])
    expect(stillSuspended.rejected.map(row => row.command)).toEqual(denied)
    const paid = play(funded, 4, [...pay, ...free])
    expect(paid.validation.rejected).toEqual([])
    expectDailyPrice(paid, 4, fallbackPrice)
    const repayments = paid.ledger.filter(row => row.cause.startsWith('Tech arrears '))
    expect(repayments).toHaveLength(3)
    expect(sum(repayments, 'payable')).toBe(arrearsTotal)
    expect(sum(repayments, 'cash')).toBe(-arrearsTotal)
    expect(sum(repayments, 'tech_fees')).toBe(0)
    expect(techPayables(paid.state)).toEqual([])
    expect(sum(upkeep(paid.ledger), 'tech_fees')).toBe(arrearsTotal)
    expect(paid.ledger.some(row => row.lines.some(line => line.account === 'inventory' && line.debit > 0))).toBe(true)
    expect(paid.state.hrmsState!.companies[0]!.groups.some(row => row.role === 'admin' && row.effectiveDay === 29)).toBe(true)
    for (const product of slice(paid.state).products) expect(product).toMatchObject({ arrears: [], suspendedFromWeek: null, lastUpkeepWeek: 4 })
    expect(effects(paid.state).activeProducts.map(row => row.productId)).toEqual(ids)
    expect(effects(paid.state).vendors.find(row => row.vendorId === 'viettel')).toMatchObject({ count: 3, activeThreshold: 3 })
    const next = play(paid.state, 5, [paidPrice])
    expect(next.validation.rejected).toEqual([])
    expectDailyPrice(next, 5, sku.wholesalePriceVnd + 100)
    expect(upkeep(next.ledger)).toHaveLength(3)
    expect(validateCommands(prepare(next.state, 6), 'player', pay, content, config).rejected.every(row => row.reason.includes('no arrears'))).toBe(true)
  }, 60_000)
})
