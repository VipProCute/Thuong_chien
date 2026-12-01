import { describe, expect, it } from 'vitest'
import { fixtureContentMini, RoleSchema, type Company } from '@tc/contracts'
import {
  applyHrmsDraft, createHrmsState, getHrmsProductivity, HrmsCommandSchema, HrmsStateSchema,
  validateHrmsDraft, type HrmsDraftInput,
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
