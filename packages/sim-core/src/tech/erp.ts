import { z } from 'zod'
import {
  AccountSchema, BpsSchema, CommandSchema, CompanyIdSchema, CompanySchema, IdSchema,
  LedgerEntrySchema, MoneyVndSchema, PayableSchema, PurchaseOrderSchema, QtySchema,
  ReceivableSchema, RoundSchema, SignedMoneyVndSchema, SimulationDaySchema, SkuIdSchema,
  SupplierSchema, TechStarsSchema,
  type Account, type Company, type LedgerEntry, type Payable, type PurchaseOrder,
} from '@tc/contracts'

// Stars are the effective, owner-specific ERP entitlement from the lock/effect resolver, not the draft board.
const StarsSchema = TechStarsSchema.nullable()
const LimitsSchema = z.strictObject({ receivableLimitVnd: MoneyVndSchema, payableLimitVnd: MoneyVndSchema })
const PostingContextSchema = z.strictObject({
  companyId: CompanyIdSchema, txId: IdSchema, week: RoundSchema, day: QtySchema.min(1).max(7),
})
const CreditExposureSchema = z.strictObject({
  companyId: CompanyIdSchema, limits: LimitsSchema,
  receivables: z.array(ReceivableSchema), payables: z.array(PayableSchema),
})

export type ErpCreditLimits = z.infer<typeof LimitsSchema>

function checked(value: bigint): number {
  if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('ERP arithmetic overflow')
  }
  return Number(value)
}

function sum(values: number[]): number {
  return checked(values.reduce((total, value) => total + BigInt(value), 0n))
}

function requirePaid(stars: z.infer<typeof StarsSchema>): void {
  if (StarsSchema.parse(stars) === null) throw new Error('ERP 1 star is required for a new paid feature')
}

function unique(ids: string[]): void {
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate ERP obligation or transaction id')
}

function posting(context: z.infer<typeof PostingContextSchema>, cause: string, amount: number,
  debit: Account, credit: Account): LedgerEntry[] {
  const parsed = PostingContextSchema.parse(context)
  MoneyVndSchema.parse(amount)
  return amount === 0 ? [] : [LedgerEntrySchema.parse({
    ...parsed, cause,
    lines: [{ account: debit, debit: amount, credit: 0 }, { account: credit, debit: 0, credit: amount }],
  })]
}

export function erpCreditExposure(input: z.infer<typeof CreditExposureSchema>) {
  const { companyId, limits, receivables, payables } = CreditExposureSchema.parse(input)
  unique(receivables.map(row => row.id))
  unique(payables.map(row => row.id))
  const receivableVnd = sum(receivables.filter(row => row.companyId === companyId).map(row => row.outstandingVnd))
  const payableVnd = sum(payables.filter(row => row.companyId === companyId).map(row => row.outstandingVnd))
  return {
    receivableVnd, payableVnd,
    receivableHeadroomVnd: Math.max(0, limits.receivableLimitVnd - receivableVnd),
    payableHeadroomVnd: Math.max(0, limits.payableLimitVnd - payableVnd),
  }
}

export function setErpCreditLimits(input: {
  activeErpStars: z.infer<typeof StarsSchema>; limits: ErpCreditLimits
}): ErpCreditLimits {
  requirePaid(input.activeErpStars)
  // Lower limits constrain future credit only; signed obligations are not rewritten or forgiven.
  return LimitsSchema.parse(input.limits)
}

export function validateErpCredit(input: z.infer<typeof CreditExposureSchema> & {
  activeErpStars: z.infer<typeof StarsSchema>; newReceivableVnd: number; newPayableVnd: number
}): void {
  requirePaid(input.activeErpStars)
  const exposure = erpCreditExposure({
    companyId: input.companyId, limits: input.limits, receivables: input.receivables, payables: input.payables,
  })
  const receivable = MoneyVndSchema.parse(input.newReceivableVnd)
  const payable = MoneyVndSchema.parse(input.newPayableVnd)
  if (receivable > exposure.receivableHeadroomVnd || payable > exposure.payableHeadroomVnd) {
    throw new Error('ERP credit limit exceeded')
  }
}

// Persist this alongside the canonical PO at lock: terms cannot be edited or gated again at receipt.
const PurchaseCommitmentSchema = z.strictObject({ purchaseOrder: PurchaseOrderSchema, paymentTermDays: SimulationDaySchema })
export type ErpPurchaseCommitment = z.infer<typeof PurchaseCommitmentSchema>
const PurchasePlanSchema = z.strictObject({
  companyId: CompanyIdSchema, activeErpStars: StarsSchema, skuId: SkuIdSchema,
  placedDay: SimulationDaySchema, suppliers: z.array(SupplierSchema),
  allocations: z.array(CommandSchema.options[2].omit({ type: true, skuId: true }).extend({
    id: IdSchema, paymentTermDays: SimulationDaySchema,
  })).min(1).max(50),
  limits: LimitsSchema, payables: z.array(PayableSchema), pendingCreditVnd: MoneyVndSchema,
})

