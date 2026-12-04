import { z } from 'zod'
import type { Command } from '@tc/contracts'
import { DmsCampaignTermsSchema } from '../../../contracts/src/operations.ts'
import {
  BpsSchema, CommandSchema, CompanyIdSchema, CompanySchema, ContentSchema, CreditLimitsSchema, GtOrderSchema,
  ExpansionTermsSchema, ExclusiveTermsSchema,
  IdSchema, MoneyVndSchema, OutletIdSchema, PhaseSchema, QtySchema, ReceivableSchema, RegionIdSchema,
  RoundSchema, SimulationDaySchema, SkuIdSchema, TechStarsSchema, mulDivFloor,
  type Company, type Content, type LedgerEntry,
} from '@tc/contracts'

const AssignmentSchema = z.strictObject({ regionId: RegionIdSchema, headcount: QtySchema.max(10_000) })
const DiscountSchema = z.strictObject({ outletId: OutletIdSchema, skuId: SkuIdSchema, discountBps: BpsSchema })
const ExpansionSchema = ExpansionTermsSchema.safeExtend({
  committedDay: SimulationDaySchema, readyDay: SimulationDaySchema, completedDay: SimulationDaySchema.nullable(),
  automated: z.literal(true).optional(),
}).refine(value => value.readyDay === value.committedDay + value.leadTimeDays
  && (value.completedDay === null || value.completedDay >= value.readyDay), 'Invalid expansion timing')

const SegmentSchema = z.enum(['BUDGET', 'BALANCED', 'PREMIUM'])
const RegionPriceSchema = z.strictObject({
  regionId: RegionIdSchema, skuId: SkuIdSchema, priceVnd: CommandSchema.options[0].shape.priceVnd,
})
const SegmentPriceSchema = RegionPriceSchema.extend({ segment: SegmentSchema })
const PricePolicySchema = z.strictObject({
  regionId: RegionIdSchema, skuId: SkuIdSchema, enabled: z.boolean(), priceBps: QtySchema,
  minPriceVnd: CommandSchema.options[0].shape.priceVnd, maxPriceVnd: CommandSchema.options[0].shape.priceVnd,
}).refine(row => row.minPriceVnd <= row.maxPriceVnd, 'Invalid price bounds')
const CompetitorRuleSchema = PricePolicySchema.safeExtend({ rivalCompanyId: CompanyIdSchema })
const AutoExpandSchema = z.strictObject({
  enabled: z.boolean(), regionIds: z.array(RegionIdSchema).min(1), budgetVnd: CommandSchema.options[4].shape.budgetVnd,
}).refine(row => new Set(row.regionIds).size === row.regionIds.length, 'Duplicate automation region')
const ExclusiveSchema = ExclusiveTermsSchema.extend({
  companyId: CompanyIdSchema, committedDay: SimulationDaySchema, endDay: SimulationDaySchema,
}).refine(row => row.endDay === row.committedDay + row.durationDays, 'Invalid exclusive timing')
const PublicPriceReportSchema = z.strictObject({
  week: RoundSchema,
  prices: z.array(z.strictObject({ companyId: CompanyIdSchema, ...RegionPriceSchema.shape, priceVnd: MoneyVndSchema })),
}).refine(report => new Set(report.prices.map(row => `${row.companyId}:${row.regionId}:${row.skuId}`)).size === report.prices.length,
  'Duplicate public price observation')
const CreditPolicySchema = z.strictObject({ outletId: OutletIdSchema, creditLimitVnd: MoneyVndSchema })
const CampaignTermsSchema = DmsCampaignTermsSchema
const CampaignSchema = CampaignTermsSchema.extend({ committedDay: SimulationDaySchema, endDay: SimulationDaySchema })
  .refine(row => row.endDay === row.committedDay + row.durationDays, 'Invalid campaign timing')

// Family-local opt-in shapes until the coordinator adds the missing shared commands/state slice.
export const DmsStateSchema = z.strictObject({
  companyId: CompanyIdSchema, salesAssignments: z.array(AssignmentSchema),
  discounts: z.array(DiscountSchema), expansions: z.array(ExpansionSchema),
  regionPrices: z.array(RegionPriceSchema).optional(), targetSegment: SegmentSchema.nullable().optional(),
  creditPolicies: z.array(CreditPolicySchema).optional(), campaigns: z.array(CampaignSchema).optional(),
  segmentPrices: z.array(SegmentPriceSchema).optional(), competitorRules: z.array(CompetitorRuleSchema).optional(),
  autoPrices: z.array(PricePolicySchema).optional(), autoExpand: AutoExpandSchema.optional(),
  exclusives: z.array(ExclusiveSchema).optional(),
}).superRefine((state, ctx) => {
  for (const keys of [state.salesAssignments.map(row => row.regionId),
    state.discounts.map(row => `${row.outletId}:${row.skuId}`), state.expansions.map(row => row.id),
    state.expansions.flatMap(row => row.outletIds),
    (state.regionPrices ?? []).map(row => `${row.regionId}:${row.skuId}`),
    (state.creditPolicies ?? []).map(row => row.outletId),
    (state.segmentPrices ?? []).map(row => `${row.regionId}:${row.skuId}:${row.segment}`),
    (state.competitorRules ?? []).map(row => `${row.regionId}:${row.skuId}`),
    (state.autoPrices ?? []).map(row => `${row.regionId}:${row.skuId}`),
    [...(state.campaigns ?? []), ...(state.exclusives ?? [])].map(row => row.id),
    [...(state.campaigns ?? []), ...(state.exclusives ?? [])].map(row => row.txId)]) {
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Duplicate DMS scope or commitment' })
  }
})
export const DmsCommandSchema = z.discriminatedUnion('type', [
  CommandSchema.options[0], CommandSchema.options[4],
  z.strictObject({ type: z.literal('SET_SALES_ASSIGNMENT'), assignments: z.array(AssignmentSchema) })
    .refine(command => new Set(command.assignments.map(row => row.regionId)).size === command.assignments.length,
      'Duplicate sales region'),
  z.strictObject({ type: z.literal('SET_DISCOUNT'), ...DiscountSchema.shape }),
  z.strictObject({ type: z.literal('SET_REGION_PRICE'), ...RegionPriceSchema.shape }),
  z.strictObject({ type: z.literal('SET_TARGET_SEGMENT'), segment: SegmentSchema.nullable() }),
  z.strictObject({ type: z.literal('SET_SEGMENT_PRICE'), ...SegmentPriceSchema.shape }),
  PricePolicySchema.safeExtend({ type: z.literal('SET_DMS_AUTO_PRICE') }),
  CompetitorRuleSchema.safeExtend({ type: z.literal('SET_COMPETITOR_RULE') }),
  AutoExpandSchema.safeExtend({ type: z.literal('SET_DMS_AUTO_EXPAND') }),
  z.strictObject({ type: z.literal('SIGN_DMS_EXCLUSIVE'), exclusiveId: IdSchema, budgetVnd: CommandSchema.options[4].shape.budgetVnd }),
  z.strictObject({ type: z.literal('SET_DMS_CREDIT_POLICY'), ...CreditPolicySchema.shape }),
  z.strictObject({ type: z.literal('RUN_PROMOTION'), campaignId: IdSchema, budgetVnd: CommandSchema.options[4].shape.budgetVnd }),
  z.strictObject({ type: z.literal('RUN_MARKETING'), campaignId: IdSchema, budgetVnd: CommandSchema.options[4].shape.budgetVnd }),
])
// The round calls these per outlet per day; re-parsing the whole content each time cost minutes per match.
const validContent = new WeakMap<object, string>()
const immutableContent = new WeakSet<object>()

