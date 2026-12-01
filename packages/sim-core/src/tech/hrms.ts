import { z } from 'zod'
import {
  CommandSchema, CompanyIdSchema, CompanySchema, MAX_COMMAND_HEADCOUNT, MoneyVndSchema,
  PhaseSchema, QtySchema, RegionIdSchema, RegionSchema, RoleContentSchema, RoleSchema,
  RoundSchema, SimulationDaySchema, TechStarsSchema, WorkforceGroupSchema,
  type Company, type Content,
} from '@tc/contracts'

// Local opt-in DTOs until the coordinator approves regional workforce/transfer contracts; never parse legacy saves with these.
const GroupSchema = WorkforceGroupSchema.extend({
  regionId: RegionIdSchema, headcount: WorkforceGroupSchema.shape.headcount.positive(),
  payrollFromDay: SimulationDaySchema,
}).refine(row => row.payrollFromDay <= row.effectiveDay, 'Payroll cannot start after staff activation')
const WagePolicySchema = z.strictObject({
  regionId: RegionIdSchema, role: RoleSchema, weeklyVnd: MoneyVndSchema,
})
export const HrmsStateSchema = z.strictObject({
  companyId: CompanyIdSchema, groups: z.array(GroupSchema).max(3 * MAX_COMMAND_HEADCOUNT), wagePolicies: z.array(WagePolicySchema).max(15),
}).superRefine((state, ctx) => {
  const keys = state.wagePolicies.map(row => `${row.regionId}:${row.role}`)
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Duplicate wage policy' })
  for (const role of RoleSchema.options) {
    const count = state.groups.filter(row => row.role === role).reduce((sum, row) => sum + BigInt(row.headcount), 0n)
    if (count > BigInt(MAX_COMMAND_HEADCOUNT)) ctx.addIssue({ code: 'custom', message: 'Role headcount exceeds capacity' })
  }
  if (state.groups.reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n) > BigInt(Number.MAX_SAFE_INTEGER)) {
    ctx.addIssue({ code: 'custom', message: 'Workforce payroll overflow' })
  }
})

const HireSchema = CommandSchema.options[5].extend({ regionId: RegionIdSchema.optional() })
const LayoffSchema = CommandSchema.options[6].extend({ regionId: RegionIdSchema.optional() })
const WageSchema = CommandSchema.options[7].extend({ regionId: RegionIdSchema.optional() })
const TransferSchema = z.strictObject({
  type: z.literal('TRANSFER_STAFF'), role: RoleSchema,
  fromRegionId: RegionIdSchema, toRegionId: RegionIdSchema,
  count: QtySchema.positive().max(MAX_COMMAND_HEADCOUNT),
})
export const HrmsCommandSchema = z.discriminatedUnion('type', [HireSchema, LayoffSchema, WageSchema, TransferSchema])

// GDD/catalogue do not price or time transfers, hiring fees or severance: the pinned content owner must supply them.
const StaffingRuleSchema = z.strictObject({
  role: RoleSchema, hireDelayDays: SimulationDaySchema, hireCostPerHeadVnd: MoneyVndSchema,
  transferDelayDays: SimulationDaySchema, transferCostPerHeadVnd: MoneyVndSchema,
  severancePerHeadVnd: MoneyVndSchema,
})
const RegionLimitSchema = z.strictObject({
  regionId: RegionIdSchema, role: RoleSchema, maxHeadcount: QtySchema.max(MAX_COMMAND_HEADCOUNT),
})
const ContextSchema = z.strictObject({
  company: CompanySchema, state: HrmsStateSchema,
  regions: z.array(RegionSchema).min(1).max(5), roles: z.array(RoleContentSchema).length(3),
  operatingRegionIds: z.array(RegionIdSchema).min(1).max(5),
  staffingRules: z.array(StaffingRuleSchema).length(3), regionLimits: z.array(RegionLimitSchema).max(15),
  // Trusted resolver output from the effective, locked portfolio (not a client flag or newly bought draft SKU).
  activeHrmsStars: TechStarsSchema.nullable(),
})
const DraftSchema = ContextSchema.extend({
  round: RoundSchema, phase: PhaseSchema,
  // Non-payroll commitments only; this module reserves the resulting workforce's payroll separately.
  reservedCashVnd: MoneyVndSchema, commands: z.array(HrmsCommandSchema).max(50),
})

