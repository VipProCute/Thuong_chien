import { z } from 'zod'
import { CompanyIdSchema, IdSchema, OutletIdSchema, RegionIdSchema, RoleSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema } from './money.ts'
import { SupplierCreditSchema } from './finance.ts'

const DaySchema = z.number().int().min(0).max(10_000)
const WeekSchema = QtySchema.max(52)
const CommandMoneySchema = MoneyVndSchema.max(1_000_000_000_000)
const HeadcountSchema = QtySchema.max(10_000)
// Transport bounds for otherwise unbounded module collections; not economic/content defaults.
const MAX_ROWS = 10_000
const scope = (row: { regionId: string; skuId: string }) => `${row.regionId}:${row.skuId}`
const staffScope = (row: { regionId: string; role: string }) => `${row.regionId}:${row.role}`
const dayKey = (day: number) => String(day).padStart(5, '0')
const increasing = (keys: string[]) => keys.every((key, index) => index === 0 || keys[index - 1]! < key)
function ordered<T extends z.ZodType>(schema: T, max: number, key: (row: z.infer<T>) => string) {
  return z.array(schema).max(max).refine(rows => increasing(rows.map(key)), 'Rows must have unique, ascending ids/scopes')
}

export const ExpansionTermsSchema = z.strictObject({
  id: IdSchema, regionId: RegionIdSchema, outletIds: z.array(OutletIdSchema).min(1),
  costVnd: MoneyVndSchema.positive(), requiredSales: QtySchema.positive().max(10_000),
  leadTimeDays: DaySchema.positive(),
}).refine(value => new Set(value.outletIds).size === value.outletIds.length, 'Duplicate expansion outlet')
export const ExclusiveTermsSchema = z.strictObject({
  id: IdSchema, txId: IdSchema, outletId: OutletIdSchema, skuId: SkuIdSchema,
  costVnd: MoneyVndSchema.positive(), durationDays: DaySchema.positive(),
})
export const StaffingRuleSchema = z.strictObject({
  role: RoleSchema, hireDelayDays: DaySchema, hireCostPerHeadVnd: MoneyVndSchema,
  transferDelayDays: DaySchema, transferCostPerHeadVnd: MoneyVndSchema,
  severancePerHeadVnd: MoneyVndSchema,
})
export const RegionLimitSchema = z.strictObject({
  regionId: RegionIdSchema, role: RoleSchema, maxHeadcount: HeadcountSchema,
})

const AssignmentSchema = z.strictObject({ regionId: RegionIdSchema, headcount: HeadcountSchema })
const DiscountSchema = z.strictObject({ outletId: OutletIdSchema, skuId: SkuIdSchema, discountBps: BpsSchema })
const ExpansionSchema = z.strictObject({
  id: IdSchema, regionId: RegionIdSchema, outletIds: ordered(OutletIdSchema, MAX_ROWS, id => id).min(1),
  costVnd: MoneyVndSchema.positive(), requiredSales: HeadcountSchema.positive(), leadTimeDays: DaySchema.positive(),
  committedDay: DaySchema, readyDay: DaySchema, completedDay: DaySchema.nullable(), automated: z.literal(true).optional(),
}).refine(row => row.readyDay === row.committedDay + row.leadTimeDays
  && (row.completedDay === null || row.completedDay >= row.readyDay), 'Invalid expansion timing')
