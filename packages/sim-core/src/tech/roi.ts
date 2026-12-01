import { z } from 'zod'
import {
  CompanyIdSchema, IdSchema, LedgerEntrySchema, MoneyVndSchema, TechEffectSchema, TechProductIdSchema,
  type LedgerEntry,
} from '@tc/contracts'

const WeekSchema = z.number().int().min(1).max(52)
const monetaryScopes = new Set<z.infer<typeof TechEffectSchema>['scope']>([
  'process_loss', 'variable_freight', 'theft_loss', 'digital_infrastructure',
  'recurring_it', 'variable_admin', 'facility_investment', 'countered_cyber_loss',
])
const EffectSchema = z.strictObject({
  recordId: IdSchema,
  scope: TechEffectSchema.shape.scope,
  eligibleBaseCostVnd: MoneyVndSchema.nullable(),
  eligiblePaidCostVnd: MoneyVndSchema.nullable(),
}).superRefine((effect, ctx) => {
  if ((effect.eligibleBaseCostVnd === null) !== (effect.eligiblePaidCostVnd === null)) {
    ctx.addIssue({ code: 'custom', message: 'ROI costs must both be measured or both be null' })
  }
  if (effect.eligibleBaseCostVnd !== null && !monetaryScopes.has(effect.scope)) {
    ctx.addIssue({ code: 'custom', message: 'Non-monetary effects cannot be converted to direct savings' })
  }
})
const InputSchema = z.strictObject({
  companyId: CompanyIdSchema,
  productId: TechProductIdSchema,
  throughWeek: WeekSchema,
  ledger: z.array(LedgerEntrySchema),
  // Include attributable reroll/vendor-switch payments, not refunds or unrelated IT spend.
  acquisitionTxIds: z.array(IdSchema),
  weeks: z.array(z.strictObject({
    week: WeekSchema,
    // Link the service week's accrual once, even if billed at the preceding lock or left payable.
    recurringFeeTxIds: z.array(IdSchema),
    effects: z.array(EffectSchema),
  })).max(52),
})

export type TechRoiEffect = z.infer<typeof EffectSchema>
export type TechRoiInput = z.infer<typeof InputSchema>
export type TechRoiWeek = {
  week: number
  eligibleBaseCostVnd: number
  eligiblePaidCostVnd: number
  directSavingVnd: number
  recurringFeeVnd: number
  netSavingVnd: number
  measuredEffects: number
  effects: (TechRoiEffect & { directSavingVnd: number | null })[]
}
export type TechRoiResult = {
  companyId: string
  productId: string
  throughWeek: number
  totalAcquisitionCostVnd: number
  weeks: TechRoiWeek[]
  latest: TechRoiWeek | null
  rollingWindowWeeks: 4
  rollingObservedWeeks: number
  rollingPositiveNetSavingVnd: number | null
  estimatedPaybackWeeks: number | null
  paybackUnavailableReason: 'NO_OBSERVATIONS' | 'UNMEASURED_BENEFIT' | 'NON_POSITIVE_NET_SAVING' | null
}

function checked(value: bigint): number {
  if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('ROI arithmetic overflow')
  }
  return Number(value)
}

