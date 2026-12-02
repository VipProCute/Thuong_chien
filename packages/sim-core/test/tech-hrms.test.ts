import { describe, expect, it } from 'vitest'
import { fixtureContentMini, HrmsStateSchema as SharedHrmsStateSchema, isBalanced, PayableSchema, RoleSchema, type Company } from '@tc/contracts'
import {
  applyHrmsAutomation, applyHrmsDraft, createHrmsState, getHrmsProductivity, HrmsCommandSchema, HrmsStateSchema,
  HrmsAdvancedContentSchema, settleHrmsWeek, validateHrmsDraft, type HrmsDraftInput, type HrmsWeekInput,
} from '../src/tech/hrms.ts'

function fixture(): HrmsDraftInput {
  const company: Company = {
    id: 'company_hrms', name: 'HRMS fixture', profile: 'PLAYER', cash: 100_000_000,
    regionId: 'industrial', categoryId: 'C07', partnerOutletIds: [], warehouseCapacityUnits: 12_000,
    policies: { priceIndexBps: 10_000, prices: [], deliveryLimits: [], replenishment: [] },
    workforce: fixtureContentMini.roles.map(row => ({
      role: row.role, headcount: 2, weeklyWageVnd: row.baseWeeklyWageVnd, effectiveDay: 0,
    })),
  }
  // Synthetic fees/lead times/limits exercise the boundary, not proposed Beta balance values.
  const regions = [fixtureContentMini.regions[0], {
    ...fixtureContentMini.regions[0], id: 'residential', name: 'Residential fixture',
    baseWeeklyWageVndByRole: { sales: 2_000_000, warehouse: 1_800_000, admin: 1_600_000 },
  }]
  return {
    company, state: createHrmsState(company), regions, roles: structuredClone(fixtureContentMini.roles),
    operatingRegionIds: regions.map(row => row.id),
    staffingRules: RoleSchema.options.map(role => ({
      role, hireDelayDays: 7, hireCostPerHeadVnd: 100_000, transferDelayDays: 2,
      transferCostPerHeadVnd: 20_000, severancePerHeadVnd: 300_000,
    })),
    regionLimits: regions.flatMap(region => RoleSchema.options.map(role => ({ regionId: region.id, role, maxHeadcount: 10_000 }))),
    activeHrmsStars: 1, phase: 'PREPARE', round: 1, reservedCashVnd: 0, commands: [],
  }
}

function context(input: HrmsDraftInput) {
  const { round: _round, phase: _phase, reservedCashVnd: _reserve, commands: _commands, ...result } = input
  return result
}
function row(input: HrmsDraftInput, regionId: string, role: 'sales' | 'warehouse' | 'admin', day: number) {
  return getHrmsProductivity(context(input), day).find(item => item.regionId === regionId && item.role === role)!
}
function test(name: string, run: () => void, week = 1) {
  it(`ERROR ${name} week=${week}`, run)
}

function advancedFixture(): HrmsDraftInput & { advancedContent: NonNullable<HrmsDraftInput['advancedContent']> } {
  // Synthetic D12 values test mechanics only; production HRMS2 balance remains to measure.
  return { ...fixture(), activeHrmsStars: 2, advancedContent: {
    expertProfiles: [{ id: 'sales_expert', role: 'sales', hireCostVnd: 500_000, hireDelayDays: 2, weeklyWageVnd: 2_000_000, capacityBonusBps: 2500 }],
    trainingPrograms: [{ id: 'sales_training', role: 'sales', costPerHeadVnd: 100_000, durationDays: 7, capacityBonusBps: 5000, requiresExpert: false, requiresManager: false }],
    managerRules: [{ id: 'sales_manager', role: 'sales', appointmentCostVnd: 200_000, weeklyAllowanceVnd: 300_000, teamCapacityBonusBps: 2000, requiresExpert: false }],
    kpiPlans: [{ id: 'sales_kpi', role: 'sales', targetPerHead: 10, bonusPerHeadVnd: 50_000, requiresManager: false }],
    retentionPlans: [{ id: 'sales_retention', role: 'sales', weeklyCostPerHeadVnd: 100_000, churnReductionBps: 5000 }],
    churnBpsByRole: { sales: 0, warehouse: 0, admin: 0 }, capacityBonusCapBps: 6000,
  } }
}

function lock(input: HrmsDraftInput) {
  const result = applyHrmsDraft(input)
  input.state = result.state
  input.company.cash = result.cashVnd
  input.commands = []
  return result
}

function weeklyInput(input: HrmsDraftInput, observations: HrmsWeekInput['observations'] = []): HrmsWeekInput {
  return { ...context(input), week: input.round, reservedCashVnd: input.reservedCashVnd, observations }
}

function advance(input: HrmsDraftInput, observations: HrmsWeekInput['observations'] = []) {
  const result = settleHrmsWeek(weeklyInput(input, observations))
  input.state = result.state
  input.company.cash = result.cashVnd
  input.round++
  return result
}

const salesObservation = (completedUnits: number) => [{ regionId: 'industrial', role: 'sales' as const, completedUnits }]

function leadershipFixture() {
  const input = advancedFixture()
  // Synthetic §3.3 profiles test economics and authority; production costs/skills remain to measure.
  return { ...input, activeHrmsStars: 3 as const, advancedContent: { ...input.advancedContent, executiveProfiles: [
    { id: 'cfo', title: 'CFO' as const, role: 'admin' as const, hireCostVnd: 700_000, hireDelayDays: 2, weeklyWageVnd: 3_000_000, capacityBonusBps: 3000, allowedActions: ['HIRE' as const] },
    { id: 'coo', title: 'COO' as const, role: 'warehouse' as const, hireCostVnd: 600_000, hireDelayDays: 0, weeklyWageVnd: 2_500_000, capacityBonusBps: 2000, allowedActions: ['HIRE' as const, 'TRANSFER_STAFF' as const] },
    { id: 'cco', title: 'CCO' as const, role: 'sales' as const, hireCostVnd: 500_000, hireDelayDays: 0, weeklyWageVnd: 2_000_000, capacityBonusBps: 1000, allowedActions: ['HIRE' as const] },
    { id: 'cto', title: 'CTO' as const, role: 'admin' as const, hireCostVnd: 800_000, hireDelayDays: 0, weeklyWageVnd: 3_500_000, capacityBonusBps: 4000, allowedActions: [] },
  ] } }
}

function autoHire(regionId = 'industrial', executiveTitle: 'CFO' | 'COO' | 'CCO' | 'CTO' | null = null): HrmsDraftInput['commands'][number] {
  return { type: 'SET_AUTO_HIRE', regionId, role: 'sales', policy: { targetHeadcount: 5, maxHiresPerWeek: 2, executiveTitle } }
}

function allocation(executiveTitle: 'COO' | null = null): HrmsDraftInput['commands'][number] {
  return { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: {
    targets: [{ regionId: 'industrial', targetHeadcount: 0 }, { regionId: 'residential', targetHeadcount: 2 }],
    maxTransfersPerWeek: 2, executiveTitle,
  } }
}

function activate(input: HrmsDraftInput, commands: HrmsDraftInput['commands']) {
  input.commands = commands
  lock(input)
  advance(input)
}

test('R14 split transitions retain prior personnel spending', () => {
  const input = leadershipFixture()
  input.company.workforce.forEach(row => { row.weeklyWageVnd = 100_000 })
  input.state = createHrmsState(input.company)
  input.roles.forEach(row => { row.baseWeeklyWageVnd = 100_000 })
  input.state.leadership = { budgets: [{ effectiveDay: 1, weeklyVnd: 950_000 }],
    autoHire: [], allocations: [], delegations: [], lastAutomatedWeek: 0 }
  const hire = { type: 'HIRE' as const, role: 'sales' as const, regionId: 'industrial', count: 1 }
  expect(() => applyHrmsDraft({ ...input, commands: [hire, hire] })).toThrow('personnel budget')
  const first = applyHrmsDraft({ ...input, commands: [hire] })
  expect(() => applyHrmsDraft({ ...input, company: { ...input.company, cash: first.cashVnd }, state: first.state,
    weeklySpentVnd: first.chargedVnd, commands: [hire] })).toThrow('personnel budget')
  expect(applyHrmsAutomation({ ...input, company: { ...input.company, cash: first.cashVnd }, weeklySpentVnd: first.chargedVnd,
    state: { ...first.state, leadership: { ...first.state.leadership!, autoHire: [{ regionId: 'industrial', role: 'sales',
      effectiveDay: 1, policy: { targetHeadcount: 4, maxHiresPerWeek: 1, executiveTitle: null } }] } }, commands: [] }).automatedCommands).toEqual([])
})

describe('T298 saved HRMS scopes after region loss', () => {
  it('ERROR lost-region staff keep payroll and ordinary churn without policy benefits seed=1 week=2', () => {
    const input = leadershipFixture()
    input.commands = [
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 2 },
      { type: 'SET_WAGE', regionId: 'residential', role: 'sales', weeklyVnd: 2_000_000 },
      { type: 'SET_KPI', regionId: 'residential', role: 'sales', planId: 'sales_kpi' },
      { type: 'SET_RETENTION', regionId: 'residential', role: 'sales', planId: 'sales_retention' },
      autoHire('residential'), allocation(),
      { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: { regionIds: ['industrial', 'residential'], roles: ['sales'], actions: ['TRANSFER_STAFF'], maxWeeklySpendVnd: 10_000_000 } },
    ]
    lock(input)
    advance(input)
    input.operatingRegionIds = ['industrial']
    input.regionLimits = input.regionLimits.filter(row => row.regionId === 'industrial')
    input.advancedContent.churnBpsByRole.sales = 5000
    const before = structuredClone(input)
    const preview = applyHrmsAutomation(input)
    expect(preview.automatedCommands).toEqual([])
    expect(preview.payrollReservedVnd).toBe(8_400_000)
    expect(preview.policyReservedVnd).toBe(0)
    expect(getHrmsProductivity(context(input), 8).every(row => row.regionId === 'industrial')).toBe(true)
    const result = settleHrmsWeek(weeklyInput(input))
    expect(result.payrollVnd).toBe(preview.payrollReservedVnd)
    expect(result.bonusVnd).toBe(0); expect(result.retentionVnd).toBe(0)
    expect(result.departures).toEqual([{ regionId: 'residential', role: 'sales', count: 1 }])
    expect(input).toEqual(before)
    input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'residential', toRegionId: 'industrial', count: 1 }]
    expect(applyHrmsDraft(input).state.groups.find(row => row.regionId === 'industrial' && row.role === 'sales')).toMatchObject({ headcount: 1 })
    input.commands = [{ type: 'LAYOFF', regionId: 'residential', role: 'sales', count: 2 }]
    expect(applyHrmsDraft(input).state.groups.some(row => row.regionId === 'residential')).toBe(false)
  })

  it('ERROR new lost-region scopes reject while saved unknown references remain invalid seed=1 week=2', () => {
    const input = leadershipFixture()
    input.operatingRegionIds = ['industrial']
    const commands: HrmsDraftInput['commands'] = [
      autoHire('residential'), allocation(),
      { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: { regionIds: ['residential'], roles: ['sales'], actions: ['HIRE'], maxWeeklySpendVnd: 1 } },
      { type: 'HIRE', regionId: 'residential', role: 'sales', count: 1 },
      { type: 'SET_WAGE', regionId: 'residential', role: 'sales', weeklyVnd: 1 },
      { type: 'SET_KPI', regionId: 'residential', role: 'sales', planId: null },
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 },
    ]
    for (const command of commands) expect(validateHrmsDraft({ ...input, commands: [command] }).valid).toBe(false)
    input.state.wagePolicies.push({ regionId: 'unknown', role: 'sales', weeklyVnd: 1 })
    expect(() => applyHrmsDraft(input)).toThrow('Unknown HRMS region')
  })
})