const SegmentSchema = z.enum(['BUDGET', 'BALANCED', 'PREMIUM'])
const RegionPriceSchema = z.strictObject({ regionId: RegionIdSchema, skuId: SkuIdSchema, priceVnd: CommandMoneySchema })
const SegmentPriceSchema = RegionPriceSchema.extend({ segment: SegmentSchema })
const PricePolicySchema = z.strictObject({
  regionId: RegionIdSchema, skuId: SkuIdSchema, enabled: z.boolean(), priceBps: QtySchema,
  minPriceVnd: CommandMoneySchema, maxPriceVnd: CommandMoneySchema,
}).refine(row => row.minPriceVnd <= row.maxPriceVnd, 'Invalid price bounds')
const CompetitorRuleSchema = PricePolicySchema.safeExtend({ rivalCompanyId: CompanyIdSchema })
const AutoExpandSchema = z.strictObject({
  enabled: z.boolean(), regionIds: z.array(RegionIdSchema).min(1).max(MAX_ROWS), budgetVnd: CommandMoneySchema,
}).refine(row => new Set(row.regionIds).size === row.regionIds.length, 'Duplicate automation region')
const ExclusiveSchema = z.strictObject({
  id: IdSchema, txId: IdSchema, outletId: OutletIdSchema, skuId: SkuIdSchema,
  costVnd: MoneyVndSchema.positive(), durationDays: DaySchema.positive(), companyId: CompanyIdSchema,
  committedDay: DaySchema, endDay: DaySchema,
}).refine(row => row.endDay === row.committedDay + row.durationDays, 'Invalid exclusive timing')
const CreditPolicySchema = z.strictObject({ outletId: OutletIdSchema, creditLimitVnd: MoneyVndSchema })
export const DmsCampaignTermsSchema = z.strictObject({
  id: IdSchema, txId: IdSchema, kind: z.enum(['PROMOTION', 'MARKETING']), regionId: RegionIdSchema,
  skuId: SkuIdSchema, segment: SegmentSchema.nullable(), costVnd: MoneyVndSchema.positive(),
  dailyProspects: QtySchema, durationDays: DaySchema.positive(),
})
const CampaignSchema = DmsCampaignTermsSchema.extend({ committedDay: DaySchema, endDay: DaySchema })
  .refine(row => row.endDay === row.committedDay + row.durationDays, 'Invalid campaign timing')

export const DmsStateSchema = z.strictObject({
  companyId: CompanyIdSchema,
  salesAssignments: ordered(AssignmentSchema, MAX_ROWS, row => row.regionId),
  discounts: ordered(DiscountSchema, MAX_ROWS, row => `${row.outletId}:${row.skuId}`),
  expansions: ordered(ExpansionSchema, MAX_ROWS, row => row.id),
  regionPrices: ordered(RegionPriceSchema, MAX_ROWS, scope).optional(), targetSegment: SegmentSchema.nullable().optional(),
  creditPolicies: ordered(CreditPolicySchema, MAX_ROWS, row => row.outletId).optional(),
  campaigns: ordered(CampaignSchema, MAX_ROWS, row => row.id).optional(),
  segmentPrices: ordered(SegmentPriceSchema, MAX_ROWS, row => `${scope(row)}:${row.segment}`).optional(),
  competitorRules: ordered(CompetitorRuleSchema, MAX_ROWS, scope).optional(),
  autoPrices: ordered(PricePolicySchema, MAX_ROWS, scope).optional(), autoExpand: AutoExpandSchema.optional(),
  exclusives: ordered(ExclusiveSchema, MAX_ROWS, row => row.id).optional(),
}).superRefine((state, ctx) => {
  const commitments = [...(state.campaigns ?? []), ...(state.exclusives ?? [])]
  for (const keys of [state.expansions.flatMap(row => row.outletIds), commitments.map(row => row.id), commitments.map(row => row.txId)]) {
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Duplicate DMS scope or commitment' })
  }
  if (state.autoExpand && !increasing(state.autoExpand.regionIds)) ctx.addIssue({ code: 'custom', message: 'Automation regions must be ordered', path: ['autoExpand', 'regionIds'] })
  if (state.exclusives?.some(row => row.companyId !== state.companyId)) ctx.addIssue({ code: 'custom', message: 'Exclusive belongs to another company', path: ['exclusives'] })
})
export const DmsMatchStateSchema = z.strictObject({ companies: ordered(DmsStateSchema, 8, row => row.companyId) })
export const DmsCommandSchemas = [
  z.strictObject({ type: z.literal('SET_SALES_ASSIGNMENT'), assignments: z.array(AssignmentSchema).max(MAX_ROWS) })
    .refine(row => new Set(row.assignments.map(item => item.regionId)).size === row.assignments.length, 'Duplicate sales region'),
  z.strictObject({ type: z.literal('SET_DISCOUNT'), ...DiscountSchema.shape }),
  z.strictObject({ type: z.literal('SET_REGION_PRICE'), ...RegionPriceSchema.shape }),
  z.strictObject({ type: z.literal('SET_TARGET_SEGMENT'), segment: SegmentSchema.nullable() }),
  z.strictObject({ type: z.literal('SET_SEGMENT_PRICE'), ...SegmentPriceSchema.shape }),
  PricePolicySchema.safeExtend({ type: z.literal('SET_DMS_AUTO_PRICE') }),
  CompetitorRuleSchema.safeExtend({ type: z.literal('SET_COMPETITOR_RULE') }),
  AutoExpandSchema.safeExtend({ type: z.literal('SET_DMS_AUTO_EXPAND') }),
  z.strictObject({ type: z.literal('SIGN_DMS_EXCLUSIVE'), exclusiveId: IdSchema, budgetVnd: CommandMoneySchema }),
  z.strictObject({ type: z.literal('SET_DMS_CREDIT_POLICY'), ...CreditPolicySchema.shape }),
  z.strictObject({ type: z.literal('RUN_PROMOTION'), campaignId: IdSchema, budgetVnd: CommandMoneySchema }),
  z.strictObject({ type: z.literal('RUN_MARKETING'), campaignId: IdSchema, budgetVnd: CommandMoneySchema }),
] as const