export type HrmsState = z.infer<typeof HrmsStateSchema>
export type HrmsCommand = z.infer<typeof HrmsCommandSchema>
export type HrmsContext = z.infer<typeof ContextSchema>
export type HrmsDraftInput = z.infer<typeof DraftSchema>
export type HrmsDraftResult = {
  state: HrmsState
  cashVnd: Company['cash']
  chargedVnd: number
  hiringVnd: number
  transferVnd: number
  severanceVnd: number
  payrollReservedVnd: number
}

function checked(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('HRMS arithmetic overflow')
  return Number(value)
}

function checkContext(input: HrmsContext): void {
  if (input.company.id !== input.state.companyId) throw new Error('HRMS owner mismatch')
  for (const rows of [input.regions, input.roles, input.staffingRules, input.regionLimits]) {
    const keys = rows.map(row => 'id' in row ? row.id : 'regionId' in row ? `${row.regionId}:${row.role}` : row.role)
    if (new Set(keys).size !== keys.length) throw new Error('Duplicate HRMS content row')
  }
  if (new Set(input.operatingRegionIds).size !== input.operatingRegionIds.length) throw new Error('Duplicate operating region')
  for (const id of input.operatingRegionIds) {
    if (!input.regions.some(row => row.id === id && row.open)) throw new Error('Unknown or closed operating region')
  }
  if (!input.company.regionId || !input.operatingRegionIds.includes(input.company.regionId)) throw new Error('Missing home operating region')
  for (const row of [...input.state.groups, ...input.state.wagePolicies, ...input.regionLimits]) {
    if (!input.operatingRegionIds.includes(row.regionId)) throw new Error('HRMS region is not operated by the company')
  }
  for (const regionId of input.operatingRegionIds) {
    for (const role of RoleSchema.options) {
      if (!input.regionLimits.some(row => row.regionId === regionId && row.role === role)) throw new Error('Missing regional headcount limit')
    }
  }
}

function checkCapacity(state: HrmsState, limits: HrmsContext['regionLimits']): void {
  HrmsStateSchema.parse(state)
  for (const limit of limits) {
    const count = state.groups.filter(row => row.regionId === limit.regionId && row.role === limit.role)
      .reduce((sum, row) => sum + BigInt(row.headcount), 0n)
    if (count > BigInt(limit.maxHeadcount)) throw new Error('Regional headcount capacity exceeded')
  }
}

/** Explicit legacy-to-Beta opt-in; wages and pending hire ETAs are preserved. */
export function createHrmsState(company: Company): HrmsState {
  const current = CompanySchema.parse(company)
  if (!current.regionId) throw new Error('HRMS requires a home region')
  return HrmsStateSchema.parse({
    companyId: current.id, groups: current.workforce.filter(row => row.headcount > 0).map(row => ({
      ...row, regionId: current.regionId, payrollFromDay: row.effectiveDay,
    })), wagePolicies: [],
  })
}