/** Validate at lock; authoritative supplier offers already include this week's supply modifiers. */
export function planErpPurchases(input: z.infer<typeof PurchasePlanSchema>): {
  commitments: ErpPurchaseCommitment[]; totalCostVnd: number
} {
  const plan = PurchasePlanSchema.parse(input)
  unique(plan.suppliers.map(row => row.id))
  for (const supplier of plan.suppliers) unique(supplier.offers.map(row => row.skuId))
  unique(plan.allocations.map(row => row.id))
  unique(plan.allocations.map(row => row.supplierId))
  if (plan.allocations.length > 1 || plan.allocations.some(row => row.paymentTermDays > 0)) requirePaid(plan.activeErpStars)
  const commitments = plan.allocations.map(allocation => {
    const offer = plan.suppliers.find(row => row.id === allocation.supplierId)?.offers.find(row => row.skuId === plan.skuId)
    if (!offer) throw new Error('Unknown ERP supplier offer')
    if (allocation.qty < offer.moq) throw new Error('ERP purchase is below supplier MOQ')
    checked(BigInt(allocation.qty) * BigInt(offer.unitCostVnd))
    return PurchaseCommitmentSchema.parse({ paymentTermDays: allocation.paymentTermDays, purchaseOrder: {
      id: allocation.id, companyId: plan.companyId, supplierId: allocation.supplierId, skuId: plan.skuId,
      qty: allocation.qty, unitCostVnd: offer.unitCostVnd, placedDay: plan.placedDay,
      etaDay: plan.placedDay + offer.leadTimeDays, payableId: null,
    } })
  })
  const cost = (row: ErpPurchaseCommitment) => checked(BigInt(row.purchaseOrder.qty) * BigInt(row.purchaseOrder.unitCostVnd))
  const newCredit = sum(commitments.filter(row => row.paymentTermDays > 0).map(cost))
  const exposure = erpCreditExposure({ companyId: plan.companyId, limits: plan.limits, receivables: [], payables: plan.payables })
  if (newCredit > 0 && checked(BigInt(newCredit) + BigInt(plan.pendingCreditVnd)) > exposure.payableHeadroomVnd) {
    throw new Error('ERP credit limit exceeded')
  }
  return { commitments, totalCostVnd: sum(commitments.map(cost)) }
}

const ReceiptSchema = z.strictObject({
  company: CompanySchema, commitment: PurchaseCommitmentSchema, payables: z.array(PayableSchema),
  payableId: IdSchema, txId: IdSchema, week: RoundSchema, day: QtySchema.min(1).max(7), receivedDay: SimulationDaySchema,
})

/** The caller atomically creates the inventory lot and persists these slices/postings once at receipt. */
export function receiveErpPurchase(input: z.infer<typeof ReceiptSchema>): {
  company: Company; purchaseOrder: PurchaseOrder; payables: Payable[]; entries: LedgerEntry[]
} {
  const data = ReceiptSchema.parse(input)
  const { company, payables, receivedDay, commitment: { purchaseOrder: po, paymentTermDays } } = data
  unique(payables.map(row => row.id))
  if (company.id !== po.companyId) throw new Error('ERP purchase belongs to another company')
  if (receivedDay < po.etaDay) throw new Error('ERP goods cannot arrive before ETA')
  if (receivedDay !== (data.week - 1) * 7 + data.day) throw new Error('ERP receipt day must match ledger period')
  if (po.payableId !== null || payables.some(row => row.id === data.payableId
    || (row.companyId === company.id && row.purchaseOrderId === po.id))) throw new Error('ERP purchase already received or payable id reused')
  const amount = checked(BigInt(po.qty) * BigInt(po.unitCostVnd))
  const context = { companyId: company.id, txId: data.txId, week: data.week, day: data.day }
  if (paymentTermDays === 0 && company.cash < amount) throw new Error('Insufficient cash for ERP purchase')
  const payable = PayableSchema.parse({
    id: data.payableId, companyId: company.id, supplierId: po.supplierId, purchaseOrderId: po.id,
    amountVnd: amount, outstandingVnd: paymentTermDays > 0 ? amount : 0, dueDay: receivedDay + paymentTermDays,
  })
  return {
    company: { ...company, cash: company.cash - (paymentTermDays === 0 ? amount : 0) },
    purchaseOrder: { ...po, payableId: payable.id }, payables: [...payables, payable],
    entries: posting(context, 'erp.purchase_receipt', amount, 'inventory', paymentTermDays > 0 ? 'payable' : 'cash'),
  }
}