const PaymentTermSchema = z.union([z.literal(0), SupplierCreditSchema.shape.paymentTermDays])
export const ErpBudgetSchema = z.strictObject({
  companyId: CompanyIdSchema,
  departments: ordered(z.strictObject({ departmentId: IdSchema, limitVnd: MoneyVndSchema, reservedVnd: MoneyVndSchema })
    .refine(row => row.reservedVnd <= row.limitVnd, 'ERP budget reservation exceeds limit'), MAX_ROWS, row => row.departmentId),
})
export const ErpWarehouseAssetSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, offerId: IdSchema, purchasedDay: DaySchema,
  costVnd: MoneyVndSchema.positive(), warehouseCapacityUnits: QtySchema.positive(),
})
export const ErpAutomationPoliciesSchema = z.strictObject({
  autoPo: z.strictObject({
    enabled: z.boolean(), supplierId: SupplierIdSchema, paymentTermDays: PaymentTermSchema,
    minQty: QtySchema, targetQty: QtySchema.positive().max(1_000_000), maxSpendVnd: MoneyVndSchema,
  }).refine(row => row.minQty <= row.targetQty, 'ERP auto-PO min exceeds target').optional(),
  investmentPlan: z.strictObject({
    enabled: z.boolean(), maxSpendVnd: MoneyVndSchema,
    schedule: ordered(z.strictObject({ assetId: IdSchema, offerId: IdSchema, txId: IdSchema, day: DaySchema }), 52, row => row.assetId),
  }).refine(row => new Set(row.schedule.map(item => item.txId)).size === row.schedule.length, 'Duplicate ERP investment transaction').optional(),
  cashFloor: z.strictObject({ enabled: z.boolean(), minimumVnd: MoneyVndSchema }).optional(),
  autoBudget: z.strictObject({
    enabled: z.boolean(), shares: ordered(z.strictObject({ departmentId: IdSchema, shareBps: BpsSchema }), MAX_ROWS, row => row.departmentId).min(1),
  }).refine(row => row.shares.reduce((total, item) => total + BigInt(item.shareBps), 0n) === 10_000n,
    'ERP budget shares must sum to 10000 bps').optional(),
})
// ERP exposes these as separate function inputs; finance obligations stay in financeState.
export const ErpStateSchema = z.strictObject({
  companyId: CompanyIdSchema, budget: ErpBudgetSchema.optional(), policies: ErpAutomationPoliciesSchema.optional(),
  assets: ordered(ErpWarehouseAssetSchema, MAX_ROWS, row => row.id).optional(),
}).superRefine((state, ctx) => {
  if ((state.budget && state.budget.companyId !== state.companyId) || state.assets?.some(row => row.companyId !== state.companyId)) {
    ctx.addIssue({ code: 'custom', message: 'ERP budget or asset belongs to another company' })
  }
})
export const ErpMatchStateSchema = z.strictObject({ companies: ordered(ErpStateSchema, 8, row => row.companyId) })