describe('T229 HRMS 1 star', () => {
  test('legacy opt-in preserves headcounts, wages and pending ETAs', () => {
    const input = fixture()
    input.company.workforce[0].effectiveDay = 8
    const before = structuredClone(input.company)
    const state = createHrmsState(input.company)
    expect(state.groups[0]).toMatchObject({ effectiveDay: 8, payrollFromDay: 8, weeklyWageVnd: 1_500_000, headcount: 2 })
    expect(input.company).toEqual(before)
    expect(() => createHrmsState({ ...input.company, regionId: null })).toThrow('home region')
  })

  test('role and region hires use content wages and activate only at their ETA', () => {
    const input = fixture()
    input.commands = [{ type: 'HIRE', role: 'sales', count: 3, regionId: 'residential' }]
    const result = applyHrmsDraft(input)
    input.state = result.state
    expect(result).toMatchObject({ hiringVnd: 300_000, chargedVnd: 300_000, cashVnd: 99_700_000, payrollReservedVnd: 7_400_000 })
    expect(row(input, 'residential', 'sales', 7)).toMatchObject({ activeHeadcount: 0, pendingHeadcount: 3, dailyCapacity: 0, weeklyWagesVnd: 0 })
    expect(row(input, 'residential', 'sales', 8)).toMatchObject({ activeHeadcount: 3, pendingHeadcount: 0, dailyCapacity: 36, weeklyWagesVnd: 6_000_000 })
    expect(row(input, 'industrial', 'sales', 8).activeHeadcount).toBe(2)
  })

  test('manual home hiring and layoffs remain free of paid license requirements', () => {
    const input = fixture()
    input.activeHrmsStars = null
    input.commands = [{ type: 'HIRE', role: 'admin', count: 1 }, { type: 'LAYOFF', role: 'sales', count: 1 }]
    const result = applyHrmsDraft(input)
    expect(result).toMatchObject({ chargedVnd: 400_000, hiringVnd: 100_000, severanceVnd: 300_000 })
    expect(result.state.groups.filter(group => group.role === 'admin').reduce((sum, group) => sum + group.headcount, 0)).toBe(3)
    expect(result.state.groups.find(group => group.role === 'sales')!.headcount).toBe(1)
  })

  test('inactive effective license blocks every paid command and detailed productivity', () => {
    const input = fixture()
    input.activeHrmsStars = null
    const commands: HrmsDraftInput['commands'] = [
      { type: 'HIRE', role: 'sales', count: 1, regionId: 'residential' },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: 1 },
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 },
    ]
    for (const command of commands) expect(() => applyHrmsDraft({ ...input, commands: [command] })).toThrow('1 star')
    expect(() => getHrmsProductivity(context(input), 1)).toThrow('1 star')
  })

  test('higher stars retain the exact one-star permissions without passive boosts', () => {
    const input = fixture()
    input.commands = [{ type: 'SET_WAGE', role: 'sales', weeklyVnd: 1_700_000 }]
    const one = applyHrmsDraft(input)
    expect(applyHrmsDraft({ ...input, activeHrmsStars: 2 })).toEqual(one)
    expect(applyHrmsDraft({ ...input, activeHrmsStars: 3 })).toEqual(one)
    const base = row(input, 'industrial', 'sales', 1).dailyCapacity
    input.state = one.state
    expect(row(input, 'industrial', 'sales', 1).dailyCapacity).toBe(base)
  })

  test('wages are regional, update pending groups and persist for later hires', () => {
    const input = fixture()
    input.commands = [
      { type: 'HIRE', role: 'sales', regionId: 'residential', count: 1 },
      { type: 'SET_WAGE', role: 'sales', regionId: 'residential', weeklyVnd: 2_300_000 },
      { type: 'HIRE', role: 'sales', regionId: 'residential', count: 1 },
    ]
    input.state = applyHrmsDraft(input).state
    expect(input.state.groups.filter(group => group.regionId === 'residential').map(group => group.weeklyWageVnd)).toEqual([2_300_000, 2_300_000])
    expect(input.state.groups.find(group => group.role === 'sales' && group.regionId === 'industrial')!.weeklyWageVnd).toBe(1_500_000)
    input.round = 2
    input.commands = [{ type: 'HIRE', role: 'sales', regionId: 'residential', count: 1 }]
    const next = applyHrmsDraft(input)
    expect(next.state.groups.at(-1)!.weeklyWageVnd).toBe(2_300_000)
  })

  test('empty-role wage policy is not lost before first hire', () => {
    const input = fixture()
    input.commands = [{ type: 'SET_WAGE', role: 'admin', regionId: 'residential', weeklyVnd: 1_900_000 }]
    input.state = applyHrmsDraft(input).state
    input.commands = [{ type: 'HIRE', role: 'admin', regionId: 'residential', count: 1 }]
    expect(applyHrmsDraft(input).state.groups.at(-1)!.weeklyWageVnd).toBe(1_900_000)
  })

  test('transfer conserves headcount and wages with no source/destination capacity overlap', () => {
    const input = fixture()
    input.state.groups.push({ role: 'sales', regionId: 'industrial', headcount: 2, weeklyWageVnd: 1_700_000, effectiveDay: 0, payrollFromDay: 0 })
    const originalHeadcount = input.state.groups.reduce((sum, group) => sum + group.headcount, 0)
    input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 3 }]
    const result = applyHrmsDraft(input)
    expect(result).toMatchObject({ transferVnd: 60_000, chargedVnd: 60_000 })
    input.state = result.state
    expect(input.state.groups.reduce((sum, group) => sum + group.headcount, 0)).toBe(originalHeadcount)
    expect(input.state.groups.filter(group => group.regionId === 'residential').map(group => [group.headcount, group.weeklyWageVnd])).toEqual([[2, 1_500_000], [1, 1_700_000]])
    expect(row(input, 'industrial', 'sales', 1).activeHeadcount).toBe(1)
    expect(row(input, 'residential', 'sales', 2)).toMatchObject({ activeHeadcount: 0, pendingHeadcount: 3 })
    expect(row(input, 'residential', 'sales', 3)).toMatchObject({ activeHeadcount: 3, pendingHeadcount: 0, dailyCapacity: 36 })
  })

  test('transfer downtime never erases the continuing wage obligation', () => {
    const input = fixture()
    input.staffingRules[0].transferDelayDays = 10
    input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 2 }]
    const result = applyHrmsDraft(input)
    expect(result.payrollReservedVnd).toBe(7_400_000)
    input.state = result.state
    expect(row(input, 'residential', 'sales', 7)).toMatchObject({ dailyCapacity: 0, pendingHeadcount: 2, weeklyWagesVnd: 3_000_000 })
  })

  test('cannot accelerate pending hires by transferring or laying them off', () => {
    const input = fixture()
    input.state.groups[0].effectiveDay = 8
    input.state.groups[0].payrollFromDay = 8
    input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 }]
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient active workforce')
    input.commands = [{ type: 'LAYOFF', role: 'sales', count: 1 }]
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient active workforce')
  })

  test('repeated transfers cannot reuse the same people during transit', () => {
    const input = fixture()
    input.commands = [
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 2 },
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'residential', toRegionId: 'industrial', count: 1 },
    ]
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient active workforce')
  })

  test('invalid transfers and overdrawn layoffs reject atomically', () => {
    const input = fixture()
    const before = structuredClone(input)
    for (const toRegionId of ['industrial', 'unknown']) {
      input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId, count: 1 }]
      expect(() => applyHrmsDraft(input)).toThrow('Invalid transfer destination')
    }
    input.commands = [{ type: 'LAYOFF', role: 'sales', count: 3 }]
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient active workforce')
    expect(input.state).toEqual(before.state)
    expect(input.company).toEqual(before.company)
  })

  test('pending hires reserve regional capacity and repeat commands cannot oversubscribe', () => {
    const input = fixture()
    input.regionLimits.find(limit => limit.regionId === 'residential' && limit.role === 'sales')!.maxHeadcount = 2
    input.commands = [
      { type: 'HIRE', role: 'sales', count: 2, regionId: 'residential' },
      { type: 'HIRE', role: 'sales', count: 1, regionId: 'residential' },
    ]
    expect(() => applyHrmsDraft(input)).toThrow('Regional headcount capacity')
    input.commands = input.commands.slice(0, 1)
    input.state = applyHrmsDraft(input).state
    input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 }]
    expect(() => applyHrmsDraft(input)).toThrow('Regional headcount capacity')
  })

  test('global per-role cap counts all regions and pending staff', () => {
    const input = fixture()
    input.state.groups[0].headcount = 10_000
    input.state.groups[0].weeklyWageVnd = 0
    input.commands = [{ type: 'HIRE', role: 'sales', count: 1, regionId: 'residential' }]
    expect(() => applyHrmsDraft(input)).toThrow('Role headcount')
  })

  test('hire costs reserve cash and wage changes cannot spend other commitments', () => {
    const input = fixture()
    input.company.cash = 8_000_000
    input.reservedCashVnd = 500_000
    input.commands = [{ type: 'HIRE', role: 'admin', count: 1 }]
    expect(applyHrmsDraft(input)).toMatchObject({ cashVnd: 7_900_000, payrollReservedVnd: 7_400_000 })
    input.commands.push({ type: 'HIRE', role: 'admin', count: 1 })
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient cash')
    input.commands = [{ type: 'SET_WAGE', role: 'sales', weeklyVnd: 2_000_000 }]
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient cash')
  })

  test('zero-delay hires immediately consume capacity and payroll but never create revenue', () => {
    const input = fixture()
    input.staffingRules[1].hireDelayDays = 0
    input.commands = [{ type: 'HIRE', role: 'warehouse', count: 1 }]
    const result = applyHrmsDraft(input)
    expect(result.payrollReservedVnd).toBe(8_600_000)
    input.state = result.state
    expect(row(input, 'industrial', 'warehouse', 1).dailyCapacity).toBe(3000)
    expect(result.cashVnd).toBe(input.company.cash - 100_000)
    expect(result).not.toHaveProperty('revenue')
  })

  test('layoff releases capacity and charges explicit severance once', () => {
    const input = fixture()
    input.regionLimits[0].maxHeadcount = 2
    input.commands = [{ type: 'LAYOFF', role: 'sales', count: 2 }, { type: 'HIRE', role: 'sales', count: 2 }]
    const result = applyHrmsDraft(input)
    expect(result).toMatchObject({ severanceVnd: 600_000, hiringVnd: 200_000, chargedVnd: 800_000, payrollReservedVnd: 4_400_000 })
    input.state = result.state
    expect(row(input, 'industrial', 'sales', 1)).toMatchObject({ activeHeadcount: 0, pendingHeadcount: 2 })
  })

  test('downgrade retains staff, wage policies and already committed activation', () => {
    const input = fixture()
    input.commands = [
      { type: 'SET_WAGE', role: 'sales', regionId: 'residential', weeklyVnd: 2_200_000 },
      { type: 'HIRE', role: 'sales', regionId: 'residential', count: 1 },
    ]
    input.state = applyHrmsDraft(input).state
    const before = structuredClone(input.state)
    input.activeHrmsStars = null
    input.commands = []
    expect(applyHrmsDraft(input).state).toEqual(before)
    input.activeHrmsStars = 1
    expect(row(input, 'residential', 'sales', 8)).toMatchObject({ activeHeadcount: 1, weeklyWagesVnd: 2_200_000 })
    input.activeHrmsStars = null
    input.round = 2
    input.commands = [{ type: 'LAYOFF', role: 'sales', regionId: 'residential', count: 1 }]
    expect(applyHrmsDraft(input).state.groups.some(group => group.regionId === 'residential')).toBe(false)
  })

  test('productivity exposes all departments, no history oracle or wage-linked capacity bonus', () => {
    const input = fixture()
    expect(getHrmsProductivity(context(input), 1)).toHaveLength(6)
    expect(row(input, 'industrial', 'sales', 1).dailyCapacity).toBe(24)
    expect(row(input, 'industrial', 'warehouse', 1).dailyCapacity).toBe(2000)
    expect(row(input, 'industrial', 'admin', 1).dailyCapacity).toBe(200)
    input.commands = [{ type: 'SET_WAGE', role: 'admin', weeklyVnd: 0 }]
    input.state = applyHrmsDraft(input).state
    expect(row(input, 'industrial', 'admin', 1)).toMatchObject({ dailyCapacity: 200, weeklyWagesVnd: 0 })
  })

  test('phase, owner, unknown regions and unauthorized regions are rejected', () => {
    const input = fixture()
    input.commands = [{ type: 'HIRE', role: 'sales', count: 1 }]
    expect(() => applyHrmsDraft({ ...input, phase: 'LOCKED' })).toThrow('PREPARE')
    expect(() => applyHrmsDraft({ ...input, state: { ...input.state, companyId: 'other' } })).toThrow('owner mismatch')
    expect(() => applyHrmsDraft({ ...input, operatingRegionIds: ['industrial', 'unknown'] })).toThrow('Unknown or closed')
    input.regions[1].open = false
    expect(() => applyHrmsDraft(input)).toThrow('Unknown or closed')
    input.regions[1].open = true
    input.operatingRegionIds = ['industrial']
    input.regionLimits = input.regionLimits.filter(limit => limit.regionId === 'industrial')
    input.commands = [{ type: 'HIRE', role: 'sales', count: 1, regionId: 'residential' }]
    expect(() => applyHrmsDraft(input)).toThrow('not operated')
  })

  test('missing economics, duplicate content and missing limits never get invented defaults', () => {
    const input = fixture()
    expect(() => applyHrmsDraft({ ...input, staffingRules: [] })).toThrow()
    input.staffingRules[1] = input.staffingRules[0]
    expect(() => applyHrmsDraft(input)).toThrow('Duplicate HRMS content')
    const missingLimit = fixture()
    missingLimit.regionLimits.pop()
    expect(() => applyHrmsDraft(missingLimit)).toThrow('Missing regional headcount limit')
    const duplicatePolicy = fixture()
    duplicatePolicy.state.wagePolicies = Array(2).fill({ regionId: 'industrial', role: 'sales', weeklyVnd: 1 })
    expect(() => applyHrmsDraft(duplicatePolicy)).toThrow('Duplicate wage policy')
  })

  test('strict boundaries reject forged money, fractional counts, invalid roles and unsupported automation', () => {
    for (const command of [
      { type: 'HIRE', role: 'sales', count: 0 },
      { type: 'HIRE', role: 'sales', count: 1.5 },
      { type: 'HIRE', role: 'executive', count: 1 },
      { type: 'HIRE', role: 'sales', count: 1, costVnd: 0 },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: -1 },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: Number.MAX_SAFE_INTEGER + 1 },
      { type: 'AUTO_HIRE', role: 'sales', count: 1 },
      { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1, effectiveDay: 1 },
    ]) expect(HrmsCommandSchema.safeParse(command).success).toBe(false)
    expect(HrmsStateSchema.safeParse({ ...fixture().state, cashVnd: 1 }).success).toBe(false)
  })

  test('money products and aggregate required cash reject overflow', () => {
    const input = fixture()
    input.company.cash = Number.MAX_SAFE_INTEGER
    input.staffingRules[0].hireCostPerHeadVnd = Number.MAX_SAFE_INTEGER
    input.commands = [{ type: 'HIRE', role: 'sales', count: 2 }]
    expect(() => applyHrmsDraft(input)).toThrow('overflow')
    input.commands = [{ type: 'HIRE', role: 'sales', count: 1 }]
    expect(() => applyHrmsDraft(input)).toThrow('overflow')
    input.commands = []
    input.state.groups[0].weeklyWageVnd = Number.MAX_SAFE_INTEGER
    expect(() => applyHrmsDraft(input)).toThrow('payroll overflow')
  })

  test('capacity arithmetic rejects overflow and exact safe integers remain exact', () => {
    const input = fixture()
    input.roles[0].dailyCapacity = Number.MAX_SAFE_INTEGER
    expect(() => row(input, 'industrial', 'sales', 1)).toThrow('overflow')
    input.state.groups[0].headcount = 1
    expect(row(input, 'industrial', 'sales', 1).dailyCapacity).toBe(Number.MAX_SAFE_INTEGER)
  })

  test('final-week hire ETA is explicit and contributes no premature capacity', () => {
    const input = fixture()
    input.round = 52
    input.commands = [{ type: 'HIRE', role: 'sales', count: 1 }]
    input.state = applyHrmsDraft(input).state
    expect(input.state.groups.at(-1)!.effectiveDay).toBe(365)
    expect(row(input, 'industrial', 'sales', 364)).toMatchObject({ activeHeadcount: 2, pendingHeadcount: 1 })
    input.staffingRules[0].hireDelayDays = 10_000
    expect(() => applyHrmsDraft(input)).toThrow()
  }, 52)

  test('preview and lock use identical validation and never mutate caller data', () => {
    const input = fixture()
    input.commands = [{ type: 'SET_WAGE', role: 'sales', weeklyVnd: 1_600_000 }, { type: 'HIRE', role: 'sales', count: 2 }]
    const before = structuredClone(input)
    expect(validateHrmsDraft(input)).toEqual({ valid: true })
    expect(applyHrmsDraft(input)).toEqual(applyHrmsDraft(input))
    expect(input).toEqual(before)
    input.commands.push({ type: 'LAYOFF', role: 'admin', count: 3 })
    expect(validateHrmsDraft(input)).toMatchObject({ valid: false, reason: 'Insufficient active workforce' })
    expect(input.state).toEqual(before.state)
  })
})

