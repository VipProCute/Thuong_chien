import { describe, expect, test } from 'vitest'
import {
  ContentSchema, MatchStateSchema, fixtureBetaContent, fixtureContentMini, fixtureMatchConfig, isBalanced,
  type Command, type Content, type MatchState,
} from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { roundCommands } from '../src/run-round.ts'
import { hrmsContext, validateCommands, type RoundOperations } from '../src/validate.ts'

const companyId = 'player'
const config = { ...fixtureMatchConfig, seed: 19, stateRules: 'v2' as const }
const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech, finance: fixtureBetaContent.finance })
// Synthetic pinned rules exercise the integration, not production HRMS balance proposals.
const operations: RoundOperations = { hrms: {
  staffingRules: content.roles.map(({ role }) => ({ role, hireDelayDays: 7, hireCostPerHeadVnd: 100_000,
    transferDelayDays: 2, transferCostPerHeadVnd: 20_000, severancePerHeadVnd: 300_000 })),
  regionLimits: content.roles.map(({ role }) => ({ regionId: 'industrial', role, maxHeadcount: 10_000 })),
  advancedContent: {
    expertProfiles: [{ id: 'expert', role: 'sales', hireCostVnd: 500_000, hireDelayDays: 2, weeklyWageVnd: 2_000_000, capacityBonusBps: 2500 }],
    trainingPrograms: [{ id: 'training', role: 'sales', costPerHeadVnd: 100_000, durationDays: 7, capacityBonusBps: 5000, requiresExpert: false, requiresManager: false }],
    managerRules: [{ id: 'manager', role: 'sales', appointmentCostVnd: 200_000, weeklyAllowanceVnd: 300_000, teamCapacityBonusBps: 2000, requiresExpert: false }],
    kpiPlans: [{ id: 'kpi', role: 'sales', targetPerHead: 1, bonusPerHeadVnd: 50_000, requiresManager: false }],
    retentionPlans: [{ id: 'retention', role: 'sales', weeklyCostPerHeadVnd: 100_000, churnReductionBps: 5000 }],
    churnBpsByRole: { sales: 0, warehouse: 0, admin: 0 }, capacityBonusCapBps: 6000,
    executiveProfiles: [{ id: 'cfo', title: 'CFO', role: 'admin', hireCostVnd: 700_000, hireDelayDays: 2,
      weeklyWageVnd: 3_000_000, capacityBonusBps: 3000, allowedActions: ['HIRE'] }],
  },
} }
const resolve = makeResolveWeek(marketModels, operations)
function opening(data: Content = content, stars: 1 | 2 | 3 | null = 3) {
  const state = startMatch(createInitialState(config, data, [{ id: companyId, name: 'Player', profile: 'PLAYER' }]),
    [{ companyId, regionId: 'industrial', categoryId: 'C07' }], data, 30_000)
  if (stars && state.techState) {
    const tech = state.techState.companies[0]
    tech.everOwnedActiveFamilies = ['dms', 'erp', 'hrms']
    tech.products = tech.everOwnedActiveFamilies.map(familyId => ({ familyId, vendorId: 'viettel', productId: `viettel_${familyId}`,
      stars, equipped: true, purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => data.tech!.families.find(row => row.id === familyId)!.basePriceVnd * (i + 1)),
      lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }))
    if (stars === 3) {
      state.round = 6
      tech.shop.week = 6
      state.gtOrders = []
    }
    tech.shop.offers = tech.shop.offers.map(({ offerId, slot, generatedWeek, refreshIndex }) =>
      ({ offerId, slot, generatedWeek, refreshIndex, status: 'EMPTY', reason: 'INVALIDATED' }))
    const asset = tech.products.flatMap(row => row.purchasePaymentsVnd).reduce((a, b) => a + b, 0)
    state.ledgerBalances[0].balances.tech_asset = asset
    state.ledgerBalances[0].balances.equity -= asset
  }
  return state
}
function play(input: MatchState, commands: Command[] = [], data = content, rules: RoundOperations | undefined = operations,
  engine = rules === operations ? resolve : makeResolveWeek(marketModels, rules)) {
  const ready = { ...input, phase: 'PREPARE' as const, phaseDeadline: 30_000 }
  const checked = validateCommands(ready, companyId, commands, data, config, rules)
  expect(checked.rejected, `ERROR operations-draft seed=19 week=${input.round}`).toEqual([])
  expect(roundCommands(ready, config, data, commands, undefined, rules)).toEqual(checked.accepted)
  const result = engine({ ...ready, phase: 'LOCKED', phaseDeadline: null }, checked.accepted, config, data)
  const persisted = engine({ ...MatchStateSchema.parse(JSON.parse(JSON.stringify(ready))), phase: 'LOCKED', phaseDeadline: null }, checked.accepted, config, data)
  expect(persisted, `ERROR operations-replay seed=19 week=${input.round}`).toEqual(result)
  expect(MatchStateSchema.parse(JSON.parse(JSON.stringify(result.state))), `ERROR operations-schema seed=19 week=${input.round}`).toEqual(result.state)
  expect(result.ledger.every(isBalanced), `ERROR operations-balanced seed=19 week=${input.round}`).toBe(true)
  const balances = result.state.ledgerBalances[0].balances
  expect(balances.cash).toBe(result.state.companies[0].cash)
  expect(0 - balances.payable).toBe(result.state.payables.reduce((sum, row) => sum + row.outstandingVnd, 0))
  return result
}
const next = (state: MatchState): MatchState => ({ ...state, round: state.round + 1, phase: 'PREPARE', phaseDeadline: 30_000 })
const wages = (result: ReturnType<typeof play>) => result.ledger.flatMap(row => row.lines).filter(row => row.account === 'wages').reduce((sum, row) => sum + row.debit, 0)

