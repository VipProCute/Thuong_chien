import { z } from 'zod'
import {
  BpsSchema, CommandSchema, CompanyIdSchema, CompanySchema, IdSchema, LedgerEntrySchema,
  MAX_COMMAND_HEADCOUNT, MoneyVndSchema, type LedgerEntry,
  PayableSchema, PhaseSchema, QtySchema, RegionIdSchema, RegionSchema, RoleContentSchema, RoleSchema,
  RoundSchema, SimulationDaySchema, TechStarsSchema, WorkforceGroupSchema,
  type Company, type Content, type Payable,
} from '@tc/contracts'

// Local opt-in DTOs until the coordinator approves workforce contracts; never parse legacy saves with these.
const ManagerSchema = z.strictObject({
  effectiveDay: SimulationDaySchema, weeklyAllowanceVnd: MoneyVndSchema, teamCapacityBonusBps: BpsSchema,
})
const TrainingSchema = z.strictObject({
  startDay: SimulationDaySchema, endDay: SimulationDaySchema, capacityBonusBps: BpsSchema,
}).refine(row => row.endDay > row.startDay, 'Training must take time')
const ExecutiveTitleSchema = z.enum(['CFO', 'COO', 'CCO', 'CTO'])
const AutomationActionSchema = z.enum(['HIRE', 'TRANSFER_STAFF'])
const HeadcountSchema = QtySchema.max(MAX_COMMAND_HEADCOUNT)
const AutoHirePolicySchema = z.strictObject({
  targetHeadcount: HeadcountSchema, maxHiresPerWeek: HeadcountSchema.positive(),
  executiveTitle: ExecutiveTitleSchema.nullable(),
})
const AllocationPolicySchema = z.strictObject({
  targets: z.array(z.strictObject({ regionId: RegionIdSchema, targetHeadcount: HeadcountSchema })).min(2).max(5),
  maxTransfersPerWeek: HeadcountSchema.positive(), executiveTitle: ExecutiveTitleSchema.nullable(),
}).refine(row => new Set(row.targets.map(target => target.regionId)).size === row.targets.length, 'Duplicate allocation region')
const DelegationScopeSchema = z.strictObject({
  regionIds: z.array(RegionIdSchema).min(1).max(5), roles: z.array(RoleSchema).min(1).max(3),
  actions: z.array(AutomationActionSchema).min(1).max(2), maxWeeklySpendVnd: MoneyVndSchema,
}).refine(row => [row.regionIds, row.roles, row.actions].every(values => new Set(values).size === values.length), 'Duplicate delegation scope')
const LeadershipSchema = z.strictObject({
  budgets: z.array(z.strictObject({ effectiveDay: SimulationDaySchema, weeklyVnd: MoneyVndSchema.nullable() })).max(53),
  autoHire: z.array(z.strictObject({
    regionId: RegionIdSchema, role: RoleSchema, effectiveDay: SimulationDaySchema, policy: AutoHirePolicySchema.nullable(),
  })).max(15 * 53),
  allocations: z.array(z.strictObject({ role: RoleSchema, effectiveDay: SimulationDaySchema, policy: AllocationPolicySchema.nullable() })).max(3 * 53),
  delegations: z.array(z.strictObject({
    title: ExecutiveTitleSchema, effectiveDay: SimulationDaySchema, scope: DelegationScopeSchema.nullable(),
  })).max(4 * 53),
  lastAutomatedWeek: QtySchema.max(52),
}).superRefine((state, ctx) => {
  for (const keys of [state.budgets.map(row => `${row.effectiveDay}`),
    state.autoHire.map(row => `${row.regionId}:${row.role}:${row.effectiveDay}`),
    state.allocations.map(row => `${row.role}:${row.effectiveDay}`),
    state.delegations.map(row => `${row.title}:${row.effectiveDay}`)]) {
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Duplicate HRMS leadership policy' })
  }
})
const GroupSchema = WorkforceGroupSchema.extend({
  regionId: RegionIdSchema, headcount: WorkforceGroupSchema.shape.headcount.positive(),
  payrollFromDay: SimulationDaySchema, expertProfileId: IdSchema.optional(), capacityBonusBps: BpsSchema.optional(),
  manager: ManagerSchema.optional(), training: TrainingSchema.optional(), executiveProfileId: IdSchema.optional(),
}).refine(row => row.payrollFromDay <= row.effectiveDay, 'Payroll cannot start after staff activation')
  .refine(row => !row.manager || row.headcount === 1, 'A manager is one employee')
  .refine(row => !row.executiveProfileId || (row.headcount === 1 && !row.manager && !row.expertProfileId), 'An executive is one distinct employee')
  .refine(row => !row.training || row.training.startDay >= row.effectiveDay, 'Training cannot precede staff activation')
const PolicySchema = z.strictObject({
  kind: z.enum(['KPI', 'RETENTION']), regionId: RegionIdSchema, role: RoleSchema,
  ruleId: IdSchema.nullable(), effectiveDay: SimulationDaySchema,
})
const AdvancedStateSchema = z.strictObject({
  policies: z.array(PolicySchema).max(2 * 15 * 53),
  churnRemainders: z.array(z.strictObject({ regionId: RegionIdSchema, role: RoleSchema, remainder: QtySchema.max(9999) })).max(15),
  lastSettledWeek: QtySchema.max(52),
}).superRefine((state, ctx) => {
  for (const keys of [state.policies.map(row => `${row.kind}:${row.regionId}:${row.role}:${row.effectiveDay}`),
    state.churnRemainders.map(row => `${row.regionId}:${row.role}`)]) {
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Duplicate HRMS advanced state row' })
  }
})

