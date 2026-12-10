import { describe, expect, test } from 'vitest'
import {
  ContentSchema, CompanyFinanceStateSchema, fixtureBetaContent, fixtureContentMini, fixtureInventoryCase,
  fixtureMatchConfig, isBalanced, type Command, type CompanyFinanceState, type FinanceCommand, type MatchState,
} from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { applyFinanceCommand, availableCash, validateCommands } from '../src/validate.ts'
import { applyTechCommand, createTechState, lockTechCompany } from '../src/tech/lifecycle.ts'
import { applyDmsCommands } from '../src/tech/dms.ts'

const companyId = fixtureInventoryCase.companyId
const config = { ...fixtureMatchConfig, weeks: 52 as const, seed: 11, stateRules: 'v2' as const }
const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, finance: fixtureBetaContent.finance })
const ctx = { seed: config.seed, content: betaTech, durationWeeks: config.weeks }
const borrow: FinanceCommand = { type: 'BORROW_LOAN', offerId: 'bank_loan', principalVnd: 70_000 }
const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
const limits: FinanceCommand = { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 100_000, payableLimitVnd: 100_000 }
const creditPo: FinanceCommand = { ...po, type: 'PLACE_CREDIT_PO', paymentTermDays: 14 }
const emptyFinance = (): CompanyFinanceState => ({ companyId, creditLimits: null, loans: [], supplierCredits: [] })

function opening(family: 'erp' | 'dms' | null = 'erp'): MatchState {
  const state = structuredClone(fixtureInventoryCase.state)
  state.round = 2
  state.techState = createTechState(ctx, [companyId])
  const tech = family ? applyTechCommand(ctx, state.techState.companies[0],
    { type: 'BUY_DIRECT_ACTIVE', productId: `viettel_${family}`, equip: true }, state.companies[0].cash).company
    : state.techState.companies[0]
  state.techState.companies[0] = lockTechCompany(ctx, tech, state.companies[0].cash).company
  return state
}
const check = (state: MatchState, commands: Command[], data = content) => validateCommands(state, companyId, commands, data, config)
const withCash = (state: MatchState, cashVnd: number) => {
  state.companies[0].cash += cashVnd - Number(availableCash(state, state.companies[0]))
  return state
}
function step(state: MatchState, command: FinanceCommand, finance?: CompanyFinanceState, id = 'command_1', day = 1) {
  return applyFinanceCommand({ state, command, finance, id, day, company: state.companies[0], content,
    activeErpStars: 1, week: state.round, cashVnd: availableCash(state, state.companies[0]) })
}
const total = (entries: ReturnType<typeof step>['entries'], account: string) => entries.flatMap(row => row.lines)
  .filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0)