const BudgetLimitSchema = z.strictObject(ErpBudgetSchema.shape.departments.element.shape).pick({ departmentId: true, limitVnd: true })
const InvestmentPlanSchema = ErpAutomationPoliciesSchema.shape.investmentPlan.unwrap()
const AutoBudgetSchema = ErpAutomationPoliciesSchema.shape.autoBudget.unwrap()
export const ErpCommandSchemas = [
  z.strictObject({ type: z.literal('SET_ERP_BUDGET'), limits: z.array(BudgetLimitSchema).max(MAX_ROWS) })
    .refine(row => new Set(row.limits.map(item => item.departmentId)).size === row.limits.length, 'Duplicate ERP department')
    .refine(row => row.limits.reduce((total, item) => total + BigInt(item.limitVnd), 0n) <= BigInt(Number.MAX_SAFE_INTEGER), 'ERP budget total overflows'),
  z.strictObject({ type: z.literal('BUY_ERP_ASSET'), offerId: ErpWarehouseAssetSchema.shape.offerId }),
  z.strictObject({ type: z.literal('SELL_ERP_ASSET'), assetId: IdSchema }),
  z.strictObject({
    type: z.literal('SIGN_ERP_CONTRACT'), supplierId: SupplierIdSchema, skuId: SkuIdSchema,
    deliveries: z.array(z.strictObject({ placedDay: DaySchema, qty: QtySchema.positive().max(1_000_000), paymentTermDays: PaymentTermSchema })).min(1).max(52),
  }),
  z.strictObject({
    type: z.literal('SET_ERP_SOURCE_MIX'), skuId: SkuIdSchema, qty: QtySchema.positive().max(1_000_000),
    sources: z.array(z.strictObject({ supplierId: SupplierIdSchema, shareBps: BpsSchema, paymentTermDays: PaymentTermSchema })).min(1).max(50),
  }).refine(row => new Set(row.sources.map(item => item.supplierId)).size === row.sources.length, 'Duplicate ERP supplier')
    .refine(row => row.sources.reduce((total, item) => total + BigInt(item.shareBps), 0n) === 10_000n, 'ERP source shares must sum to 10000 bps'),
  z.strictObject(InvestmentPlanSchema.shape).extend({
    type: z.literal('SET_ERP_INVESTMENT_PLAN'),
    schedule: z.array(InvestmentPlanSchema.shape.schedule.element.omit({ assetId: true, txId: true })
      .extend({ day: DaySchema.positive() })).max(52),
  }),
  z.strictObject({ type: z.literal('REFINANCE_ERP_LOAN'), loanId: IdSchema, offerId: IdSchema, maxCashContributionVnd: MoneyVndSchema }),
  ErpAutomationPoliciesSchema.shape.cashFloor.unwrap().extend({ type: z.literal('SET_ERP_CASH_FLOOR') }),
  AutoBudgetSchema.safeExtend({
    type: z.literal('SET_ERP_AUTO_BUDGET'), shares: z.array(AutoBudgetSchema.shape.shares.element).min(1).max(MAX_ROWS),
  }).refine(row => new Set(row.shares.map(item => item.departmentId)).size === row.shares.length, 'Duplicate ERP department'),
] as const