const advanced: Command[] = [
  { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 1 }] },
  { type: 'SET_DISCOUNT', outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 1000 },
  { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 9000 },
  { type: 'SET_TARGET_SEGMENT', segment: 'BUDGET' },
  { type: 'SET_SEGMENT_PRICE', regionId: 'industrial', skuId: 'noodle_cup', segment: 'BUDGET', priceVnd: 8000 },
  { type: 'SET_DMS_AUTO_PRICE', regionId: 'industrial', skuId: 'noodle_cup', enabled: true, priceBps: 9000, minPriceVnd: 1000, maxPriceVnd: 20_000 },
  { type: 'SET_COMPETITOR_RULE', regionId: 'industrial', skuId: 'noodle_cup', rivalCompanyId: 'rival', enabled: true, priceBps: 9000, minPriceVnd: 1000, maxPriceVnd: 20_000 },
  { type: 'SET_DMS_AUTO_EXPAND', enabled: true, regionIds: ['industrial'], budgetVnd: 100_000 },
  { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'exclusive', budgetVnd: 100_000 },
  { type: 'SET_DMS_CREDIT_POLICY', outletId: 'gt_factory_01', creditLimitVnd: 100_000 },
  { type: 'RUN_PROMOTION', campaignId: 'promotion', budgetVnd: 100_000 },
  { type: 'RUN_MARKETING', campaignId: 'marketing', budgetVnd: 100_000 },
  { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 },
  { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'expert' },
  { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'training', count: 1 },
  { type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'manager' },
  { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'kpi' },
  { type: 'SET_RETENTION', regionId: 'industrial', role: 'sales', planId: 'retention' },
  { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo' },
  { type: 'SET_HRMS_BUDGET', weeklyVnd: 100_000_000 },
  { type: 'SET_AUTO_HIRE', regionId: 'industrial', role: 'sales', policy: { targetHeadcount: 4, maxHiresPerWeek: 1, executiveTitle: null } },
  { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: null },
  { type: 'SET_HRMS_DELEGATION', title: 'CFO', scope: { regionIds: ['industrial'], roles: ['sales'], actions: ['HIRE'], maxWeeklySpendVnd: 10_000_000 } },
]

