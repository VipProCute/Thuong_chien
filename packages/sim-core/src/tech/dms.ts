import { z } from 'zod'
import {
  BpsSchema, CommandSchema, CompanyIdSchema, CompanySchema, ContentSchema, GtOrderSchema,
  IdSchema, MoneyVndSchema, OutletIdSchema, PhaseSchema, QtySchema, RegionIdSchema,
  SimulationDaySchema, SkuIdSchema, TechStarsSchema, mulDivFloor,
  type Company, type Content,
} from '@tc/contracts'

const AssignmentSchema = z.strictObject({ regionId: RegionIdSchema, headcount: QtySchema.max(10_000) })
const DiscountSchema = z.strictObject({ outletId: OutletIdSchema, skuId: SkuIdSchema, discountBps: BpsSchema })
const ExpansionTermsSchema = z.strictObject({
  id: IdSchema, regionId: RegionIdSchema, outletIds: z.array(OutletIdSchema).min(1),
  costVnd: MoneyVndSchema.positive(), requiredSales: QtySchema.positive().max(10_000),
  leadTimeDays: SimulationDaySchema.positive(),
}).refine(value => new Set(value.outletIds).size === value.outletIds.length, 'Duplicate expansion outlet')
const ExpansionSchema = ExpansionTermsSchema.safeExtend({
  committedDay: SimulationDaySchema, readyDay: SimulationDaySchema, completedDay: SimulationDaySchema.nullable(),
}).refine(value => value.readyDay === value.committedDay + value.leadTimeDays
  && (value.completedDay === null || value.completedDay >= value.readyDay), 'Invalid expansion timing')