/** Round-local validated snapshot; freezing the parsed copy never mutates caller-owned content. */
export function prepareDmsRoundContent(content: Content): Content {
  const snapshot = ContentSchema.parse(content)
  const freeze = (value: unknown): void => {
    if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  freeze(snapshot)
  immutableContent.add(snapshot)
  return snapshot
}

const ContentOnce = z.any().superRefine((value, ctx) => {
  if (value !== null && typeof value === 'object' && immutableContent.has(value)) return
  let cacheable = true
  const fingerprint = JSON.stringify(value, function (key, item: unknown) {
    // JSON-omitted values and toJSON projections cannot safely key runtime validation.
    if (item === undefined || typeof item === 'function' || typeof item === 'symbol'
      || typeof item === 'bigint' || (typeof item === 'number' && !Number.isFinite(item))
      || (item !== null && typeof item === 'object' && !Array.isArray(item)
        && Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null)
      || item !== this[key]) cacheable = false
    return typeof item === 'bigint' ? null : item
  })
  if (cacheable && fingerprint !== undefined && typeof value === 'object' && value
    && validContent.get(value) === fingerprint) return
  const parsed = ContentSchema.safeParse(value)
  if (!parsed.success) parsed.error.issues.forEach(issue => ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path }))
  else if (cacheable && fingerprint !== undefined) validContent.set(value, fingerprint)
}) as unknown as typeof ContentSchema
const ContextSchema = z.strictObject({
  company: CompanySchema, dms: DmsStateSchema, content: ContentOnce, day: SimulationDaySchema,
  // Supplied by the authoritative final-lock resolver after purchase timing, upkeep and applicability.
  activeDmsStars: TechStarsSchema.nullable(),
})
const DraftSchema = ContextSchema.extend({
  phase: PhaseSchema, commands: z.array(z.unknown()).max(50), reservedCashVnd: MoneyVndSchema,
  // Authoritative content/quote inputs, never client-supplied prices, staffing or activation times.
  expansionTerms: z.array(ExpansionTermsSchema), campaignTerms: z.array(CampaignTermsSchema).optional(),
  exclusiveTerms: z.array(ExclusiveTermsSchema).optional(), rivalExclusives: z.array(ExclusiveSchema).optional(),
})
export type DmsState = z.infer<typeof DmsStateSchema>
export type DmsCommand = z.infer<typeof DmsCommandSchema>
export type DmsInput = z.infer<typeof DraftSchema>
type Context = z.infer<typeof ContextSchema>
export type DmsValidation = {
  accepted: DmsCommand[]
  rejected: { command: unknown; reason: string }[]
  reservedCashVnd: number
}
// Standalone postings keep their historical label; the round adapts it to contracted logistics.
export type DmsCampaignPosting = Omit<LedgerEntry, 'lines'> & {
  lines: { account: 'marketing' | 'cash'; debit: number; credit: number }[]
}
export type DmsTransition = { company: Company; dms: DmsState; chargedCostVnd: number; entries?: DmsCampaignPosting[] }