describe('T298 operating footprint loss', () => {
  function regional() {
    const data = structuredClone(content)
    data.regions.push({ ...data.regions[0], id: 'residential', name: 'Residential' })
    data.clusters.push({ ...data.clusters[0], id: 'homes', regionId: 'residential' })
    data.outlets.push(...data.outlets.map((row, i) => ({ ...row, id: i === 0 ? 'home_outlet' : `home_outlet_${i}`, clusterId: 'homes' })))
    data.cohorts.push({ ...structuredClone(data.cohorts[0]), id: 'home_households', regionId: 'residential', clusterId: 'homes' })
    data.channels = structuredClone(fixtureBetaContent.channels)
    data.channels!.retailSites = [{ ...data.channels!.retailSites[0], id: 'home_site',
      regionId: 'residential', clusterId: 'homes', staffRequired: 1, openingCostVnd: 1000 }]
    const rules: RoundOperations = { hrms: { ...operations.hrms!, regionLimits: data.regions.flatMap(region =>
      operations.hrms!.regionLimits.map(row => ({ ...row, regionId: region.id }))) } }
    const state = opening(data)
    const tech = state.techState!.companies[0]
    const price = data.tech!.families.find(row => row.id === 'tms')!.basePriceVnd
    tech.products.push({ productId: 'viettel_tms', familyId: 'tms', vendorId: 'viettel', stars: 2, equipped: true,
      purchasePaymentsVnd: [price, price * 2], lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] })
    state.ledgerBalances[0].balances.tech_asset! += price * 3
    state.ledgerBalances[0].balances.equity -= price * 3
    return { data: ContentSchema.parse(data), rules, state }
  }

  test('ERROR unresolved saved site cannot crash payroll preview or invent regional scope seed=19 week=6', () => {
    const { data, rules, state } = regional()
    state.channelsState!.companies[0].retailSites.push({ companyId, siteId: 'unknown_site', status: 'OPEN',
      signedWeek: 1, activationWeek: 2, closedWeek: null, openingCostVnd: 0, weeklyRentVnd: 0, weeklyFixedCashCostVnd: 0 })
    expect(hrmsContext(state, state.companies[0], data, 3, rules).operatingRegionIds).toEqual(['industrial'])
    expect(validateCommands(state, companyId, [], data, config, rules)).toEqual({ accepted: [], rejected: [] })
    delete data.channels
    expect(hrmsContext(state, state.companies[0], data, 3, rules).operatingRegionIds).toEqual(['industrial'])
  })

  test('ERROR site-open-transfer-close validates, pays idle staff and replays seed=19 week=8', () => {
    const { data, rules, state } = regional()
    const open: Command = { type: 'OPEN_RETAIL_SITE', siteId: 'home_site', maxWeeklyRentVnd: 1_000_000 }
    const premature: Command = { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 }
    expect(validateCommands(state, companyId, [open, premature], data, config, rules).rejected).toEqual([
      { command: premature, reason: 'Lệnh HRMS bị từ chối: Invalid transfer destination' },
    ])
    const first = play(state, [open], data, rules)
    const second = play(next(first.state), [
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 },
      { type: 'SET_WAGE', regionId: 'residential', role: 'sales', weeklyVnd: 2_000_000 },
      { type: 'SET_KPI', regionId: 'residential', role: 'sales', planId: 'kpi' },
      { type: 'SET_RETENTION', regionId: 'residential', role: 'sales', planId: 'retention' },
    ], data, rules)
    const close: Command = { type: 'CLOSE_RETAIL_SITE', siteId: 'home_site' }
    const hire: Command = { type: 'HIRE', regionId: 'residential', role: 'sales', count: 1 }
    const draft = validateCommands(next(second.state), companyId, [close, hire], data, config, rules)
    expect(draft.accepted.map(row => row.command)).toEqual([close])
    expect(draft.rejected).toEqual([{ command: hire, reason: 'Lệnh HRMS bị từ chối: HRMS region is not operated by the company' }])
    const third = play(next(second.state), [close], data, rules)
    expect(third.state.channelsState!.companies[0].retailSites[0].status).toBe('CLOSED')
    expect(third.state.hrmsState!.companies[0].groups.find(row => row.regionId === 'residential')).toMatchObject({ headcount: 1, weeklyWageVnd: 2_000_000 })
    expect(wages(third)).toBe(6_900_000)
    const saved = structuredClone(third.state)
    const ready = next(saved)
    expect(validateCommands(ready, companyId, [], data, config, rules)).toEqual({ accepted: [], rejected: [] })
    const fourth = play(ready, [{ type: 'SET_PRICE_INDEX', indexBps: 10_000 }], data, rules)
    expect(wages(fourth)).toBe(wages(third))
    const recovered = play(next(fourth.state), [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'residential', toRegionId: 'industrial', count: 1 }], data, rules)
    expect(recovered.state.hrmsState!.companies[0].groups.some(row => row.regionId === 'residential')).toBe(false)
    expect(third.state).toEqual(saved)
  })

  test('ERROR allocation and DMS settings survive last partner loss seed=19 week=8', () => {
    const { data, rules, state } = regional()
    state.companies[0].partnerOutletIds.push('home_outlet')
    const policy = { targets: [{ regionId: 'industrial', targetHeadcount: 0 }, { regionId: 'residential', targetHeadcount: 2 }],
      maxTransfersPerWeek: 2, executiveTitle: null }
    const first = play(state, [
      { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy },
      { type: 'SET_AUTO_HIRE', regionId: 'residential', role: 'sales', policy: { targetHeadcount: 3, maxHiresPerWeek: 1, executiveTitle: null } },
      { type: 'SET_HRMS_DELEGATION', title: 'CFO', scope: { regionIds: ['industrial', 'residential'], roles: ['sales'], actions: ['HIRE'], maxWeeklySpendVnd: 100_000 } },
      { type: 'SET_DISCOUNT', outletId: 'home_outlet', skuId: 'noodle_cup', discountBps: 100 },
      { type: 'SET_DMS_CREDIT_POLICY', outletId: 'home_outlet', creditLimitVnd: 100_000 },
    ], data, rules)
    const second = play(next(first.state), [], data, rules)
    expect(second.state.hrmsState!.companies[0].groups.some(row => row.regionId === 'residential')).toBe(true)
    const lost = next(second.state)
    lost.companies[0].partnerOutletIds = lost.companies[0].partnerOutletIds.filter(id => id !== 'home_outlet')
    const invalid: Command[] = [
      { type: 'HIRE', regionId: 'residential', role: 'sales', count: 1 },
      { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy },
      { type: 'SET_HRMS_DELEGATION', title: 'CFO', scope: { regionIds: ['residential'], roles: ['sales'], actions: ['HIRE'], maxWeeklySpendVnd: 1 } },
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 },
      { type: 'SET_DISCOUNT', outletId: 'home_outlet', skuId: 'noodle_cup', discountBps: 200 },
      { type: 'SET_DMS_CREDIT_POLICY', outletId: 'home_outlet', creditLimitVnd: 1 },
    ]
    const checked = validateCommands(lost, companyId, invalid, data, config, rules)
    expect(checked.accepted).toEqual([])
    expect(checked.rejected.map(row => row.command)).toEqual(invalid)
    expect(checked.rejected.every(row => /Lệnh (HRMS|DMS) bị từ chối:/.test(row.reason))).toBe(true)
    const third = play(lost, [], data, rules)
    expect(third.state.hrmsState!.companies[0].groups).toEqual(second.state.hrmsState!.companies[0].groups)
    expect(wages(third)).toBe(7_900_000) // Includes the hire already committed before losing the region.
    expect(third.state.dmsState!.companies[0].discounts).toEqual(second.state.dmsState!.companies[0].discounts)
    const fourth = play(next(third.state), [{ type: 'LAYOFF', regionId: 'residential', role: 'sales', count: 1 }], data, rules)
    expect(wages(fourth)).toBeLessThan(wages(third))
  })
})