describe('T278 HRMS 2 star', () => {
  test('all five new commands require an effective two-star license and pinned content', () => {
    const input = advancedFixture()
    const commands: HrmsDraftInput['commands'] = [
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 },
      { type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' },
      { type: 'SET_RETENTION', regionId: 'industrial', role: 'sales', planId: 'sales_retention' },
    ]
    for (const command of commands) {
      for (const activeHrmsStars of [null, 1] as const) {
        expect(() => applyHrmsDraft({ ...input, activeHrmsStars, commands: [command] })).toThrow('2 stars')
      }
      expect(() => applyHrmsDraft({ ...input, advancedContent: undefined, commands: [command] })).toThrow('content required')
      const two = applyHrmsDraft({ ...input, commands: [command] })
      expect(applyHrmsDraft({ ...input, activeHrmsStars: 3, commands: [command] })).toEqual(two)
    }
  })

  test('expert cost, delayed activation, wages and role-specific skill come from content', () => {
    const input = advancedFixture()
    input.commands = [{ type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' }]
    const before = structuredClone(input)
    const result = applyHrmsDraft(input)
    expect(input).toEqual(before)
    expect(result).toMatchObject({ chargedVnd: 500_000, cashVnd: 99_500_000, payrollReservedVnd: 7_400_000,
      advancedCosts: { expertHiringVnd: 500_000, trainingVnd: 0, managerAppointmentVnd: 0 } })
    input.state = result.state
    expect(row(input, 'industrial', 'sales', 9)).toMatchObject({ activeHeadcount: 2, pendingHeadcount: 1, dailyCapacity: 24 })
    expect(row(input, 'industrial', 'sales', 10)).toMatchObject({ activeHeadcount: 3, pendingHeadcount: 0, dailyCapacity: 39, weeklyWagesVnd: 5_000_000 })
    expect(row(input, 'industrial', 'warehouse', 10).dailyCapacity).toBe(2000)
    expect(row(input, 'residential', 'sales', 10).dailyCapacity).toBe(0)
    expect(result.entries![0].lines).toEqual([{ account: 'hiring', debit: 500_000, credit: 0 }, { account: 'cash', debit: 0, credit: 500_000 }])
  })

  test('training charges once, starts next week, suspends capacity not wages and completes at its ETA', () => {
    const input = advancedFixture()
    input.commands = [{ type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 }]
    const result = lock(input)
    expect(result).toMatchObject({ chargedVnd: 100_000, advancedCosts: { trainingVnd: 100_000 } })
    expect(row(input, 'industrial', 'sales', 7)).toMatchObject({ activeHeadcount: 2, dailyCapacity: 24, trainingHeadcount: 0 })
    expect(row(input, 'industrial', 'sales', 8)).toMatchObject({ activeHeadcount: 1, dailyCapacity: 12, trainingHeadcount: 1, weeklyWagesVnd: 3_000_000 })
    expect(row(input, 'industrial', 'sales', 14).dailyCapacity).toBe(12)
    expect(row(input, 'industrial', 'sales', 15)).toMatchObject({ activeHeadcount: 2, dailyCapacity: 30, trainingHeadcount: 0 })
    expect(advance(input).chargedVnd).toBe(7_400_000)
    expect(advance(input).chargedVnd).toBe(7_400_000)
  })

  test('training cannot consume pending hires or reuse the same committed staff', () => {
    const input = advancedFixture()
    input.commands = [
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 2 },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 },
    ]
    expect(() => applyHrmsDraft(input)).toThrow('eligible active workforce')
    input.state.groups[0].effectiveDay = 8
    input.state.groups[0].payrollFromDay = 8
    input.commands = input.commands.slice(0, 1)
    expect(() => applyHrmsDraft(input)).toThrow('eligible active workforce')
  })

  test('training downtime cannot be bypassed by transfers or layoffs and earned skill survives a later transfer', () => {
    const input = advancedFixture()
    input.commands = [{ type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 2 }]
    lock(input)
    input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 }]
    expect(() => applyHrmsDraft(input)).toThrow('committed to training')
    advance(input)
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient active workforce')
    input.commands = [{ type: 'LAYOFF', role: 'sales', regionId: 'industrial', count: 1 }]
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient active workforce')
    advance(input)
    input.commands = [{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 1 }]
    lock(input)
    expect(row(input, 'residential', 'sales', 17).dailyCapacity).toBe(18)
  })

  test('manager appointment conserves headcount, charges allowance and provides scoped leadership only next week', () => {
    const input = advancedFixture()
    input.commands = [{ type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' }]
    expect(lock(input)).toMatchObject({ chargedVnd: 200_000, payrollReservedVnd: 7_400_000, advancedCosts: { managerAppointmentVnd: 200_000 } })
    expect(row(input, 'industrial', 'sales', 7)).toMatchObject({ activeHeadcount: 2, dailyCapacity: 24, weeklyWagesVnd: 3_000_000 })
    expect(row(input, 'industrial', 'sales', 8)).toMatchObject({ activeHeadcount: 2, dailyCapacity: 28, weeklyWagesVnd: 3_300_000 })
    expect(row(input, 'industrial', 'admin', 8).dailyCapacity).toBe(200)
    advance(input)
    input.commands = [{ type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' }]
    expect(() => applyHrmsDraft(input)).toThrow('Only one manager')
    input.commands = []
    expect(advance(input).payrollVnd).toBe(7_700_000)
  })

  test('content prerequisites require an already active expert or manager, not a same-lock appointment', () => {
    const input = advancedFixture()
    input.advancedContent.managerRules[0].requiresExpert = true
    input.commands = [{ type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' }]
    expect(() => applyHrmsDraft(input)).toThrow('eligible active workforce')
    input.advancedContent.trainingPrograms[0].requiresExpert = true
    input.commands = [{ type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 }]
    expect(() => applyHrmsDraft(input)).toThrow('eligible active workforce')
    input.advancedContent.trainingPrograms[0].requiresExpert = false
    input.advancedContent.trainingPrograms[0].requiresManager = true
    input.advancedContent.kpiPlans[0].requiresManager = true
    input.commands = [
      { type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' },
    ]
    input.advancedContent.managerRules[0].requiresExpert = false
    expect(() => applyHrmsDraft(input)).toThrow('Active department manager')
    input.commands.pop()
    lock(input)
    advance(input)
    input.commands = [
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' },
    ]
    expect(validateHrmsDraft(input)).toEqual({ valid: true })
  })

  test('an active expert satisfies specialist-only training and manager rules', () => {
    const input = advancedFixture()
    input.advancedContent.expertProfiles[0].hireDelayDays = 0
    input.commands = [{ type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' }]
    lock(input)
    advance(input)
    input.advancedContent.trainingPrograms[0].requiresExpert = true
    input.commands = [{ type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 }]
    expect(applyHrmsDraft(input).state.groups.find(group => group.training)!.expertProfileId).toBe('sales_expert')
    input.advancedContent.managerRules[0].requiresExpert = true
    input.commands = [{ type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' }]
    expect(applyHrmsDraft(input).state.groups.find(group => group.manager)!.expertProfileId).toBe('sales_expert')
  })

  test('capacity is integer, capped and not multiplied by license or repeated training', () => {
    const input = advancedFixture()
    input.state.groups[0].capacityBonusBps = 5000
    input.state.groups[0].headcount = 1
    input.state.groups.push({ ...input.state.groups[0], manager: { effectiveDay: 0, weeklyAllowanceVnd: 0, teamCapacityBonusBps: 4000 } })
    expect(row(input, 'industrial', 'sales', 1).dailyCapacity).toBe(38)
    input.activeHrmsStars = 3
    expect(row(input, 'industrial', 'sales', 1).dailyCapacity).toBe(38)
    const trained = advancedFixture()
    trained.commands = [{ type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 2 }]
    lock(trained)
    advance(trained)
    advance(trained)
    expect(row(trained, 'industrial', 'sales', 15).dailyCapacity).toBe(36)
    trained.advancedContent.trainingPrograms[0].capacityBonusBps = 1000
    trained.commands = [{ type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 2 }]
    lock(trained)
    expect(row(trained, 'industrial', 'sales', 29).dailyCapacity).toBe(36)
  })

  test('KPI pays exactly on observed target, not on hiring or license alone', () => {
    const input = advancedFixture()
    input.commands = [{ type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' }]
    expect(lock(input).policyReservedVnd).toBe(0)
    expect(advance(input).bonusVnd).toBe(0)
    expect(settleHrmsWeek(weeklyInput(input, salesObservation(19))).bonusVnd).toBe(0)
    const result = settleHrmsWeek(weeklyInput(input, salesObservation(20)))
    expect(result).toMatchObject({ bonusVnd: 100_000, chargedVnd: 7_500_000, payrollVnd: 7_400_000, retentionVnd: 0 })
    expect(result).not.toHaveProperty('revenue')
    expect(applyHrmsDraft(input).policyReservedVnd).toBe(100_000)
  })

  test('policy replacement and clearing cannot erase a current-week bonus obligation', () => {
    const input = advancedFixture()
    input.commands = [{ type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' }]
    lock(input)
    advance(input)
    input.commands = [{ type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: null }]
    expect(lock(input).policyReservedVnd).toBe(100_000)
    expect(advance(input, salesObservation(20)).bonusVnd).toBe(100_000)
    expect(advance(input).bonusVnd).toBe(0)
  })

  test('retention spends on eligible staff and reduces attrition, never customer demand', () => {
    const input = advancedFixture()
    input.state.groups = input.state.groups.filter(group => group.role === 'sales')
    input.advancedContent.churnBpsByRole.sales = 5000
    input.commands = [{ type: 'SET_RETENTION', regionId: 'industrial', role: 'sales', planId: 'sales_retention' }]
    lock(input)
    const first = advance(input)
    expect(first.retentionVnd).toBe(0)
    expect(first.departures).toEqual([{ regionId: 'industrial', role: 'sales', count: 1 }])
    expect(first.payrollVnd).toBe(3_000_000)
    const second = advance(input)
    expect(second).toMatchObject({ retentionVnd: 100_000, payrollVnd: 1_500_000, chargedVnd: 1_600_000, departures: [] })
    expect(second.state.advanced!.churnRemainders.find(item => item.role === 'sales' && item.regionId === 'industrial')!.remainder).toBe(2500)
    expect(advance(input).departures).toEqual([])
    expect(advance(input).departures).toEqual([])
    expect(advance(input).departures).toEqual([{ regionId: 'industrial', role: 'sales', count: 1 }])
  })

  test('zero and full attrition remain bounded; pending staff do not churn or receive retention', () => {
    const input = advancedFixture()
    input.advancedContent.churnBpsByRole.sales = 10_000
    input.commands = [{ type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' }]
    lock(input)
    const first = advance(input)
    expect(first.departures).toEqual([{ regionId: 'industrial', role: 'sales', count: 2 }])
    expect(first.state.groups.find(group => group.role === 'sales')!.effectiveDay).toBe(10)
    const second = advance(input)
    expect(second.departures).toEqual([])
    expect(second.payrollVnd).toBe(6_400_000)
    expect(advance(input).departures).toEqual([{ regionId: 'industrial', role: 'sales', count: 1 }])
    const protectedInput = advancedFixture()
    protectedInput.advancedContent.churnBpsByRole.sales = 10_000
    protectedInput.advancedContent.retentionPlans[0].churnReductionBps = 10_000
    protectedInput.state.advanced = { policies: [{ kind: 'RETENTION', regionId: 'industrial', role: 'sales', ruleId: 'sales_retention', effectiveDay: 0 }], churnRemainders: [], lastSettledWeek: 0 }
    expect(advance(protectedInput)).toMatchObject({ retentionVnd: 200_000, departures: [] })
  })

  test('downgrading preserves committed specialists, training, policies and continuing payroll', () => {
    const input = advancedFixture()
    input.commands = [
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' },
      { type: 'SET_RETENTION', regionId: 'industrial', role: 'sales', planId: 'sales_retention' },
    ]
    lock(input)
    advance(input)
    input.activeHrmsStars = null
    const settled = advance(input, salesObservation(10))
    expect(settled).toMatchObject({ payrollVnd: 9_400_000, bonusVnd: 50_000, retentionVnd: 200_000 })
    input.activeHrmsStars = 1
    expect(row(input, 'industrial', 'sales', 15).dailyCapacity).toBe(45)
    input.commands = [{ type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: null }]
    expect(() => applyHrmsDraft(input)).toThrow('2 stars')
  })

  test('every expense is balanced, zero postings are omitted, and cash changes by the exact credits', () => {
    const input = advancedFixture()
    input.commands = [
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 },
      { type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' },
      { type: 'HIRE', role: 'warehouse', count: 1 },
      { type: 'LAYOFF', role: 'admin', count: 1 },
      { type: 'TRANSFER_STAFF', role: 'warehouse', count: 1, fromRegionId: 'industrial', toRegionId: 'residential' },
    ]
    const before = input.company.cash
    const locked = lock(input)
    const settled = advance(input)
    for (const result of [locked, settled]) {
      expect(result.entries!.every(isBalanced)).toBe(true)
      expect(result.entries!.flatMap(entry => entry.lines).filter(line => line.account === 'cash').reduce((sum, line) => sum + line.credit, 0)).toBe(result.chargedVnd)
    }
    expect(input.company.cash).toBe(before - locked.chargedVnd - settled.chargedVnd)
    const empty = advancedFixture()
    empty.state.groups = []
    expect(applyHrmsDraft(empty).entries).toEqual([])
    expect(advance(empty).entries).toEqual([])
  })

  test('lock cash checks include all upfront costs, payroll, commitments and maximum current-week policy bonuses', () => {
    const input = advancedFixture()
    input.company.cash = 8_000_000
    input.commands = [
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 },
    ]
    expect(applyHrmsDraft(input).cashVnd).toBe(7_400_000)
    input.commands.push({ type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' })
    expect(() => applyHrmsDraft(input)).toThrow('Insufficient cash')
    const policy = advancedFixture()
    policy.commands = [{ type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' }]
    lock(policy)
    advance(policy)
    policy.company.cash = 7_500_000
    policy.reservedCashVnd = 1
    policy.commands = [{ type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: null }]
    expect(() => applyHrmsDraft(policy)).toThrow('Insufficient cash')
  })

  test('F09 payroll shortfalls settle cash and matching wage payables atomically, including zero cash and reservations', () => {
    for (const [cash, reserve, paid, unpaid] of [
      [7_399_999, 0, 7_399_999, 1], [7_400_000, 1, 7_399_999, 1], [0, 0, 0, 7_400_000], [1, 2, 0, 7_400_000],
    ]) {
      const input = advancedFixture()
      input.company.cash = cash
      input.reservedCashVnd = reserve
      input.advancedContent.churnBpsByRole.sales = 10_000
      const before = structuredClone(input)
      const data = weeklyInput(input)
      const result = settleHrmsWeek(data)
      expect(input).toEqual(before)
      expect(settleHrmsWeek(data)).toEqual(result)
      expect(result).toMatchObject({ cashVnd: cash - paid, chargedVnd: paid, payrollVnd: 7_400_000, unpaidPayrollVnd: unpaid,
        departures: [{ regionId: 'industrial', role: 'sales', count: 2 }] })
      expect(result.state.advanced!.lastSettledWeek).toBe(1)
      expect(result.entries.every(isBalanced)).toBe(true)
      expect(result.entries[0].lines).toEqual([
        { account: 'wages', debit: 7_400_000, credit: 0 },
        ...(paid ? [{ account: 'cash', debit: 0, credit: paid }] : []),
        { account: 'payable', debit: 0, credit: unpaid },
      ])
      expect(result.payables).toEqual([{
        id: 'hrms_payroll_company_hrms_w1', companyId: 'company_hrms', supplierId: 'wages',
        purchaseOrderId: result.entries[0].txId, amountVnd: unpaid, outstandingVnd: unpaid, dueDay: 8,
      }])
      expect(PayableSchema.safeParse(result.payables[0]).success).toBe(true)
      expect(() => settleHrmsWeek({ ...data, state: result.state })).toThrow('sequential and once')
      const next = settleHrmsWeek({ ...data, state: HrmsStateSchema.parse(JSON.parse(JSON.stringify(result.state))),
        company: { ...data.company, cash: result.cashVnd }, week: 2 })
      expect(next.state.advanced!.lastSettledWeek).toBe(2)
      expect(next.payables[0].id).not.toBe(result.payables[0].id)
      expect(next.entries.every(isBalanced)).toBe(true)
      expect(result.payables[0].outstandingVnd).toBe(unpaid)
    }
    const funded = settleHrmsWeek(weeklyInput(advancedFixture()))
    expect(funded.unpaidPayrollVnd).toBe(0)
    expect(funded.payables).toEqual([])
  })

  test('F09 discretionary policies cannot block payroll or grant unfunded retention protection', () => {
    for (const [extraCash, bonusVnd, retentionVnd, departures] of [
      [-1, 0, 0, 2], [99_999, 0, 0, 2], [100_000, 100_000, 0, 2], [300_000, 100_000, 200_000, 1],
    ]) {
      const input = advancedFixture()
      input.company.cash = 7_400_000 + extraCash
      input.advancedContent.churnBpsByRole.sales = 10_000
      input.state.advanced = { policies: [
        { kind: 'KPI', regionId: 'industrial', role: 'sales', ruleId: 'sales_kpi', effectiveDay: 0 },
        { kind: 'RETENTION', regionId: 'industrial', role: 'sales', ruleId: 'sales_retention', effectiveDay: 0 },
      ], churnRemainders: [], lastSettledWeek: 0 }
      const before = structuredClone(input)
      const result = settleHrmsWeek(weeklyInput(input, salesObservation(20)))
      const paidPayroll = Math.min(7_400_000, input.company.cash)
      expect(result).toMatchObject({ payrollVnd: 7_400_000, unpaidPayrollVnd: 7_400_000 - paidPayroll, bonusVnd, retentionVnd,
        chargedVnd: paidPayroll + bonusVnd + retentionVnd, cashVnd: input.company.cash - paidPayroll - bonusVnd - retentionVnd,
        departures: [{ regionId: 'industrial', role: 'sales', count: departures }] })
      expect(result.entries.every(isBalanced)).toBe(true)
      expect(result.entries[0].lines.find(line => line.account === 'wages')!.debit).toBe(7_400_000 + bonusVnd + retentionVnd)
      expect(input).toEqual(before)
    }
  })

  test('observation boundaries reject missing, duplicate, foreign and client-forged KPI data', () => {
    const input = advancedFixture()
    input.commands = [{ type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' }]
    lock(input)
    advance(input)
    expect(() => settleHrmsWeek(weeklyInput(input))).toThrow('Missing authoritative')
    expect(() => settleHrmsWeek(weeklyInput(input, [...salesObservation(20), ...salesObservation(20)]))).toThrow('Duplicate KPI')
    expect(() => settleHrmsWeek(weeklyInput(input, [...salesObservation(20), { regionId: 'unknown', role: 'admin', completedUnits: 0 }]))).toThrow('not operated')
    expect(() => settleHrmsWeek({ ...weeklyInput(input, salesObservation(20)), observations: [{ ...salesObservation(20)[0], bonusVnd: 1 }] } as unknown as HrmsWeekInput)).toThrow()
    expect(() => settleHrmsWeek(weeklyInput(input, salesObservation(1.5)))).toThrow()
  })

  test('weekly retry cannot double-charge or skip weeks, and deterministic replay never mutates inputs', () => {
    const input = advancedFixture()
    const data = weeklyInput(input)
    const before = structuredClone(data)
    const result = settleHrmsWeek(data)
    expect(settleHrmsWeek(data)).toEqual(result)
    expect(data).toEqual(before)
    expect(() => settleHrmsWeek({ ...data, state: result.state })).toThrow('sequential and once')
    expect(() => settleHrmsWeek({ ...data, state: result.state, week: 3 })).toThrow('sequential and once')
    expect(() => applyHrmsDraft({ ...input, state: result.state })).toThrow('last settled week')
    expect(() => settleHrmsWeek({ ...data, state: { ...data.state, companyId: 'other' } })).toThrow('owner mismatch')
  })

  test('unrecognized ids, role mismatches, unauthorized regions and missing or duplicate economics reject', () => {
    const input = advancedFixture()
    for (const command of [
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'missing' },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'missing', count: 1 },
      { type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'missing' },
      { type: 'SET_KPI', regionId: 'industrial', role: 'admin', planId: 'sales_kpi' },
      { type: 'SET_RETENTION', regionId: 'industrial', role: 'admin', planId: 'sales_retention' },
    ] as HrmsDraftInput['commands']) expect(() => applyHrmsDraft({ ...input, commands: [command] })).toThrow('Unknown')
    expect(() => applyHrmsDraft({ ...input, commands: [{ type: 'HIRE_EXPERT', regionId: 'unknown', profileId: 'sales_expert' }] })).toThrow('not operated')
    expect(HrmsAdvancedContentSchema.safeParse({ ...input.advancedContent, churnBpsByRole: undefined }).success).toBe(false)
    input.advancedContent.expertProfiles.push(input.advancedContent.expertProfiles[0])
    expect(() => applyHrmsDraft(input)).toThrow('Duplicate HRMS advanced content')
    const old = fixture()
    old.state.groups[0].capacityBonusBps = 1000
    expect(() => applyHrmsDraft(old)).toThrow('advanced content required')
  })

  test('strict command and content schemas never accept client costs, ETA, forged headcounts or unsupported automation', () => {
    for (const command of [
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert', hireCostVnd: 0 },
      { type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert', effectiveDay: 1 },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 0 },
      { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1.5 },
      { type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager', count: 2 },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi', completedUnits: 100 },
      { type: 'AUTO_ALLOCATE' },
    ]) expect(HrmsCommandSchema.safeParse(command).success).toBe(false)
    const input = advancedFixture()
    input.advancedContent.capacityBonusCapBps = 6001
    expect(() => applyHrmsDraft(input)).toThrow()
    input.advancedContent.capacityBonusCapBps = 6000
    input.advancedContent.trainingPrograms[0].durationDays = 0
    expect(() => applyHrmsDraft(input)).toThrow('>0')
  })

  test('advanced money products, allowances, policy sums and capacity reject unsafe integers', () => {
    const input = advancedFixture()
    input.company.cash = Number.MAX_SAFE_INTEGER
    input.advancedContent.trainingPrograms[0].costPerHeadVnd = Number.MAX_SAFE_INTEGER
    input.commands = [{ type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 2 }]
    expect(() => applyHrmsDraft(input)).toThrow('overflow')
    const manager = advancedFixture()
    manager.advancedContent.managerRules[0].weeklyAllowanceVnd = Number.MAX_SAFE_INTEGER
    manager.commands = [{ type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' }]
    expect(() => applyHrmsDraft(manager)).toThrow('payroll overflow')
    const kpi = advancedFixture()
    kpi.advancedContent.kpiPlans[0].bonusPerHeadVnd = Number.MAX_SAFE_INTEGER
    kpi.state.advanced = { policies: [{ kind: 'KPI', regionId: 'industrial', role: 'sales', ruleId: 'sales_kpi', effectiveDay: 0 }], churnRemainders: [], lastSettledWeek: 0 }
    expect(() => settleHrmsWeek(weeklyInput(kpi, salesObservation(20)))).toThrow('overflow')
    const capacity = advancedFixture()
    capacity.state.groups[0].headcount = 1
    capacity.state.groups[0].capacityBonusBps = 6000
    capacity.roles[0].dailyCapacity = Number.MAX_SAFE_INTEGER
    expect(() => row(capacity, 'industrial', 'sales', 1)).toThrow('overflow')
  })

  test('expert regional limits include pending appointments and final-week work is never activated early', () => {
    const input = advancedFixture()
    input.regionLimits[0].maxHeadcount = 2
    input.commands = [{ type: 'HIRE_EXPERT', regionId: 'industrial', profileId: 'sales_expert' }]
    expect(() => applyHrmsDraft(input)).toThrow('Regional headcount capacity')
    input.regionLimits[0].maxHeadcount = 10_000
    input.round = 52
    const result = lock(input)
    expect(result.state.groups.find(group => group.expertProfileId)!.effectiveDay).toBe(367)
    expect(row(input, 'industrial', 'sales', 364).dailyCapacity).toBe(24)
    expect(advance(input).state.advanced!.lastSettledWeek).toBe(52)
  }, 52)
})

describe('HRMS shared state ordering', () => {
  test('draft commands canonicalize wage, advanced and nested leadership scopes', () => {
    const input = leadershipFixture()
    for (const regionId of ['residential', 'industrial']) {
      input.commands.push({ type: 'SET_WAGE', regionId, role: 'sales', weeklyVnd: 1_500_000 },
        { type: 'SET_RETENTION', regionId, role: 'sales', planId: null },
        { type: 'SET_KPI', regionId, role: 'sales', planId: null }, autoHire(regionId))
    }
    const policy = allocation()
    if (policy.type === 'SET_AUTO_ALLOCATION') policy.policy!.targets.reverse()
    input.commands.push(policy, { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: {
      regionIds: ['residential', 'industrial'], roles: ['warehouse', 'sales', 'admin'],
      actions: ['TRANSFER_STAFF', 'HIRE'], maxWeeklySpendVnd: 0,
    } })
    const before = structuredClone(input)
    const state = applyHrmsDraft(input).state
    expect(SharedHrmsStateSchema.parse(state)).toEqual(state)
    expect(state.leadership!.allocations[0].policy!.targets.map(row => row.regionId)).toEqual(['industrial', 'residential'])
    expect(state.leadership!.delegations[0].scope!.roles).toEqual(['admin', 'sales', 'warehouse'])
    expect(state.groups).toEqual(before.state.groups)
    expect(input).toEqual(before)
  })

  test('every transition canonicalizes reversed histories, settlement carries and suspension rows', () => {
    const input: HrmsDraftInput = leadershipFixture()
    input.round = 3
    input.operatingRegionIds.reverse()
    input.state.groups.reverse()
    const scopes = input.operatingRegionIds.flatMap(regionId => (['warehouse', 'sales', 'admin'] as const).map(role => ({ regionId, role })))
    input.state.wagePolicies = scopes.map(scope => ({ ...scope, weeklyVnd: 1 }))
    input.state.advanced = {
      policies: (['RETENTION', 'KPI'] as const).flatMap(kind => scopes.flatMap(scope => [22, 8].map(effectiveDay => ({
        ...scope, kind, effectiveDay, ruleId: null,
      })))),
      churnRemainders: scopes.map(scope => ({ ...scope, remainder: 0 })), lastSettledWeek: 2,
    }
    input.state.leadership = {
      budgets: [22, 8].map(effectiveDay => ({ effectiveDay, weeklyVnd: null })),
      autoHire: scopes.flatMap(scope => [22, 8].map(effectiveDay => ({ ...scope, effectiveDay,
        policy: { targetHeadcount: 0, maxHiresPerWeek: 1, executiveTitle: null },
      }))),
      allocations: (['warehouse', 'sales', 'admin'] as const).flatMap(role => [22, 8].map(effectiveDay => ({ role, effectiveDay,
        policy: { targets: [{ regionId: 'residential', targetHeadcount: 0 }, { regionId: 'industrial', targetHeadcount: 2 }],
          maxTransfersPerWeek: 1, executiveTitle: null },
      }))),
      delegations: (['COO', 'CFO', 'CCO'] as const).flatMap(title => [22, 8].map(effectiveDay => ({ title, effectiveDay,
        scope: { regionIds: ['residential', 'industrial'], roles: ['warehouse', 'sales', 'admin'] as const,
          actions: title === 'COO' ? ['TRANSFER_STAFF', 'HIRE'] as const : ['HIRE'] as const, maxWeeklySpendVnd: 0 },
      }))).map(row => ({ ...row, scope: { ...row.scope, roles: [...row.scope.roles], actions: [...row.scope.actions] } })),
      lastAutomatedWeek: 0,
    }
    expect(SharedHrmsStateSchema.safeParse(input.state).success).toBe(false)
    const before = structuredClone(input)
    for (const activeHrmsStars of [3, 2] as const) {
      const current = { ...input, activeHrmsStars }
      for (const state of [applyHrmsDraft(current).state, applyHrmsAutomation(current).state,
        settleHrmsWeek(weeklyInput(current)).state]) {
        expect(SharedHrmsStateSchema.parse(state)).toEqual(state)
        expect(state.groups).toEqual(before.state.groups)
        if (activeHrmsStars === 2) {
          expect(state.leadership!.allocations.filter(row => row.role === 'sales').map(row => row.effectiveDay)).toEqual([8, 15, 22])
        }
      }
    }
    expect(input).toEqual(before)
  }, 3)
})

describe('T279 HRMS 3 star', () => {
  test('all five features require effective three stars and never turn on from a license alone', () => {
    const input = leadershipFixture()
    const commands: HrmsDraftInput['commands'] = [
      { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo' },
      { type: 'SET_HRMS_BUDGET', weeklyVnd: 20_000_000 }, autoHire(), allocation(),
      { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: {
        regionIds: ['industrial'], roles: ['sales'], actions: ['HIRE'], maxWeeklySpendVnd: 2_000_000,
      } },
    ]
    for (const command of commands) {
      for (const activeHrmsStars of [null, 1, 2] as const) {
        expect(() => applyHrmsDraft({ ...input, activeHrmsStars, commands: [command] })).toThrow('3 stars')
      }
      expect(validateHrmsDraft({ ...input, commands: [command] })).toEqual({ valid: true })
    }
    const before = structuredClone(input)
    expect(applyHrmsAutomation(input)).toEqual({ ...applyHrmsDraft(input), automatedCommands: [] })
    expect(input).toEqual(before)
    expect(applyHrmsAutomation(input).state).not.toHaveProperty('leadership')
    const legacy = fixture()
    expect(applyHrmsAutomation({ ...legacy, activeHrmsStars: 3 })).toEqual({ ...applyHrmsDraft(legacy), automatedCommands: [] })
  })

  test('executives use pinned fees, wages, ETA and scoped skill, not money or company-wide buffs', () => {
    const input = leadershipFixture()
    input.commands = [{ type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo' }]
    const before = structuredClone(input)
    const result = lock(input)
    expect(result).toMatchObject({ chargedVnd: 700_000, cashVnd: 99_300_000, advancedCosts: { executiveHiringVnd: 700_000 } })
    expect(before.state.groups).toHaveLength(3)
    expect(row(input, 'industrial', 'admin', 9)).toMatchObject({ activeHeadcount: 2, pendingHeadcount: 1, dailyCapacity: 200 })
    expect(row(input, 'industrial', 'admin', 10)).toMatchObject({ activeHeadcount: 3, weeklyWagesVnd: 5_000_000, dailyCapacity: 330 })
    expect(row(input, 'industrial', 'sales', 10).dailyCapacity).toBe(24)
    expect(row(input, 'residential', 'admin', 10).dailyCapacity).toBe(0)
    expect(result.entries![0].lines).toEqual([{ account: 'hiring', debit: 700_000, credit: 0 }, { account: 'cash', debit: 0, credit: 700_000 }])
    expect(result.state).not.toHaveProperty('leadership')
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    advance(input)
    expect(advance(input).payrollVnd).toBe(10_400_000)
  })

  test('all four titles are real paid employees, unique even while pending, with no implicit authority', () => {
    const input = leadershipFixture()
    input.commands = input.advancedContent.executiveProfiles.map(profile => ({ type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: profile.id }))
    const result = applyHrmsAutomation(input)
    expect(result.chargedVnd).toBe(2_600_000)
    expect(result.state.groups.filter(group => group.executiveProfileId)).toHaveLength(4)
    expect(result.state.groups.reduce((sum, group) => sum + group.headcount, 0)).toBe(10)
    expect(result.automatedCommands).toEqual([])
    expect(result.state).not.toHaveProperty('leadership')
    expect(() => applyHrmsDraft({ ...input, commands: [...input.commands, input.commands[0]] })).toThrow('Only one executive')
    input.state = result.state
    input.commands = [{ type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' }]
    expect(applyHrmsDraft(input).state.groups.find(group => group.manager)!.executiveProfileId).toBeUndefined()
    const missing = advancedFixture()
    expect(() => applyHrmsDraft({ ...missing, activeHrmsStars: 3, commands: [{ type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo' }] })).toThrow('pinned content required')
  })

  test('policies take effect next week; hires stop at weekly limits and count pending employees toward targets', () => {
    const input = leadershipFixture()
    input.commands = [autoHire()]
    const first = applyHrmsAutomation(input)
    expect(first.automatedCommands).toEqual([])
    expect(first.chargedVnd).toBe(0)
    input.state = first.state
    input.commands = []
    advance(input)
    const second = applyHrmsAutomation(input)
    expect(second.automatedCommands).toEqual([{ type: 'HIRE', regionId: 'industrial', role: 'sales', count: 2 }])
    expect(second.chargedVnd).toBe(200_000)
    expect(second.state.groups.at(-1)).toMatchObject({ effectiveDay: 15, payrollFromDay: 15, headcount: 2 })
    input.state = second.state
    input.company.cash = second.cashVnd
    advance(input)
    const third = applyHrmsAutomation(input)
    expect(third.automatedCommands[0].count).toBe(1)
    input.state = third.state
    input.company.cash = third.cashVnd
    advance(input)
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    expect(row(input, 'industrial', 'sales', 22).activeHeadcount).toBe(5)
  }, 2)

  test('personnel budget covers hire fees plus all committed payroll, including pending hires', () => {
    const input = leadershipFixture()
    activate(input, [autoHire(), { type: 'SET_HRMS_BUDGET', weeklyVnd: 10_600_000 }])
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands[0].count).toBe(2)
    expect(result).toMatchObject({ chargedVnd: 200_000, payrollReservedVnd: 7_400_000 })
    input.commands = [{ type: 'HIRE', role: 'sales', count: 3 }]
    expect(() => applyHrmsDraft(input)).toThrow('personnel budget exceeded')
    input.commands = []
    input.state.leadership!.budgets[0].weeklyVnd = 10_599_999
    expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(1)
    input.state.leadership!.budgets[0].weeklyVnd = 7_400_000
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('cash floor from other commitments cannot be spent, and a partially affordable policy is not discarded', () => {
    const input = leadershipFixture()
    activate(input, [autoHire()])
    input.company.cash = 10_650_000
    input.reservedCashVnd = 50_000
    expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(2)
    input.company.cash--
    expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(1)
    input.company.cash = 7_450_000
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('regional and global caps bound automatic hires including already pending staff', () => {
    const input = leadershipFixture()
    activate(input, [autoHire()])
    input.regionLimits[0].maxHeadcount = 3
    expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(1)
    input.regionLimits[0].maxHeadcount = 2
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    input.regionLimits[0].maxHeadcount = 10_000
    input.state.groups.push({ ...input.state.groups[0], regionId: 'residential', headcount: 9998, weeklyWageVnd: 0, effectiveDay: 100, payrollFromDay: 100 })
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('allocation moves only surplus, preserves pay and headcount, and observes transfer downtime', () => {
    const input = leadershipFixture()
    activate(input, [allocation()])
    const before = structuredClone(input)
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands).toEqual([{ type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'industrial', toRegionId: 'residential', count: 2 }])
    expect(result).toMatchObject({ chargedVnd: 40_000, transferVnd: 40_000, payrollReservedVnd: 7_400_000 })
    expect(result.state.groups.reduce((sum, group) => sum + group.headcount, 0)).toBe(6)
    expect(input).toEqual(before)
    input.state = result.state
    expect(row(input, 'industrial', 'sales', 8).activeHeadcount).toBe(0)
    expect(row(input, 'residential', 'sales', 9)).toMatchObject({ activeHeadcount: 0, pendingHeadcount: 2, weeklyWagesVnd: 3_000_000 })
    expect(row(input, 'residential', 'sales', 10)).toMatchObject({ activeHeadcount: 2, pendingHeadcount: 0 })
    expect(result.entries!.every(isBalanced)).toBe(true)
  }, 2)

  test('allocation runs before hiring and pending transfers prevent duplicate recruiting', () => {
    const input = leadershipFixture()
    const hire = autoHire('residential')
    if (hire.type === 'SET_AUTO_HIRE') hire.policy!.targetHeadcount = 2
    activate(input, [allocation(), hire])
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands).toHaveLength(1)
    expect(result.hiringVnd).toBe(0)
    input.state = result.state
    input.company.cash = result.cashVnd
    advance(input)
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('automatic allocation never moves experts, executives, managers, trainees or pending hires', () => {
    const input = leadershipFixture()
    activate(input, [allocation()])
    const ordinary = input.state.groups[0]
    input.state.groups = [
      { ...ordinary, headcount: 1, expertProfileId: 'sales_expert', capacityBonusBps: 2500 },
      { ...ordinary, headcount: 1, executiveProfileId: 'cco', capacityBonusBps: 1000 },
      { ...ordinary, headcount: 1, manager: { effectiveDay: 0, weeklyAllowanceVnd: 300_000, teamCapacityBonusBps: 2000 } },
      { ...ordinary, headcount: 1, training: { startDay: 8, endDay: 15, capacityBonusBps: 1000 } },
      { ...ordinary, headcount: 1, effectiveDay: 15, payrollFromDay: 15 },
      { ...ordinary, headcount: 1 },
    ]
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands[0].count).toBe(1)
    expect(result.state.groups.filter(group => group.regionId === 'industrial')).toHaveLength(5)
    expect(result.state.groups.find(group => group.regionId === 'residential')).toMatchObject({ headcount: 1, weeklyWageVnd: ordinary.weeklyWageVnd })
    expect(result.state.groups.find(group => group.regionId === 'residential')).not.toHaveProperty('executiveProfileId')
  }, 2)

  test('allocation weekly limits and destination capacity are respected', () => {
    const input = leadershipFixture()
    const policy = allocation()
    if (policy.type === 'SET_AUTO_ALLOCATION') policy.policy!.maxTransfersPerWeek = 1
    activate(input, [policy])
    expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(1)
    input.regionLimits.find(row => row.regionId === 'residential' && row.role === 'sales')!.maxHeadcount = 0
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('delegated decisions require a present active executive and explicit action, role and every affected region', () => {
    const input = leadershipFixture()
    const delegation: HrmsDraftInput['commands'][number] = { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: {
      regionIds: ['industrial', 'residential'], roles: ['sales'], actions: ['TRANSFER_STAFF'], maxWeeklySpendVnd: 40_000,
    } }
    activate(input, [allocation('COO'), delegation])
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    input.state.groups.push({ regionId: 'industrial', role: 'warehouse', headcount: 1, weeklyWageVnd: 2_500_000,
      effectiveDay: 9, payrollFromDay: 9, executiveProfileId: 'coo', capacityBonusBps: 2000 })
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    input.state.groups.at(-1)!.effectiveDay = 8
    input.state.groups.at(-1)!.payrollFromDay = 8
    expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(2)
    const scope = input.state.leadership!.delegations[0].scope!
    scope.regionIds = ['industrial']
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    scope.regionIds = ['industrial', 'residential']
    scope.roles = ['admin']
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    scope.roles = ['sales']
    scope.actions = ['HIRE']
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('one delegated spending cap is shared across allocation and hiring, including incremental wages', () => {
    const input = leadershipFixture()
    const policy = allocation('COO')
    if (policy.type === 'SET_AUTO_ALLOCATION') {
      policy.policy!.targets[0].targetHeadcount = 1
      policy.policy!.targets[1].targetHeadcount = 1
    }
    const hire = autoHire('industrial', 'COO')
    if (hire.type === 'SET_AUTO_HIRE') hire.policy!.targetHeadcount = 2
    activate(input, [
      { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'coo' }, policy, hire,
      { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: {
        regionIds: ['industrial', 'residential'], roles: ['sales'], actions: ['HIRE', 'TRANSFER_STAFF'], maxWeeklySpendVnd: 1_620_000,
      } },
    ])
    expect(applyHrmsAutomation(input)).toMatchObject({ hiringVnd: 100_000, transferVnd: 20_000, chargedVnd: 120_000 })
    expect(applyHrmsAutomation(input).automatedCommands.map(command => command.type)).toEqual(['TRANSFER_STAFF', 'HIRE'])
    input.state.leadership!.delegations[0].scope!.maxWeeklySpendVnd--
    expect(applyHrmsAutomation(input).automatedCommands.map(command => command.type)).toEqual(['TRANSFER_STAFF'])
  }, 2)

  test('clearing automatic hiring and budgets is next-week effective, not a retroactive obligation eraser', () => {
    const input = leadershipFixture()
    activate(input, [autoHire(), { type: 'SET_HRMS_BUDGET', weeklyVnd: 9_000_000 }])
    input.commands = [{ type: 'SET_AUTO_HIRE', regionId: 'industrial', role: 'sales', policy: null }, { type: 'SET_HRMS_BUDGET', weeklyVnd: null }]
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands[0].count).toBe(1)
    input.state = result.state
    input.company.cash = result.cashVnd
    input.commands = []
    advance(input)
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    expect(advance(input).payrollVnd).toBe(8_900_000)
  }, 2)

  test('executive employment and delegation alone never authorize unscheduled hiring or transfers', () => {
    const input = leadershipFixture()
    const scope = { regionIds: ['industrial', 'residential'], roles: ['sales' as const], actions: ['HIRE' as const, 'TRANSFER_STAFF' as const], maxWeeklySpendVnd: 20_000_000 }
    activate(input, [{ type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'coo' }, { type: 'SET_HRMS_DELEGATION', title: 'COO', scope }])
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    input.state.leadership!.delegations = []
    input.commands = [autoHire('industrial', 'COO'), allocation('COO')]
    lock(input)
    advance(input)
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('delegation and allocation cancellation each disable only future automated decisions', () => {
    for (const clearDelegation of [true, false]) {
      const input = leadershipFixture()
      activate(input, [
        { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'coo' }, allocation('COO'),
        { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: {
          regionIds: ['industrial', 'residential'], roles: ['sales'], actions: ['TRANSFER_STAFF'], maxWeeklySpendVnd: 40_000,
        } },
      ])
      input.commands = [clearDelegation
        ? { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: null }
        : { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: null }]
      expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(2)
      // Persist just the manual draft to leave the same surplus available when testing the disabled policy.
      lock(input)
      advance(input)
      expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
      expect(row(input, 'industrial', 'sales', 15).activeHeadcount).toBe(2)
    }
  }, 2)

  test('losing an executive removes their authority without clearing the player policy or duplicating staff', () => {
    const input = leadershipFixture()
    activate(input, [
      { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'coo' }, autoHire('industrial', 'COO'),
      { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: {
        regionIds: ['industrial'], roles: ['sales'], actions: ['HIRE'], maxWeeklySpendVnd: 4_000_000,
      } },
    ])
    expect(applyHrmsAutomation(input).automatedCommands[0].count).toBe(2)
    input.commands = [{ type: 'LAYOFF', regionId: 'industrial', role: 'warehouse', count: 3 }]
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands).toEqual([])
    expect(result.state.groups.some(group => group.executiveProfileId)).toBe(false)
    expect(result.state.leadership!.autoHire[0].policy!.executiveTitle).toBe('COO')
    expect(result.severanceVnd).toBe(900_000)
  }, 2)

  test('budget reserves manager allowances and maximum KPI/retention costs before automating', () => {
    const input = leadershipFixture()
    activate(input, [
      { type: 'APPOINT_MANAGER', regionId: 'industrial', ruleId: 'sales_manager' },
      { type: 'SET_KPI', regionId: 'industrial', role: 'sales', planId: 'sales_kpi' },
      { type: 'SET_RETENTION', regionId: 'industrial', role: 'sales', planId: 'sales_retention' },
      { type: 'SET_HRMS_BUDGET', weeklyVnd: 9_750_000 }, autoHire(),
    ])
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands[0].count).toBe(1)
    expect(result.policyReservedVnd).toBe(300_000)
    input.state.leadership!.budgets[0].weeklyVnd = 9_749_999
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
  }, 2)

  test('allocation priorities are deterministic regardless of target and operating-region input order', () => {
    const input = leadershipFixture()
    activate(input, [allocation(), autoHire('residential')])
    const reversed = structuredClone(input)
    reversed.operatingRegionIds.reverse()
    reversed.state.leadership!.allocations[0].policy!.targets.reverse()
    expect(applyHrmsAutomation(reversed).automatedCommands).toEqual(applyHrmsAutomation(input).automatedCommands)
  }, 2)

  test('downgrades suspend automation but preserve executive skills, signed hires and payroll', () => {
    const input: HrmsDraftInput = leadershipFixture()
    activate(input, [{ type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'coo' }, autoHire()])
    const result = applyHrmsAutomation(input)
    input.state = result.state
    input.company.cash = result.cashVnd
    advance(input)
    const before = structuredClone(input.state)
    for (const activeHrmsStars of [null, 1, 2] as const) {
      const downgraded = applyHrmsAutomation({ ...input, activeHrmsStars })
      expect(downgraded.automatedCommands).toEqual([])
      expect(downgraded.state.groups).toEqual(before.groups)
      expect(downgraded.state.leadership!.autoHire[0]).toEqual(before.leadership!.autoHire[0])
      expect(downgraded.state.leadership!.autoHire.at(-1)).toMatchObject({ effectiveDay: 15, policy: null })
      const restored = applyHrmsAutomation({ ...input, state: downgraded.state })
      expect(restored.automatedCommands).toEqual([])
      expect(restored.state.groups).toEqual(before.groups)
    }
    input.activeHrmsStars = 1
    expect(row(input, 'industrial', 'warehouse', 15)).toMatchObject({ activeHeadcount: 3, dailyCapacity: 3200 })
    input.activeHrmsStars = null
    expect(advance(input).payrollVnd).toBe(12_900_000)
  }, 3)

  test('F09 downgrade persists null hiring, allocation and delegation through restoration until explicit commands', () => {
    const input: HrmsDraftInput = leadershipFixture()
    const delegation: HrmsDraftInput['commands'][number] = { type: 'SET_HRMS_DELEGATION', title: 'COO', scope: {
      regionIds: ['industrial', 'residential'], roles: ['sales'], actions: ['HIRE', 'TRANSFER_STAFF'], maxWeeklySpendVnd: 10_000_000,
    } }
    activate(input, [
      { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'coo' },
      autoHire('industrial', 'COO'), allocation('COO'), delegation, { type: 'SET_HRMS_BUDGET', weeklyVnd: 30_000_000 },
    ])
    advance(input)
    const leadership = input.state.leadership!
    leadership.autoHire.push({ ...leadership.autoHire[0], effectiveDay: 22 })
    leadership.allocations.push({ ...leadership.allocations[0], effectiveDay: 22 })
    leadership.delegations.push({ ...leadership.delegations[0], effectiveDay: 22 })
    const before = structuredClone(input)
    input.activeHrmsStars = 2
    const downgraded = applyHrmsDraft(input)
    expect(downgraded.state.groups).toEqual(before.state.groups)
    expect(downgraded.state.leadership!.budgets).toEqual(before.state.leadership!.budgets)
    expect(downgraded.state.leadership!.autoHire[0]).toEqual(before.state.leadership!.autoHire[0])
    expect(downgraded.state.leadership!.autoHire.find(row => row.effectiveDay === 22)!.policy).toBeNull()
    expect(downgraded.state.leadership!.autoHire.find(row => row.effectiveDay === 15)!.policy).toBeNull()
    expect(downgraded.state.leadership!.allocations.find(row => row.effectiveDay === 22)!.policy).toBeNull()
    expect(downgraded.state.leadership!.delegations.find(row => row.effectiveDay === 22)!.scope).toBeNull()
    expect(downgraded.state.leadership!.allocations.map(row => row.effectiveDay)).toEqual([8, 15, 22])
    expect(downgraded.state.leadership!.delegations.map(row => row.effectiveDay)).toEqual([8, 15, 22])
    expect(downgraded.state.leadership!.delegations.find(row => row.effectiveDay === 15)!.scope).toBeNull()
    expect(input.state).toEqual(before.state)
    expect(applyHrmsDraft({ ...input, state: downgraded.state }).state).toEqual(downgraded.state)
    const settled = settleHrmsWeek(weeklyInput(input))
    expect(settled.state.leadership).toEqual(downgraded.state.leadership)
    const restored = { ...input, state: HrmsStateSchema.parse(JSON.parse(JSON.stringify(settled.state))),
      company: { ...input.company, cash: settled.cashVnd }, round: 4, activeHrmsStars: 3 as const }
    expect(applyHrmsAutomation(restored).automatedCommands).toEqual([])
    input.state = HrmsStateSchema.parse(JSON.parse(JSON.stringify(downgraded.state)))
    input.activeHrmsStars = 3
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    input.commands = [autoHire('industrial', 'COO'), allocation('COO'), delegation]
    const enabled = applyHrmsAutomation(input)
    expect(enabled.automatedCommands).toEqual([])
    input.state = enabled.state
    input.company.cash = enabled.cashVnd
    input.commands = []
    advance(input)
    const resumed = applyHrmsAutomation(input)
    expect(resumed.automatedCommands.map(command => command.type)).toEqual(['TRANSFER_STAFF', 'HIRE'])
    expect(resumed.state.groups.some(group => group.executiveProfileId === 'coo')).toBe(true)
  }, 3)

  test('a budget below existing obligations stops new decisions, never deletes staff or avoids settlement', () => {
    const input = leadershipFixture()
    activate(input, [autoHire(), { type: 'SET_HRMS_BUDGET', weeklyVnd: 0 }])
    const before = structuredClone(input.state.groups)
    expect(applyHrmsAutomation(input).automatedCommands).toEqual([])
    expect(advance(input).payrollVnd).toBe(7_400_000)
    expect(input.state.groups).toEqual(before)
  }, 2)

  test('automation combines manual and automatic costs into one balanced lock posting without double spending', () => {
    const input = leadershipFixture()
    activate(input, [autoHire()])
    input.commands = [{ type: 'HIRE', regionId: 'industrial', role: 'sales', count: 1 }, { type: 'TRAIN_STAFF', regionId: 'industrial', programId: 'sales_training', count: 1 }]
    const before = structuredClone(input)
    const result = applyHrmsAutomation(input)
    expect(result).toMatchObject({ chargedVnd: 400_000, hiringVnd: 300_000, advancedCosts: { trainingVnd: 100_000 } })
    expect(result.automatedCommands[0].count).toBe(2)
    expect(result.entries).toHaveLength(1)
    expect(result.entries!.every(isBalanced)).toBe(true)
    expect(result.entries![0].lines.find(line => line.account === 'cash')!.credit).toBe(result.chargedVnd)
    expect(result.cashVnd).toBe(before.company.cash - result.chargedVnd)
    expect(input).toEqual(before)
    expect(applyHrmsAutomation(input)).toEqual(result)
    expect(() => applyHrmsAutomation({ ...input, commands: [], state: result.state })).toThrow('once per week')
    input.commands.push({ type: 'HIRE', role: 'sales', count: 10_000 })
    expect(() => applyHrmsAutomation(input)).toThrow()
    expect(input.state).toEqual(before.state)
  }, 2)

  test('strict policies reject forged prices, unsafe money, invalid scopes, duplicate rows and unknown regions', () => {
    for (const command of [
      { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo', hireCostVnd: 0 },
      { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo', effectiveDay: 1 },
      { type: 'SET_HRMS_BUDGET', weeklyVnd: Number.MAX_SAFE_INTEGER + 1 },
      { type: 'SET_HRMS_BUDGET', weeklyVnd: -1 },
      { type: 'SET_AUTO_HIRE', regionId: 'industrial', role: 'sales', policy: { targetHeadcount: 1.5, maxHiresPerWeek: 1, executiveTitle: null } },
      { type: 'SET_AUTO_HIRE', regionId: 'industrial', role: 'sales', policy: { targetHeadcount: 1, maxHiresPerWeek: 0, executiveTitle: null } },
      { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: { targets: [{ regionId: 'industrial', targetHeadcount: 1 }, { regionId: 'industrial', targetHeadcount: 2 }], maxTransfersPerWeek: 1, executiveTitle: null } },
      { type: 'SET_HRMS_DELEGATION', title: 'CEO', scope: null },
      { type: 'SET_HRMS_DELEGATION', title: 'CFO', scope: { regionIds: ['industrial'], roles: ['sales'], actions: ['BORROW_LOAN'], maxWeeklySpendVnd: 1 } },
      { type: 'SET_HRMS_DELEGATION', title: 'CFO', scope: { regionIds: ['industrial', 'industrial'], roles: ['sales'], actions: ['HIRE'], maxWeeklySpendVnd: 1 } },
    ]) expect(HrmsCommandSchema.safeParse(command).success).toBe(false)
    const input = leadershipFixture()
    expect(() => applyHrmsDraft({ ...input, commands: [autoHire('unknown')] })).toThrow('not operated')
    const badAllocation = allocation()
    if (badAllocation.type === 'SET_AUTO_ALLOCATION') badAllocation.policy!.targets[1].regionId = 'unknown'
    expect(() => applyHrmsDraft({ ...input, commands: [badAllocation] })).toThrow('not operated')
    expect(() => applyHrmsDraft({ ...input, commands: [autoHire('industrial', 'CTO')] })).toThrow('does not permit')
    expect(() => applyHrmsDraft({ ...input, commands: [{ type: 'SET_HRMS_DELEGATION', title: 'CFO', scope: {
      regionIds: ['industrial'], roles: ['sales'], actions: ['TRANSFER_STAFF'], maxWeeklySpendVnd: 1,
    } }] })).toThrow('does not permit')
    activate(input, [autoHire()])
    input.state.leadership!.autoHire.push(input.state.leadership!.autoHire[0])
    expect(HrmsStateSchema.safeParse(input.state).success).toBe(false)
    const profiles = leadershipFixture().advancedContent
    profiles.executiveProfiles.push(profiles.executiveProfiles[0])
    expect(HrmsAdvancedContentSchema.safeParse(profiles).success).toBe(false)
  }, 2)

  test('executive headcount, payroll, automation costs and budget products reject overflow atomically', () => {
    const input = leadershipFixture()
    input.regionLimits.find(row => row.regionId === 'industrial' && row.role === 'admin')!.maxHeadcount = 2
    input.commands = [{ type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo' }]
    expect(() => applyHrmsDraft(input)).toThrow('Regional headcount capacity')
    input.regionLimits.find(row => row.regionId === 'industrial' && row.role === 'admin')!.maxHeadcount = 10_000
    input.company.cash = Number.MAX_SAFE_INTEGER
    input.advancedContent.executiveProfiles[0].weeklyWageVnd = Number.MAX_SAFE_INTEGER
    expect(() => applyHrmsDraft(input)).toThrow('payroll overflow')
    const automatic = leadershipFixture()
    activate(automatic, [autoHire()])
    automatic.company.cash = Number.MAX_SAFE_INTEGER
    automatic.staffingRules[0].hireCostPerHeadVnd = Number.MAX_SAFE_INTEGER
    const before = structuredClone(automatic)
    expect(() => applyHrmsAutomation(automatic)).toThrow('overflow')
    expect(automatic).toEqual(before)
  }, 2)

  test('final-week policies and executive appointments cannot activate before week 53', () => {
    const input = leadershipFixture()
    input.round = 52
    input.commands = [autoHire(), { type: 'HIRE_EXECUTIVE', regionId: 'industrial', profileId: 'cfo' }]
    const result = applyHrmsAutomation(input)
    expect(result.automatedCommands).toEqual([])
    expect(result.state.groups.at(-1)!.effectiveDay).toBe(367)
    expect(result.state.leadership!.autoHire[0].effectiveDay).toBe(365)
    input.state = result.state
    expect(row(input, 'industrial', 'admin', 364).dailyCapacity).toBe(200)
  }, 52)
})
