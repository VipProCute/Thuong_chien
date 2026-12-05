import { describe, expect, test } from 'vitest'
import {
  ContentSchema, MatchStateSchema, fixtureBetaContent, fixtureContentMini, fixtureMatchConfig, isBalanced,
  type Command, type Content, type MatchState,
} from '@tc/contracts'
import { loadContent } from '@tc/content'
import { betaTech, betaTechBaseline } from '../../content/src/beta-tech.ts'
import { runMatch } from '../../test-harness/src/match.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { applyErpCommand, availableCash, validateCommands, type RoundOperations } from '../src/validate.ts'

const companyId = 'player'
const config = { ...fixtureMatchConfig, seed: 19, stateRules: 'v2' as const }
const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, finance: fixtureBetaContent.finance })
const resolve = makeResolveWeek(marketModels)
const budget: Command = { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'purchasing', limitVnd: 1_000_000 }] }
const mix: Command = { type: 'SET_ERP_SOURCE_MIX', skuId: 'noodle_cup', qty: 10,
  sources: [{ supplierId: 'noodle_supplier', shareBps: 10_000, paymentTermDays: 0 }] }
const contract: Command = { type: 'SIGN_ERP_CONTRACT', supplierId: 'noodle_supplier', skuId: 'noodle_cup',
  deliveries: [{ placedDay: 36, qty: 10, paymentTermDays: 0 }, { placedDay: 43, qty: 10, paymentTermDays: 0 }] }
const floor: Command = { type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: 100_000 }
const autoBudget: Command = { type: 'SET_ERP_AUTO_BUDGET', enabled: true,
  shares: [{ departmentId: 'purchasing', shareBps: 10_000 }] }
const investment: Command = { type: 'SET_ERP_INVESTMENT_PLAN', enabled: false, maxSpendVnd: 0, schedule: [] }
const refinance: Command = { type: 'REFINANCE_ERP_LOAN', loanId: 'old_loan', offerId: 'bank_loan', maxCashContributionVnd: 1000 }
const buy: Command = { type: 'BUY_ERP_ASSET', offerId: 'warehouse_offer' }
const commands = [budget, buy, contract, mix, investment, refinance, floor, autoBudget]

function opening(stars: 1 | 2 | 3 | null = 3, data: Content = content): MatchState {
  const state = startMatch(createInitialState(config, data, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], data, 30_000)
  state.round = 6
  state.gtOrders = []
  const tech = state.techState!.companies[0]
  tech.shop.week = 6
  tech.everOwnedActiveFamilies = stars ? ['erp'] : []
  tech.products = stars ? [{ familyId: 'erp', vendorId: 'viettel', productId: 'viettel_erp', stars, equipped: true,
    purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => data.tech!.families.find(row => row.id === 'erp')!.basePriceVnd * (i + 1)),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }] : []
  tech.shop.offers = tech.shop.offers.map(({ offerId, slot, generatedWeek, refreshIndex }) =>
    ({ offerId, slot, generatedWeek, refreshIndex, status: 'EMPTY', reason: 'INVALIDATED' }))
  const asset = tech.products.flatMap(row => row.purchasePaymentsVnd).reduce((a, b) => a + b, 0)
  state.ledgerBalances[0].balances.tech_asset = asset
  state.ledgerBalances[0].balances.equity -= asset
  return state
}
function check(state: MatchState, draft: Command[], data = content) {
  return validateCommands(state, companyId, draft, data, config)
}
function play(state: MatchState, draft: Command[], data = content) {
  const checked = check(state, draft, data)
  expect(checked.rejected, `ERROR erp-draft seed=19 week=${state.round}`).toEqual([])
  const locked = { ...state, phase: 'LOCKED' as const, phaseDeadline: null }
  const result = resolve(locked, checked.accepted, config, data)
  const replay = resolve(JSON.parse(JSON.stringify(locked)), checked.accepted, config, data)
  expect(replay, `ERROR erp-replay seed=19 week=${state.round}`).toEqual(result)
  expect(result.ledger.every(isBalanced), `ERROR erp-ledger seed=19 week=${state.round}`).toBe(true)
  expect(new Set(result.ledger.map(row => row.txId)).size).toBe(result.ledger.length)
  const balances = result.state.ledgerBalances[0].balances
  expect(balances.cash).toBe(result.state.companies[0].cash)
  expect(0 - (balances.loan ?? 0)).toBe(result.state.financeState?.companies[0].loans.reduce((sum, row) =>
    sum + row.outstandingPrincipalVnd + row.outstandingInterestVnd, 0) ?? 0)
  expect(0 - balances.payable).toBe(result.state.payables.reduce((sum, row) => sum + row.outstandingVnd, 0))
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state)
  expect(() => check({ ...result.state, phase: 'PREPARE', round: state.round + 1 }, [])).not.toThrow()
  return result
}
function funding(state: MatchState, free: number) {
  const company = state.companies[0]
  const delta = free - Number(availableCash(state, company, state.financeState?.companies[0]))
  company.cash += delta
  state.ledgerBalances[0].balances.cash += delta
  state.ledgerBalances[0].balances.equity -= delta
  return state
}
function withLoan(state = opening()) {
  state.financeState!.companies[0].loans = [{ id: 'old_loan', companyId, lenderId: 'bank', principalVnd: 70_000,
    outstandingPrincipalVnd: 70_000, outstandingInterestVnd: 0, rateBpsPerPeriod: 100, periodDays: 28,
    openedDay: 29, dueDay: 113, lastAccruedDay: 29, interestRemainder: 0 }]
  state.companies[0].cash += 70_000
  state.ledgerBalances[0].balances.cash += 70_000
  state.ledgerBalances[0].balances.loan = -70_000
  return state
}
const sumAccount = (entries: ReturnType<typeof resolve>['ledger'], account: string) => entries.flatMap(row => row.lines)
  .filter(row => row.account === account).reduce((sum, row) => sum + row.debit - row.credit, 0)