describe('T240c2 advanced operations in the authoritative round', () => {
  test('ERROR operations-setup-opt-in seed=19 week=0', () => {
    const initial = createInitialState(config, content, [{ id: 'z', name: 'Z', profile: 'PLAYER' }, { id: 'a', name: 'A', profile: 'PLAYER' }])
    expect(initial.dmsState!.companies.map(row => row.companyId)).toEqual(['a', 'z'])
    expect(initial.hrmsState!.companies[0].groups).toEqual([])
    const started = opening()
    expect(started.hrmsState!.companies[0].groups.map(({ regionId: _region, payrollFromDay: _from, ...group }) => group)).toEqual(started.companies[0].workforce)
    const legacy = createInitialState(config, fixtureContentMini, [{ id: companyId, name: 'P', profile: 'PLAYER' }])
    expect(legacy.dmsState).toBeUndefined(); expect(legacy.erpState).toBeUndefined(); expect(legacy.hrmsState).toBeUndefined()
  })

  test.each(advanced)('ERROR locked-family $type seed=19 week=1', command => {
    const state = opening(content, null)
    const result = validateCommands(state, companyId, [command], content, config, operations)
    expect(result.accepted).toEqual([])
    expect(result.rejected).toHaveLength(1)
    expect(result.rejected[0].reason).toMatch(/Requires active|HRMS [123] star/)
  })

  test('ERROR operations-paid-state-and-local-validators seed=19 week=1', () => {
    const state = opening()
    const accepted = advanced.filter(row => !['TRANSFER_STAFF', 'SIGN_DMS_EXCLUSIVE', 'RUN_PROMOTION', 'RUN_MARKETING', 'SET_SEGMENT_PRICE', 'SET_TARGET_SEGMENT'].includes(row.type))
    for (const command of accepted) {
      const result = play(state, [command])
      expect(result.ledger.some(row => row.cause === 'hrms.weekly')).toBe(true)
      expect(result.ledger.some(row => row.cause === 'Trả lương tuần')).toBe(false)
    }
    for (const command of advanced.filter(row => ['SIGN_DMS_EXCLUSIVE', 'RUN_PROMOTION', 'RUN_MARKETING'].includes(row.type))) {
      const result = validateCommands(state, companyId, [command], content, config, operations)
      expect(result.rejected[0].reason).toContain('Missing authoritative')
    }
    const noConfig = validateCommands(state, companyId, [{ type: 'SET_WAGE', role: 'sales', regionId: 'industrial', weeklyVnd: 2_000_000 }], content, config)
    expect(noConfig.rejected[0].reason).toContain('staffing rules')
  })

  test('ERROR operations-regional-wage-hire-layoff-and-shared-cash seed=19 week=1', () => {
    const result = play(opening(), [
      { type: 'SET_WAGE', role: 'sales', regionId: 'industrial', weeklyVnd: 2_000_000 },
      { type: 'LAYOFF', role: 'sales', regionId: 'industrial', count: 1 },
      { type: 'HIRE', role: 'sales', regionId: 'industrial', count: 2 },
    ])
    expect(result.state.hrmsState!.companies[0].wagePolicies).toEqual([{ regionId: 'industrial', role: 'sales', weeklyVnd: 2_000_000 }])
    expect(result.state.hrmsState!.companies[0].groups.filter(row => row.role === 'sales')).toMatchObject([
      { headcount: 1, weeklyWageVnd: 2_000_000 }, { headcount: 2, effectiveDay: 43, payrollFromDay: 43, weeklyWageVnd: 2_000_000 },
    ])
    expect(wages(result)).toBe(5_400_000)
    const state = opening()
    state.companies[0].cash = 7_400_000
    const commands: Command[] = [{ type: 'SET_WAGE', role: 'sales', regionId: 'industrial', weeklyVnd: 2_000_000 },
      { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }]
    expect(validateCommands(state, companyId, commands, content, config, operations).accepted.map(row => row.command)).toEqual([commands[0]])
  })

  test('ERROR operations-DMS-outlet-quotes-credit-and-assignments seed=19 week=1', () => {
    const state = opening(content, 2)
    const result = play(state, [
      { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 9000 },
      { type: 'SET_DISCOUNT', outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 1000 },
      { type: 'SET_DMS_CREDIT_POLICY', outletId: 'gt_factory_01', creditLimitVnd: 8100 },
      { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 1 }] },
      { type: 'LAYOFF', role: 'sales', count: 1, regionId: 'industrial' },
    ])
    expect(result.state.publicSignals[0].observedPrices[0].priceVnd).toBe(8100)
    const invoices = result.state.receivables.filter(row => row.outletId === 'gt_factory_01')
    // Opening orders remain signed at their old price even after cutting new-order credit.
    expect(invoices.reduce((sum, row) => sum + row.amountVnd, 0)).toBeGreaterThan(8100)
    expect(result.state.gtOrders.filter(row => row.outletId === 'gt_factory_01')).toEqual([])
    expect(result.state.dmsState!.companies[0].salesAssignments[0].headcount).toBe(1)
  })

  test('ERROR operations-ERP-autoPO-and-budget seed=19 week=2', () => {
    const state = opening()
    state.gtOrders = []
    state.erpState!.companies[0].budget = { companyId, departments: [{ departmentId: 'purchasing', limitVnd: 140_000, reservedVnd: 0 }] }
    const commands: Command[] = [{ type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 110, targetQty: 120, maxSpendVnd: 140_000 }]
    const first = play(state, commands)
    expect(first.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')).toHaveLength(1)
    expect(first.state.erpState!.companies[0].budget!.departments[0].reservedVnd).toBe(140_000)
    const second = play(next(first.state))
    expect(second.ledger.filter(row => row.cause === 'Nhận hàng nhà cung cấp')).toEqual([])
    const constrained = opening()
    constrained.erpState!.companies[0].budget = { companyId, departments: [{ departmentId: 'purchasing', limitVnd: 70_000, reservedVnd: 0 }] }
    const po: Command = { type: 'PLACE_PO', skuId: 'noodle_cup', supplierId: 'noodle_supplier', qty: 10 }
    expect(validateCommands(constrained, companyId, [po, po], content, config).accepted).toHaveLength(1)
  })

  test('ERROR operations-payroll-shortfall-atomic-and-downgrade-debts seed=19 week=2', () => {
    const data = structuredClone(content)
    data.regions[0].weeklyRentVnd = 0
    const state = opening(data)
    state.gtOrders = []
    state.companies[0].partnerOutletIds = []
    state.companies[0].cash = 123
    state.ledgerBalances[0].balances.cash = 123
    state.ledgerBalances[0].balances.equity += content.startingCashVnd - 123
    state.techState!.companies[0].products.forEach(row => { row.equipped = false })
    const first = play(state, [], data)
    expect(wages(first)).toBe(6_400_000)
    expect(first.state.companies[0].cash).toBe(0)
    expect(first.state.payables).toMatchObject([{ supplierId: 'wages', amountVnd: 6_399_877, outstandingVnd: 6_399_877 }])
    expect(-first.state.ledgerBalances[0].balances.payable).toBe(6_399_877)
    expect(first.ledger.filter(row => row.cause === 'hrms.weekly')).toHaveLength(1)
    expect(first.ledger.filter(row => row.cause === 'Trả lương tuần')).toEqual([])
    const second = play(next(first.state), [], data)
    expect(second.state.payables.filter(row => row.supplierId === 'wages').reduce((sum, row) => sum + row.outstandingVnd, 0)).toBe(12_799_877)
    expect(second.state.hrmsState!.companies[0].advanced!.lastSettledWeek).toBe(7)
  })

  test('ERROR operations-signed-expansion-and-automation-downgrade seed=19 week=3', () => {
    const state = opening()
    state.companies[0].partnerOutletIds = ['gt_factory_01']
    state.gtOrders = []
    const rules: RoundOperations = { ...operations, dms: { expansionTerms: [{ id: 'expansion', regionId: 'industrial',
      outletIds: ['gt_factory_03', 'gt_factory_02'], costVnd: 100_000, requiredSales: 1, leadTimeDays: 10 }] } }
    const first = play(state, [{ type: 'EXPAND_OUTLETS', regionId: 'industrial', budgetVnd: 100_000 },
      { type: 'SET_AUTO_HIRE', regionId: 'industrial', role: 'sales', policy: { targetHeadcount: 5, maxHiresPerWeek: 1, executiveTitle: null } }], content, rules)
    const second = play(next(first.state), [
      { type: 'UNEQUIP_TECH', productId: 'viettel_dms' }, { type: 'UNEQUIP_TECH', productId: 'viettel_hrms' },
    ], content, rules)
    expect(second.state.companies[0].partnerOutletIds).toEqual(['gt_factory_01', 'gt_factory_02', 'gt_factory_03'])
    expect(second.state.dmsState!.companies[0].expansions[0].completedDay).toBe(46)
    const third = play(next(second.state), [], content, rules)
    expect(third.state.hrmsState!.companies[0].leadership!.autoHire.some(row => row.effectiveDay >= 50 && row.policy !== null)).toBe(false)
    expect(third.state.dmsState!.companies[0].expansions).toHaveLength(1)
  })

  test('ERROR operations-churn-reconciles-DMS seed=19 week=1', () => {
    const rules = structuredClone(operations)
    rules.hrms!.advancedContent.churnBpsByRole.sales = 10_000
    const first = play(opening(), [{ type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 2 }] }], content, rules)
    expect(first.state.hrmsState!.companies[0].groups.filter(row => row.role === 'sales')).toEqual([])
    expect(first.state.dmsState!.companies[0].salesAssignments).toEqual([{ regionId: 'industrial', headcount: 0 }])
  })

  test('ERROR operations-entire-Beta-match-every-week-schema-and-JSON-replay seed=19 week=12', () => {
    let state = opening(content, 2)
    for (let week = 1; week <= 12; week++) {
      if (week === 6) state.techState!.companies[0].shop.offers[0] = {
        offerId: 'erp_upgrade', slot: 1, generatedWeek: 6, refreshIndex: 0, status: 'AVAILABLE',
        productId: 'viettel_erp', targetStars: 3, priceVnd: content.tech!.families.find(row => row.id === 'erp')!.basePriceVnd * 3,
      }
      const commands: Command[] = week === 1 ? [
        { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 9500 },
        { type: 'SET_WAGE', role: 'sales', regionId: 'industrial', weeklyVnd: 1_600_000 },
        { type: 'SET_RETENTION', role: 'sales', regionId: 'industrial', planId: 'retention' },
      ] : week === 6 ? [{ type: 'BUY_OFFER', offerId: 'erp_upgrade', equip: true }]
        : week === 7 ? [{ type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 40, targetQty: 100, maxSpendVnd: 700_000 }] : []
      const result = play(state, commands)
      expect(result.state.hrmsState!.companies[0].advanced!.lastSettledWeek).toBe(week)
      state = next(result.state)
    }
    expect(state.phase).toBe('PREPARE')
  })
})

