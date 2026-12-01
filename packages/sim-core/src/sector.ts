import { z } from 'zod'
import {
  BpsSchema, CategoryIdSchema, CompanySchema, CompanySectorStateSchema, IdSchema,
  MoneyVndSchema, SectorContentSchema, SectorSwitchQuoteSchema, SimulationDaySchema,
  SwitchSectorCommandSchema,
  type Company, type CompanySectorState, type SectorContent, type SectorSwitchQuote,
} from '@tc/contracts'

const CostsSchema = z.strictObject({
  refitVnd: MoneyVndSchema,
  storageVnd: MoneyVndSchema,
  openingStockVnd: MoneyVndSchema,
  twoWeekOperatingVnd: MoneyVndSchema,
})
const ContextSchema = z.strictObject({
  company: CompanySchema,
  sector: CompanySectorStateSchema,
  content: SectorContentSchema,
  day: SimulationDaySchema,
})
const SwitchInputSchema = ContextSchema.extend({
  commands: z.array(SwitchSectorCommandSchema),
  reservedCashVnd: MoneyVndSchema,
  costs: CostsSchema,
  /** Authoritative region/outlet storage eligibility; Beta cannot buy missing capabilities. */
  targetStorageAvailable: z.boolean(),
  weeksRemaining: z.number().int().min(0).max(52),
  paybackWeeks: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
})
const LockInputSchema = SwitchInputSchema.extend({
  projectId: IdSchema,
  regionalFitBps: BpsSchema,
  /** Retention since the returning sector's evaluatedDay; supplied by measured content, never a default. */
  returnRetentionBps: BpsSchema,
})
const AdvanceInputSchema = ContextSchema.extend({
  /** Derived from target-sector stock, storage and selling points, not client assertions. */
  readiness: z.strictObject({
    hasSellableStock: z.boolean(), suitableStorage: z.boolean(), eligibleSellingPoint: z.boolean(),
  }),
})

export type SectorSwitchInput = z.infer<typeof SwitchInputSchema>
export type SectorLockInput = z.infer<typeof LockInputSchema>
export type SectorAdvanceInput = z.infer<typeof AdvanceInputSchema>
export type SectorSwitchBlocker = 'MULTIPLE_SWITCH_COMMANDS' | 'SAME_SECTOR' | 'UNKNOWN_SECTOR'
  | 'PROJECT_IN_PROGRESS' | 'COOLDOWN' | 'INSUFFICIENT_CASH' | 'STORAGE_UNAVAILABLE'
export type SectorSwitchValidation = {
  quote: SectorSwitchQuote | null
  blockers: SectorSwitchBlocker[]
  warnings: ('LATE_SWITCH' | 'TWO_WEEK_CASH_SHORTFALL')[]
}
export type SectorTransitionResult = {
  company: Company
  sector: CompanySectorState
  /** Post this amount once with the returned slices in the same atomic lock transaction. */
  chargedFeeVnd: number
}

function checkContext(input: z.infer<typeof ContextSchema>): void {
  const { company, sector, content, day } = input
  if (company.id !== sector.companyId || company.categoryId !== sector.currentCategoryId) {
    throw new Error('Sector state must match the canonical company')
  }
  if ((sector.lastCompletedDay ?? 0) > day || (sector.activeProject?.committedDay ?? 0) > day
    || sector.recognition.some(row => row.evaluatedDay > day)) {
    throw new Error('Sector state contains future activity')
  }
  const project = sector.activeProject
  if (!content.profiles.some(profile => profile.categoryId === sector.currentCategoryId)
    || sector.recognition.some(row => !content.profiles.some(profile => profile.categoryId === row.categoryId))
    || (project && !content.profiles.some(profile => profile.categoryId === project.toCategoryId))) {
    throw new Error('Sector state references an unknown sector')
  }
}

function switchRule(content: SectorContent, from: string, to: string) {
  const source = content.profiles.find(profile => profile.categoryId === from)!
  const target = content.profiles.find(profile => profile.categoryId === to)!
  const near = source.storageGroupId === target.storageGroupId
    && source.outletNetworkId === target.outletNetworkId
    && source.primaryBuyerGroupId === target.primaryBuyerGroupId
  return content.rules.find(rule => rule.kind === (near ? 'NEAR' : 'FAR'))!
}