// D12/§3.3 leave these numbers open: pinned content must supply them; none are balance defaults.
export const HrmsAdvancedContentSchema = z.strictObject({
  expertProfiles: z.array(z.strictObject({
    id: IdSchema, role: RoleSchema, hireCostVnd: MoneyVndSchema, hireDelayDays: SimulationDaySchema,
    weeklyWageVnd: MoneyVndSchema, capacityBonusBps: BpsSchema,
  })).max(100),
  trainingPrograms: z.array(z.strictObject({
    id: IdSchema, role: RoleSchema, costPerHeadVnd: MoneyVndSchema, durationDays: SimulationDaySchema.positive(),
    capacityBonusBps: BpsSchema, requiresExpert: z.boolean(), requiresManager: z.boolean(),
  })).max(100),
  managerRules: z.array(z.strictObject({
    id: IdSchema, role: RoleSchema, appointmentCostVnd: MoneyVndSchema, weeklyAllowanceVnd: MoneyVndSchema,
    teamCapacityBonusBps: BpsSchema, requiresExpert: z.boolean(),
  })).max(100),
  kpiPlans: z.array(z.strictObject({
    id: IdSchema, role: RoleSchema, targetPerHead: QtySchema.positive(), bonusPerHeadVnd: MoneyVndSchema,
    requiresManager: z.boolean(),
  })).max(100),
  retentionPlans: z.array(z.strictObject({
    id: IdSchema, role: RoleSchema, weeklyCostPerHeadVnd: MoneyVndSchema, churnReductionBps: BpsSchema,
  })).max(100),
  churnBpsByRole: z.strictObject({ sales: BpsSchema, warehouse: BpsSchema, admin: BpsSchema }),
  capacityBonusCapBps: BpsSchema.max(6000),
  // §3.3 leaves C-level economics to measure; optional pinned profiles, never invented defaults.
  executiveProfiles: z.array(z.strictObject({
    id: IdSchema, title: ExecutiveTitleSchema, role: RoleSchema,
    hireCostVnd: MoneyVndSchema, hireDelayDays: SimulationDaySchema, weeklyWageVnd: MoneyVndSchema,
    capacityBonusBps: BpsSchema, allowedActions: z.array(AutomationActionSchema).max(2),
  }).refine(row => new Set(row.allowedActions).size === row.allowedActions.length, 'Duplicate executive action')).max(4).optional(),
}).superRefine((content, ctx) => {
  if (content.executiveProfiles && (new Set(content.executiveProfiles.map(row => row.id)).size !== content.executiveProfiles.length
    || new Set(content.executiveProfiles.map(row => row.title)).size !== content.executiveProfiles.length)) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate executive profile or title' })
  }
  for (const rows of [content.expertProfiles, content.trainingPrograms, content.managerRules, content.kpiPlans, content.retentionPlans]) {
    if (new Set(rows.map(row => row.id)).size !== rows.length) ctx.addIssue({ code: 'custom', message: 'Duplicate HRMS advanced content id' })
  }
})
const WagePolicySchema = z.strictObject({
  regionId: RegionIdSchema, role: RoleSchema, weeklyVnd: MoneyVndSchema,
})
export const HrmsStateSchema = z.strictObject({
  companyId: CompanyIdSchema, groups: z.array(GroupSchema).max(3 * MAX_COMMAND_HEADCOUNT), wagePolicies: z.array(WagePolicySchema).max(15),
  advanced: AdvancedStateSchema.optional(), leadership: LeadershipSchema.optional(),
}).superRefine((state, ctx) => {
  const keys = state.wagePolicies.map(row => `${row.regionId}:${row.role}`)
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Duplicate wage policy' })
  for (const role of RoleSchema.options) {
    const count = state.groups.filter(row => row.role === role).reduce((sum, row) => sum + BigInt(row.headcount), 0n)
    if (count > BigInt(MAX_COMMAND_HEADCOUNT)) ctx.addIssue({ code: 'custom', message: 'Role headcount exceeds capacity' })
  }
  if (state.groups.reduce((sum, row) => sum + BigInt(row.headcount) * (BigInt(row.weeklyWageVnd) + BigInt(row.manager?.weeklyAllowanceVnd ?? 0)), 0n) > BigInt(Number.MAX_SAFE_INTEGER)) {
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
const ExpertSchema = z.strictObject({ type: z.literal('HIRE_EXPERT'), regionId: RegionIdSchema, profileId: IdSchema })
const TrainSchema = z.strictObject({
  type: z.literal('TRAIN_STAFF'), regionId: RegionIdSchema, programId: IdSchema,
  count: QtySchema.positive().max(MAX_COMMAND_HEADCOUNT),
})
const AppointSchema = z.strictObject({ type: z.literal('APPOINT_MANAGER'), regionId: RegionIdSchema, ruleId: IdSchema })
const KpiSchema = z.strictObject({ type: z.literal('SET_KPI'), regionId: RegionIdSchema, role: RoleSchema, planId: IdSchema.nullable() })
const RetentionSchema = KpiSchema.extend({ type: z.literal('SET_RETENTION') })
const ExecutiveHireSchema = z.strictObject({ type: z.literal('HIRE_EXECUTIVE'), regionId: RegionIdSchema, profileId: IdSchema })
const BudgetSchema = z.strictObject({ type: z.literal('SET_HRMS_BUDGET'), weeklyVnd: MoneyVndSchema.nullable() })
const AutoHireSchema = z.strictObject({
  type: z.literal('SET_AUTO_HIRE'), regionId: RegionIdSchema, role: RoleSchema, policy: AutoHirePolicySchema.nullable(),
})
const AutoAllocationSchema = z.strictObject({ type: z.literal('SET_AUTO_ALLOCATION'), role: RoleSchema, policy: AllocationPolicySchema.nullable() })
const DelegationSchema = z.strictObject({ type: z.literal('SET_HRMS_DELEGATION'), title: ExecutiveTitleSchema, scope: DelegationScopeSchema.nullable() })
const LeadershipCommandSchema = z.discriminatedUnion('type', [ExecutiveHireSchema, BudgetSchema, AutoHireSchema, AutoAllocationSchema, DelegationSchema])
export const HrmsCommandSchema = z.discriminatedUnion('type', [
  HireSchema, LayoffSchema, WageSchema, TransferSchema, ExpertSchema, TrainSchema, AppointSchema, KpiSchema, RetentionSchema,
  ...LeadershipCommandSchema.options,
])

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
  activeHrmsStars: TechStarsSchema.nullable(), advancedContent: HrmsAdvancedContentSchema.optional(),
})
const DraftSchema = ContextSchema.extend({
  round: RoundSchema, phase: PhaseSchema,
  // Non-payroll commitments only; this module reserves the resulting workforce's payroll separately.
  reservedCashVnd: MoneyVndSchema, commands: z.array(HrmsCommandSchema).max(50),
  // Prior transitions in this weekly lock already paid cash, but still consume the personnel budget.
  weeklySpentVnd: MoneyVndSchema.optional(),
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
  advancedCosts?: { expertHiringVnd: number; trainingVnd: number; managerAppointmentVnd: number; executiveHiringVnd?: number }
  policyReservedVnd?: number
  entries?: LedgerEntry[]
}

function sortBy<T>(rows: T[], key: (row: T) => string): void {
  rows.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
}
function canonicalHrmsState(state: HrmsState): HrmsState {
  const scope = (row: { regionId: string; role: string }) => `${row.regionId}:${row.role}`
  const dayKey = (day: number) => String(day).padStart(5, '0')
  sortBy(state.wagePolicies, scope)
  if (state.advanced) {
    sortBy(state.advanced.policies, row => `${row.kind}:${scope(row)}:${dayKey(row.effectiveDay)}`)
    sortBy(state.advanced.churnRemainders, scope)
  }
  const leadership = state.leadership
  if (leadership) {
    leadership.budgets.sort((a, b) => a.effectiveDay - b.effectiveDay)
    sortBy(leadership.autoHire, row => `${scope(row)}:${dayKey(row.effectiveDay)}`)
    sortBy(leadership.allocations, row => `${row.role}:${dayKey(row.effectiveDay)}`)
    sortBy(leadership.delegations, row => `${row.title}:${dayKey(row.effectiveDay)}`)
    for (const row of leadership.allocations) {
      if (row.policy) sortBy(row.policy.targets, target => target.regionId)
    }
    for (const row of leadership.delegations) {
      if (row.scope) {
        row.scope.regionIds.sort()
        row.scope.roles.sort()
        row.scope.actions.sort()
      }
    }
  }
  return state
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
  const advanced = input.state.advanced
  if ((advanced || input.state.groups.some(row => row.expertProfileId || row.capacityBonusBps !== undefined || row.manager || row.training))
    && !input.advancedContent) throw new Error('HRMS advanced content required')
  const executives = input.state.groups.filter(row => row.executiveProfileId).map(row => {
    const profile = input.advancedContent?.executiveProfiles?.find(profile => profile.id === row.executiveProfileId && profile.role === row.role)
    if (!profile) throw new Error('Unknown HRMS executive profile')
    return profile.title
  })
  if (new Set(executives).size !== executives.length) throw new Error('Only one executive per title')
  const leadership = input.state.leadership
  const leadershipRegions = [
    ...(leadership?.autoHire.map(row => row.regionId) ?? []),
    ...(leadership?.allocations.flatMap(row => row.policy?.targets.map(target => target.regionId) ?? []) ?? []),
    ...(leadership?.delegations.flatMap(row => row.scope?.regionIds ?? []) ?? []),
  ]
  if (leadershipRegions.some(id => !input.operatingRegionIds.includes(id))) throw new Error('HRMS region is not operated by the company')
  for (const [rows, action] of [[leadership?.autoHire ?? [], 'HIRE'], [leadership?.allocations ?? [], 'TRANSFER_STAFF']] as const) {
    for (const row of rows) {
      const title = row.policy?.executiveTitle
      if (title != null && !input.advancedContent?.executiveProfiles?.some(profile => profile.title === title && profile.allowedActions.includes(action))) {
        throw new Error('Executive profile does not permit automated action')
      }
    }
  }
  for (const delegation of leadership?.delegations ?? []) {
    const profile = input.advancedContent?.executiveProfiles?.find(row => row.title === delegation.title)
    if (delegation.scope && (!profile || delegation.scope.actions.some(action => !profile.allowedActions.includes(action)))) {
      throw new Error('Executive profile does not permit delegated action')
    }
  }
  for (const group of input.state.groups) {
    if (group.expertProfileId && !input.advancedContent?.expertProfiles.some(row => row.id === group.expertProfileId && row.role === group.role)) {
      throw new Error('Unknown HRMS expert profile')
    }
  }
  for (const policy of advanced?.policies ?? []) {
    const plans = policy.kind === 'KPI' ? input.advancedContent!.kpiPlans : input.advancedContent!.retentionPlans
    if (policy.ruleId !== null && !plans.some(row => row.id === policy.ruleId && row.role === policy.role)) throw new Error('Unknown HRMS policy plan')
  }
  const managers = input.state.groups.filter(row => row.manager).map(row => `${row.regionId}:${row.role}`)
  if (new Set(managers).size !== managers.length) throw new Error('Only one manager per department')
  for (const row of [...input.state.groups, ...input.state.wagePolicies, ...input.regionLimits,
    ...(advanced?.policies ?? []), ...(advanced?.churnRemainders ?? [])]) {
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

type Group = HrmsState['groups'][number]
type AdvancedCommand = z.infer<typeof ExpertSchema | typeof TrainSchema | typeof AppointSchema | typeof KpiSchema | typeof RetentionSchema>

function advancedState(state: HrmsState): NonNullable<HrmsState['advanced']> {
  return state.advanced ??= { policies: [], churnRemainders: [], lastSettledWeek: 0 }
}

function leadershipState(state: HrmsState): NonNullable<HrmsState['leadership']> {
  return state.leadership ??= { budgets: [], autoHire: [], allocations: [], delegations: [], lastAutomatedWeek: 0 }
}

function suspendHrmsAutomation(state: HrmsState, day: number): void {
  const leadership = state.leadership
  if (!leadership) return
  // Keep past decisions, but cancel scheduled policies too so restoration cannot revive them.
  for (const row of [...leadership.autoHire]) {
    if (!row.policy) continue
    if (row.effectiveDay >= day) row.policy = null
    else if (!leadership.autoHire.some(other => other.regionId === row.regionId && other.role === row.role && other.effectiveDay === day)) {
      leadership.autoHire.push({ ...row, effectiveDay: day, policy: null })
    }
  }
  for (const row of [...leadership.allocations]) {
    if (!row.policy) continue
    if (row.effectiveDay >= day) row.policy = null
    else if (!leadership.allocations.some(other => other.role === row.role && other.effectiveDay === day)) {
      leadership.allocations.push({ ...row, effectiveDay: day, policy: null })
    }
  }
  for (const row of [...leadership.delegations]) {
    if (!row.scope) continue
    if (row.effectiveDay >= day) row.scope = null
    else if (!leadership.delegations.some(other => other.title === row.title && other.effectiveDay === day)) {
      leadership.delegations.push({ ...row, effectiveDay: day, scope: null })
    }
  }
}

function latest<T extends { effectiveDay: number }>(rows: T[], day: number): T | undefined {
  return rows.filter(row => row.effectiveDay <= day).sort((a, b) => b.effectiveDay - a.effectiveDay)[0]
}

function applyLeadershipCommand(input: HrmsDraftInput, command: z.infer<typeof LeadershipCommandSchema>, day: number): number {
  if (input.activeHrmsStars !== 3) throw new Error('HRMS 3 stars required')
  const effectiveDay = SimulationDaySchema.parse(day + 7)
  if ('regionId' in command && !input.operatingRegionIds.includes(command.regionId)) throw new Error('HRMS region is not operated by the company')
  if (command.type === 'HIRE_EXECUTIVE') {
    const profile = input.advancedContent?.executiveProfiles?.find(row => row.id === command.profileId)
    if (!profile) throw new Error('Unknown HRMS executive profile; pinned content required')
    if (input.state.groups.some(group => input.advancedContent!.executiveProfiles!.find(row => row.id === group.executiveProfileId)?.title === profile.title)) {
      throw new Error('Only one executive per title')
    }
    const eta = SimulationDaySchema.parse(effectiveDay + profile.hireDelayDays)
    const wage = input.state.wagePolicies.find(row => row.regionId === command.regionId && row.role === profile.role)
    input.state.groups.push({
      regionId: command.regionId, role: profile.role, headcount: 1, executiveProfileId: profile.id,
      capacityBonusBps: profile.capacityBonusBps, weeklyWageVnd: wage?.weeklyVnd ?? profile.weeklyWageVnd,
      effectiveDay: eta, payrollFromDay: eta,
    })
    if (!input.state.advanced) advancedState(input.state).lastSettledWeek = input.round - 1
    return profile.hireCostVnd
  }
  const state = leadershipState(input.state)
  if (command.type === 'SET_HRMS_BUDGET') {
    state.budgets = state.budgets.filter(row => row.effectiveDay !== effectiveDay)
    state.budgets.push({ effectiveDay, weeklyVnd: command.weeklyVnd })
  } else if (command.type === 'SET_AUTO_HIRE') {
    state.autoHire = state.autoHire.filter(row => row.regionId !== command.regionId || row.role !== command.role || row.effectiveDay !== effectiveDay)
    state.autoHire.push({ regionId: command.regionId, role: command.role, policy: command.policy, effectiveDay })
  } else if (command.type === 'SET_AUTO_ALLOCATION') {
    state.allocations = state.allocations.filter(row => row.role !== command.role || row.effectiveDay !== effectiveDay)
    state.allocations.push({ role: command.role, policy: command.policy, effectiveDay })
  } else {
    const profile = input.advancedContent?.executiveProfiles?.find(row => row.title === command.title)
    if (command.scope && (!profile || command.scope.actions.some(action => !profile.allowedActions.includes(action)))) {
      throw new Error('Executive profile does not permit delegated action')
    }
    state.delegations = state.delegations.filter(row => row.title !== command.title || row.effectiveDay !== effectiveDay)
    state.delegations.push({ title: command.title, scope: command.scope, effectiveDay })
  }
  return 0
}

function inTraining(group: Group, day: number): boolean {
  return !!group.training && group.training.startDay <= day && day < group.training.endDay
}

function managerBonus(groups: Group[], day: number): number {
  return groups.find(row => row.manager && row.effectiveDay <= day && row.manager.effectiveDay <= day && !inTraining(row, day))
    ?.manager?.teamCapacityBonusBps ?? 0
}

function weeklyWage(group: Group, day: number): bigint {
  return BigInt(group.weeklyWageVnd) + BigInt(group.manager && group.manager.effectiveDay <= day ? group.manager.weeklyAllowanceVnd : 0)
}

function policyAt(state: HrmsState, kind: 'KPI' | 'RETENTION', regionId: string, role: Group['role'], day: number) {
  return state.advanced?.policies.filter(row => row.kind === kind && row.regionId === regionId && row.role === role && row.effectiveDay <= day)
    .sort((a, b) => b.effectiveDay - a.effectiveDay)[0]?.ruleId ?? null
}

function hrmsPosting(companyId: string, week: number, cause: string, amounts: Partial<Record<'hiring' | 'wages' | 'severance' | 'logistics', number>>, unpaidVnd = 0): LedgerEntry[] {
  const lines = Object.entries(amounts).filter(([, amount]) => amount > 0).map(([account, debit]) => ({ account, debit, credit: 0 }))
  if (!lines.length) return []
  const total = checked(lines.reduce((sum, row) => sum + BigInt(row.debit), 0n))
  const paid = checked(BigInt(total) - BigInt(unpaidVnd))
  return [LedgerEntrySchema.parse({
    companyId, txId: `hrms_${cause}_${companyId}_w${week}`, week, day: cause === 'lock' ? 1 : 7, cause: `hrms.${cause}`,
    lines: [...lines, ...(paid ? [{ account: 'cash', debit: 0, credit: paid }] : []),
      ...(unpaidVnd ? [{ account: 'payable', debit: 0, credit: unpaidVnd }] : [])],
  })]
}

function applyAdvancedCommand(input: HrmsDraftInput, command: AdvancedCommand, day: number) {
  if ((input.activeHrmsStars ?? 0) < 2) throw new Error('HRMS 2 stars required')
  const content = input.advancedContent
  if (!content) throw new Error('HRMS advanced content required')
  const { state } = input
  if (!input.operatingRegionIds.includes(command.regionId)) throw new Error('HRMS region is not operated by the company')
  const effectiveDay = SimulationDaySchema.parse(day + 7)
  const costs = { expertHiringVnd: 0, trainingVnd: 0, managerAppointmentVnd: 0 }
  if (!state.advanced) advancedState(state).lastSettledWeek = input.round - 1
  if (command.type === 'HIRE_EXPERT') {
    const profile = content.expertProfiles.find(row => row.id === command.profileId)
    if (!profile) throw new Error('Unknown HRMS expert profile')
    const eta = SimulationDaySchema.parse(effectiveDay + profile.hireDelayDays)
    const policy = state.wagePolicies.find(row => row.regionId === command.regionId && row.role === profile.role)
    state.groups.push({
      regionId: command.regionId, role: profile.role, headcount: 1, expertProfileId: profile.id,
      capacityBonusBps: profile.capacityBonusBps, weeklyWageVnd: policy?.weeklyVnd ?? profile.weeklyWageVnd,
      effectiveDay: eta, payrollFromDay: eta,
    })
    costs.expertHiringVnd = profile.hireCostVnd
  } else if (command.type === 'SET_KPI' || command.type === 'SET_RETENTION') {
    const plans = command.type === 'SET_KPI' ? content.kpiPlans : content.retentionPlans
    const plan = plans.find(row => row.id === command.planId && row.role === command.role)
    if (command.planId !== null && !plan) throw new Error('Unknown HRMS policy plan')
    if (plan && 'requiresManager' in plan && plan.requiresManager && !state.groups.some(row =>
      row.regionId === command.regionId && row.role === command.role && row.manager
      && row.effectiveDay <= day && row.manager.effectiveDay <= day && !inTraining(row, day))) throw new Error('Active department manager required')
    const kind = command.type === 'SET_KPI' ? 'KPI' : 'RETENTION'
    state.advanced!.policies = state.advanced!.policies.filter(row => row.kind !== kind || row.regionId !== command.regionId
      || row.role !== command.role || row.effectiveDay !== effectiveDay)
    state.advanced!.policies.push({ kind, regionId: command.regionId, role: command.role, ruleId: command.planId, effectiveDay })
  } else {
    const rule = command.type === 'TRAIN_STAFF'
      ? content.trainingPrograms.find(row => row.id === command.programId)
      : content.managerRules.find(row => row.id === command.ruleId)
    if (!rule) throw new Error('Unknown HRMS training or manager rule')
    const department = state.groups.filter(row => row.regionId === command.regionId && row.role === rule.role)
    if ('requiresManager' in rule && rule.requiresManager && !department.some(row => row.manager
      && row.effectiveDay <= day && row.manager.effectiveDay <= day && !inTraining(row, day))) throw new Error('Active department manager required')
    if (command.type === 'APPOINT_MANAGER' && department.some(row => row.manager)) throw new Error('Only one manager per department')
    let remaining = command.type === 'TRAIN_STAFF' ? command.count : 1
    const selected: Group[] = []
    for (const group of department) {
      if (!remaining || group.effectiveDay > day || group.manager || group.executiveProfileId || (rule.requiresExpert && !group.expertProfileId)
        || (group.training && group.training.endDay > day)) continue
      const count = Math.min(remaining, group.headcount)
      const split = { ...group, headcount: count }
      if ('durationDays' in rule) {
        split.capacityBonusBps = Math.max(group.capacityBonusBps ?? 0, group.training?.capacityBonusBps ?? 0)
        split.training = { startDay: effectiveDay, endDay: SimulationDaySchema.parse(effectiveDay + rule.durationDays), capacityBonusBps: rule.capacityBonusBps }
      } else {
        split.manager = { effectiveDay, weeklyAllowanceVnd: rule.weeklyAllowanceVnd, teamCapacityBonusBps: rule.teamCapacityBonusBps }
      }
      selected.push(split)
      group.headcount -= count
      remaining -= count
    }
    if (remaining) throw new Error('Insufficient eligible active workforce')
    state.groups = [...state.groups.filter(row => row.headcount > 0), ...selected]
    if ('costPerHeadVnd' in rule && command.type === 'TRAIN_STAFF') costs.trainingVnd = checked(BigInt(rule.costPerHeadVnd) * BigInt(command.count))
    else if ('appointmentCostVnd' in rule) costs.managerAppointmentVnd = rule.appointmentCostVnd
  }
  return costs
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
  return applyDraft(raw, Infinity)
}

const AutomationDraftSchema = DraftSchema.extend({ commands: z.array(HrmsCommandSchema).max(100) })

function applyDraft(raw: HrmsDraftInput, automatedFrom: number): HrmsDraftResult {
  const input = (automatedFrom === Infinity ? DraftSchema : AutomationDraftSchema).parse(raw)
  checkContext(input)
  if (input.phase !== 'PREPARE') throw new Error('HRMS commands require PREPARE')
  if (input.reservedCashVnd > input.company.cash) throw new Error('Reserved cash exceeds company cash')
  const state = input.state
  const day = (input.round - 1) * 7 + 1
  if (input.activeHrmsStars !== 3) suspendHrmsAutomation(state, day)
  if (state.advanced && state.advanced.lastSettledWeek !== input.round - 1) throw new Error('HRMS draft must follow the last settled week')
  let hiringVnd = 0n, transferVnd = 0n, severanceVnd = 0n
  let expertHiringVnd = 0n, trainingVnd = 0n, managerAppointmentVnd = 0n, executiveHiringVnd = 0n
  for (const [commandIndex, command] of input.commands.entries()) {
    if (command.type === 'HIRE_EXECUTIVE' || command.type === 'SET_HRMS_BUDGET' || command.type === 'SET_AUTO_HIRE'
      || command.type === 'SET_AUTO_ALLOCATION' || command.type === 'SET_HRMS_DELEGATION') {
      executiveHiringVnd += BigInt(applyLeadershipCommand(input, command, day))
      checkCapacity(state, input.regionLimits)
      continue
    }
    if (command.type === 'HIRE_EXPERT' || command.type === 'TRAIN_STAFF' || command.type === 'APPOINT_MANAGER'
      || command.type === 'SET_KPI' || command.type === 'SET_RETENTION') {
      const costs = applyAdvancedCommand(input, command, day)
      expertHiringVnd += BigInt(costs.expertHiringVnd)
      trainingVnd += BigInt(costs.trainingVnd)
      managerAppointmentVnd += BigInt(costs.managerAppointmentVnd)
      checkCapacity(state, input.regionLimits)
      continue
    }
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
        if (!remaining || group.regionId !== regionId || group.role !== command.role || group.effectiveDay > day || inTraining(group, day)) continue
        if (commandIndex >= automatedFrom && !allocatable(group, day)) continue
        const count = Math.min(remaining, group.headcount)
        group.headcount -= count
        remaining -= count
        if (command.type === 'TRANSFER_STAFF') {
          if (group.training && group.training.endDay > day) throw new Error('Cannot transfer staff committed to training')
          const transferred = { ...group, headcount: count, regionId: command.toRegionId,
            effectiveDay: SimulationDaySchema.parse(day + rule.transferDelayDays) }
          if (transferred.training) {
            transferred.capacityBonusBps = Math.max(transferred.capacityBonusBps ?? 0, transferred.training.capacityBonusBps)
            delete transferred.training
          }
          moved.push(transferred)
        }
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
    .reduce((sum, row) => sum + BigInt(row.headcount) * weeklyWage(row, day + 6), 0n))
  const policyReserve = input.advancedContent ? policyCosts(input, day, undefined) : { bonusVnd: 0, retentionVnd: 0 }
  const chargedVnd = checked(hiringVnd + transferVnd + severanceVnd + expertHiringVnd + trainingVnd + managerAppointmentVnd + executiveHiringVnd)
  const required = checked(BigInt(chargedVnd) + BigInt(payrollReservedVnd) + BigInt(policyReserve.bonusVnd)
    + BigInt(policyReserve.retentionVnd) + BigInt(input.reservedCashVnd))
  if (input.commands.length > 0 && required > input.company.cash) throw new Error('Insufficient cash after HRMS costs, payroll and commitments')
  const budget = latest(state.leadership?.budgets ?? [], day)?.weeklyVnd
  if (budget != null && input.commands.some(command => !command.type.startsWith('SET_AUTO_')
    && command.type !== 'SET_HRMS_BUDGET' && command.type !== 'SET_HRMS_DELEGATION')
    && checked(BigInt(personnelCommitment(input, chargedVnd, day)) + BigInt(input.weeklySpentVnd ?? 0)) > budget) throw new Error('HRMS personnel budget exceeded')
  checkContext(input)
  return {
    state: canonicalHrmsState(HrmsStateSchema.parse(state)), cashVnd: input.company.cash - chargedVnd, chargedVnd,
    hiringVnd: checked(hiringVnd), transferVnd: checked(transferVnd), severanceVnd: checked(severanceVnd), payrollReservedVnd,
    ...(input.advancedContent || state.leadership ? {
      advancedCosts: { expertHiringVnd: checked(expertHiringVnd), trainingVnd: checked(trainingVnd), managerAppointmentVnd: checked(managerAppointmentVnd),
        ...(input.advancedContent?.executiveProfiles ? { executiveHiringVnd: checked(executiveHiringVnd) } : {}) },
      policyReservedVnd: checked(BigInt(policyReserve.bonusVnd) + BigInt(policyReserve.retentionVnd)),
      entries: hrmsPosting(state.companyId, input.round, 'lock', {
        hiring: checked(hiringVnd + expertHiringVnd + executiveHiringVnd), logistics: checked(transferVnd), severance: checked(severanceVnd),
        wages: checked(trainingVnd + managerAppointmentVnd),
      }),
    } : {}),
  }
}

// Budget includes committed pending wages and allowances, not just this week's activation window.
function personnelCommitment(input: HrmsContext, chargedVnd: number, day: number): number {
  const payroll = input.state.groups.reduce((sum, row) => sum + BigInt(row.headcount)
    * (BigInt(row.weeklyWageVnd) + BigInt(row.manager?.weeklyAllowanceVnd ?? 0)), 0n)
  const policy = input.advancedContent ? [day, day + 7].map(at => policyCosts(input, at, undefined)) : []
  const reserve = policy.reduce((max, row) => Math.max(max, checked(BigInt(row.bonusVnd) + BigInt(row.retentionVnd))), 0)
  return checked(BigInt(chargedVnd) + payroll + BigInt(reserve))
}

function allocatable(group: Group, day: number): boolean {
  return group.effectiveDay <= day && !group.manager && !group.expertProfileId && !group.executiveProfileId
    && (!group.training || group.training.endDay <= day)
}

type AutomatedCommand = z.infer<typeof HireSchema | typeof TransferSchema>

/** Lock replacement: manual draft first, then opted-in allocation/hiring; persist its combined result once. */
export function applyHrmsAutomation(raw: HrmsDraftInput): HrmsDraftResult & { automatedCommands: AutomatedCommand[] } {
  const input = DraftSchema.parse(raw)
  let result = applyHrmsDraft(input)
  const commands: AutomatedCommand[] = []
  const day = (input.round - 1) * 7 + 1
  const leadership = result.state.leadership
  if (input.activeHrmsStars !== 3 || !leadership) return { ...result, automatedCommands: commands }
  if (leadership.lastAutomatedWeek >= input.round) throw new Error('HRMS automation runs once per week')
  const spent = new Map<string, number>()
  const budget = latest(leadership.budgets, day)?.weeklyVnd

  function scopeFor(title: z.infer<typeof ExecutiveTitleSchema> | null, action: z.infer<typeof AutomationActionSchema>, role: Group['role'], regionIds: string[]) {
    if (title === null) return { maxWeeklySpendVnd: Number.MAX_SAFE_INTEGER }
    const scope = latest(leadership!.delegations.filter(row => row.title === title), day)?.scope
    const profile = input.advancedContent?.executiveProfiles?.find(row => row.title === title)
    const executive = result.state.groups.find(row => row.executiveProfileId === profile?.id
      && row.executiveProfileId !== undefined && row.effectiveDay <= day && !inTraining(row, day))
    if (!scope || !profile?.allowedActions.includes(action) || !executive || !scope.actions.includes(action)
      || !scope.roles.includes(role) || regionIds.some(id => !scope.regionIds.includes(id))) return undefined
    return scope
  }

  function count(regionId: string, role: Group['role']): number {
    return result.state.groups.filter(row => row.regionId === regionId && row.role === role).reduce((sum, row) => sum + row.headcount, 0)
  }

  function attempt(command: AutomatedCommand, title: z.infer<typeof ExecutiveTitleSchema> | null): number {
    const regions = command.type === 'HIRE' ? [command.regionId!] : [command.fromRegionId, command.toRegionId]
    const scope = scopeFor(title, command.type, command.role, regions)
    if (!scope) return 0
    const destination = regions.at(-1)!
    const regionalRoom = input.regionLimits.find(row => row.regionId === destination && row.role === command.role)!.maxHeadcount - count(destination, command.role)
    const globalRoom = MAX_COMMAND_HEADCOUNT - result.state.groups.filter(row => row.role === command.role).reduce((sum, row) => sum + row.headcount, 0)
    let low = 0, high = Math.min(command.count, Math.max(0, regionalRoom), command.type === 'HIRE' ? Math.max(0, globalRoom) : MAX_COMMAND_HEADCOUNT)
    let accepted: HrmsDraftResult | undefined
    // Find the largest affordable batch without a per-employee loop or discarding a partially affordable policy.
    while (low < high) {
      const amount = Math.ceil((low + high) / 2)
      let candidate: HrmsDraftResult
      try {
        candidate = applyDraft({ ...input, commands: [...input.commands, ...commands, { ...command, count: amount }] }, input.commands.length)
      } catch (error) {
        if (!(error instanceof Error) || (!error.message.startsWith('Insufficient cash') && error.message !== 'HRMS personnel budget exceeded')) throw error
        high = amount - 1
        continue
      }
      const commitment = personnelCommitment({ ...input, state: candidate.state }, candidate.chargedVnd, day)
      const current = personnelCommitment({ ...input, state: result.state }, result.chargedVnd, day)
      const extra = Math.max(0, commitment - current)
      const used = title === null ? 0 : spent.get(title) ?? 0
      if ((budget != null && BigInt(commitment) + BigInt(input.weeklySpentVnd ?? 0) > BigInt(budget)) || commitment > input.company.cash - input.reservedCashVnd
        || BigInt(used) + BigInt(extra) > BigInt(scope.maxWeeklySpendVnd)) {
        high = amount - 1
      } else {
        low = amount
        accepted = candidate
      }
    }
    if (accepted && low > 0) {
      const extra = Math.max(0, personnelCommitment({ ...input, state: accepted.state }, accepted.chargedVnd, day)
        - personnelCommitment({ ...input, state: result.state }, result.chargedVnd, day))
      if (title !== null) spent.set(title, checked(BigInt(spent.get(title) ?? 0) + BigInt(extra)))
      result = accepted
      commands.push({ ...command, count: low })
    }
    return low
  }

  // Stable role/region order; transfer existing surplus first, then hire only the remaining deficit.
  const regions = [...input.operatingRegionIds].sort()
  for (const role of RoleSchema.options) {
    const policy = latest(leadership.allocations.filter(row => row.role === role), day)?.policy
    if (!policy) continue
    let remaining = policy.maxTransfersPerWeek
    const targets = [...policy.targets].sort((a, b) => a.regionId < b.regionId ? -1 : a.regionId > b.regionId ? 1 : 0)
    for (const target of targets) {
      for (const source of targets) {
        if (!remaining || source.regionId === target.regionId) continue
        const available = result.state.groups.filter(row => row.regionId === source.regionId && row.role === role && allocatable(row, day))
          .reduce((sum, row) => sum + row.headcount, 0)
        const amount = Math.min(remaining, available, Math.max(0, count(source.regionId, role) - source.targetHeadcount),
          Math.max(0, target.targetHeadcount - count(target.regionId, role)))
        if (amount > 0) remaining -= attempt({ type: 'TRANSFER_STAFF', role, fromRegionId: source.regionId, toRegionId: target.regionId, count: amount }, policy.executiveTitle)
      }
    }
  }
  for (const regionId of regions) {
    for (const role of RoleSchema.options) {
      const policy = latest(leadership.autoHire.filter(row => row.regionId === regionId && row.role === role), day)?.policy
      if (!policy) continue
      const amount = Math.min(policy.maxHiresPerWeek, Math.max(0, policy.targetHeadcount - count(regionId, role)))
      if (amount > 0) attempt({ type: 'HIRE', role, regionId, count: amount }, policy.executiveTitle)
    }
  }
  result.state.leadership!.lastAutomatedWeek = input.round
  return { ...result, automatedCommands: commands }
}

/** No license/wage buff: only explicitly hired skills, completed training and active management affect capacity. */
export function getHrmsProductivity(raw: HrmsContext, atDay: number): {
  regionId: Content['regions'][number]['id']
  role: Content['roles'][number]['role']
  activeHeadcount: number
  pendingHeadcount: number
  trainingHeadcount?: number
  dailyCapacity: number
  weeklyWagesVnd: number
}[] {
  const input = ContextSchema.parse(raw)
  checkContext(input)
  const day = SimulationDaySchema.parse(atDay)
  if (input.activeHrmsStars === null) throw new Error('HRMS 1 star required for department productivity')
  return input.operatingRegionIds.flatMap(regionId => input.roles.map(role => {
    const groups = input.state.groups.filter(row => row.regionId === regionId && row.role === role.role)
    const active = groups.filter(row => row.effectiveDay <= day && !inTraining(row, day))
    const activeHeadcount = checked(active.reduce((sum, row) => sum + BigInt(row.headcount), 0n))
    const teamBonus = managerBonus(groups, day)
    const capacity = active.reduce((sum, row) => {
      const skill = Math.max(row.capacityBonusBps ?? 0, row.training && row.training.endDay <= day ? row.training.capacityBonusBps : 0)
      const bonus = Math.min(input.advancedContent?.capacityBonusCapBps ?? 0, skill + teamBonus)
      return sum + BigInt(row.headcount) * BigInt(role.dailyCapacity) * BigInt(10_000 + bonus)
    }, 0n) / 10_000n
    return {
      regionId, role: role.role, activeHeadcount,
      pendingHeadcount: checked(groups.filter(row => row.effectiveDay > day).reduce((sum, row) => sum + BigInt(row.headcount), 0n)),
      ...(input.advancedContent ? { trainingHeadcount: checked(groups.filter(row => inTraining(row, day)).reduce((sum, row) => sum + BigInt(row.headcount), 0n)) } : {}),
      dailyCapacity: checked(capacity),
      weeklyWagesVnd: checked(groups.filter(row => row.payrollFromDay <= day)
        .reduce((sum, row) => sum + BigInt(row.headcount) * weeklyWage(row, day), 0n)),
    }
  }))
}

const ObservationSchema = z.strictObject({ regionId: RegionIdSchema, role: RoleSchema, completedUnits: QtySchema })
const SettlementSchema = ContextSchema.extend({
  week: RoundSchema, reservedCashVnd: MoneyVndSchema,
  // Authoritative completed work from this week's resolver, never a client estimate or revenue multiplier.
  observations: z.array(ObservationSchema).max(15),
})
export type HrmsWeekInput = z.infer<typeof SettlementSchema>

function policyCosts(input: HrmsContext, day: number, observations: HrmsWeekInput['observations'] | undefined) {
  let bonus = 0n, retention = 0n
  const content = input.advancedContent!
  for (const regionId of input.operatingRegionIds) {
    for (const role of RoleSchema.options) {
      const groups = input.state.groups.filter(row => row.regionId === regionId && row.role === role)
      const active = groups.filter(row => row.effectiveDay <= day && !inTraining(row, day))
      const count = active.reduce((sum, row) => sum + BigInt(row.headcount), 0n)
      const kpiId = policyAt(input.state, 'KPI', regionId, role, day)
      const kpi = content.kpiPlans.find(row => row.id === kpiId)
      if (kpi && count > 0n && (!kpi.requiresManager || groups.some(row => row.manager
        && row.effectiveDay <= day && row.manager.effectiveDay <= day && !inTraining(row, day)))) {
        const observation = observations?.find(row => row.regionId === regionId && row.role === role)
        if (observations && !observation) throw new Error('Missing authoritative KPI observation')
        if (!observations || BigInt(observation!.completedUnits) >= BigInt(kpi.targetPerHead) * count) bonus += count * BigInt(kpi.bonusPerHeadVnd)
      }
      const retentionId = policyAt(input.state, 'RETENTION', regionId, role, day)
      const plan = content.retentionPlans.find(row => row.id === retentionId)
      if (plan) retention += groups.filter(row => row.payrollFromDay <= day)
        .reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(plan.weeklyCostPerHeadVnd), 0n)
    }
  }
  return { bonusVnd: checked(bonus), retentionVnd: checked(retention) }
}

/** Opt-in payroll replacement: persist state, cash, payables and postings atomically; never also run legacy payroll. */
export function settleHrmsWeek(raw: HrmsWeekInput): {
  state: HrmsState; cashVnd: number; chargedVnd: number; payrollVnd: number; unpaidPayrollVnd: number; bonusVnd: number; retentionVnd: number
  departures: { regionId: string; role: Group['role']; count: number }[]; entries: LedgerEntry[]; payables: Payable[]
} {
  const input = SettlementSchema.parse(raw)
  checkContext(input)
  const content = input.advancedContent
  if (!content) throw new Error('HRMS advanced content required')
  const { state, week } = input
  if (!state.advanced) advancedState(state).lastSettledWeek = week - 1
  const advanced = state.advanced!
  if (advanced.lastSettledWeek !== week - 1) throw new Error('HRMS settlement must be sequential and once per week')
  const day = (week - 1) * 7 + 1
  if (input.activeHrmsStars !== 3) suspendHrmsAutomation(state, day)
  const payrollVnd = checked(state.groups.filter(row => row.payrollFromDay <= day + 6)
    .reduce((sum, row) => sum + BigInt(row.headcount) * weeklyWage(row, day + 6), 0n))
  const costs = policyCosts(input, day, input.observations)
  const available = Math.max(0, input.company.cash - input.reservedCashVnd)
  const paidPayrollVnd = Math.min(payrollVnd, available)
  const unpaidPayrollVnd = payrollVnd - paidPayrollVnd
  // Fund each discretionary bucket in full after payroll, KPI before retention; unfunded retention grants no protection.
  const bonusVnd = costs.bonusVnd <= available - paidPayrollVnd ? costs.bonusVnd : 0
  const retentionVnd = costs.retentionVnd <= available - paidPayrollVnd - bonusVnd ? costs.retentionVnd : 0
  const chargedVnd = checked(BigInt(paidPayrollVnd) + BigInt(bonusVnd) + BigInt(retentionVnd))
  const wagesVnd = checked(BigInt(payrollVnd) + BigInt(bonusVnd) + BigInt(retentionVnd))
  const observationKeys = input.observations.map(row => `${row.regionId}:${row.role}`)
  if (new Set(observationKeys).size !== observationKeys.length) throw new Error('Duplicate KPI observation')
  if (input.observations.some(row => !input.operatingRegionIds.includes(row.regionId))) throw new Error('Observation region is not operated by the company')
  const departures = []
  for (const regionId of input.operatingRegionIds) {
    for (const role of RoleSchema.options) {
      // Group-level deterministic attrition carries fractional heads; trainees still owe wages and can leave at week end.
      const groups = state.groups.filter(row => row.regionId === regionId && row.role === role && row.payrollFromDay <= day)
      const count = groups.reduce((sum, row) => sum + BigInt(row.headcount), 0n)
      let carry = advanced.churnRemainders.find(row => row.regionId === regionId && row.role === role)
      if (!carry) {
        carry = { regionId, role, remainder: 0 }
        advanced.churnRemainders.push(carry)
      }
      const planId = policyAt(state, 'RETENTION', regionId, role, day)
      const reduction = retentionVnd === costs.retentionVnd
        ? content.retentionPlans.find(row => row.id === planId)?.churnReductionBps ?? 0 : 0
      const rate = BigInt(content.churnBpsByRole[role]) * BigInt(10_000 - reduction) / 10_000n
      const accrued = count * rate + BigInt(carry.remainder)
      let remaining = Number(accrued / 10_000n)
      carry.remainder = count > 0n ? Number(accrued % 10_000n) : 0
      if (remaining) departures.push({ regionId, role, count: remaining })
      for (const group of groups) {
        const leaving = Math.min(remaining, group.headcount)
        group.headcount -= leaving
        remaining -= leaving
      }
    }
  }
  state.groups = state.groups.filter(row => row.headcount > 0)
  advanced.lastSettledWeek = week
  return {
    state: canonicalHrmsState(HrmsStateSchema.parse(state)), cashVnd: input.company.cash - chargedVnd, chargedVnd, payrollVnd, unpaidPayrollVnd, bonusVnd, retentionVnd, departures,
    entries: hrmsPosting(state.companyId, week, 'weekly', { wages: wagesVnd }, unpaidPayrollVnd),
    payables: unpaidPayrollVnd ? [PayableSchema.parse({
      id: `hrms_payroll_${state.companyId}_w${week}`, companyId: state.companyId, supplierId: 'wages',
      purchaseOrderId: `hrms_weekly_${state.companyId}_w${week}`,
      amountVnd: unpaidPayrollVnd, outstandingVnd: unpaidPayrollVnd, dueDay: day + 7,
    })] : [],
  }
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