/** Existing supplier debts remain payable without an equipped ERP or a still-current supplier catalogue. */
export function repayErpPayable(input: {
  company: Company; payable: Payable; amountVnd: number; txId: string; week: number; day: number
}): { company: Company; payable: Payable; entries: LedgerEntry[] } {
  const company = CompanySchema.parse(input.company)
  const payable = PayableSchema.parse(input.payable)
  const amount = MoneyVndSchema.positive().parse(input.amountVnd)
  if (payable.companyId !== company.id) throw new Error('ERP payable belongs to another company')
  if (amount > payable.outstandingVnd) throw new Error('ERP repayment exceeds outstanding debt')
  if (amount > company.cash) throw new Error('Insufficient cash for ERP repayment')
  return {
    company: { ...company, cash: company.cash - amount }, payable: { ...payable, outstandingVnd: payable.outstandingVnd - amount },
    entries: posting({ companyId: company.id, txId: input.txId, week: input.week, day: input.day },
      'erp.supplier_repayment', amount, 'payable', 'cash'),
  }
}

// Local loan slice pending coordinator finance contracts; never disguise a lender as a supplier PO.
const LoanBase = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, lenderId: IdSchema,
  principalVnd: MoneyVndSchema.positive(), outstandingPrincipalVnd: MoneyVndSchema,
  outstandingInterestVnd: MoneyVndSchema, rateBpsPerPeriod: BpsSchema,
  periodDays: SimulationDaySchema.positive(), openedDay: SimulationDaySchema,
  dueDay: SimulationDaySchema, lastAccruedDay: SimulationDaySchema, interestRemainder: QtySchema,
})
const LoanSchema = LoanBase.superRefine((loan, ctx) => {
  if (loan.outstandingPrincipalVnd > loan.principalVnd || loan.dueDay <= loan.openedDay
    || loan.lastAccruedDay < loan.openedDay || loan.lastAccruedDay > loan.dueDay
    || loan.interestRemainder >= 10_000 * loan.periodDays
    || BigInt(loan.outstandingPrincipalVnd) + BigInt(loan.outstandingInterestVnd) > BigInt(Number.MAX_SAFE_INTEGER)) {
    ctx.addIssue({ code: 'custom', message: 'Invalid ERP loan balance, accrual dates or remainder' })
  }
})
export type ErpLoan = z.infer<typeof LoanSchema>

const LoanTermsSchema = LoanBase.pick({ id: true, lenderId: true, principalVnd: true,
  rateBpsPerPeriod: true, periodDays: true, openedDay: true, dueDay: true })

export function borrowErpLoan(input: {
  company: Company; activeErpStars: z.infer<typeof StarsSchema>; loans: ErpLoan[];
  terms: z.infer<typeof LoanTermsSchema>; maxOutstandingPrincipalVnd: number; txId: string; week: number; day: number
}): { company: Company; loans: ErpLoan[]; entries: LedgerEntry[] } {
  requirePaid(input.activeErpStars)
  const company = CompanySchema.parse(input.company)
  const loans = input.loans.map(loan => LoanSchema.parse(loan))
  unique(loans.map(loan => loan.id))
  const terms = LoanTermsSchema.parse(input.terms)
  if (loans.some(loan => loan.id === terms.id)) throw new Error('Duplicate ERP loan id')
  const limit = MoneyVndSchema.parse(input.maxOutstandingPrincipalVnd)
  const principal = sum(loans.filter(loan => loan.companyId === company.id).map(loan => loan.outstandingPrincipalVnd))
  if (checked(BigInt(principal) + BigInt(terms.principalVnd)) > limit) throw new Error('ERP loan principal limit exceeded')
  const loan = LoanSchema.parse({ ...terms, companyId: company.id, outstandingPrincipalVnd: terms.principalVnd,
    outstandingInterestVnd: 0, lastAccruedDay: terms.openedDay, interestRemainder: 0 })
  const context = PostingContextSchema.parse({ companyId: company.id, txId: input.txId, week: input.week, day: input.day })
  if (terms.openedDay !== (context.week - 1) * 7 + context.day) throw new Error('ERP loan day must match ledger period')
  return {
    company: { ...company, cash: checked(BigInt(company.cash) + BigInt(terms.principalVnd)) }, loans: [...loans, loan],
    entries: posting(context, 'erp.loan_draw', terms.principalVnd, 'cash', 'payable'),
  }
}