function noFixedCosts() {
  const data = structuredClone(content)
  data.regions.forEach(row => { row.weeklyRentVnd = 0 })
  data.tech!.families.forEach(row => row.stars.forEach(star => { star.weeklyFeeVnd = 0 }))
  return data
}
function setCash(state: MatchState, cash: number) {
  const balances = state.ledgerBalances[0].balances
  balances.equity += balances.cash - cash
  balances.cash = cash; state.companies[0].cash = cash
}
function addRival(state: MatchState, regionId = 'industrial') {
  const rivalId = 'alpha'
  state.companies.push({ ...structuredClone(state.companies[0]), id: rivalId, name: 'Rival', regionId })
  state.ledgerBalances.push({ ...structuredClone(state.ledgerBalances[0]), companyId: rivalId })
  state.techState!.companies.push({ ...structuredClone(state.techState!.companies[0]), companyId: rivalId })
  state.dmsState!.companies.unshift({ companyId: rivalId, salesAssignments: [], discounts: [], expansions: [] })
  state.erpState!.companies.unshift({ companyId: rivalId })
  state.hrmsState!.companies.unshift({ ...structuredClone(state.hrmsState!.companies[0]), companyId: rivalId })
  state.financeState!.companies.unshift({ companyId: rivalId, creditLimits: null, loans: [], supplierCredits: [] })
  return rivalId
}