describe('shared finance round-command helper and validator', () => {
  test('ERROR finance-authoritative-terms seed=11 week=2', () => {
    const state = opening(), snapshot = structuredClone(state)
    const result = step(state, borrow)
    expect(result.company.cash).toBe(state.companies[0].cash + 70_000)
    expect(result.finance.loans).toMatchObject([{ id: 'command_1', lenderId: 'bank', principalVnd: 70_000,
      rateBpsPerPeriod: 100, periodDays: 28, openedDay: 8, dueDay: 92 }])
    expect(result.entries.every(isBalanced)).toBe(true)
    expect(total(result.entries, 'cash')).toBe(70_000)
    expect(total(result.entries, 'loan')).toBe(-70_000)
    expect(total(result.entries, 'payable')).toBe(0)
    expect(state).toEqual(snapshot)
    expect(() => step(state, { ...borrow, rateBpsPerPeriod: 0 } as FinanceCommand)).toThrow()
    expect(check(state, [{ ...borrow, rateBpsPerPeriod: 0 } as Command]).rejected).toHaveLength(1)
    expect(() => step(state, { ...borrow, offerId: 'unknown' })).toThrow('Unknown ERP loan offer')
  })

  test('ERROR finance-repayment-accrual-downgrade seed=11 week=3', () => {
    const state = opening()
    const drawn = step(state, borrow)
    state.round = 3
    const command: FinanceCommand = { type: 'REPAY_LOAN', loanId: 'command_1', principalVnd: 10_000, interestVnd: 175 }
    const input = { state, company: drawn.company, finance: drawn.finance, command,
      content: fixtureContentMini, activeErpStars: null, week: 3, day: 1, id: 'repayment', cashVnd: 10_175n }
    const paid = applyFinanceCommand(input)
    expect(paid.company.cash).toBe(drawn.company.cash - 10_175)
    expect(paid.finance.loans[0]).toMatchObject({ outstandingPrincipalVnd: 60_000, outstandingInterestVnd: 0, lastAccruedDay: 15 })
    expect(paid.entries.every(isBalanced)).toBe(true)
    expect(total(paid.entries, 'interest')).toBe(175)
    expect(total(paid.entries, 'loan')).toBe(10_000)
    expect(total(paid.entries, 'cash')).toBe(-10_175)
    expect(total(paid.entries, 'payable')).toBe(0)
    state.financeState = { companies: [drawn.finance] }
    state.techState = undefined
    expect(check(state, [command], fixtureContentMini).rejected).toEqual([])
    expect(() => applyFinanceCommand({ ...input, cashVnd: 10_174n })).toThrow('Insufficient reserved cash')
    expect(() => applyFinanceCommand({ ...input, command: { ...command, principalVnd: 70_001 }, cashVnd: 100_000n })).toThrow()
    expect(() => applyFinanceCommand({ ...input, command: { ...command, loanId: 'foreign' } })).toThrow('Unknown or foreign')
  })

  test('ERROR finance-draft-reservations-and-rollback seed=11 week=2', () => {
    const state = withCash(opening(), 0)
    const snapshot = structuredClone(state)
    const result = check(state, [borrow, po, po])
    expect(result.accepted.map(row => row.command)).toEqual([borrow, po])
    expect(result.rejected.map(row => row.command)).toEqual([po])
    expect(state).toEqual(snapshot)
    expect(check(state, [po, borrow, po]).accepted.map(row => row.command)).toEqual([borrow, po])
    const tooLarge: Command = { ...borrow, principalVnd: 100_000_001 }
    expect(check(state, [tooLarge, borrow, po]).accepted.map(row => row.command)).toEqual([borrow, po])
    const drawn = step(opening(), borrow)
    state.financeState = { companies: [drawn.finance] }
    const repay: Command = { type: 'REPAY_LOAN', loanId: 'command_1', principalVnd: 70_000, interestVnd: 0 }
    withCash(state, 70_000)
    expect(check(state, [repay, po]).accepted.map(row => row.command)).toEqual([repay])
    expect(check(state, [po, repay]).accepted.map(row => row.command)).toEqual([po])
    expect(check(state, [repay, repay]).rejected).toHaveLength(1)
  })

  test('ERROR finance-borrow-and-tech-share-cash seed=11 week=2', () => {
    const state = withCash(opening(), 0)
    const expensive = structuredClone(content)
    // Exhaust the loan with one reroll so the PO cannot reuse its reserved cash.
    expensive.tech!.rules.rerollCostVnd = 5_000_000
    const loan = { ...borrow, principalVnd: 5_000_000 }
    const reroll: Command = { type: 'REROLL_SHOP' }
    expect(check(state, [loan, reroll, po], expensive).accepted.map(row => row.command)).toEqual([loan, reroll])
    expect(check(state, [reroll, loan, reroll], expensive).accepted.map(row => row.command)).toEqual([loan, reroll])
  })

  test('ERROR finance-entitlement-frozen-before-draft seed=11 week=2', () => {
    const inactive = opening(null)
    const buy: Command = { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_erp', equip: true }
    expect(check(inactive, [buy, borrow]).accepted.map(row => row.command)).toEqual([buy])
    const active = opening()
    const remove: Command = { type: 'UNEQUIP_TECH', productId: 'viettel_erp' }
    expect(check(active, [remove, borrow]).rejected).toEqual([])
    const suspended = opening()
    suspended.techState!.companies[0].products[0].suspendedFromWeek = 2
    expect(check(suspended, [borrow]).rejected).toHaveLength(1)
    const disabled = structuredClone(content)
    disabled.tech!.families.find(row => row.id === 'erp')!.enabled = false
    expect(check(active, [borrow], disabled).rejected).toHaveLength(1)
    expect(check(fixtureInventoryCase.state, [borrow, limits], fixtureContentMini).accepted).toEqual([])
  })

  test('ERROR finance-credit-limits-preserve-debt seed=11 week=2', () => {
    const state = opening()
    const drawn = step(state, borrow)
    const result = step(state, { ...limits, payableLimitVnd: 0 }, drawn.finance)
    expect(result.finance.loans).toEqual(drawn.finance.loans)
    expect(result.finance.creditLimits).toEqual({ receivableLimitVnd: 100_000, payableLimitVnd: 0 })
    expect(result.entries).toEqual([])
    expect(result.company).toEqual(state.companies[0])
    expect(check(opening(null), [limits]).rejected).toHaveLength(1)
    const foreign = { ...emptyFinance(), companyId: 'foreign' }
    expect(() => step(state, limits, foreign)).toThrow('belongs to another company')
  })

  test('ERROR finance-credit-po-authoritative-prices-terms-and-exposure seed=11 week=2', () => {
    const state = opening()
    const financed = step(state, limits).finance
    const result = applyFinanceCommand({ state, company: state.companies[0], finance: financed, command: creditPo, content,
      activeErpStars: 1, week: 2, day: 1, id: 'credit_order', cashVnd: 0n, supplierCostBps: 12_000, enforceWarehouseCapacity: true })
    expect(result.purchaseOrders).toMatchObject([{ id: 'credit_order', companyId, qty: 10, unitCostVnd: 8400, placedDay: 8, etaDay: 10, payableId: null }])
    expect(result.finance.supplierCredits).toEqual([{ purchaseOrderId: 'credit_order', paymentTermDays: 14 }])
    expect(result.entries).toEqual([])
    expect(result.company).toEqual(state.companies[0])
    const secondState = { ...state, purchaseOrders: result.purchaseOrders }
    expect(() => step(secondState, creditPo, result.finance, 'second_order')).toThrow('credit limit exceeded')
    expect(check(state, [limits, creditPo, creditPo]).accepted.map(row => row.command)).toEqual([limits, creditPo])
    expect(check(state, [creditPo]).rejected).toHaveLength(1)
    expect(() => step(state, { ...creditPo, paymentTermDays: 364 }, financed)).toThrow('Unsupported supplier credit term')
    expect(() => step(state, { ...creditPo, qty: 1 }, financed)).toThrow('MOQ')
    expect(() => step(state, { ...creditPo, skuId: 'foreign' }, financed)).toThrow('sector')
    state.companies[0].warehouseCapacityUnits = 9
    expect(check(state, [limits, creditPo]).rejected).toHaveLength(1)
  })

  test('ERROR finance-credit-po-cash-reservation-follows-payment-day seed=11 week=2', () => {
    const shortTerm = { ...creditPo, paymentTermDays: 1 }
    const tight = withCash(opening(), 70_000)
    expect(check(tight, [limits, shortTerm, po]).accepted.map(row => row.command)).toEqual([limits, shortTerm])
    const delayed = applyFinanceCommand({ state: tight, company: tight.companies[0], finance: step(tight, limits).finance,
      command: shortTerm, content, activeErpStars: 1, week: 2, day: 1, id: 'delayed', cashVnd: 70_000n, supplierLeadTimeBps: 40_000 })
    expect(delayed.purchaseOrders[0].etaDay).toBe(16)
    expect(delayed.reservedPurchaseCashVnd).toBe(0)
    const state = opening()
    const result = step(state, creditPo, step(state, limits).finance)
    state.purchaseOrders = result.purchaseOrders
    state.financeState = { companies: [result.finance] }
    const cashBefore = availableCash(state, state.companies[0], result.finance)
    state.financeState.companies[0].supplierCredits[0].paymentTermDays = 1
    expect(availableCash(state, state.companies[0], state.financeState.companies[0])).toBe(cashBefore - 70_000n)
  })

  test('ERROR finance-history-cap-and-overflow seed=11 week=2', () => {
    const state = opening()
    state.companies[0].cash = Number.MAX_SAFE_INTEGER
    expect(() => step(state, borrow)).toThrow('overflow')
    const base = step(opening(), borrow).finance
    const full = CompanyFinanceStateSchema.parse({ ...base, loans: Array.from({ length: 52 }, (_, i) => ({ ...base.loans[0],
      id: `loan_${i}`, outstandingPrincipalVnd: 0 })) })
    expect(() => step(opening(), borrow, full)).toThrow()
    expect(() => step(opening(), borrow, base)).toThrow('Duplicate ERP loan id')
    const principalLimit: Command = { ...borrow, principalVnd: 60_000_000 }
    expect(check(opening(), [principalLimit, principalLimit]).accepted).toHaveLength(1)
  })

  test('ERROR dms-price-shared-validator-and-frozen-rights seed=11 week=2', () => {
    const state = opening('dms')
    const price: Command = { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 11_000 }
    expect(check(state, [price]).rejected).toEqual([])
    const applied = applyDmsCommands({ company: state.companies[0], dms: { companyId, salesAssignments: [], discounts: [], expansions: [] },
      content, activeDmsStars: 1, day: 8, phase: 'PREPARE', commands: [price], reservedCashVnd: 0, expansionTerms: [] })
    expect(applied.company.policies.prices).toEqual([{ skuId: 'noodle_cup', priceVnd: 11_000 }])
    expect(check(state, [{ type: 'UNEQUIP_TECH', productId: 'viettel_dms' }, price]).rejected).toEqual([])
    const buy: Command = { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }
    expect(check(opening(null), [buy, price]).accepted.map(row => row.command)).toEqual([buy])
  })

  test('ERROR unsupported-beta-never-silently-accepted seed=11 week=2', () => {
    const commands: Command[] = [{ type: 'SET_INVENTORY_INSURANCE', enabled: true },
      { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'rival' },
      { type: 'SWITCH_SECTOR', targetCategoryId: 'C01' },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: 1_000_000 }]
    expect(check(opening(), commands).accepted).toEqual([])
    expect(check(opening(), [{ type: 'SET_REGION_PRICE', skuId: 'noodle_cup', regionId: 'industrial', priceVnd: 1 } as unknown as Command]).accepted).toEqual([])
    expect(check({ ...opening(), phase: 'LOCKED', phaseDeadline: null }, [borrow]).accepted).toEqual([])
  })
})
