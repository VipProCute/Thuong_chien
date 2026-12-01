import { z } from 'zod'
import { CompanyIdSchema, IdSchema, SkuIdSchema, SupplierIdSchema } from './ids.ts'
import { BpsSchema, MoneyVndSchema, QtySchema } from './money.ts'

// T228 ERP loans and supplier credit. Rates/terms are content data; commands never carry them.
const DaySchema = z.number().int().min(0).max(10_000)
const CommandMoneySchema = MoneyVndSchema.max(1_000_000_000_000)
const TermDaysSchema = z.number().int().min(1).max(364)

export const CreditLimitsSchema = z.strictObject({ receivableLimitVnd: MoneyVndSchema, payableLimitVnd: MoneyVndSchema })
export const LoanOfferSchema = z.strictObject({
  id: IdSchema, lenderId: IdSchema, rateBpsPerPeriod: BpsSchema, periodDays: DaySchema.positive(),
  termDays: TermDaysSchema, maxPrincipalVnd: MoneyVndSchema.positive(),
})
export const SupplierCreditTermSchema = z.strictObject({ supplierId: SupplierIdSchema, maxPaymentTermDays: TermDaysSchema })
export const FinanceContentSchema = z.strictObject({
  loanOffers: z.array(LoanOfferSchema).max(20), supplierCreditTerms: z.array(SupplierCreditTermSchema).max(100),
}).superRefine((content, ctx) => {
  if (new Set(content.loanOffers.map(row => row.id)).size !== content.loanOffers.length
    || new Set(content.supplierCreditTerms.map(row => row.supplierId)).size !== content.supplierCreditTerms.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate loan offer or supplier credit term' })
  }
})

/** Simple interest with an integer remainder carried until a whole đồng accrues (T228 erp.ts). */
export const LoanSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, lenderId: IdSchema,
  principalVnd: MoneyVndSchema.positive(), outstandingPrincipalVnd: MoneyVndSchema,
  outstandingInterestVnd: MoneyVndSchema, rateBpsPerPeriod: BpsSchema,
  periodDays: DaySchema.positive(), openedDay: DaySchema,
  dueDay: DaySchema, lastAccruedDay: DaySchema, interestRemainder: QtySchema,
}).superRefine((loan, ctx) => {
  if (loan.outstandingPrincipalVnd > loan.principalVnd || loan.dueDay <= loan.openedDay
    || loan.lastAccruedDay < loan.openedDay || loan.lastAccruedDay > loan.dueDay
    || loan.interestRemainder >= 10_000 * loan.periodDays
    || BigInt(loan.outstandingPrincipalVnd) + BigInt(loan.outstandingInterestVnd) > BigInt(Number.MAX_SAFE_INTEGER)) {
    ctx.addIssue({ code: 'custom', message: 'Invalid loan balance, accrual dates or remainder' })
  }
})
/** Payment term frozen at lock for a canonical purchase order; the debt survives an ERP downgrade. */
export const SupplierCreditSchema = z.strictObject({ purchaseOrderId: IdSchema, paymentTermDays: TermDaysSchema })
export const CompanyFinanceStateSchema = z.strictObject({
  companyId: CompanyIdSchema, creditLimits: CreditLimitsSchema.nullable(),
  loans: z.array(LoanSchema).max(52), supplierCredits: z.array(SupplierCreditSchema).max(1000),
}).superRefine((state, ctx) => {
  if (state.loans.some(loan => loan.companyId !== state.companyId)) ctx.addIssue({ code: 'custom', message: 'Loan belongs to another company' })
  if (new Set(state.loans.map(loan => loan.id)).size !== state.loans.length
    || new Set(state.supplierCredits.map(row => row.purchaseOrderId)).size !== state.supplierCredits.length) {
    ctx.addIssue({ code: 'custom', message: 'Duplicate loan or supplier credit' })
  }
})
export const MatchFinanceStateSchema = z.strictObject({ companies: z.array(CompanyFinanceStateSchema).max(8) })
  .refine(state => new Set(state.companies.map(row => row.companyId)).size === state.companies.length, 'Duplicate finance company')

export const FinanceCommandSchemas = [
  z.strictObject({ type: z.literal('BORROW_LOAN'), offerId: IdSchema, principalVnd: CommandMoneySchema.positive() }),
  z.strictObject({ type: z.literal('REPAY_LOAN'), loanId: IdSchema, principalVnd: CommandMoneySchema, interestVnd: CommandMoneySchema })
    .refine(command => command.principalVnd + command.interestVnd > 0, 'Repayment must be positive'),
  z.strictObject({ type: z.literal('SET_CREDIT_LIMITS'), receivableLimitVnd: CommandMoneySchema, payableLimitVnd: CommandMoneySchema }),
  z.strictObject({ type: z.literal('PLACE_CREDIT_PO'), supplierId: SupplierIdSchema, skuId: SkuIdSchema, qty: QtySchema.positive().max(1_000_000), paymentTermDays: TermDaysSchema }),
] as const

export type CreditLimits = z.infer<typeof CreditLimitsSchema>
export type LoanOffer = z.infer<typeof LoanOfferSchema>
export type FinanceContent = z.infer<typeof FinanceContentSchema>
export type Loan = z.infer<typeof LoanSchema>
export type SupplierCredit = z.infer<typeof SupplierCreditSchema>
export type CompanyFinanceState = z.infer<typeof CompanyFinanceStateSchema>
export type MatchFinanceState = z.infer<typeof MatchFinanceStateSchema>
export type FinanceCommand = z.infer<(typeof FinanceCommandSchemas)[number]>