// Family-local opt-in shapes until the coordinator adds the missing shared commands/state slice.
export const DmsStateSchema = z.strictObject({
  companyId: CompanyIdSchema, salesAssignments: z.array(AssignmentSchema),
  discounts: z.array(DiscountSchema), expansions: z.array(ExpansionSchema),
}).superRefine((state, ctx) => {
  for (const keys of [state.salesAssignments.map(row => row.regionId),
    state.discounts.map(row => `${row.outletId}:${row.skuId}`), state.expansions.map(row => row.id),
    state.expansions.flatMap(row => row.outletIds)]) {
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'Duplicate DMS scope or commitment' })
  }
})
export const DmsCommandSchema = z.discriminatedUnion('type', [
  CommandSchema.options[0], CommandSchema.options[4],
  z.strictObject({ type: z.literal('SET_SALES_ASSIGNMENT'), assignments: z.array(AssignmentSchema) })
    .refine(command => new Set(command.assignments.map(row => row.regionId)).size === command.assignments.length,
      'Duplicate sales region'),
  z.strictObject({ type: z.literal('SET_DISCOUNT'), ...DiscountSchema.shape }),
])
const ContextSchema = z.strictObject({
  company: CompanySchema, dms: DmsStateSchema, content: ContentSchema, day: SimulationDaySchema,
  // Supplied by the authoritative final-lock resolver after purchase timing, upkeep and applicability.
  activeDmsStars: TechStarsSchema.nullable(),
})
const DraftSchema = ContextSchema.extend({
  phase: PhaseSchema, commands: z.array(z.unknown()).max(50), reservedCashVnd: MoneyVndSchema,
  // Authoritative content/quote inputs, never client-supplied prices, staffing or activation times.
  expansionTerms: z.array(ExpansionTermsSchema),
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
export type DmsTransition = { company: Company; dms: DmsState; chargedCostVnd: number }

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
function checkContext({ company, dms, content, day }: Context): void {
  if (company.id !== dms.companyId) throw new Error('DMS state must belong to the company')
  if (!content.regions.some(row => row.id === company.regionId)
    || !content.categories.some(row => row.id === company.categoryId)) throw new Error('Unknown company region or sector')
  if (company.partnerOutletIds.some(id => !content.outlets.some(row => row.id === id))
    || dms.salesAssignments.some(row => !content.regions.some(region => region.id === row.regionId))
    || dms.discounts.some(row => !company.partnerOutletIds.includes(row.outletId)
      || !content.skus.some(sku => sku.id === row.skuId))) throw new Error('Unknown DMS scope')
  for (const project of dms.expansions) {
    if (project.committedDay > day || (project.completedDay !== null && project.completedDay > day)
      || project.outletIds.some(id => regionForOutlet(content, id) !== project.regionId)
      || (project.completedDay !== null && project.outletIds.some(id => !company.partnerOutletIds.includes(id)))) {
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

function evaluate(input: DmsInput): DmsValidation & DmsTransition {
  checkContext(input)
  if (input.reservedCashVnd > input.company.cash) throw new Error('Reserved cash exceeds company cash')
  if (new Set(input.expansionTerms.map(row => row.regionId)).size !== input.expansionTerms.length
    || new Set(input.expansionTerms.map(row => row.id)).size !== input.expansionTerms.length) {
    throw new Error('Ambiguous expansion terms')
  }
  const company = structuredClone(input.company), dms = structuredClone(input.dms)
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
    if (!reason && 'skuId' in command && !input.content.skus.some(sku => sku.id === command.skuId && sku.categoryId === company.categoryId)) {
      reason = 'SKU does not belong to the company sector'
    }
    if (!reason) switch (command.type) {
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
        } else dms.salesAssignments = command.assignments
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
  return result
}

/** Preview reserves accepted expansion costs without changing any caller-owned slice. */
export function validateDmsCommands(input: DmsInput): DmsValidation {
  const { accepted, rejected, reservedCashVnd } = evaluate(DraftSchema.parse(input))
  return { accepted, rejected, reservedCashVnd }
}

/** Revalidate the final draft; persist these slices and the cost ledger entry atomically at lock. */
export function applyDmsCommands(input: DmsInput): DmsTransition {
  const result = evaluate(DraftSchema.parse(input))
  if (result.rejected.length) throw new Error(`DMS draft rejected: ${result.rejected.map(row => row.reason).join('; ')}`)
  return { company: result.company, dms: result.dms, chargedCostVnd: result.chargedCostVnd }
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
    dms: { ...dms, expansions: dms.expansions.map(row => ready.includes(row) ? { ...row, completedDay: day } : row) },
    chargedCostVnd: 0,
  }
}

const PriceInputSchema = ContextSchema.extend({
  skuId: SkuIdSchema, outletId: OutletIdSchema, signedOrder: GtOrderSchema.nullable(),
})
/** GT price only: discounts change the next net wholesale offer, not GT shelf prices or signed invoices. */
export function resolveDmsPrice(input: z.infer<typeof PriceInputSchema>): {
  unitPriceVnd: number; source: 'SIGNED' | 'SKU' | 'GENERIC'; discountBps: number
} {
  const context = PriceInputSchema.parse(input)
  checkContext(context)
  const { company, dms, content, activeDmsStars, skuId, outletId, signedOrder } = context
  const sku = content.skus.find(row => row.id === skuId)
  if (!sku || !company.partnerOutletIds.includes(outletId)) throw new Error('Price requires a known SKU and partner outlet')
  if (signedOrder !== null) {
    if (signedOrder.companyId !== company.id || signedOrder.skuId !== skuId || signedOrder.outletId !== outletId
      || signedOrder.clusterId !== content.outlets.find(row => row.id === outletId)!.clusterId) throw new Error('Signed order scope mismatch')
    return { unitPriceVnd: signedOrder.wholesalePriceVnd, source: 'SIGNED', discountBps: 0 }
  }
  if (sku.categoryId !== company.categoryId) throw new Error('SKU does not belong to the company sector')
  const override = activeDmsStars === null ? undefined : company.policies.prices.find(row => row.skuId === skuId)
  // Match the existing generic quote's 100-VND tick; new SKU overrides retain integer-VND precision.
  const gross = override?.priceVnd ?? Math.floor(mulDivFloor(sku.wholesalePriceVnd, company.policies.priceIndexBps, 10_000) / 100) * 100
  const discountBps = activeDmsStars === null ? 0 : dms.discounts.find(row => row.outletId === outletId && row.skuId === skuId)?.discountBps ?? 0
  return { unitPriceVnd: mulDivFloor(gross, 10_000 - discountBps, 10_000), source: override ? 'SKU' : 'GENERIC', discountBps }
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
  if (context.dms.salesAssignments.reduce((sum, row) => sum + BigInt(row.headcount), 0n) > BigInt(total)) {
    throw new Error('Sales assignments exceed active headcount')
  }
  return context.dms.salesAssignments.map(row => {
    const headcount = Math.max(0, row.headcount - pendingSales(context.dms, row.regionId))
    return { regionId: row.regionId, headcount, outletsPerDay: checked(BigInt(headcount) * BigInt(perSales)) }
  })
}