/** Pure atomic lock preview; persist returned slices and cost postings together, once, at the shared lock boundary. */
export function applyHrmsDraft(raw: HrmsDraftInput): HrmsDraftResult {
  const input = DraftSchema.parse(raw)
  checkContext(input)
  if (input.phase !== 'PREPARE') throw new Error('HRMS commands require PREPARE')
  if (input.reservedCashVnd > input.company.cash) throw new Error('Reserved cash exceeds company cash')
  const state = input.state
  const day = (input.round - 1) * 7 + 1
  let hiringVnd = 0n, transferVnd = 0n, severanceVnd = 0n
  for (const command of input.commands) {
    const paid = input.activeHrmsStars !== null
    const regionId = command.type === 'TRANSFER_STAFF' ? command.fromRegionId : command.regionId ?? input.company.regionId!
    if (!input.operatingRegionIds.includes(regionId)) throw new Error('HRMS region is not operated by the company')
    if ((command.type === 'SET_WAGE' || command.type === 'TRANSFER_STAFF'
      || (command.type === 'HIRE' && regionId !== input.company.regionId)) && !paid) throw new Error('HRMS 1 star required')
    const rule = input.staffingRules.find(row => row.role === command.role)!
    if (command.type === 'HIRE') {
      const region = input.regions.find(row => row.id === regionId)!
      const role = input.roles.find(row => row.role === command.role)!
      const policy = state.wagePolicies.find(row => row.regionId === regionId && row.role === command.role)
      state.groups.push({
        role: command.role, regionId, headcount: command.count,
        weeklyWageVnd: policy?.weeklyVnd ?? region.baseWeeklyWageVndByRole?.[command.role] ?? role.baseWeeklyWageVnd,
        effectiveDay: SimulationDaySchema.parse(day + rule.hireDelayDays),
        payrollFromDay: SimulationDaySchema.parse(day + rule.hireDelayDays),
      })
      hiringVnd += BigInt(command.count) * BigInt(rule.hireCostPerHeadVnd)
    } else if (command.type === 'SET_WAGE') {
      state.wagePolicies = state.wagePolicies.filter(row => row.regionId !== regionId || row.role !== command.role)
      state.wagePolicies.push({ role: command.role, regionId, weeklyVnd: command.weeklyVnd })
      for (const group of state.groups) {
        if (group.regionId === regionId && group.role === command.role) group.weeklyWageVnd = command.weeklyVnd
      }
    } else {
      if (command.type === 'TRANSFER_STAFF' && (command.toRegionId === regionId
        || !input.operatingRegionIds.includes(command.toRegionId))) throw new Error('Invalid transfer destination')
      let remaining = command.count
      const moved: HrmsState['groups'] = []
      // Only active staff may move or leave; pending hires cannot bypass their committed lead time.
      for (const group of state.groups) {
        if (!remaining || group.regionId !== regionId || group.role !== command.role || group.effectiveDay > day) continue
        const count = Math.min(remaining, group.headcount)
        group.headcount -= count
        remaining -= count
        if (command.type === 'TRANSFER_STAFF') moved.push({
          ...group, headcount: count, regionId: command.toRegionId,
          effectiveDay: SimulationDaySchema.parse(day + rule.transferDelayDays),
        })
      }
      if (remaining) throw new Error('Insufficient active workforce')
      state.groups = [...state.groups.filter(row => row.headcount > 0), ...moved]
      if (command.type === 'TRANSFER_STAFF') transferVnd += BigInt(command.count) * BigInt(rule.transferCostPerHeadVnd)
      else severanceVnd += BigInt(command.count) * BigInt(rule.severancePerHeadVnd)
    }
    checkCapacity(state, input.regionLimits)
  }
  // Transfers retain payroll during transit; only newly hired staff wait for their activation to become billable.
  const payrollReservedVnd = checked(state.groups.filter(row => row.payrollFromDay <= day + 6)
    .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n))
  const chargedVnd = checked(hiringVnd + transferVnd + severanceVnd)
  const required = checked(BigInt(chargedVnd) + BigInt(payrollReservedVnd) + BigInt(input.reservedCashVnd))
  if (input.commands.length > 0 && required > input.company.cash) throw new Error('Insufficient cash after HRMS costs, payroll and commitments')
  return {
    state: HrmsStateSchema.parse(state), cashVnd: input.company.cash - chargedVnd, chargedVnd,
    hiringVnd: checked(hiringVnd), transferVnd: checked(transferVnd), severanceVnd: checked(severanceVnd), payrollReservedVnd,
  }
}

/** GDD 3.3: HRMS exposes capacity; it adds no productivity buff, revenue or wage-based bonus. */
export function getHrmsProductivity(raw: HrmsContext, atDay: number): {
  regionId: Content['regions'][number]['id']
  role: Content['roles'][number]['role']
  activeHeadcount: number
  pendingHeadcount: number
  dailyCapacity: number
  weeklyWagesVnd: number
}[] {
  const input = ContextSchema.parse(raw)
  checkContext(input)
  const day = SimulationDaySchema.parse(atDay)
  if (input.activeHrmsStars === null) throw new Error('HRMS 1 star required for department productivity')
  return input.operatingRegionIds.flatMap(regionId => input.roles.map(role => {
    const groups = input.state.groups.filter(row => row.regionId === regionId && row.role === role.role)
    const active = groups.filter(row => row.effectiveDay <= day)
    const activeHeadcount = checked(active.reduce((sum, row) => sum + BigInt(row.headcount), 0n))
    return {
      regionId, role: role.role, activeHeadcount,
      pendingHeadcount: checked(groups.filter(row => row.effectiveDay > day).reduce((sum, row) => sum + BigInt(row.headcount), 0n)),
      dailyCapacity: checked(BigInt(activeHeadcount) * BigInt(role.dailyCapacity)),
      weeklyWagesVnd: checked(groups.filter(row => row.payrollFromDay <= day)
        .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n)),
    }
  }))
}

/** Reuse the exact lock validator for previews; rejected drafts never return a partially mutated state. */
export function validateHrmsDraft(input: HrmsDraftInput): { valid: true } | { valid: false; reason: string } {
  try {
    applyHrmsDraft(input)
    return { valid: true }
  } catch (error) {
    if (!(error instanceof Error)) throw error
    return { valid: false, reason: error.message }
  }
}
