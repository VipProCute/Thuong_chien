import { describe, expect, test } from 'vitest'
import {
  ContentSchema, MatchStateSchema, fixtureBetaContent, fixtureContentMini, fixtureMatchConfig, isBalanced,
  type Command, type Content, type MatchState, type TechFamily,
} from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { validateCommands } from '../src/validate.ts'

const companyId = 'player'
const config = { ...fixtureMatchConfig, seed: 11, weeks: 52 as const, stateRules: 'v2' as const }
const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, finance: fixtureBetaContent.finance,
  research: fixtureBetaContent.research,
  scoringTargets: { equityVnd: 1_000_000_000, cumulativeProfitVnd: 500_000_000, marketShareBps: 1250 } })
// Suppress unrelated new outlet orders; ordinary sell-out and the entire round/ledger still run.
const resolve = makeResolveWeek({ 'logit-v1': { ...marketModels['logit-v1'], outletReorderDay: () => [] } })
const borrow: Command = { type: 'BORROW_LOAN', offerId: 'bank_loan', principalVnd: 70_000 }
const buyErp: Command = { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_erp', equip: true }
const unequipErp: Command = { type: 'UNEQUIP_TECH', productId: 'viettel_erp' }

function opening(data = content): MatchState {
  const state = startMatch(createInitialState(config, data, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], data, 30_000)
  state.gtOrders = []
  return state
}
function play(input: MatchState, round: number, commands: Command[] = [], data = content) {
  const ready: MatchState = { ...input, round, phase: 'PREPARE', phaseDeadline: 30_000 }
  const validation = validateCommands(ready, companyId, commands, data, config)
  expect(validation.rejected, `ERROR round-draft seed=11 week=${round}`).toEqual([])
  const locked: MatchState = { ...ready, phase: 'LOCKED', phaseDeadline: null }
  const result = resolve(locked, validation.accepted, config, data)
  const saved = MatchStateSchema.parse(JSON.parse(JSON.stringify(input)))
  const persisted = resolve({ ...saved, round, phase: 'LOCKED', phaseDeadline: null }, validation.accepted, config, data)
  expect(persisted.stateHash, `ERROR round-persisted-hash seed=11 week=${round}`).toBe(result.stateHash)
  expect(persisted.ledger, `ERROR round-persisted-ledger seed=11 week=${round}`).toEqual(result.ledger)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state))), `ERROR round-schema seed=11 week=${round}`).toEqual(result.state)
  expect(result.ledger.every(isBalanced), `ERROR round-balanced seed=11 week=${round}`).toBe(true)
  const balances = result.state.ledgerBalances[0].balances
  const company = result.state.companies[0]
  expect(balances.cash, `ERROR round-cash seed=11 week=${round}`).toBe(company.cash)
  expect(Math.abs(balances.payable), `ERROR round-payables seed=11 week=${round}`).toBe(result.state.payables.reduce((sum, row) => sum + row.outstandingVnd, 0))
  const loans = result.state.financeState?.companies[0].loans ?? []
  expect(Math.abs(balances.loan ?? 0), `ERROR round-loans seed=11 week=${round}`).toBe(loans.reduce((sum, row) => sum + row.outstandingPrincipalVnd + row.outstandingInterestVnd, 0))
  return result
}
const amount = (entries: ReturnType<typeof play>['ledger'], account: string) => entries.flatMap(row => row.lines)
  .filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0)

function offerGear(state: MatchState, families: TechFamily['id'][]) {
  const tech = state.techState!.companies[0]
  const vendors = new Set<string>()
  return families.map((familyId, index): Command => {
    const product = content.tech!.products.find(row => row.familyId === familyId && row.enabled && !vendors.has(row.vendorId))!
    vendors.add(product.vendorId)
    const family = content.tech!.families.find(row => row.id === familyId)!
    const offerId = `test_offer_${index}`
    tech.shop.offers[index + 1] = { offerId, slot: index + 2, generatedWeek: 1, refreshIndex: 0,
      status: 'AVAILABLE', productId: product.id, targetStars: 1, priceVnd: family.basePriceVnd }
    return { type: 'BUY_OFFER', offerId, equip: true }
  })
}