const next = (state: MatchState): MatchState => ({ ...state, round: state.round + 1, phase: 'PREPARE', phaseDeadline: 30_000 })

describe('T301 ERP round commands', () => {
  test.each([null, 1, 2, 3] as const)('ERROR frozen entitlement gates stars=%s seed=19 week=6', stars => {
    const state = withLoan(opening(stars))
    for (const command of commands) {
      const result = check(state, [command])
      const required = [investment, refinance, floor, autoBudget].some(row => row === command) ? 3 : 2
      if ((stars ?? 0) < required) expect(result.rejected).toEqual([{ command, reason: `Cần ERP ${required}★ để dùng tính năng này` }])
      else if (command === buy) expect(result.rejected[0].reason).toBe('Chưa có chào bán tài sản kho trong nội dung')
      else expect(result.rejected).toEqual([])
    }
    const suspended = opening(3)
    suspended.techState!.companies[0].products[0].suspendedFromWeek = 6
    expect(check(suspended, [budget]).rejected[0].reason).toBe('Cần ERP 2★ để dùng tính năng này')
  })

  test('ERROR newly purchased stars do not unlock; draft removal keeps locked rights seed=19 week=6', () => {
    const state = opening(2)
    expect(check(state, [{ type: 'UNEQUIP_TECH', productId: 'viettel_erp' }, budget]).rejected).toEqual([])
    const empty = opening(null)
    const buyTech: Command = { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_erp', equip: true }
    expect(check(empty, [buyTech, budget]).accepted.map(row => row.command)).toEqual([buyTech])
  })

  test('ERROR authoritative missing offers fail closed with Vietnamese reasons seed=19 week=6', () => {
    const state = opening()
    const plan: Command = { type: 'SET_ERP_INVESTMENT_PLAN', enabled: true, maxSpendVnd: 1000, schedule: [{ offerId: 'unknown', day: 36 }] }
    const data = structuredClone(content)
    data.finance!.loanOffers = []
    expect(check(state, [buy, plan, refinance], data).rejected.map(row => row.reason)).toEqual([
      'Chưa có chào bán tài sản kho trong nội dung', 'Chưa có chào bán tài sản kho để lập kế hoạch đầu tư',
      'Chưa có điều khoản tái cấp vốn trong nội dung',
    ])
    expect(check(state, [investment], data).rejected).toEqual([])
  })

  test('ERROR budget and policies persist once without cash postings seed=19 week=6', () => {
    const result = play(opening(), [budget, floor, investment, autoBudget])
    const erp = result.state.erpState!.companies[0]
    expect(erp.policies).toEqual({ cashFloor: { enabled: true, minimumVnd: 100_000 },
      investmentPlan: { enabled: false, maxSpendVnd: 0, schedule: [] },
      autoBudget: { enabled: true, shares: [{ departmentId: 'purchasing', shareBps: 10_000 }] } })
    expect(erp.budget!.departments).toHaveLength(1)
    expect(erp.budget!.departments[0].limitVnd).toBeGreaterThan(1_000_000)
    expect(result.ledger.filter(row => row.cause.startsWith('erp.'))).toEqual([])
  })

  test('ERROR policy shares canonicalize and reserved departments cannot disappear seed=19 week=6', () => {
    const state = opening()
    const shares: Command = { ...autoBudget, shares: [{ departmentId: 'purchasing', shareBps: 6000 }, { departmentId: 'assets', shareBps: 4000 }] }
    const result = play(state, [shares])
    expect(result.state.erpState!.companies[0].policies!.autoBudget!.shares.map(row => row.departmentId)).toEqual(['assets', 'purchasing'])
    expect(result.state.erpState!.companies[0].budget!.departments.map(row => row.departmentId)).toEqual(['assets', 'purchasing'])
    const reserved = play(opening(), [budget, mix]).state
    expect(check(next(reserved), [{ ...shares, shares: [{ departmentId: 'assets', shareBps: 10_000 }] }]).accepted).toEqual([])
  })

  test('ERROR budget reservations are cumulative and rejected commands roll back seed=19 week=6', () => {
    const state = opening(2)
    const small: Command = { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'purchasing', limitVnd: 100_000 }] }
    expect(check(state, [small, mix, mix]).accepted.map(row => row.command)).toEqual([small, mix])
    expect(check(state, [small, mix, { type: 'SET_ERP_BUDGET', limits: [] }, mix]).accepted.map(row => row.command)).toEqual([small, mix])
    const result = play(state, [small, mix])
    expect(result.state.erpState!.companies[0].budget!.departments[0]).toEqual({ departmentId: 'purchasing', limitVnd: 100_000, reservedVnd: 70_000 })
    expect(result.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')).toHaveLength(1)
    expect(sumAccount(result.ledger.filter(row => row.cause === 'Trả nhà cung cấp'), 'cash')).toBe(-70_000)
  })

  test('ERROR long contracts and source mixes sign immutable POs and receive only once seed=19 week=6', () => {
    const initial = opening(2)
    const result = play(initial, [budget, contract, mix])
    const receipts = result.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')
    expect(receipts).toHaveLength(2)
    expect(sumAccount(receipts, 'inventory')).toBe(140_000)
    expect(sumAccount(result.ledger.filter(row => row.cause === 'Trả nhà cung cấp'), 'cash')).toBe(-140_000)
    expect(result.state.purchaseOrders).toMatchObject([{ id: 'erp_6_0_1_po1', placedDay: 43, etaDay: 45, qty: 10, unitCostVnd: 7000 }])
    expect(result.state.erpState!.companies[0].budget!.departments[0].reservedVnd).toBe(210_000)
    const second = play(next(result.state), [])
    expect(second.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')).toHaveLength(1)
    const third = play(next(second.state), [])
    expect(third.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')).toHaveLength(0)
    expect(initial.purchaseOrders).toEqual([])
  })

  test('ERROR source mix largest remainders and authoritative supply modifiers seed=19 week=6', () => {
    const data = structuredClone(content)
    data.suppliers.push({ ...data.suppliers[0], id: 'second_supplier' })
    const draft: Command = { type: 'SET_ERP_SOURCE_MIX', skuId: 'noodle_cup', qty: 21, sources: [
      { supplierId: 'noodle_supplier', shareBps: 5000, paymentTermDays: 0 },
      { supplierId: 'second_supplier', shareBps: 5000, paymentTermDays: 0 },
    ] }
    const state = opening(2, data)
    const step = applyErpCommand({ state, company: state.companies[0], erp: state.erpState!.companies[0], command: draft,
      content: data, activeErpStars: 2, week: 6, id: 'mixed', cashVnd: 1_000_000n, supplierCostBps: 12_000, supplierLeadTimeBps: 20_000 })
    expect(step.purchaseOrders.map(row => [row.qty, row.unitCostVnd, row.etaDay])).toEqual([[11, 8400, 40], [10, 8400, 40]])
    expect(step.reservedPurchaseCashVnd).toBe(176_400)
    const result = play(state, [draft], data)
    expect(result.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')).toHaveLength(2)
  })

  test('ERROR cash floor, shared reservations and stopped floor seed=19 week=6', () => {
    const state = funding(opening(), 100_000)
    const lockFloor: Command = { type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: 40_000 }
    const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
    expect(check(state, [lockFloor, mix, po]).accepted.map(row => row.command)).toEqual([lockFloor])
    expect(check(state, [mix, lockFloor]).accepted.map(row => row.command)).toEqual([mix])
    expect(check(state, [lockFloor, { ...lockFloor, enabled: false }, mix]).rejected).toEqual([])
    const limits: Command = { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 100_000, payableLimitVnd: 100_000 }
    const credit: Command = { ...po, type: 'PLACE_CREDIT_PO', paymentTermDays: 1 }
    expect(check(state, [limits, lockFloor, credit]).accepted.map(row => row.command)).toEqual([limits, lockFloor])
    const snapshot = structuredClone(state)
    check(state, [lockFloor, mix, po])
    expect(state).toEqual(snapshot)
    const future = { ...contract, deliveries: [{ placedDay: 50, qty: 10, paymentTermDays: 0 }] }
    expect(check(state, [future, mix]).accepted.map(row => row.command)).toEqual([future])
    play(funding(opening(), 1_000_000), [future, floor])
  })

  test.each([false, true])('ERROR R17-2 tech spending respects same-draft or stored floor=%s seed=19 week=6', stored => {
    // The original catalogue leaves room for two rerolls but no purchase above the floor.
    const data = { ...content, tech: betaTechBaseline }
    const lockedFloor: Command = { ...floor, minimumVnd: 90_000_000 }
    const direct: Command = { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }
    const state = funding(opening(3, data), 100_000_000)
    const tech = state.techState!.companies[0]
    tech.shop.offers[0] = { offerId: 'dms_offer', slot: 1, generatedWeek: 6, refreshIndex: 0,
      status: 'AVAILABLE', productId: 'viettel_dms', targetStars: 1,
      priceVnd: data.tech.families.find(row => row.id === 'dms')!.basePriceVnd }
    const purchases: Command[] = [direct, { type: 'BUY_OFFER', offerId: 'dms_offer', equip: true }, { type: 'UPGRADE_IT_CAPACITY' }]
    for (const purchase of purchases) expect(check(state, [purchase], data).rejected).toEqual([])
    if (stored) state.erpState!.companies[0].policies = { cashFloor: { enabled: true, minimumVnd: 90_000_000 } }
    const prefix = stored ? [] : [lockedFloor]
    for (const purchase of purchases) {
      const result = check(state, [...prefix, purchase], data)
      expect(result.accepted.map(row => row.command)).toEqual(prefix)
      expect(result.rejected[0].reason).toContain('sàn tiền mặt')
    }
    const reroll: Command = { type: 'REROLL_SHOP' }
    const result = check(state, [...prefix, reroll, reroll, reroll], data)
    expect(result.accepted.map(row => row.command)).toEqual([...prefix, reroll, reroll])
    expect(result.rejected[0].reason).toContain('sàn tiền mặt')
    expect(check(state, [...prefix, direct, reroll, reroll], data).rejected.map(row => row.command)).toEqual([direct])
  })

  test('ERROR R17-2 channel, site, DMS and HRMS spend share the floor seed=19 week=10', () => {
    const data = ContentSchema.parse({ ...content, channels: fixtureBetaContent.channels })
    data.channels!.retailSites[0].staffRequired = 0
    const state = funding(opening(3, data), 100_000_000)
    state.round = 10
    const tech = state.techState!.companies[0]
    tech.shop.week = 10
    tech.capacityLevel = 3
    tech.capacityUpgradeWeek = 10
    for (const familyId of ['dms', 'tms', 'crm', 'hrms'] as const) {
      if (familyId === 'dms' || familyId === 'hrms') tech.everOwnedActiveFamilies.push(familyId)
      const vendorId = familyId === 'crm' ? 'vnpt' : 'viettel'
      tech.products.push({ familyId, vendorId, productId: `${vendorId}_${familyId}`, stars: 3, equipped: true,
        purchasePaymentsVnd: [1, 2, 3].map(star => star * data.tech!.families.find(row => row.id === familyId)!.basePriceVnd),
        lastUpkeepWeek: 5, suspendedFromWeek: null, arrears: [] })
    }
    const operations: RoundOperations = {
      dms: { expansionTerms: [], exclusiveTerms: [{ id: 'exclusive', txId: 'exclusive_tx', outletId: 'gt_factory_01',
        skuId: 'noodle_cup', costVnd: 100_000, durationDays: 14 }] },
      hrms: {
        staffingRules: data.roles.map(({ role }) => ({ role, hireDelayDays: 7, hireCostPerHeadVnd: 100_000,
          transferDelayDays: 2, transferCostPerHeadVnd: 20_000, severancePerHeadVnd: 300_000 })),
        regionLimits: data.roles.map(({ role }) => ({ regionId: 'industrial', role, maxHeadcount: 10_000 })),
        advancedContent: { expertProfiles: [], trainingPrograms: [], managerRules: [], kpiPlans: [], retentionPlans: [],
          churnBpsByRole: { sales: 0, warehouse: 0, admin: 0 }, capacityBonusCapBps: 6000 },
      },
    }
    const paid: Command[] = [
      { type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' },
      { type: 'OPEN_RETAIL_SITE', siteId: 'site_factory', maxWeeklyRentVnd: 1_000_000 },
      { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'exclusive', budgetVnd: 100_000 },
      { type: 'HIRE', role: 'sales', regionId: 'industrial', count: 1 },
    ]
    const lockedFloor: Command = { ...floor, minimumVnd: 99_999_999 }
    for (const command of paid) {
      expect(validateCommands(state, companyId, [command], data, config, operations).rejected).toEqual([])
      const result = validateCommands(state, companyId, [lockedFloor, command], data, config, operations)
      expect(result.accepted.map(row => row.command)).toEqual([lockedFloor])
      expect(result.rejected[0].reason).toContain('sàn tiền mặt')
    }
    const exclusive = paid[2]
    const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
    const boundary: Command = { ...floor, minimumVnd: 99_830_000 }
    expect(validateCommands(state, companyId, [boundary, exclusive, po, mix], data, config, operations)
      .accepted.map(row => row.command)).toEqual([boundary, exclusive, po])
  })

  test('ERROR R17-2 floor does not block mandatory repayment or subtract arrears twice seed=19 week=6', () => {
    const state = opening()
    const tech = state.techState!.companies[0]
    tech.everOwnedActiveFamilies.push('dms')
    tech.products.push({ familyId: 'dms', vendorId: 'viettel', productId: 'viettel_dms', stars: 1, equipped: false,
      purchasePaymentsVnd: [15_000_000], lastUpkeepWeek: 5, suspendedFromWeek: 6,
      arrears: [{ week: 5, payableId: 'old_upkeep', outstandingVnd: 100_000 }] })
    state.payables.push({ id: 'arrears', companyId, supplierId: 'tech_upkeep', purchaseOrderId: 'old_upkeep',
      amountVnd: 100_000, outstandingVnd: 100_000, dueDay: 36 })
    funding(state, 100_000)
    const pay: Command = { type: 'PAY_TECH_ARREARS', productId: 'viettel_dms' }
    expect(check(state, [floor, pay, mix]).accepted.map(row => row.command)).toEqual([floor, pay])
    expect(check(state, [floor, pay, { ...floor, enabled: false }, mix]).rejected).toEqual([])
    const loan = funding(withLoan(), 100_000)
    const repay: Command = { type: 'REPAY_LOAN', loanId: 'old_loan', principalVnd: 70_000, interestVnd: 0 }
    expect(check(loan, [floor, repay]).rejected).toEqual([])
  })

  test('ERROR R17-3 disabling auto-budget preserves absence and allows purchases across a boundary seed=19 week=6', () => {
    const disable: Command = { ...autoBudget, enabled: false }
    const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
    const state = opening()
    const step = applyErpCommand({ state, company: state.companies[0], erp: state.erpState!.companies[0], command: disable,
      content, activeErpStars: 3, week: 6, id: 'disable', cashVnd: 1_000_000n })
    expect(step.erp).not.toHaveProperty('budget')
    const first = play(state, [disable, po])
    expect(first.state.erpState!.companies[0]).not.toHaveProperty('budget')
    const second = play(next(first.state), [po])
    expect(second.state.erpState!.companies[0]).not.toHaveProperty('budget')
    const limits: Command = { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 100_000, payableLimitVnd: 100_000 }
    const credit: Command = { ...po, type: 'PLACE_CREDIT_PO', paymentTermDays: 14 }
    expect(check(opening(), [disable, mix, limits, credit]).rejected).toEqual([])
    const real = play(opening(), [budget, mix]).state
    const before = structuredClone(real.erpState!.companies[0].budget)
    const disabled = play(next(real), [disable])
    expect(disabled.state.erpState!.companies[0].budget).toEqual(before)
  })

  test.each(['mix', 'po', 'credit', 'future-cash'] as const)('ERROR R17-4 unchanged budget after %s counts purchase cash once seed=19 week=6', kind => {
    const state = funding(opening(2), 100_000)
    const small: Command = { ...budget, limits: [{ departmentId: 'purchasing', limitVnd: 100_000 }] }
    const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
    const purchase: Command = kind === 'mix' ? mix : kind === 'po' ? po : kind === 'credit'
      ? { ...po, type: 'PLACE_CREDIT_PO', paymentTermDays: 1 }
      : { ...contract, deliveries: [{ placedDay: 50, qty: 10, paymentTermDays: 0 }] }
    const limits: Command = { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 100_000, payableLimitVnd: 100_000 }
    const draft = [limits, small, purchase, small]
    expect(check(state, draft).rejected).toEqual([])
    expect(check(state, [...draft, { ...small, limits: [{ departmentId: 'purchasing', limitVnd: 100_001 }] }]).rejected).toHaveLength(1)
    const result = play(state, draft)
    expect(result.state.erpState!.companies[0].budget!.departments[0]).toEqual({
      departmentId: 'purchasing', limitVnd: 100_000, reservedVnd: 70_000 })
    if (kind === 'future-cash') {
      expect(result.state.purchaseOrders).toMatchObject([{ companyId, placedDay: 50, qty: 10, unitCostVnd: 7000 }])
      expect(result.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')).toEqual([])
    }
  })

  test('ERROR R17-4 stored due PO overlap excludes historical reservations, future credit and other departments seed=19 week=6', () => {
    const state = opening(2)
    state.purchaseOrders.push({ id: 'stored', companyId, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10,
      unitCostVnd: 7000, placedDay: 34, etaDay: 36, payableId: null })
    state.erpState!.companies[0].budget = { companyId, departments: [
      { departmentId: 'assets', limitVnd: 10_000, reservedVnd: 10_000 },
      { departmentId: 'purchasing', limitVnd: 90_000, reservedVnd: 90_000 },
    ] }
    funding(state, 30_000)
    const revision: Command = { ...budget, limits: [{ departmentId: 'assets', limitVnd: 10_000 }, { departmentId: 'purchasing', limitVnd: 90_000 }] }
    expect(check(state, [revision]).rejected).toEqual([])
    const result = play(state, [revision])
    expect(result.state.erpState!.companies[0].budget!.departments).toEqual([
      { departmentId: 'assets', limitVnd: 10_000, reservedVnd: 10_000 },
      { departmentId: 'purchasing', limitVnd: 90_000, reservedVnd: 90_000 },
    ])
    expect(result.state.purchaseOrders).toEqual([])
    expect(sumAccount(result.ledger.filter(row => row.cause === 'Trả nhà cung cấp'), 'cash')).toBe(-70_000)
    expect(check(state, [budget]).accepted).toEqual([])
    const tooHigh: Command = { ...revision, limits: [{ departmentId: 'assets', limitVnd: 10_000 }, { departmentId: 'purchasing', limitVnd: 90_001 }] }
    expect(check(state, [tooHigh]).accepted).toEqual([])
    const future = structuredClone(state)
    future.financeState!.companies[0].supplierCredits = [{ purchaseOrderId: 'stored', paymentTermDays: 14 }]
    funding(future, 30_000)
    expect(check(future, [revision]).accepted).toEqual([])
    const historical = structuredClone(state)
    historical.purchaseOrders = []
    funding(historical, 30_000)
    expect(check(historical, [revision]).accepted).toEqual([])
  })

  test('ERROR R17-4 floor is deducted once from budget funding after overlap seed=19 week=6', () => {
    const state = funding(opening(), 140_000)
    const small: Command = { ...budget, limits: [{ departmentId: 'purchasing', limitVnd: 100_000 }] }
    const lockedFloor: Command = { ...floor, minimumVnd: 40_000 }
    expect(check(state, [lockedFloor, small, mix, small]).rejected).toEqual([])
    expect(check(state, [lockedFloor, small, mix, small, mix]).rejected.map(row => row.command)).toEqual([mix])
  })

  test('ERROR R17-6 only selected SKU offers get modified and selected overflow still rejects seed=19 week=6', () => {
    const data = structuredClone(content)
    data.skus.push({ ...data.skus[0], id: 'unrelated_sku' })
    const unrelated = { skuId: 'unrelated_sku', unitCostVnd: Number.MAX_SAFE_INTEGER, moq: 1, leadTimeDays: 60 }
    data.suppliers[0].offers.push(unrelated)
    data.suppliers.push({ ...data.suppliers[0], id: 'unselected', offers: [unrelated] })
    const state = opening(2, data)
    const apply = (catalogue: Content) => applyErpCommand({ state, company: state.companies[0], erp: state.erpState!.companies[0], command: mix,
      content: catalogue, activeErpStars: 2, week: 6, id: 'selected', cashVnd: 1_000_000n, supplierCostBps: 20_000, supplierLeadTimeBps: 20_000 })
    const step = apply(data)
    expect(step.purchaseOrders).toMatchObject([{ skuId: 'noodle_cup', unitCostVnd: 14_000, etaDay: 40 }])
    expect(step.reservedPurchaseCashVnd).toBe(140_000)
    const long = structuredClone(data)
    long.suppliers[0].offers[0].leadTimeDays = 60
    expect(() => apply(long)).toThrow()
    const overflow = structuredClone(data)
    overflow.suppliers[0].offers[0].unitCostVnd = Number.MAX_SAFE_INTEGER
    expect(() => apply(overflow)).toThrow()
  })

  test('ERROR unknown ids, foreign rows, bad sums, MOQ and overflow reject without throwing seed=19 week=6', () => {
    const state = withLoan()
    const invalid: Command[] = [
      { ...mix, sources: [{ supplierId: 'unknown', shareBps: 10_000, paymentTermDays: 0 }] },
      { ...mix, skuId: 'unknown' }, { ...refinance, loanId: 'foreign' }, { ...refinance, offerId: 'unknown' },
      { ...mix, qty: 1 }, { ...mix, sources: [{ supplierId: 'noodle_supplier', shareBps: 9999, paymentTermDays: 0 }] },
      { ...budget, limits: [{ departmentId: 'a', limitVnd: Number.MAX_SAFE_INTEGER }, { departmentId: 'b', limitVnd: 1 }] },
      { ...contract, deliveries: [{ placedDay: 35, qty: 10, paymentTermDays: 0 }] },
      { ...autoBudget, shares: [{ departmentId: 'purchasing', shareBps: 9999 }] },
      { ...floor, minimumVnd: Number.MAX_SAFE_INTEGER + 1 },
    ]
    expect(() => check(state, invalid)).not.toThrow()
    expect(check(state, invalid).accepted).toEqual([])
    const foreign = structuredClone(state)
    foreign.erpState!.companies[0].budget = { companyId: 'foreign', departments: [] }
    expect(check(foreign, [budget]).rejected).toHaveLength(1)
    const foreignLoan = structuredClone(state)
    foreignLoan.financeState!.companies[0].loans[0].companyId = 'foreign'
    expect(check(foreignLoan, [refinance]).rejected).toHaveLength(1)
    const foreignAsset = structuredClone(state)
    foreignAsset.erpState!.companies[0].assets = [{ id: 'foreign_asset', companyId: 'foreign', offerId: 'historical_offer',
      purchasedDay: 1, costVnd: 1, warehouseCapacityUnits: 1 }]
    expect(check(foreignAsset, [floor]).rejected).toHaveLength(1)
    const overflowing = withLoan()
    overflowing.companies[0].cash = Number.MAX_SAFE_INTEGER
    expect(() => check(overflowing, [refinance])).not.toThrow()
    expect(check(overflowing, [refinance]).accepted).toEqual([])
    const expensive = structuredClone(content)
    expensive.suppliers[0].offers[0].unitCostVnd = Number.MAX_SAFE_INTEGER
    expect(check(state, [mix, contract], expensive).accepted).toEqual([])
    expect(check(state, [budget]).rejected).toEqual([])
  })

  test('ERROR refinance replaces principal; cash interest and ledger only once seed=19 week=6', () => {
    const state = withLoan()
    const result = play(state, [refinance])
    const loans = result.state.financeState!.companies[0].loans
    expect(loans).toHaveLength(2)
    expect(loans[0]).toMatchObject({ id: 'old_loan', outstandingPrincipalVnd: 0, outstandingInterestVnd: 0 })
    expect(loans[1]).toMatchObject({ id: 'erp_6_0_0', principalVnd: 70_000, outstandingPrincipalVnd: 70_000 })
    const moves = result.ledger.filter(row => ['erp.loan_draw', 'erp.loan_repayment'].includes(row.cause))
    expect(moves).toHaveLength(2)
    expect(sumAccount(moves, 'cash')).toBe(-175)
    expect(result.ledger.filter(row => row.cause === 'erp.loan_draw')).toHaveLength(1)
    const tight = funding(withLoan(), 175)
    expect(check(tight, [{ ...floor, minimumVnd: 1 }, refinance]).accepted.map(row => row.command)).toEqual([{ ...floor, minimumVnd: 1 }])
    expect(check(withLoan(), [{ ...refinance, maxCashContributionVnd: 174 }]).accepted).toEqual([])
    expect(check(state, [refinance, refinance]).accepted).toHaveLength(1)
  })

  test('ERROR signed credit terms survive entitlement loss and settle without duplicate postings seed=19 week=6', () => {
    const state = opening(2)
    const credit: Command = { ...mix, sources: [{ supplierId: 'noodle_supplier', shareBps: 10_000, paymentTermDays: 14 }] }
    const limits: Command = { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 100_000, payableLimitVnd: 100_000 }
    const first = play(state, [limits, credit, { type: 'UNEQUIP_TECH', productId: 'viettel_erp' }])
    expect(first.state.payables.filter(row => row.supplierId === 'noodle_supplier')).toMatchObject([{ outstandingVnd: 70_000, dueDay: 52 }])
    expect(sumAccount(first.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp'), 'cash')).toBe(0)
    const second = play(next(first.state), [])
    expect(second.state.payables.filter(row => row.supplierId === 'noodle_supplier')).toHaveLength(1)
    const third = play(next(second.state), [])
    expect(third.state.payables.filter(row => row.supplierId === 'noodle_supplier').every(row => row.outstandingVnd === 0)).toBe(true)
    expect(check(next(third.state), [credit]).accepted).toEqual([])
  })

  test('ERROR downgrade pauses policies without erasing assets, capacity or debts seed=19 week=6', () => {
    const state = withLoan()
    const company = state.companies[0]
    company.warehouseCapacityUnits += 50
    state.erpState!.companies[0].assets = [{ id: 'signed_asset', companyId, offerId: 'historical_offer', purchasedDay: 29,
      costVnd: 2000, warehouseCapacityUnits: 50 }]
    company.cash -= 2000
    state.ledgerBalances[0].balances.cash -= 2000
    state.ledgerBalances[0].balances.fixed_asset = 2000
    const first = play(state, [budget, floor, autoBudget, { type: 'UNEQUIP_TECH', productId: 'viettel_erp' }])
    const second = play(next(first.state), [])
    expect(second.state.erpState!.companies[0].assets).toEqual(state.erpState!.companies[0].assets)
    expect(second.state.companies[0].warehouseCapacityUnits).toBe(company.warehouseCapacityUnits)
    expect(second.state.financeState!.companies[0].loans[0].outstandingPrincipalVnd).toBe(70_000)
    expect(second.state.erpState!.companies[0].policies!.cashFloor!.enabled).toBe(false)
    expect(second.state.erpState!.companies[0].policies!.autoBudget!.enabled).toBe(false)
    expect(second.state.ledgerBalances[0].balances.fixed_asset).toBe(2000)
    expect(check(next(second.state), [floor]).accepted).toEqual([])
  })

  test('ERROR legacy 12-week M1 hashes unchanged seed=1 week=12', () => {
    const data = loadContent('an-phu-m1')
    const result = runMatch({ seed: 1, weeks: 12, content: data, model: 'logit-v2', capacityRule: 'company-order', priceMath: 'float', stateRules: null })
    // Existing perf.test.ts golden; never regenerated by this task.
    expect(result.stateHashes).toEqual(['a406d54e', '21559189', '20463404', '89dda0c5', 'd6bb34ed', 'a580df70',
      '8bed7ea3', 'e4def9f8', '485cd3e8', '2093ca9e', '7c1c40e3', '65461bff'])
  }, 30_000)
})