/** Simple interest, no compounding or invented late penalty; carry fractions until a whole đồng accrues. */
export function quoteErpLoanInterest(loan: ErpLoan, throughDay: number): { loan: ErpLoan; interestVnd: number } {
  const current = LoanSchema.parse(loan)
  const day = SimulationDaySchema.parse(throughDay)
  if (day < current.lastAccruedDay) throw new Error('ERP interest cannot move backwards')
  const end = Math.min(day, current.dueDay)
  const numerator = BigInt(current.outstandingPrincipalVnd) * BigInt(current.rateBpsPerPeriod)
    * BigInt(end - current.lastAccruedDay) + BigInt(current.interestRemainder)
  const denominator = 10_000n * BigInt(current.periodDays)
  const interestVnd = checked(numerator / denominator)
  return { interestVnd, loan: LoanSchema.parse({
    ...current, lastAccruedDay: end, interestRemainder: Number(numerator % denominator),
    outstandingInterestVnd: checked(BigInt(current.outstandingInterestVnd) + BigInt(interestVnd)),
  }) }
}

export function accrueErpLoanInterest(input: {
  loan: ErpLoan; throughDay: number; txId: string; week: number; day: number
}): { loan: ErpLoan; entries: LedgerEntry[] } {
  const context = PostingContextSchema.parse({ companyId: input.loan.companyId, txId: input.txId, week: input.week, day: input.day })
  if (input.throughDay !== (context.week - 1) * 7 + context.day) throw new Error('ERP accrual day must match ledger period')
  const quote = quoteErpLoanInterest(input.loan, input.throughDay)
  // Fail closed until the coordinator adds a real interest expense account; never misclassify financing costs.
  const account = quote.interestVnd === 0 ? null : AccountSchema.safeParse('interest')
  if (account && !account.success) throw new Error('ERP interest posting requires the contracts interest expense account')
  return { loan: quote.loan, entries: account?.success
    ? posting(context, 'erp.loan_interest', quote.interestVnd, account.data, 'payable') : [] }
}

/** Settlement is deliberately ungated: downgrade cannot remove debt or the ability to pay it. */
export function repayErpLoan(input: {
  company: Company; loan: ErpLoan; principalVnd: number; interestVnd: number;
  txId: string; week: number; day: number
}): { company: Company; loan: ErpLoan; entries: LedgerEntry[] } {
  const company = CompanySchema.parse(input.company)
  const loan = LoanSchema.parse(input.loan)
  if (company.id !== loan.companyId) throw new Error('ERP loan belongs to another company')
  const context = PostingContextSchema.parse({ companyId: company.id, txId: input.txId, week: input.week, day: input.day })
  const today = (context.week - 1) * 7 + context.day
  if (loan.lastAccruedDay !== Math.min(today, loan.dueDay)) throw new Error('Accrue ERP interest before repayment')
  const principal = MoneyVndSchema.parse(input.principalVnd)
  const interest = MoneyVndSchema.parse(input.interestVnd)
  const total = checked(BigInt(principal) + BigInt(interest))
  if (total === 0 || principal > loan.outstandingPrincipalVnd || interest > loan.outstandingInterestVnd) {
    throw new Error('Invalid ERP loan repayment')
  }
  if (company.cash < total) throw new Error('Insufficient cash for ERP repayment')
  return {
    company: { ...company, cash: company.cash - total }, loan: { ...loan,
      outstandingPrincipalVnd: loan.outstandingPrincipalVnd - principal,
      outstandingInterestVnd: loan.outstandingInterestVnd - interest },
    entries: posting(context, 'erp.loan_repayment', total, 'payable', 'cash'),
  }
}

export function erpCostView(input: {
  companyId: string; activeErpStars: z.infer<typeof StarsSchema>; entries: LedgerEntry[]
}): { totalCostVnd: number; byOperation: { cause: string; costVnd: number }[]; byAccount: { account: Account; costVnd: number }[] } {
  requirePaid(input.activeErpStars)
  const companyId = CompanyIdSchema.parse(input.companyId)
  const entries = input.entries.map(row => LedgerEntrySchema.parse(row))
  unique(entries.map(row => row.txId))
  const expenses = AccountSchema.options.filter(account => !['cash', 'inventory', 'receivable', 'payable', 'equity', 'revenue'].includes(account))
  const operations = new Map<string, bigint>()
  const accounts = new Map<Account, bigint>()
  for (const row of entries.filter(row => row.companyId === companyId)) {
    for (const line of row.lines.filter(line => expenses.includes(line.account))) {
      const cost = BigInt(line.debit) - BigInt(line.credit)
      operations.set(row.cause, (operations.get(row.cause) ?? 0n) + cost)
      accounts.set(line.account, (accounts.get(line.account) ?? 0n) + cost)
    }
  }
  const byOperation = [...operations].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([cause, cost]) => ({ cause, costVnd: SignedMoneyVndSchema.parse(checked(cost)) }))
  return { totalCostVnd: sum(byOperation.map(row => row.costVnd)), byOperation,
    byAccount: [...accounts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([account, cost]) => ({ account, costVnd: checked(cost) })) }
}