describe('T240 round finance, locked supply gear and DWH integration', () => {
  test('ERROR round-DMS-price-uses-frozen-rights-and-preserves-signed-quotes seed=11 week=4', () => {
    const bought = play(opening(), 1, [{ type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }])
    bought.state.gtOrders = [{ id: 'signed', companyId, outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup',
      qty: 5, remainingQty: 5, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000, orderedDay: 7, deliveryDay: 8, receivableDays: 14 }]
    const priced = play(bought.state, 2, [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 13_000 }, { type: 'SET_PRICE_INDEX', indexBps: 9500 }])
    expect(priced.state.publicSignals[0].observedPrices[0].priceVnd).toBe(13_000)
    expect(-amount(priced.ledger, 'revenue')).toBe(50_000)
    const downgraded = play(priced.state, 3, [{ type: 'UNEQUIP_TECH', productId: 'viettel_dms' }])
    expect(downgraded.state.publicSignals[0].observedPrices[0].priceVnd).toBe(13_000)
    const inactive = play(downgraded.state, 4)
    expect(inactive.state.publicSignals[0].observedPrices[0].priceVnd).toBe(9500)
    expect(inactive.state.companies[0].policies.prices[0].priceVnd).toBe(13_000)
  })
  test('ERROR round-ERP-rights-start-after-purchase-lock seed=11 week=2', () => {
    const state = opening()
    const validation = validateCommands(state, companyId, [buyErp, borrow], content, config)
    expect(validation.accepted.map(row => row.command)).toEqual([buyErp])
    expect(validation.rejected.map(row => row.command)).toEqual([borrow])
    const bought = play(state, 1, [buyErp])
    expect(bought.state.financeState!.companies[0].loans).toEqual([])
    const drawn = play(bought.state, 2, [borrow])
    expect(drawn.state.financeState!.companies[0].loans).toMatchObject([{ principalVnd: 70_000,
      outstandingPrincipalVnd: 70_000, outstandingInterestVnd: 150, openedDay: 8, dueDay: 92, lastAccruedDay: 14 }])
    expect(amount(drawn.ledger, 'loan')).toBe(-70_150)
    expect(amount(drawn.ledger, 'interest')).toBe(150)
    expect(drawn.state.scoring!.companies[0].otherLiabilitiesVnd).toBe(70_150)
  })

  test('ERROR round-manual-loan-repayment-accrues-first-and-keeps-downgraded-debt seed=11 week=4', () => {
    const drawn = play(play(opening(), 1, [buyErp]).state, 2, [borrow])
    const loanId = drawn.state.financeState!.companies[0].loans[0].id
    const repaid = play(drawn.state, 3, [unequipErp,
      { type: 'REPAY_LOAN', loanId, principalVnd: 10_000, interestVnd: 175 }])
    expect(repaid.state.financeState!.companies[0].loans[0]).toMatchObject({ outstandingPrincipalVnd: 60_000,
      outstandingInterestVnd: 128, lastAccruedDay: 21 })
    expect(amount(repaid.ledger, 'interest')).toBe(153)
    const noRights: MatchState = { ...repaid.state, round: 4, phase: 'PREPARE', phaseDeadline: 30_000 }
    expect(validateCommands(noRights, companyId, [borrow], content, config).rejected).toHaveLength(1)
    const paidAgain = play(repaid.state, 4, [{ type: 'REPAY_LOAN', loanId, principalVnd: 10_000, interestVnd: 150 }])
    expect(paidAgain.state.financeState!.companies[0].loans[0].outstandingPrincipalVnd).toBe(50_000)
    expect(paidAgain.ledger.filter(row => row.cause === 'erp.loan_repayment')).toHaveLength(1)
  })

  test('ERROR round-loan-due-autopayment-survives-downgrade seed=11 week=4', () => {
    const data: Content = structuredClone(content)
    data.finance!.loanOffers[0].termDays = 14
    let state = play(opening(data), 1, [buyErp], data).state
    state = play(state, 2, [borrow], data).state
    state = play(state, 3, [unequipErp], data).state
    expect(state.financeState!.companies[0].loans[0].outstandingPrincipalVnd).toBe(70_000)
    const settled = play(state, 4, [], data)
    expect(settled.state.financeState!.companies[0].loans[0]).toMatchObject({ outstandingPrincipalVnd: 0, outstandingInterestVnd: 0 })
    expect(settled.state.ledgerBalances[0].balances.loan).toBeUndefined()
    expect(settled.state.scoring!.weeks.at(-1)!.companies[0].debtServiceDueVnd).toBe(70_350)
    expect(settled.ledger.find(row => row.cause === 'erp.loan_repayment')!.day).toBe(1)
    expect(amount(settled.ledger, 'loan')).toBe(70_325)
  })

  test('ERROR round-supplier-credit-terms-remain-signed-through-downgrade seed=11 week=4', () => {
    let state = play(opening(), 1, [buyErp]).state
    const received = play(state, 2, [
      { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 100_000, payableLimitVnd: 100_000 },
      { type: 'PLACE_CREDIT_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10, paymentTermDays: 14 },
      unequipErp,
    ])
    expect(received.state.purchaseOrders).toEqual([])
    expect(received.state.payables).toMatchObject([{ supplierId: 'noodle_supplier', amountVnd: 70_000,
      outstandingVnd: 70_000, dueDay: 24 }])
    expect(amount(received.ledger, 'payable')).toBe(-70_000)
    expect(received.state.financeState!.companies[0].supplierCredits).toEqual([])
    state = play(received.state, 3).state
    expect(state.payables[0].outstandingVnd).toBe(70_000)
    const settled = play(state, 4)
    expect(settled.state.payables.reduce((sum, row) => sum + row.outstandingVnd, 0)).toBe(0)
    expect(amount(settled.ledger, 'payable')).toBe(70_000)
  })

  test('ERROR round-WMS-TMS-effects-use-locked-gear-not-draft-unequip seed=11 week=3', () => {
    const data: Content = structuredClone(content)
    data.roles.find(row => row.role === 'warehouse')!.dailyCapacity = 10
    const start = opening(data)
    const bought = play(start, 1, offerGear(start, ['wms', 'tms']), data)
    const state = bought.state
    const products = state.techState!.companies[0].products
    const order = { id: 'controlled_order', companyId, outletId: 'gt_factory_01', clusterId: 'factory_gate',
      skuId: 'noodle_cup', qty: 21, remainingQty: 21, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
      orderedDay: 7, deliveryDay: 14, receivableDays: 14 }
    state.gtOrders = [order]
    state.companies[0].policies.deliveryLimits = [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 21 }]
    const control = structuredClone(state)
    control.techState!.companies[0].products.forEach(row => { row.equipped = false })
    const baseline = play(control, 2, [], data)
    const active = play(state, 2, products.map(row => ({ type: 'UNEQUIP_TECH', productId: row.productId })), data)
    expect(amount(baseline.ledger, 'revenue')).toBe(-200_000)
    expect(amount(active.ledger, 'revenue')).toBe(-210_000)
    expect(amount(baseline.ledger, 'logistics')).toBe(6000)
    expect(amount(active.ledger, 'logistics')).toBe(5796)
    expect(amount(active.ledger, 'wages')).toBe(amount(baseline.ledger, 'wages'))
    expect(amount(active.ledger, 'rent')).toBe(amount(baseline.ledger, 'rent'))
    const after = active.state
    after.gtOrders = [{ ...order, id: 'next_order', orderedDay: 14, deliveryDay: 21 }]
    const inactive = play(after, 3, [], data)
    expect(amount(inactive.ledger, 'revenue')).toBe(-200_000)
    expect(amount(inactive.ledger, 'logistics')).toBe(6000)
  })

  test('ERROR late-DWH-uses-completed-observations seed=11 week=17: validator and round share the real history window', () => {
    let start = opening()
    for (let round = 1; round <= 11; round++) start = play(start, round).state
    const bought = play(start, 12, offerGear(start, ['dwh']))
    expect(bought.state.researchState!.companies[0].history).toEqual([])
    const forecast = content.tech!.products.find(row => row.familyId === 'ai_forecast' && row.enabled)!
    const offer = { offerId: 'test_forecast', slot: 2, generatedWeek: 13, refreshIndex: 0, status: 'AVAILABLE' as const,
      productId: forecast.id, targetStars: 1 as const, priceVnd: content.tech!.families.find(row => row.id === 'ai_forecast')!.basePriceVnd }
    bought.state.techState!.companies[0].shop.offers[1] = offer
    const buy: Command = { type: 'BUY_OFFER', offerId: offer.offerId, equip: true }
    const week13 = { ...bought.state, round: 13, phase: 'PREPARE' as const, phaseDeadline: 30_000 }
    expect(validateCommands(week13, companyId, [buy], content, config).rejected).toHaveLength(1)
    let state = bought.state
    for (let round = 13; round <= 16; round++) state = play(state, round).state
    expect(state.researchState!.companies[0].history).toHaveLength(4)
    state.techState!.companies[0].shop.offers[1] = { ...offer, generatedWeek: 17 }
    const purchased = play(state, 17, [buy])
    expect(purchased.state.techState!.companies[0].products.some(row => row.productId === forecast.id)).toBe(true)
  })

  test('ERROR round-DWH-collects-own-active-weeks-and-retains-history-after-unequip seed=11 week=3', () => {
    const start = opening()
    const bought = play(start, 1, offerGear(start, ['dwh']))
    expect(bought.state.researchState!.companies[0]).toMatchObject({ throughRound: 1, history: [] })
    const productId = bought.state.techState!.companies[0].products[0].productId
    const collected = play(bought.state, 2, [{ type: 'UNEQUIP_TECH', productId }])
    const history = collected.state.researchState!.companies[0].history
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ companyId, round: 2, cashVnd: collected.state.companies[0].cash,
      profitVnd: collected.reports![0].kpi.profitLastWeek, wagesVnd: collected.reports![0].wages })
    const inactive = play(collected.state, 3)
    expect(inactive.state.researchState!.companies[0]).toMatchObject({ throughRound: 3, history })
    expect(inactive.state.researchState!.throughRound).toBe(3)
  })
})