const ExecutiveTitleSchema = z.enum(['CFO', 'COO', 'CCO', 'CTO'])
const AutomationActionSchema = z.enum(['HIRE', 'TRANSFER_STAFF'])
// D12/§3.3 leave these numbers open: pinned content must supply them; none are balance defaults.
export const HrmsAdvancedContentSchema = z.strictObject({
  expertProfiles: z.array(z.strictObject({
    id: IdSchema, role: RoleSchema, hireCostVnd: MoneyVndSchema, hireDelayDays: DaySchema,
    weeklyWageVnd: MoneyVndSchema, capacityBonusBps: BpsSchema,
  })).max(100),
  trainingPrograms: z.array(z.strictObject({
    id: IdSchema, role: RoleSchema, costPerHeadVnd: MoneyVndSchema, durationDays: DaySchema.positive(),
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
    hireCostVnd: MoneyVndSchema, hireDelayDays: DaySchema, weeklyWageVnd: MoneyVndSchema,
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
const AutoHirePolicySchema = z.strictObject({
  targetHeadcount: HeadcountSchema, maxHiresPerWeek: HeadcountSchema.positive(), executiveTitle: ExecutiveTitleSchema.nullable(),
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
  budgets: ordered(z.strictObject({ effectiveDay: DaySchema, weeklyVnd: MoneyVndSchema.nullable() }), 53, row => dayKey(row.effectiveDay)),
  autoHire: ordered(z.strictObject({
    regionId: RegionIdSchema, role: RoleSchema, effectiveDay: DaySchema, policy: AutoHirePolicySchema.nullable(),
  }), 15 * 53, row => `${staffScope(row)}:${dayKey(row.effectiveDay)}`),
  allocations: ordered(z.strictObject({ role: RoleSchema, effectiveDay: DaySchema, policy: AllocationPolicySchema.nullable() }),
    3 * 53, row => `${row.role}:${dayKey(row.effectiveDay)}`),
  delegations: ordered(z.strictObject({ title: ExecutiveTitleSchema, effectiveDay: DaySchema, scope: DelegationScopeSchema.nullable() }),
    4 * 53, row => `${row.title}:${dayKey(row.effectiveDay)}`),
  lastAutomatedWeek: WeekSchema,
}).superRefine((state, ctx) => {
  if (state.allocations.some(row => row.policy && !increasing(row.policy.targets.map(target => target.regionId)))) {
    ctx.addIssue({ code: 'custom', message: 'Allocation regions must be ordered', path: ['allocations'] })
  }
  if (state.delegations.some(row => row.scope && [row.scope.regionIds, row.scope.roles, row.scope.actions].some(keys => !increasing(keys)))) {
    ctx.addIssue({ code: 'custom', message: 'Delegation scopes must be ordered', path: ['delegations'] })
  }
})
const GroupSchema = z.strictObject({
  role: RoleSchema, headcount: HeadcountSchema.positive(), weeklyWageVnd: MoneyVndSchema, effectiveDay: DaySchema,
  regionId: RegionIdSchema, payrollFromDay: DaySchema, expertProfileId: IdSchema.optional(), capacityBonusBps: BpsSchema.optional(),
  manager: z.strictObject({ effectiveDay: DaySchema, weeklyAllowanceVnd: MoneyVndSchema, teamCapacityBonusBps: BpsSchema }).optional(),
  training: z.strictObject({ startDay: DaySchema, endDay: DaySchema, capacityBonusBps: BpsSchema })
    .refine(row => row.endDay > row.startDay, 'Training must take time').optional(),
  executiveProfileId: IdSchema.optional(),
}).refine(row => row.payrollFromDay <= row.effectiveDay, 'Payroll cannot start after staff activation')
  .refine(row => !row.manager || row.headcount === 1, 'A manager is one employee')
  .refine(row => !row.executiveProfileId || (row.headcount === 1 && !row.manager && !row.expertProfileId), 'An executive is one distinct employee')
  .refine(row => !row.training || row.training.startDay >= row.effectiveDay, 'Training cannot precede staff activation')
const PolicySchema = z.strictObject({
  kind: z.enum(['KPI', 'RETENTION']), regionId: RegionIdSchema, role: RoleSchema, ruleId: IdSchema.nullable(), effectiveDay: DaySchema,
})
export const HrmsStateSchema = z.strictObject({
  companyId: CompanyIdSchema, groups: z.array(GroupSchema).max(30_000),
  wagePolicies: ordered(z.strictObject({ regionId: RegionIdSchema, role: RoleSchema, weeklyVnd: MoneyVndSchema }), 15, staffScope),
  advanced: z.strictObject({
    policies: ordered(PolicySchema, 2 * 15 * 53, row => `${row.kind}:${staffScope(row)}:${dayKey(row.effectiveDay)}`),
    churnRemainders: ordered(z.strictObject({ regionId: RegionIdSchema, role: RoleSchema, remainder: QtySchema.max(9999) }), 15, staffScope),
    lastSettledWeek: WeekSchema,
  }).optional(), leadership: LeadershipSchema.optional(),
}).superRefine((state, ctx) => {
  for (const role of RoleSchema.options) {
    if (state.groups.filter(row => row.role === role).reduce((sum, row) => sum + BigInt(row.headcount), 0n) > 10_000n) {
      ctx.addIssue({ code: 'custom', message: 'Role headcount exceeds capacity' })
    }
  }
  if (state.groups.reduce((sum, row) => sum + BigInt(row.headcount)
    * (BigInt(row.weeklyWageVnd) + BigInt(row.manager?.weeklyAllowanceVnd ?? 0)), 0n) > BigInt(Number.MAX_SAFE_INTEGER)) {
    ctx.addIssue({ code: 'custom', message: 'Workforce payroll overflow' })
  }
})
export const HrmsMatchStateSchema = z.strictObject({ companies: ordered(HrmsStateSchema, 8, row => row.companyId) })
export const HrmsCommandSchemas = [
  z.strictObject({ type: z.literal('TRANSFER_STAFF'), role: RoleSchema, fromRegionId: RegionIdSchema, toRegionId: RegionIdSchema, count: HeadcountSchema.positive() }),
  z.strictObject({ type: z.literal('HIRE_EXPERT'), regionId: RegionIdSchema, profileId: IdSchema }),
  z.strictObject({ type: z.literal('TRAIN_STAFF'), regionId: RegionIdSchema, programId: IdSchema, count: HeadcountSchema.positive() }),
  z.strictObject({ type: z.literal('APPOINT_MANAGER'), regionId: RegionIdSchema, ruleId: IdSchema }),
  z.strictObject({ type: z.literal('SET_KPI'), regionId: RegionIdSchema, role: RoleSchema, planId: IdSchema.nullable() }),
  z.strictObject({ type: z.literal('SET_RETENTION'), regionId: RegionIdSchema, role: RoleSchema, planId: IdSchema.nullable() }),
  z.strictObject({ type: z.literal('HIRE_EXECUTIVE'), regionId: RegionIdSchema, profileId: IdSchema }),
  z.strictObject({ type: z.literal('SET_HRMS_BUDGET'), weeklyVnd: MoneyVndSchema.nullable() }),
  z.strictObject({ type: z.literal('SET_AUTO_HIRE'), regionId: RegionIdSchema, role: RoleSchema, policy: AutoHirePolicySchema.nullable() }),
  z.strictObject({ type: z.literal('SET_AUTO_ALLOCATION'), role: RoleSchema, policy: AllocationPolicySchema.nullable() }),
  z.strictObject({ type: z.literal('SET_HRMS_DELEGATION'), title: ExecutiveTitleSchema, scope: DelegationScopeSchema.nullable() }),
] as const

export type DmsState = z.infer<typeof DmsStateSchema>
export type DmsMatchState = z.infer<typeof DmsMatchStateSchema>
export type ErpBudget = z.infer<typeof ErpBudgetSchema>
export type ErpWarehouseAsset = z.infer<typeof ErpWarehouseAssetSchema>
export type ErpAutomationPolicies = z.infer<typeof ErpAutomationPoliciesSchema>
export type ErpState = z.infer<typeof ErpStateSchema>
export type ErpMatchState = z.infer<typeof ErpMatchStateSchema>
export type HrmsState = z.infer<typeof HrmsStateSchema>
export type HrmsMatchState = z.infer<typeof HrmsMatchStateSchema>