function evaluateSwitch(input: SectorSwitchInput): SectorSwitchValidation {
  checkContext(input)
  const { company, sector, content, day, commands, costs } = input
  if (input.reservedCashVnd > company.cash) throw new Error('Reserved cash exceeds company cash')
  const result: SectorSwitchValidation = { quote: null, blockers: [], warnings: [] }
  if (commands.length === 0) return result
  if (commands.length > 1) {
    result.blockers.push('MULTIPLE_SWITCH_COMMANDS')
    return result
  }
  const target = commands[0].targetCategoryId
  if (!content.profiles.some(profile => profile.categoryId === target)) {
    result.blockers.push('UNKNOWN_SECTOR')
    return result
  }
  if (target === sector.currentCategoryId) {
    result.blockers.push('SAME_SECTOR')
    return result
  }
  const rule = switchRule(content, sector.currentCategoryId, target)
  const availableCash = company.cash - input.reservedCashVnd
  const total = BigInt(rule.feeVnd) + BigInt(costs.refitVnd) + BigInt(costs.storageVnd)
    + BigInt(costs.openingStockVnd) + BigInt(costs.twoWeekOperatingVnd)
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Sector quote overflow')
  const quoteBlockers: SectorSwitchQuote['blockers'] = []
  if (sector.activeProject !== null) quoteBlockers.push('PROJECT_IN_PROGRESS')
  if (sector.lastCompletedDay !== null && day < sector.lastCompletedDay + content.cooldownDays) {
    quoteBlockers.push('COOLDOWN')
  }
  result.blockers.push(...quoteBlockers)
  if (availableCash < rule.feeVnd) result.blockers.push('INSUFFICIENT_CASH')
  if (!input.targetStorageAvailable) result.blockers.push('STORAGE_UNAVAILABLE')
  // The gross two-week preview is not a reservation or an immediate purchase authorization.
  if (BigInt(availableCash) < total) {
    quoteBlockers.push('INSUFFICIENT_CASH')
    result.warnings.push('TWO_WEEK_CASH_SHORTFALL')
  }
  if (input.weeksRemaining <= rule.preparationDays / 7
    || (input.paybackWeeks !== null && BigInt(input.weeksRemaining) <= BigInt(rule.preparationDays / 7) + BigInt(input.paybackWeeks))) {
    result.warnings.push('LATE_SWITCH')
  }
  result.quote = SectorSwitchQuoteSchema.parse({
    fromCategoryId: sector.currentCategoryId, toCategoryId: target, kind: rule.kind,
    switchFeeVnd: rule.feeVnd, ...costs, twoWeekCashRequiredVnd: Number(total),
    readyDay: day + rule.preparationDays, blockers: quoteBlockers,
  })
  return result
}

/** Read-only PREPARE/lock validation. An empty draft cancels without a charge or refund. */
export function validateSectorSwitch(input: SectorSwitchInput): SectorSwitchValidation {
  return evaluateSwitch(SwitchInputSchema.parse(input))
}

/** Called only for the final locked draft; existing projects are never replaced or refunded. */
export function lockSectorSwitch(input: SectorLockInput): SectorTransitionResult {
  const parsed = LockInputSchema.parse(input)
  const validation = evaluateSwitch(parsed)
  if (validation.blockers.length) throw new Error(`Sector switch blocked: ${validation.blockers.join(', ')}`)
  const { company, sector, day } = parsed
  const quote = validation.quote
  if (quote === null) return { company, sector, chargedFeeVnd: 0 }
  const source = sector.recognition.find(row => row.categoryId === sector.currentCategoryId)!
  const previous = sector.recognition.find(row => row.categoryId === quote.toCategoryId)
  if (previous?.evaluatedDay === day && parsed.returnRetentionBps !== 10_000) {
    throw new Error('Returning recognition cannot decay without elapsed time')
  }
  const rule = switchRule(parsed.content, sector.currentCategoryId, quote.toCategoryId)
  const initialRecognitionBps = previous
    ? Number(BigInt(previous.recognitionBps) * BigInt(parsed.returnRetentionBps) / 10_000n)
    : Number(BigInt(source.recognitionBps) * BigInt(rule.recognitionTransferCapBps) * BigInt(parsed.regionalFitBps) / 100_000_000n)
  const nextSector = CompanySectorStateSchema.parse({
    ...sector,
    activeProject: {
      id: parsed.projectId, fromCategoryId: sector.currentCategoryId, toCategoryId: quote.toCategoryId,
      kind: quote.kind, committedDay: day, readyDay: quote.readyDay,
      chargedFeeVnd: quote.switchFeeVnd, initialRecognitionBps,
    },
  })
  return { company: { ...company, cash: company.cash - quote.switchFeeVnd }, sector: nextSector, chargedFeeVnd: quote.switchFeeVnd }
}

/** No stock, obligations, sites, staff or technology are copied, liquidated or reset by a pivot. */
export function advanceSectorSwitch(input: SectorAdvanceInput): SectorTransitionResult {
  const parsed = AdvanceInputSchema.parse(input)
  checkContext(parsed)
  const { company, sector, day, readiness } = parsed
  const project = sector.activeProject
  if (project === null || day < project.readyDay || !readiness.hasSellableStock
    || !readiness.suitableStorage || !readiness.eligibleSellingPoint) {
    return { company, sector, chargedFeeVnd: 0 }
  }
  const recognition = sector.recognition.map(row => row.categoryId === sector.currentCategoryId
    ? { ...row, lastActiveDay: day, evaluatedDay: day } : row)
  const target = {
    categoryId: project.toCategoryId, recognitionBps: project.initialRecognitionBps,
    lastActiveDay: day, evaluatedDay: day,
  }
  const previousIndex = recognition.findIndex(row => row.categoryId === target.categoryId)
  if (previousIndex < 0) recognition.push(target)
  else recognition[previousIndex] = target
  return {
    company: { ...company, categoryId: target.categoryId },
    sector: CompanySectorStateSchema.parse({
      ...sector, currentCategoryId: target.categoryId, activeProject: null, lastCompletedDay: day, recognition,
    }),
    chargedFeeVnd: 0,
  }
}

/** Apply to all new manual/auto POs; signed POs bypass this gate and retain their settlement path. */
export function canPlaceSectorPurchaseOrder(sector: CompanySectorState, categoryId: string): boolean {
  const parsed = CompanySectorStateSchema.parse(sector)
  const category = CategoryIdSchema.parse(categoryId)
  return category === (parsed.activeProject?.toCategoryId ?? parsed.currentCategoryId)
}