function sortBy<T>(rows: T[], key: (row: T) => string): T[] {
  return rows.sort((a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
}
function canonicalDmsState(state: DmsState): DmsState {
  const scope = (row: { regionId: string; skuId: string }) => `${row.regionId}:${row.skuId}`
  sortBy(state.salesAssignments, row => row.regionId)
  sortBy(state.discounts, row => `${row.outletId}:${row.skuId}`)
  sortBy(state.expansions, row => row.id)
  for (const row of state.expansions) row.outletIds.sort()
  if (state.regionPrices) sortBy(state.regionPrices, scope)
  if (state.creditPolicies) sortBy(state.creditPolicies, row => row.outletId)
  if (state.campaigns) sortBy(state.campaigns, row => row.id)
  if (state.segmentPrices) sortBy(state.segmentPrices, row => `${scope(row)}:${row.segment}`)
  if (state.competitorRules) sortBy(state.competitorRules, scope)
  if (state.autoPrices) sortBy(state.autoPrices, scope)
  if (state.autoExpand) state.autoExpand.regionIds.sort()
  if (state.exclusives) sortBy(state.exclusives, row => row.id)
  return state
}

function checked(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('DMS arithmetic overflow')
  return Number(value)
}
function activeSales(company: Company, day: number): number {
  return checked(company.workforce.filter(row => row.role === 'sales' && row.effectiveDay <= day)
    .reduce((total, row) => total + BigInt(row.headcount), 0n))
}
function pendingSales(dms: DmsState, regionId?: string): number {
  return checked(dms.expansions.filter(row => row.completedDay === null && (regionId === undefined || row.regionId === regionId))
    .reduce((total, row) => total + BigInt(row.requiredSales), 0n))
}
function regionForOutlet(content: Content, outletId: string): string | undefined {
  const outlet = content.outlets.find(row => row.id === outletId)
  return content.clusters.find(row => row.id === outlet?.clusterId)?.regionId
}
function checkExclusives(contracts: z.infer<typeof ExclusiveSchema>[], content: Content, day: number): void {
  if (new Set(contracts.map(row => row.id)).size !== contracts.length
    || new Set(contracts.map(row => row.txId)).size !== contracts.length) throw new Error('Duplicate exclusive commitment')
  for (const [index, row] of contracts.entries()) {
    if (row.committedDay < 1 || row.committedDay > day
      || !content.outlets.some(outlet => outlet.id === row.outletId)
      || !content.skus.some(sku => sku.id === row.skuId)) throw new Error('Invalid exclusive scope or commitment')
    if (contracts.slice(0, index).some(other => other.outletId === row.outletId && other.skuId === row.skuId
      && other.committedDay < row.endDay && row.committedDay < other.endDay)) throw new Error('Overlapping exclusive commitments')
  }
}
function checkContext({ company, dms, content, day }: Context): void {
  if (company.id !== dms.companyId) throw new Error('DMS state must belong to the company')
  if (!content.regions.some(row => row.id === company.regionId)
    || !content.categories.some(row => row.id === company.categoryId)) throw new Error('Unknown company region or sector')
  if (company.partnerOutletIds.some(id => !content.outlets.some(row => row.id === id))
    || dms.salesAssignments.some(row => !content.regions.some(region => region.id === row.regionId))
    || dms.discounts.some(row => !content.outlets.some(outlet => outlet.id === row.outletId)
      || !content.skus.some(sku => sku.id === row.skuId))) throw new Error('Unknown DMS scope')
  if ((dms.regionPrices ?? []).some(row => !content.regions.some(region => region.id === row.regionId)
    || !content.skus.some(sku => sku.id === row.skuId))
    || (dms.creditPolicies ?? []).some(row => !content.outlets.some(outlet => outlet.id === row.outletId))
    || (dms.campaigns ?? []).some(row => row.committedDay > day
      || !content.regions.some(region => region.id === row.regionId)
      || !content.skus.some(sku => sku.id === row.skuId))) throw new Error('Invalid DMS 2★ scope or commitment')
  if ([...(dms.segmentPrices ?? []), ...(dms.competitorRules ?? []), ...(dms.autoPrices ?? [])].some(row =>
    !content.regions.some(region => region.id === row.regionId) || !content.skus.some(sku => sku.id === row.skuId))
    || (dms.competitorRules ?? []).some(row => row.rivalCompanyId === company.id)
    || dms.autoExpand?.regionIds.some(id => !content.regions.some(region => region.id === id))
    || (dms.exclusives ?? []).some(row => row.companyId !== company.id)) {
    throw new Error('Invalid DMS 3★ scope or commitment')
  }
  checkExclusives(dms.exclusives ?? [], content, day)
  for (const project of dms.expansions) {
    if (project.committedDay > day || (project.completedDay !== null && project.completedDay > day)
      || project.outletIds.some(id => regionForOutlet(content, id) !== project.regionId)) {
      throw new Error('Invalid DMS commitment')
    }
  }
}
function assignedSales(context: Context, regionId: string): number {
  if (context.activeDmsStars !== null && context.dms.salesAssignments.length) {
    return context.dms.salesAssignments.find(row => row.regionId === regionId)?.headcount ?? 0
  }
  return regionId === context.company.regionId ? activeSales(context.company, context.day) : 0
}

function reconcileSalesAssignments(context: Context): DmsState['salesAssignments'] {
  const assignments = context.dms.salesAssignments.map(row => ({ ...row, headcount: 0 }))
  const ordered = [...assignments].sort((a, b) => a.regionId < b.regionId ? -1 : a.regionId > b.regionId ? 1 : 0)
  let remaining = activeSales(context.company, context.day)
  // Signed expansion work takes priority over routine routes, even after workforce losses.
  for (const row of ordered) {
    const requested = context.dms.salesAssignments.find(item => item.regionId === row.regionId)!.headcount
    row.headcount = Math.min(requested, pendingSales(context.dms, row.regionId), remaining)
    remaining -= row.headcount
  }
  remaining = Math.max(0, activeSales(context.company, context.day) - pendingSales(context.dms))
  for (const row of ordered) {
    const requested = context.dms.salesAssignments.find(item => item.regionId === row.regionId)!.headcount
    const extra = Math.min(requested - row.headcount, remaining)
    row.headcount += extra
    remaining -= extra
  }
  return assignments
}

/** Persist on entitlement/workforce changes, even with an empty draft; restored rights never re-enable automation. */
export function reconcileDmsEntitlements(input: z.infer<typeof ContextSchema>): DmsState {
  const context = ContextSchema.parse(input)
  checkContext(context)
  const dms = structuredClone(context.dms)
  dms.salesAssignments = reconcileSalesAssignments(context)
  if ((context.activeDmsStars ?? 0) < 3) {
    for (const policy of [...(dms.competitorRules ?? []), ...(dms.autoPrices ?? [])]) policy.enabled = false
    if (dms.autoExpand) dms.autoExpand.enabled = false
  }
  return canonicalDmsState(dms)
}

function evaluate(input: DmsInput): DmsValidation & DmsTransition {
  checkContext(input)
  if (input.reservedCashVnd > input.company.cash) throw new Error('Reserved cash exceeds company cash')
  if (new Set(input.expansionTerms.map(row => row.regionId)).size !== input.expansionTerms.length
    || new Set(input.expansionTerms.map(row => row.id)).size !== input.expansionTerms.length) {
    throw new Error('Ambiguous expansion terms')
  }
  const campaignTerms = input.campaignTerms ?? []
  if (new Set(campaignTerms.map(row => row.id)).size !== campaignTerms.length
    || new Set(campaignTerms.map(row => row.txId)).size !== campaignTerms.length) throw new Error('Ambiguous campaign terms')
  const exclusiveTerms = input.exclusiveTerms ?? [], rivalExclusives = input.rivalExclusives ?? []
  if (new Set(exclusiveTerms.map(row => row.id)).size !== exclusiveTerms.length
    || new Set(exclusiveTerms.map(row => row.txId)).size !== exclusiveTerms.length) throw new Error('Ambiguous exclusive terms')
  if (rivalExclusives.some(row => row.companyId === input.company.id)) throw new Error('Rival exclusives must belong to rivals')
  checkExclusives([...(input.dms.exclusives ?? []), ...rivalExclusives], input.content, input.day)
  const { content, day, activeDmsStars } = input
  const company = structuredClone(input.company), dms = reconcileDmsEntitlements({ company: input.company, dms: input.dms, content, day, activeDmsStars })
  const context = { ...input, company, dms }
  const result: DmsValidation & DmsTransition = {
    company, dms, accepted: [], rejected: [], reservedCashVnd: 0, chargedCostVnd: 0,
  }
  for (const raw of input.commands) {
    const parsed = DmsCommandSchema.safeParse(raw)
    let reason = parsed.success ? '' : 'Invalid DMS command'
    if (!reason && input.phase !== 'PREPARE') reason = 'DMS commands require PREPARE'
    if (reason || !parsed.success) { result.rejected.push({ command: raw, reason }); continue }
    const command = parsed.data
    if (command.type !== 'EXPAND_OUTLETS' && input.activeDmsStars === null) reason = 'Requires active DMS 1★'
    if (!reason && ['SET_REGION_PRICE', 'SET_TARGET_SEGMENT', 'SET_DMS_CREDIT_POLICY', 'RUN_PROMOTION', 'RUN_MARKETING'].includes(command.type)
      && (input.activeDmsStars ?? 0) < 2) reason = 'Requires active DMS 2★'
    if (!reason && ['SET_SEGMENT_PRICE', 'SET_COMPETITOR_RULE', 'SIGN_DMS_EXCLUSIVE', 'SET_DMS_AUTO_PRICE', 'SET_DMS_AUTO_EXPAND'].includes(command.type)
      && (input.activeDmsStars ?? 0) < 3) reason = 'Requires active DMS 3★'
    if (!reason && 'skuId' in command && !input.content.skus.some(sku => sku.id === command.skuId && sku.categoryId === company.categoryId)) {
      reason = 'SKU does not belong to the company sector'
    }
    if (!reason) switch (command.type) {
      case 'SET_SEGMENT_PRICE':
        if (!input.content.regions.some(row => row.id === command.regionId && row.open)) reason = 'Segment price requires an open region'
        else dms.segmentPrices = [...(dms.segmentPrices ?? []).filter(row => row.regionId !== command.regionId
          || row.skuId !== command.skuId || row.segment !== command.segment), SegmentPriceSchema.parse({
          regionId: command.regionId, skuId: command.skuId, segment: command.segment, priceVnd: command.priceVnd,
        })]
        break
      case 'SET_COMPETITOR_RULE':
      case 'SET_DMS_AUTO_PRICE': {
        if (!input.content.regions.some(row => row.id === command.regionId && row.open)) reason = 'Price policy requires an open region'
        else if (command.type === 'SET_COMPETITOR_RULE' && command.rivalCompanyId === company.id) reason = 'Competitor rule requires a rival'
        else {
          const { type, ...policy } = command
          if (type === 'SET_COMPETITOR_RULE') dms.competitorRules = [...(dms.competitorRules ?? [])
            .filter(row => row.regionId !== command.regionId || row.skuId !== command.skuId), CompetitorRuleSchema.parse(policy)]
          else dms.autoPrices = [...(dms.autoPrices ?? []).filter(row => row.regionId !== command.regionId || row.skuId !== command.skuId),
            PricePolicySchema.parse(policy)]
        }
        break
      }
      case 'SET_DMS_AUTO_EXPAND': {
        if (command.regionIds.some(id => !input.content.regions.some(row => row.id === id && row.open))) reason = 'Auto expansion requires open regions'
        else { const { type: _type, ...policy } = command; dms.autoExpand = { ...policy, regionIds: [...policy.regionIds] } }
        break
      }
      case 'SIGN_DMS_EXCLUSIVE': {
        const terms = exclusiveTerms.find(row => row.id === command.exclusiveId)
        const commitments = [...(dms.campaigns ?? []), ...(dms.exclusives ?? []), ...rivalExclusives]
        if (!terms) reason = 'Missing authoritative exclusive terms'
        else if (!company.partnerOutletIds.includes(terms.outletId)
          || !input.content.skus.some(row => row.id === terms.skuId && row.categoryId === company.categoryId)) reason = 'Invalid exclusive scope'
        else if (commitments.some(row => row.id === terms.id || row.txId === terms.txId)) reason = 'Exclusive already committed or transaction id reused'
        else if ([...(dms.exclusives ?? []), ...rivalExclusives].some(row => row.outletId === terms.outletId
          && row.skuId === terms.skuId && input.day < row.endDay)) reason = 'Outlet SKU is already exclusive'
        else if (input.day < 1 || input.day > 52 * 7) reason = 'Exclusive requires a match day'
        else if (terms.costVnd > command.budgetVnd) reason = 'Exclusive exceeds its budget'
        else if (terms.costVnd > company.cash - input.reservedCashVnd) reason = 'Insufficient unreserved cash'
        else {
          const endDay = SimulationDaySchema.parse(checked(BigInt(input.day) + BigInt(terms.durationDays)))
          company.cash -= terms.costVnd
          result.chargedCostVnd = checked(BigInt(result.chargedCostVnd) + BigInt(terms.costVnd))
          result.reservedCashVnd = result.chargedCostVnd
          dms.exclusives = [...(dms.exclusives ?? []), { ...terms, companyId: company.id, committedDay: input.day, endDay }]
          // Acquisition fees use the same family-local marketing expense as campaigns, pending shared ledger approval.
          result.entries = [...(result.entries ?? []), {
            txId: terms.txId, companyId: company.id, week: RoundSchema.parse(Math.ceil(input.day / 7)),
            day: (input.day - 1) % 7 + 1, cause: 'dms.exclusive',
            lines: [{ account: 'marketing', debit: terms.costVnd, credit: 0 }, { account: 'cash', debit: 0, credit: terms.costVnd }],
          }]
        }
        break
      }
      case 'SET_REGION_PRICE':
        if (!input.content.regions.some(row => row.id === command.regionId && row.open)) reason = 'Regional price requires an open region'
        else dms.regionPrices = [...(dms.regionPrices ?? []).filter(row => row.regionId !== command.regionId || row.skuId !== command.skuId),
          { regionId: command.regionId, skuId: command.skuId, priceVnd: command.priceVnd }]
        break
      case 'SET_TARGET_SEGMENT':
        dms.targetSegment = command.segment
        break
      case 'SET_DMS_CREDIT_POLICY':
        if (!company.partnerOutletIds.includes(command.outletId)) reason = 'Credit policy requires an existing partner outlet'
        else if (command.creditLimitVnd > input.content.outlets.find(row => row.id === command.outletId)!.creditLimitVnd) reason = 'Credit policy exceeds the outlet credit ceiling'
        else dms.creditPolicies = [...(dms.creditPolicies ?? []).filter(row => row.outletId !== command.outletId),
          { outletId: command.outletId, creditLimitVnd: command.creditLimitVnd }]
        break
      case 'RUN_PROMOTION':
      case 'RUN_MARKETING': {
        const terms = campaignTerms.find(row => row.id === command.campaignId)
        const kind = command.type === 'RUN_PROMOTION' ? 'PROMOTION' : 'MARKETING'
        if (!terms || terms.kind !== kind) reason = 'Missing authoritative campaign terms'
        else if (!input.content.skus.some(row => row.id === terms.skuId && row.categoryId === company.categoryId)
          || !input.content.regions.some(row => row.id === terms.regionId && row.open)) reason = 'Invalid campaign scope'
        else if (terms.segment !== (dms.targetSegment ?? null)) reason = 'Campaign audience does not match the target segment'
        else if ([...(dms.campaigns ?? []), ...(dms.exclusives ?? [])].some(row => row.id === terms.id || row.txId === terms.txId)) reason = 'Campaign already committed or transaction id reused'
        else if (input.day < 1 || input.day > 52 * 7) reason = 'Campaign requires a match day'
        else if (terms.costVnd > command.budgetVnd) reason = 'Campaign exceeds its budget'
        else if (terms.costVnd > company.cash - input.reservedCashVnd) reason = 'Insufficient unreserved cash'
        else {
          const endDay = SimulationDaySchema.parse(checked(BigInt(input.day) + BigInt(terms.durationDays)))
          company.cash -= terms.costVnd
          result.chargedCostVnd = checked(BigInt(result.chargedCostVnd) + BigInt(terms.costVnd))
          result.reservedCashVnd = result.chargedCostVnd
          dms.campaigns = [...(dms.campaigns ?? []), { ...terms, committedDay: input.day, endDay }]
          result.entries = [...(result.entries ?? []), {
            txId: terms.txId, companyId: company.id, week: RoundSchema.parse(Math.ceil(input.day / 7)),
            day: (input.day - 1) % 7 + 1, cause: `dms.${kind.toLowerCase()}`,
            lines: [{ account: 'marketing', debit: terms.costVnd, credit: 0 }, { account: 'cash', debit: 0, credit: terms.costVnd }],
          }]
        }
        break
      }
      case 'SET_PRICE':
        company.policies.prices = [...company.policies.prices.filter(row => row.skuId !== command.skuId),
          { skuId: command.skuId, priceVnd: command.priceVnd }]
        break
      case 'SET_DISCOUNT':
        if (!company.partnerOutletIds.includes(command.outletId)) reason = 'Discount requires an existing partner outlet'
        else dms.discounts = [...dms.discounts.filter(row => row.skuId !== command.skuId || row.outletId !== command.outletId),
          { skuId: command.skuId, outletId: command.outletId, discountBps: command.discountBps }]
        break
      case 'SET_SALES_ASSIGNMENT': {
        const total = command.assignments.reduce((sum, row) => sum + BigInt(row.headcount), 0n)
        if (command.assignments.some(row => !input.content.regions.some(region => region.id === row.regionId && region.open))) {
          reason = 'Sales assignment requires an open region'
        } else if (total > BigInt(activeSales(company, input.day))) reason = 'Sales assignments exceed active headcount'
        else if (dms.expansions.some(row => row.completedDay === null
          && (command.assignments.length
            ? command.assignments.find(assignment => assignment.regionId === row.regionId)?.headcount ?? 0
            : row.regionId === company.regionId ? activeSales(company, input.day) : 0) < pendingSales(dms, row.regionId))) {
          reason = 'Sales are committed to an expansion'
        } else dms.salesAssignments = [...command.assignments]
        break
      }
      case 'EXPAND_OUTLETS': {
        const terms = input.expansionTerms.find(row => row.regionId === command.regionId)
        const storage = input.content.categories.find(row => row.id === company.categoryId)!.storage
        const outlets = terms?.outletIds.map(id => input.content.outlets.find(row => row.id === id)) ?? []
        if (command.regionId !== company.regionId && input.activeDmsStars === null) reason = 'Requires active DMS 1★ to expand outside the starting region'
        else if (!input.content.regions.some(row => row.id === command.regionId && row.open)) reason = 'Expansion requires an open region'
        else if (!terms) reason = 'Missing authoritative expansion terms'
        else if (dms.expansions.some(row => row.id === terms.id)) reason = 'Expansion already committed'
        else if (terms.outletIds.some(id => regionForOutlet(input.content, id) !== command.regionId
          || company.partnerOutletIds.includes(id) || dms.expansions.some(row => row.outletIds.includes(id)))) reason = 'Expansion outlets must be new and in the selected region'
        else if (outlets.some(outlet => !outlet || !(outlet.storageCapabilities ? outlet.storageCapabilities[storage] : outlet.storage === storage))) reason = 'Expansion outlets lack sector storage'
        else if (terms.costVnd > command.budgetVnd) reason = 'Expansion exceeds its budget'
        else if (terms.costVnd > company.cash - input.reservedCashVnd) reason = 'Insufficient unreserved cash'
        else if (pendingSales(dms) + terms.requiredSales > activeSales(company, input.day)
          || pendingSales(dms, command.regionId) + terms.requiredSales > assignedSales(context, command.regionId)) reason = 'Insufficient assigned sales for expansion'
        else {
          const readyDay = SimulationDaySchema.parse(checked(BigInt(input.day) + BigInt(terms.leadTimeDays)))
          company.cash -= terms.costVnd
          result.chargedCostVnd = checked(BigInt(result.chargedCostVnd) + BigInt(terms.costVnd))
          result.reservedCashVnd = result.chargedCostVnd
          dms.expansions.push({ ...terms, committedDay: input.day, readyDay, completedDay: null })
        }
        break
      }
    }
    if (reason) result.rejected.push({ command: raw, reason })
    else result.accepted.push(command)
  }
  canonicalDmsState(dms)
  return result
}

/** Preview reserves accepted expansion/campaign costs without changing any caller-owned slice. */
export function validateDmsCommands(input: DmsInput): DmsValidation {
  const { accepted, rejected, reservedCashVnd } = evaluate(DraftSchema.parse(input))
  return { accepted, rejected, reservedCashVnd }
}

/** Revalidate at lock; persist slices, campaign postings and the expansion cost entry atomically. */
export function applyDmsCommands(input: DmsInput): DmsTransition {
  const result = evaluate(DraftSchema.parse(input))
  if (result.rejected.length) throw new Error(`DMS draft rejected: ${result.rejected.map(row => row.reason).join('; ')}`)
  return { company: result.company, dms: result.dms, chargedCostVnd: result.chargedCostVnd,
    ...(result.entries ? { entries: result.entries } : {}) }
}

/** After manual commands: ordered opt-in expansion with a persisted weekly budget and ordinary cash/sales/delay checks. */
export function applyDmsAutoExpansion(input: Omit<DmsInput, 'commands'>): DmsTransition & DmsValidation {
  const parsed = DraftSchema.parse({ ...input, commands: [] })
  const result = evaluate(parsed)
  const policy = result.dms.autoExpand
  if (!policy?.enabled || parsed.activeDmsStars !== 3) return result
  const spentVnd = checked(result.dms.expansions.filter(row => row.automated
    && Math.ceil(row.committedDay / 7) === Math.ceil(parsed.day / 7)).reduce((sum, row) => sum + BigInt(row.costVnd), 0n))
  if (spentVnd >= policy.budgetVnd) return result
  for (const regionId of policy.regionIds) {
    const next = evaluate({ ...parsed, company: result.company, dms: result.dms,
      commands: [{ type: 'EXPAND_OUTLETS', regionId, budgetVnd: policy.budgetVnd - spentVnd - result.chargedCostVnd }] })
    for (const row of next.dms.expansions) {
      if (!result.dms.expansions.some(previous => previous.id === row.id)) row.automated = true
    }
    result.company = next.company
    result.dms = next.dms
    result.accepted.push(...next.accepted)
    result.rejected.push(...next.rejected)
    result.chargedCostVnd = checked(BigInt(result.chargedCostVnd) + BigInt(next.chargedCostVnd))
    result.reservedCashVnd = result.chargedCostVnd
  }
  return result
}

/** Signed expansion terms survive loss of software; reaching readyDay never creates stock or revenue. */
export function advanceDmsExpansions(input: Pick<Context, 'company' | 'dms' | 'day'>): DmsTransition {
  const { company, dms, day } = ContextSchema.pick({ company: true, dms: true, day: true }).parse(input)
  if (company.id !== dms.companyId) throw new Error('DMS state must belong to the company')
  if (dms.expansions.some(row => row.committedDay > day || (row.completedDay !== null && row.completedDay > day))) {
    throw new Error('DMS commitment is from the future')
  }
  const ready = dms.expansions.filter(row => row.completedDay === null && row.readyDay <= day)
  return {
    company: { ...company, partnerOutletIds: [...new Set([...company.partnerOutletIds, ...ready.flatMap(row => row.outletIds)])] },
    dms: canonicalDmsState({ ...dms, expansions: dms.expansions.map(row => ready.includes(row) ? { ...row, completedDay: day } : row) }),
    chargedCostVnd: 0,
  }
}

/** The authoritative round opts in separately from the standalone family transitions. */
export function requireDmsMarketContent(command: Command, content: Content): void {
  if (!content.market?.dms && (command.type === 'RUN_PROMOTION' || command.type === 'RUN_MARKETING'
    || command.type === 'SET_SEGMENT_PRICE' || (command.type === 'SET_TARGET_SEGMENT' && command.segment !== null))) {
    throw new Error('DMS campaigns and segment pricing/targeting are not available yet without market.dms content')
  }
}

/** One validated daily snapshot: targeting filters new offers, signed campaigns keep their original audience. */
export function prepareDmsMarket(input: Context) {
  const context = ContextSchema.parse(input)
  checkContext(context)
  const { content, company, dms, day, activeDmsStars } = context
  const config = content.market?.dms
  const enabled = config !== undefined && (activeDmsStars ?? 0) >= 2
  const target = enabled ? dms.targetSegment ?? null : null
  const outletSegments = new Map(config?.outletSegments.map(row => [row.outletId, row.segment]))
  return {
    allowsOutlet: (outletId: string) => target === null || outletSegments.get(outletId) === target,
    campaigns: !enabled ? [] : (dms.campaigns ?? []).filter(row => row.committedDay <= day && day < row.endDay
      && content.skus.some(sku => sku.id === row.skuId && sku.categoryId === company.categoryId))
      .map(row => ({ companyId: company.id, regionId: row.regionId, skuId: row.skuId, segment: row.segment, dailyProspects: row.dailyProspects })),
  }
}

const PriceContextSchema = ContextSchema.extend({ previousPublicReport: PublicPriceReportSchema.optional() })
const PriceInputSchema = PriceContextSchema.extend({
  skuId: SkuIdSchema, outletId: OutletIdSchema, signedOrder: GtOrderSchema.nullable(),
  segment: SegmentSchema.optional(),
})
function checkPriceContext(context: z.infer<typeof PriceContextSchema>): void {
  checkContext(context)
  const report = context.previousPublicReport
  if (report && report.week !== Math.ceil(context.day / 7) - 1) throw new Error('Price rules require the previous week public report')
  if (report?.prices.some(row => !context.content.regions.some(region => region.id === row.regionId)
    || !context.content.skus.some(item => item.id === row.skuId))) throw new Error('Unknown public price scope')
}

/** Validate once per company/day; only typed catalogue IDs enter the inner quote loop. */
export function prepareDmsPrices(input: z.infer<typeof PriceContextSchema>) {
  const context = PriceContextSchema.parse(input)
  checkPriceContext(context)
  const segments = new Map(context.content.market?.dms?.outletSegments.map(row => [row.outletId, row.segment]))
  return (skuId: string, outletId: string) => dmsPrice({ ...context, skuId, outletId, signedOrder: null,
    segment: segments.get(outletId) })
}
/** GT price only: discounts change the next net wholesale offer, not GT shelf prices or signed invoices. */
export function resolveDmsPrice(input: z.infer<typeof PriceInputSchema>): {
  unitPriceVnd: number; source: 'SIGNED' | 'SEGMENT' | 'COMPETITOR' | 'AUTO' | 'REGION' | 'SKU' | 'GENERIC'; discountBps: number
} {
  const context = PriceInputSchema.parse(input)
  if (context.signedOrder === null) checkPriceContext(context)
  else checkContext(context)
  return dmsPrice(context)
}

function dmsPrice(context: z.infer<typeof PriceInputSchema>): {
  unitPriceVnd: number; source: 'SIGNED' | 'SEGMENT' | 'COMPETITOR' | 'AUTO' | 'REGION' | 'SKU' | 'GENERIC'; discountBps: number
} {
  const { company, dms, content, activeDmsStars, skuId, outletId, signedOrder } = context
  const sku = content.skus.find(row => row.id === skuId)
  if (!sku || !company.partnerOutletIds.includes(outletId)) throw new Error('Price requires a known SKU and partner outlet')
  if (signedOrder !== null) {
    if (signedOrder.companyId !== company.id || signedOrder.skuId !== skuId || signedOrder.outletId !== outletId
      || signedOrder.clusterId !== content.outlets.find(row => row.id === outletId)!.clusterId) throw new Error('Signed order scope mismatch')
    return { unitPriceVnd: signedOrder.wholesalePriceVnd, source: 'SIGNED', discountBps: 0 }
  }
  if (sku.categoryId !== company.categoryId) throw new Error('SKU does not belong to the company sector')
  const regional = (activeDmsStars ?? 0) < 2 ? undefined : dms.regionPrices?.find(row => row.skuId === skuId
    && row.regionId === regionForOutlet(content, outletId))
  const override = activeDmsStars === null ? undefined : company.policies.prices.find(row => row.skuId === skuId)
  const regionId = regionForOutlet(content, outletId)
  const segmented = activeDmsStars === 3 ? dms.segmentPrices?.find(row => row.skuId === skuId
    && row.regionId === regionId && row.segment === context.segment) : undefined
  const report = context.previousPublicReport
  const rule = activeDmsStars === 3 ? dms.competitorRules?.find(row => row.enabled && row.regionId === regionId && row.skuId === skuId) : undefined
  const auto = activeDmsStars === 3 ? dms.autoPrices?.find(row => row.enabled && row.regionId === regionId && row.skuId === skuId) : undefined
  const observed = (companyId: string) => report?.prices.find(row => row.companyId === companyId && row.regionId === regionId && row.skuId === skuId)
  const bounded = (row: z.infer<typeof PricePolicySchema>, priceVnd: number) => Math.max(row.minPriceVnd,
    Math.min(row.maxPriceVnd, mulDivFloor(priceVnd, row.priceBps, 10_000)))
  const rival = rule ? observed(rule.rivalCompanyId) : undefined
  const own = auto ? observed(company.id) : undefined
  // Rival rules supply the reference for auto-price; without a rule, automation uses the public own-price observation.
  const ruledPrice = rule && rival ? bounded(rule, rival.priceVnd) : undefined
  const autoReference = ruledPrice ?? own?.priceVnd
  const automaticPrice = auto && autoReference !== undefined ? bounded(auto, autoReference) : undefined
  // Match the existing generic quote's 100-VND tick; new overrides retain integer-VND precision.
  const gross = segmented?.priceVnd ?? automaticPrice ?? ruledPrice ?? regional?.priceVnd ?? override?.priceVnd
    ?? Math.floor(mulDivFloor(sku.wholesalePriceVnd, company.policies.priceIndexBps, 10_000) / 100) * 100
  const discountBps = activeDmsStars === null ? 0 : dms.discounts.find(row => row.outletId === outletId && row.skuId === skuId)?.discountBps ?? 0
  const source = segmented ? 'SEGMENT' : automaticPrice !== undefined ? 'AUTO' : ruledPrice !== undefined ? 'COMPETITOR'
    : regional ? 'REGION' : override ? 'SKU' : 'GENERIC'
  return { unitPriceVnd: mulDivFloor(gross, 10_000 - discountBps, 10_000), source, discountBps }
}

/** Null region is one shared manual pool, not a full copy of capacity for every region. */
export function getDmsSalesCapacity(input: z.infer<typeof ContextSchema>): {
  regionId: Content['regions'][number]['id'] | null; headcount: number; outletsPerDay: number
}[] {
  const context = ContextSchema.parse(input)
  checkContext(context)
  const total = activeSales(context.company, context.day)
  const perSales = context.content.roles.find(row => row.role === 'sales')!.dailyCapacity
  if (context.activeDmsStars === null || !context.dms.salesAssignments.length) {
    const headcount = Math.max(0, total - pendingSales(context.dms))
    return [{ regionId: null, headcount, outletsPerDay: checked(BigInt(headcount) * BigInt(perSales)) }]
  }
  return reconcileSalesAssignments(context).map(row => {
    const headcount = Math.max(0, row.headcount - pendingSales(context.dms, row.regionId))
    return { regionId: row.regionId, headcount, outletsPerDay: checked(BigInt(headcount) * BigInt(perSales)) }
  })
}

/** Targeting guides reach, never removes non-target households or changes their wallets. */
export function getDmsTargetSegment(input: z.infer<typeof ContextSchema>): z.infer<typeof SegmentSchema> | null {
  const context = ContextSchema.parse(input)
  checkContext(context)
  return (context.activeDmsStars ?? 0) >= 2 ? context.dms.targetSegment ?? null : null
}

const ReachInputSchema = ContextSchema.extend({
  regionId: RegionIdSchema, skuId: SkuIdSchema, segment: SegmentSchema,
  // Authoritative remaining prospects in this shared market bucket, not an extra pool per company/channel.
  availableProspects: QtySchema,
})
/** Promotions use the GDD's paid-awareness option, not a second price/demand multiplier. */
export function getDmsCampaignReach(input: z.infer<typeof ReachInputSchema>): number {
  const context = ReachInputSchema.parse(input)
  checkContext(context)
  const target = context.dms.targetSegment ?? null
  if (!context.content.skus.some(row => row.id === context.skuId && row.categoryId === context.company.categoryId)
    || !context.content.regions.some(row => row.id === context.regionId)) throw new Error('Unknown campaign audience scope')
  if ((context.activeDmsStars ?? 0) < 2 || (target !== null && target !== context.segment)) return 0
  const prospects = (context.dms.campaigns ?? []).filter(row => row.regionId === context.regionId
    && row.skuId === context.skuId && (row.segment === null || row.segment === context.segment)
    && row.committedDay <= context.day && context.day < row.endDay)
    .reduce((total, row) => total + BigInt(row.dailyProspects), 0n)
  return Number(prospects < BigInt(context.availableProspects) ? prospects : BigInt(context.availableProspects))
}

const ExclusiveInputSchema = z.strictObject({
  content: ContentOnce, day: SimulationDaySchema, outletId: OutletIdSchema, skuId: SkuIdSchema,
  contracts: z.array(ExclusiveSchema),
})
/** New GT offers only; signed orders survive, and software rights do not cancel a paid exclusive. */
export function resolveDmsExclusiveSupplier(input: z.infer<typeof ExclusiveInputSchema>): string | null {
  const { content, day, outletId, skuId, contracts } = ExclusiveInputSchema.parse(input)
  if (!content.outlets.some(row => row.id === outletId) || !content.skus.some(row => row.id === skuId)) throw new Error('Unknown exclusive scope')
  checkExclusives(contracts, content, day)
  return contracts.find(row => row.outletId === outletId && row.skuId === skuId
    && row.committedDay <= day && day < row.endDay)?.companyId ?? null
}

const ReservedCreditSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, outletId: OutletIdSchema, amountVnd: MoneyVndSchema,
})
const CreditInputSchema = ContextSchema.extend({
  outletId: OutletIdSchema, creditLimits: CreditLimitsSchema.nullable(), receivables: z.array(ReceivableSchema),
  reservedCredits: z.array(ReservedCreditSchema).optional(),
})
const CreditBookSchema = z.strictObject({
  contexts: z.array(ContextSchema.extend({ creditLimits: CreditLimitsSchema.nullable() })),
  receivables: z.array(ReceivableSchema), reservedCredits: z.array(ReservedCreditSchema),
})