// shortcut: producers must supply disjoint final product/effect cost slices; add shared attribution contracts when T240 wires records.
/** Estimate from completed own observations only; null effects never become hypothetical income. */
export function calculateTechRoi(input: TechRoiInput): TechRoiResult {
  const own = InputSchema.parse(input)
  const ledger = new Map<string, LedgerEntry>()
  for (const entry of own.ledger) {
    if (entry.companyId !== own.companyId || entry.week > own.throughWeek) {
      throw new Error('ROI requires own completed ledger only')
    }
    if (ledger.has(entry.txId)) throw new Error('Duplicate ROI ledger transaction')
    ledger.set(entry.txId, entry)
  }
  const usedTransactions = new Set<string>()
  function cost(txId: string, recurringWeek?: number): bigint {
    if (usedTransactions.has(txId)) throw new Error('Duplicate ROI cost attribution')
    usedTransactions.add(txId)
    const entry = ledger.get(txId)
    if (!entry) throw new Error('Missing ROI ledger transaction')
    if (recurringWeek !== undefined && entry.week !== recurringWeek && entry.week !== recurringWeek - 1) {
      throw new Error('ROI upkeep must accrue in its service week or preceding lock')
    }
    // Settlement is not a second expense; asset disposal is not a new acquisition or upkeep fee.
    const debitAccounts = recurringWeek === undefined ? ['tech_asset', 'tech_fees'] : ['tech_fees']
    if (entry.lines.some(line => line.debit > 0 ? !debitAccounts.includes(line.account)
      : line.account !== 'cash' && (recurringWeek === undefined || line.account !== 'payable'))) {
      throw new Error('ROI cost must be a tech acquisition payment or upkeep accrual')
    }
    return entry.lines.reduce((total, line) => total + BigInt(line.debit), 0n)
  }
  const totalAcquisitionCostVnd = checked(own.acquisitionTxIds.reduce((total, txId) => total + cost(txId), 0n))
  const seenWeeks = new Set<number>()
  const seenEffects = new Set<string>()
  const weeks: TechRoiWeek[] = [...own.weeks].sort((a, b) => a.week - b.week).map(row => {
    if (row.week > own.throughWeek || seenWeeks.has(row.week)) throw new Error('Duplicate or future ROI observation week')
    seenWeeks.add(row.week)
    const effects = [...row.effects].sort((a, b) => a.recordId < b.recordId ? -1 : a.recordId > b.recordId ? 1 : 0).map(effect => {
      if (seenEffects.has(effect.recordId)) throw new Error('Duplicate ROI effect attribution')
      seenEffects.add(effect.recordId)
      return {
        ...effect,
        directSavingVnd: effect.eligibleBaseCostVnd === null ? null
          : effect.eligibleBaseCostVnd - effect.eligiblePaidCostVnd!,
      }
    })
    const eligibleBaseCostVnd = checked(effects.reduce((total, effect) => total + BigInt(effect.eligibleBaseCostVnd ?? 0), 0n))
    const eligiblePaidCostVnd = checked(effects.reduce((total, effect) => total + BigInt(effect.eligiblePaidCostVnd ?? 0), 0n))
    const directSavingVnd = eligibleBaseCostVnd - eligiblePaidCostVnd
    const recurringFeeVnd = checked(row.recurringFeeTxIds.reduce((total, txId) => total + cost(txId, row.week), 0n))
    return {
      week: row.week, eligibleBaseCostVnd, eligiblePaidCostVnd, directSavingVnd, recurringFeeVnd,
      netSavingVnd: checked(BigInt(directSavingVnd) - BigInt(recurringFeeVnd)),
      measuredEffects: effects.filter(effect => effect.directSavingVnd !== null).length,
      effects,
    }
  })
  const window = weeks.filter(row => row.week > own.throughWeek - 4)
  // Positive part of the signed mean, not the mean of profitable weeks; gaps are unknown, never invented zeros.
  const netTotal = window.reduce((total, row) => total + BigInt(row.netSavingVnd), 0n)
  const rollingPositiveNetSavingVnd = window.length === 0 ? null
    : checked(netTotal <= 0n ? 0n : netTotal / BigInt(window.length))
  const latest = weeks.find(row => row.week === own.throughWeek) ?? null
  const paybackUnavailableReason = latest === null ? 'NO_OBSERVATIONS'
    : latest.measuredEffects === 0 ? 'UNMEASURED_BENEFIT'
      : latest.netSavingVnd <= 0 || !rollingPositiveNetSavingVnd ? 'NON_POSITIVE_NET_SAVING' : null
  return {
    companyId: own.companyId, productId: own.productId, throughWeek: own.throughWeek,
    totalAcquisitionCostVnd, weeks, latest, rollingWindowWeeks: 4, rollingObservedWeeks: window.length,
    rollingPositiveNetSavingVnd, paybackUnavailableReason,
    estimatedPaybackWeeks: paybackUnavailableReason === null ? totalAcquisitionCostVnd / rollingPositiveNetSavingVnd! : null,
  }
}