describe('T240c3 R14 regressions', () => {
  test('ERROR R14-2 zero replenishment is accepted and resolves as a no-op seed=19 week=6', () => {
    const result = play(opening(), [{ type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 0, targetQty: 0, maxSpendVnd: 700_000 }])
    expect(result.state.companies[0].policies.replenishment).toEqual([])
    expect(result.ledger.some(row => row.cause === 'Nhận hàng nhà cung cấp')).toBe(false)
    const saved = opening()
    saved.companies[0].policies.replenishment = [{ skuId: 'noodle_cup', minQty: 0, targetQty: 0, maxSpendVnd: 700_000 }]
    expect(play(saved).state.purchaseOrders).toEqual([])
  })

  test('ERROR R14-4 competing exclusives have one stable winner and a reported loser seed=19 week=6', () => {
    const rules: RoundOperations = { ...operations, dms: { expansionTerms: [], exclusiveTerms: [{ id: 'exclusive', txId: 'exclusive_tx',
      outletId: 'gt_factory_01', skuId: 'noodle_cup', costVnd: 100_000, durationDays: 14 }] } }
    const engine = makeResolveWeek(marketModels, rules)
    const state = opening()
    const rival = addRival(state)
    const command: Command = { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'exclusive', budgetVnd: 100_000 }
    for (const reverse of [false, true]) {
      const ready = structuredClone(state)
      if (reverse) ready.companies.reverse()
      const drafts = new Map([[companyId, [command]], [rival, [command]]])
      for (const id of [companyId, rival]) expect(validateCommands(ready, id, [command], content, config, rules).rejected).toEqual([])
      const accepted = roundCommands(ready, config, content, drafts, undefined, rules)
      expect(accepted).toHaveLength(2)
      const result = engine({ ...ready, phase: 'LOCKED', phaseDeadline: null }, reverse ? accepted.reverse() : accepted, config, content)
      expect(result.state.dmsState!.companies.flatMap(row => row.exclusives ?? [])).toMatchObject([{ companyId: rival }])
      expect(result.reports!.find(row => row.companyId === companyId)!.alerts[0].message).toContain('SIGN_DMS_EXCLUSIVE exclusive rejected')
      expect(result.ledger.filter(row => row.cause === 'dms.exclusive')).toHaveLength(1)
      expect(result.ledger.every(isBalanced)).toBe(true)
      MatchStateSchema.parse(result.state)
    }
  })

  test.each([2, 14])('ERROR R14-3 auto-budget counts a manual PO reservation once lead=%i seed=19 week=6', lead => {
    const data = noFixedCosts()
    data.suppliers[0].offers[0].leadTimeDays = lead
    const state = opening(data)
    setCash(state, 7_400_000)
    state.companies[0].partnerOutletIds = []
    state.erpState!.companies[0] = { companyId, budget: { companyId,
      departments: [{ departmentId: 'purchasing', limitVnd: 1_000_000, reservedVnd: 0 }] },
      policies: { autoBudget: { enabled: true, shares: [{ departmentId: 'purchasing', shareBps: 10_000 }] } } }
    const result = play(state, [{ type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 90 }], data)
    expect(result.state.erpState!.companies[0].budget!.departments).toEqual([
      { departmentId: 'purchasing', limitVnd: 1_000_000, reservedVnd: 630_000 },
    ])
    expect(result.state.companies[0].cash).toBe(lead === 2 ? 370_000 : 1_000_000)
  })

  test('ERROR R14-5 split HRMS commands share the weekly personnel budget seed=19 week=6', () => {
    const state = opening()
    state.hrmsState!.companies[0].leadership = { budgets: [{ effectiveDay: 1, weeklyVnd: 6_750_000 }],
      autoHire: [], allocations: [], delegations: [], lastAutomatedWeek: 0 }
    const hire: Command = { type: 'HIRE', role: 'sales', regionId: 'industrial', count: 1 }
    const wage: Command = { type: 'SET_WAGE', role: 'sales', regionId: 'industrial', weeklyVnd: 100_000 }
    // Existing commitments fall to 3.6m; two hires plus their fees would cost 4m, beyond 3.95m.
    state.hrmsState!.companies[0].leadership!.budgets[0].weeklyVnd = 3_950_000
    const checked = validateCommands(state, companyId, [wage, hire, hire], content, config, operations)
    expect(checked.accepted.map(row => row.command)).toEqual([wage, hire])
    expect(checked.rejected[0].reason).toContain('personnel budget')
    const result = play(state, [wage, hire])
    expect(result.state.hrmsState!.companies[0].groups.reduce((sum, row) => sum + row.headcount, 0)).toBe(6)
  })

  test.each(['PO', 'EXPANSION'] as const)('ERROR R14-6 automatic %s preserves manager payroll reserves seed=19 week=6', mode => {
    const data = noFixedCosts()
    const state = opening(data)
    const sales = state.hrmsState!.companies[0].groups.find(row => row.role === 'sales')!
    sales.headcount = 1
    state.hrmsState!.companies[0].groups.push({ ...sales, manager: {
      effectiveDay: 1, weeklyAllowanceVnd: 300_000, teamCapacityBonusBps: 0,
    } })
    setCash(state, 6_800_000)
    state.companies[0].partnerOutletIds = []
    const rules: RoundOperations = { ...operations, dms: { expansionTerms: [{ id: 'automatic_expansion', regionId: 'industrial',
      outletIds: ['gt_factory_01'], costVnd: 350_000, requiredSales: 1, leadTimeDays: 1 }] } }
    const command: Command = mode === 'PO'
      ? { type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 110, targetQty: 150, maxSpendVnd: 350_000 }
      : { type: 'SET_DMS_AUTO_EXPAND', enabled: true, regionIds: ['industrial'], budgetVnd: 350_000 }
    const result = play(state, [command], data, rules)
    expect(result.ledger.some(row => row.cause === 'Nhận hàng nhà cung cấp' || row.cause === 'dms.auto_expansion')).toBe(false)
    expect(wages(result)).toBe(6_700_000)
    expect(result.state.payables.filter(row => row.supplierId === 'wages')).toEqual([])
    expect(result.state.companies[0].cash).toBe(100_000)
  })

  test.each(['TRANSIT', 'RETENTION'] as const)('ERROR R14-6 automatic PO preserves %s commitments seed=19 week=6', mode => {
    const data = noFixedCosts()
    const state = opening(data)
    state.companies[0].partnerOutletIds = []
    if (mode === 'TRANSIT') {
      state.hrmsState!.companies[0].groups.find(row => row.role === 'sales')!.effectiveDay = 50
      state.companies[0].workforce.find(row => row.role === 'sales')!.effectiveDay = 50
    } else {
      state.hrmsState!.companies[0].advanced = { lastSettledWeek: 5, churnRemainders: [], policies: [
        { kind: 'RETENTION', regionId: 'industrial', role: 'sales', ruleId: 'retention', effectiveDay: 1 },
      ] }
    }
    setCash(state, mode === 'TRANSIT' ? 6_500_000 : 6_700_000)
    const result = play(state, [{ type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 110, targetQty: 150, maxSpendVnd: 350_000 }], data)
    expect(result.ledger.some(row => row.cause === 'Nhận hàng nhà cung cấp')).toBe(false)
    expect(result.state.payables.filter(row => row.supplierId === 'wages')).toEqual([])
    expect(result.state.companies[0].cash).toBe(100_000)
  })

  test('ERROR R14-1 shared HRMS region catalogue supports disjoint companies seed=19 week=6', () => {
    const data = structuredClone(content)
    data.regions.push({ ...data.regions[0], id: 'residential', name: 'Residential' })
    data.clusters.push({ ...data.clusters[0], id: 'homes', regionId: 'residential' })
    data.outlets.push(...content.outlets.map(row => ({ ...row, id: `home_${row.id}`, clusterId: 'homes' })))
    data.cohorts.push({ ...data.cohorts[0], id: 'home_households', regionId: 'residential', clusterId: 'homes' })
    const state = opening(data)
    const rival = addRival(state, 'residential')
    state.companies.find(row => row.id === rival)!.partnerOutletIds = []
    state.hrmsState!.companies.find(row => row.companyId === rival)!.groups.forEach(row => { row.regionId = 'residential' })
    const rules = structuredClone(operations)
    rules.hrms!.regionLimits.push(...data.roles.map(({ role }) => ({ role, regionId: 'residential', maxHeadcount: 10_000 })))
    for (const id of [companyId, rival]) expect(validateCommands(state, id, [], data, config, rules).rejected).toEqual([])
    const result = makeResolveWeek(marketModels, rules)({ ...state, phase: 'LOCKED', phaseDeadline: null }, [], config, data)
    expect(result.state.hrmsState!.companies.every(row => row.advanced!.lastSettledWeek === 6)).toBe(true)
    expect(result.ledger.filter(row => row.cause === 'hrms.weekly')).toHaveLength(2)
    MatchStateSchema.parse(result.state)
    const missing = structuredClone(rules)
    missing.hrms!.regionLimits = missing.hrms!.regionLimits.filter(row => row.regionId !== 'residential')
    expect(() => validateCommands(state, rival, [], data, config, missing)).toThrow('limit')
  })

  test('ERROR R14-7 replenishment stays suspended after ERP restore until explicit opt-in seed=19 week=6', () => {
    const state = opening()
    const command: Command = { type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 0, targetQty: 120, maxSpendVnd: 840_000 }
    const first = play(state, [command])
    const downgraded = next(first.state)
    downgraded.techState!.companies[0].products.find(row => row.familyId === 'erp')!.equipped = false
    const second = play(downgraded)
    expect(second.state.companies[0].policies.replenishment[0].maxSpendVnd).toBe(0)
    const restored = next(second.state)
    restored.techState!.companies[0].products.find(row => row.familyId === 'erp')!.equipped = true
    restored.companies[0].policies.replenishment[0].minQty = 110
    const third = play(restored)
    expect(third.ledger.some(row => row.cause === 'Nhận hàng nhà cung cấp')).toBe(false)
    const fourth = play(next(third.state), [{ ...command, minQty: 110 }])
    expect(fourth.ledger.some(row => row.cause === 'Nhận hàng nhà cung cấp')).toBe(true)
  })

  test.each(['RUN_PROMOTION', 'RUN_MARKETING'] as const)('ERROR R14-8 paid $type rejects without charging inert reach seed=19 week=6', type => {
    const state = opening()
    const rules: RoundOperations = { ...operations, dms: { expansionTerms: [], campaignTerms: [{ id: 'campaign', txId: 'campaign_tx',
      kind: type === 'RUN_PROMOTION' ? 'PROMOTION' : 'MARKETING', regionId: 'industrial', skuId: 'noodle_cup',
      segment: null, costVnd: 100_000, dailyProspects: 100, durationDays: 7 }] } }
    const checked = validateCommands(state, companyId, [{ type, campaignId: 'campaign', budgetVnd: 100_000 }], content, config, rules)
    expect(checked.accepted).toEqual([])
    expect(checked.rejected[0].reason).toContain('Campaign reach is not available yet')
    const result = play(state, [], content, rules)
    expect(result.ledger.some(row => row.cause.includes('campaign'))).toBe(false)
    expect(result.state.dmsState!.companies[0].campaigns ?? []).toEqual([])
  })

  test('ERROR R14-9 segment prices and targeting fail closed without authoritative quote segments seed=19 week=6', () => {
    const state = opening()
    const commands: Command[] = [
      { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9500 },
      { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 9000 },
      { type: 'SET_TARGET_SEGMENT', segment: 'BUDGET' },
      { type: 'SET_SEGMENT_PRICE', regionId: 'industrial', skuId: 'noodle_cup', segment: 'BUDGET', priceVnd: 8000 },
    ]
    const checked = validateCommands(state, companyId, commands, content, config, operations)
    expect(checked.accepted.map(row => row.command)).toEqual(commands.slice(0, 2))
    expect(checked.rejected).toHaveLength(2)
    expect(checked.rejected.every(row => row.reason.includes('not available yet'))).toBe(true)
    const result = play(state, commands.slice(0, 2))
    expect(result.state.publicSignals[0].observedPrices[0].priceVnd).toBe(9000)
    expect(result.state.dmsState!.companies[0].segmentPrices ?? []).toEqual([])
  })

  test.each([false, true])('ERROR R14-10 productive sales exceed the base DMS ceiling assignments=%s seed=19 week=6', assigned => {
    const data = noFixedCosts()
    data.roles.find(row => row.role === 'sales')!.dailyCapacity = 10
    data.outlets = Array.from({ length: 15 }, (_, i) => ({ ...data.outlets[0], id: `route_${String(i).padStart(2, '0')}` }))
    data.regions[0].outletCount = 15
    const engine = makeResolveWeek({ probe: { id: 'probe', claims: { priceMonotone: false },
      sellOutDay: input => ({ sales: [], unmet: [], carry: input.carry }), outletReorderDay: () => [] } }, operations)
    const deliveries = (trained: boolean) => {
      const state = opening(data)
      state.companies[0].partnerOutletIds = data.outlets.map(row => row.id)
      state.companies[0].workforce.find(row => row.role === 'sales')!.headcount = 1
      const group = state.hrmsState!.companies[0].groups.find(row => row.role === 'sales')!
      group.headcount = 1
      if (trained) group.training = { startDay: 1, endDay: 8, capacityBonusBps: 5000 }
      if (assigned) state.dmsState!.companies[0].salesAssignments = [{ regionId: 'industrial', headcount: 1 }]
      state.gtOrders = data.outlets.map((row, i) => ({ id: `route_order_${i}`, companyId, outletId: row.id, clusterId: row.clusterId,
        skuId: 'noodle_cup', qty: 1, remainingQty: 1, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000, orderedDay: 35, deliveryDay: 36, receivableDays: 14 }))
      const result = engine({ ...state, phase: 'LOCKED', phaseDeadline: null }, [], { ...config, marketModel: 'probe' }, data)
      return result.ledger.filter(row => row.day === 1 && row.cause === 'Giao hàng GT').length
    }
    expect(deliveries(false)).toBe(10)
    expect(deliveries(true)).toBe(15)
  })
})