/** One validated, indexed credit snapshot for the day's sequential reorder admissions. */
export function createDmsCreditBook(input: z.infer<typeof CreditBookSchema>) {
  const { contexts, receivables, reservedCredits } = CreditBookSchema.parse(input)
  const owners = new Map(contexts.map(context => {
    checkContext(context)
    return [context.company.id, context] as const
  }))
  const ids = new Set<string>()
  const byCompany = new Map<string, bigint>(), byOutlet = new Map<string, bigint>(), byPair = new Map<string, bigint>()
  const reserve = ({ id, companyId, outletId, amountVnd }: z.infer<typeof ReservedCreditSchema>) => {
    if (ids.has(id)) throw new Error('Duplicate DMS credit exposure')
    ids.add(id)
    const amount = BigInt(amountVnd), pair = `${companyId}:${outletId}`
    byCompany.set(companyId, (byCompany.get(companyId) ?? 0n) + amount)
    byOutlet.set(outletId, (byOutlet.get(outletId) ?? 0n) + amount)
    byPair.set(pair, (byPair.get(pair) ?? 0n) + amount)
  }
  for (const row of receivables) reserve({ ...row, amountVnd: row.outstandingVnd })
  for (const row of reservedCredits) reserve(row)
  const outlets = new Map(contexts[0]?.content.outlets.map(outlet => [outlet.id, outlet]))
  return {
    reserve,
    headroom(companyId: string, outletId: string): number {
      const context = owners.get(companyId)
      const outlet = outlets.get(outletId)
      if (!context || !outlet || !context.company.partnerOutletIds.includes(outletId)) throw new Error('Credit requires a known partner outlet')
      const ownLimit = (context.activeDmsStars ?? 0) < 2 ? outlet.creditLimitVnd
        : context.dms.creditPolicies?.find(row => row.outletId === outletId)?.creditLimitVnd ?? outlet.creditLimitVnd
      return Math.max(0, Math.min(
        ownLimit - checked(byPair.get(`${companyId}:${outletId}`) ?? 0n),
        outlet.creditLimitVnd - checked(byOutlet.get(outletId) ?? 0n),
        context.creditLimits === null ? Number.MAX_SAFE_INTEGER : context.creditLimits.receivableLimitVnd - checked(byCompany.get(companyId) ?? 0n),
      ))
    },
  }
}
/** New orders only: signed invoices stay payable even after a limit cut or downgrade. */
export function getDmsCreditHeadroom(input: z.infer<typeof CreditInputSchema>): number {
  const context = CreditInputSchema.parse(input)
  checkContext(context)
  const { company, dms, content, activeDmsStars, outletId, creditLimits, receivables } = context
  const outlet = content.outlets.find(row => row.id === outletId)
  if (!outlet || !company.partnerOutletIds.includes(outletId)) throw new Error('Credit requires a known partner outlet')
  const exposures = [...receivables.map(row => ({ ...row, amountVnd: row.outstandingVnd })), ...(context.reservedCredits ?? [])]
  if (new Set(exposures.map(row => row.id)).size !== exposures.length) throw new Error('Duplicate DMS credit exposure')
  const ownLimit = (activeDmsStars ?? 0) < 2 ? outlet.creditLimitVnd
    : dms.creditPolicies?.find(row => row.outletId === outletId)?.creditLimitVnd ?? outlet.creditLimitVnd
  const total = (rows: typeof exposures) => checked(rows.reduce((sum, row) => sum + BigInt(row.amountVnd), 0n))
  const own = exposures.filter(row => row.companyId === company.id)
  return Math.max(0, Math.min(
    ownLimit - total(own.filter(row => row.outletId === outletId)),
    outlet.creditLimitVnd - total(exposures.filter(row => row.outletId === outletId)),
    creditLimits === null ? Number.MAX_SAFE_INTEGER : creditLimits.receivableLimitVnd - total(own),
  ))
}
