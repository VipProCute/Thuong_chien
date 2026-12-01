import { z } from 'zod'
import {
  AccountSchema, BpsSchema, CommandSchema, CompanyIdSchema, CompanySchema, CreditLimitsSchema, IdSchema,
  LedgerEntrySchema, LoanSchema, MoneyVndSchema, PayableSchema, PurchaseOrderSchema, QtySchema,
  ReceivableSchema, RegionIdSchema, RoundSchema, SignedMoneyVndSchema, SimulationDaySchema, SkuIdSchema,
  SupplierCreditSchema, SupplierIdSchema, SupplierSchema, TechStarsSchema,
  type Account, type Company, type LedgerEntry, type Payable, type PurchaseOrder,
} from '@tc/contracts'

// Stars are the effective, owner-specific ERP entitlement from the lock/effect resolver, not the draft board.
const StarsSchema = TechStarsSchema.nullable()
const PostingContextSchema = z.strictObject({
  companyId: CompanyIdSchema, txId: IdSchema, week: RoundSchema, day: QtySchema.min(1).max(7),
})
const CreditExposureSchema = z.strictObject({
  companyId: CompanyIdSchema, limits: CreditLimitsSchema,
  receivables: z.array(ReceivableSchema), payables: z.array(PayableSchema),
})

export type ErpCreditLimits = z.infer<typeof CreditLimitsSchema>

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
  return CreditLimitsSchema.parse(input.limits)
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

const PaymentTermSchema = z.union([z.literal(0), SupplierCreditSchema.shape.paymentTermDays])
// Persist this alongside the canonical PO at lock: terms cannot be edited or gated again at receipt.
const PurchaseCommitmentSchema = z.strictObject({ purchaseOrder: PurchaseOrderSchema, paymentTermDays: PaymentTermSchema })
export type ErpPurchaseCommitment = z.infer<typeof PurchaseCommitmentSchema>
const PurchasePlanSchema = z.strictObject({
  companyId: CompanyIdSchema, activeErpStars: StarsSchema, skuId: SkuIdSchema,
  placedDay: SimulationDaySchema, suppliers: z.array(SupplierSchema),
  allocations: z.array(CommandSchema.options[2].omit({ type: true, skuId: true }).extend({
    id: IdSchema, paymentTermDays: PaymentTermSchema,
  })).min(1).max(50),
  limits: CreditLimitsSchema, payables: z.array(PayableSchema), pendingCreditVnd: MoneyVndSchema,
})

/** Validate at lock; authoritative supplier offers already include this week's supply modifiers. */
export function planErpPurchases(input: z.infer<typeof PurchasePlanSchema>): {
  commitments: ErpPurchaseCommitment[]; totalCostVnd: number; supplierCredits: z.infer<typeof SupplierCreditSchema>[]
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
  return { commitments, totalCostVnd: sum(commitments.map(cost)),
    supplierCredits: commitments.filter(row => row.paymentTermDays > 0).map(row => SupplierCreditSchema.parse({
      purchaseOrderId: row.purchaseOrder.id, paymentTermDays: row.paymentTermDays,
    })) }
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

export type ErpLoan = z.infer<typeof LoanSchema>

const LoanTermsSchema = z.strictObject(LoanSchema.shape).pick({ id: true, lenderId: true, principalVnd: true,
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
    entries: posting(context, 'erp.loan_draw', terms.principalVnd, 'cash', 'loan'),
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
  return { loan: quote.loan, entries: posting(context, 'erp.loan_interest', quote.interestVnd, 'interest', 'loan') }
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
    entries: posting(context, 'erp.loan_repayment', total, 'loan', 'cash'),
  }
}

const expenseAccounts = AccountSchema.options.filter(account =>
  !['cash', 'inventory', 'receivable', 'payable', 'loan', 'fixed_asset', 'tech_asset', 'equity', 'revenue'].includes(account))

export function erpCostView(input: {
  companyId: string; activeErpStars: z.infer<typeof StarsSchema>; entries: LedgerEntry[]
}): { totalCostVnd: number; byOperation: { cause: string; costVnd: number }[]; byAccount: { account: Account; costVnd: number }[] } {
  requirePaid(input.activeErpStars)
  const companyId = CompanyIdSchema.parse(input.companyId)
  const entries = input.entries.map(row => LedgerEntrySchema.parse(row))
  unique(entries.map(row => row.txId))
  const operations = new Map<string, bigint>()
  const accounts = new Map<Account, bigint>()
  for (const row of entries.filter(row => row.companyId === companyId)) {
    for (const line of row.lines.filter(line => expenseAccounts.includes(line.account))) {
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

function requireTwoStars(stars: z.infer<typeof StarsSchema>): void {
  if ((StarsSchema.parse(stars) ?? 0) < 2) throw new Error('ERP 2 stars are required for a new paid feature')
}

const SupplyContractInputSchema = PurchasePlanSchema.omit({ placedDay: true, allocations: true, suppliers: true }).extend({
  id: IdSchema, signedDay: SimulationDaySchema, supplier: SupplierSchema,
  deliveries: z.array(z.strictObject({
    id: IdSchema, placedDay: SimulationDaySchema,
    qty: CommandSchema.options[2].shape.qty, paymentTermDays: PaymentTermSchema,
  })).min(1).max(52),
})

/** Sign the entire schedule at authoritative current prices; persist its POs, never reprice or regate at receipt. */
export function signErpSupplyContract(input: z.infer<typeof SupplyContractInputSchema>) {
  const data = SupplyContractInputSchema.parse(input)
  requireTwoStars(data.activeErpStars)
  unique(data.deliveries.map(row => row.id))
  let pendingCreditVnd = data.pendingCreditVnd
  const plans = data.deliveries.map(delivery => {
    if (delivery.placedDay < data.signedDay) throw new Error('ERP contract delivery precedes signing')
    const result = planErpPurchases({
      companyId: data.companyId, activeErpStars: data.activeErpStars, skuId: data.skuId,
      placedDay: delivery.placedDay, suppliers: [data.supplier], limits: data.limits,
      payables: data.payables, pendingCreditVnd,
      allocations: [{ id: delivery.id, supplierId: data.supplier.id, qty: delivery.qty, paymentTermDays: delivery.paymentTermDays }],
    })
    if (delivery.paymentTermDays > 0) pendingCreditVnd = sum([pendingCreditVnd, result.totalCostVnd])
    return result
  })
  return {
    id: data.id, companyId: data.companyId, signedDay: data.signedDay,
    commitments: plans.flatMap(row => row.commitments), supplierCredits: plans.flatMap(row => row.supplierCredits),
    totalCostVnd: sum(plans.map(row => row.totalCostVnd)),
  }
}

const BudgetLimitSchema = z.strictObject({ departmentId: IdSchema, limitVnd: MoneyVndSchema })
const BudgetDepartmentSchema = BudgetLimitSchema.extend({ reservedVnd: MoneyVndSchema })
  .refine(row => row.reservedVnd <= row.limitVnd, 'ERP budget reservation exceeds limit')
const BudgetSchema = z.strictObject({ companyId: CompanyIdSchema, departments: z.array(BudgetDepartmentSchema) })
  .refine(budget => new Set(budget.departments.map(row => row.departmentId)).size === budget.departments.length, 'Duplicate ERP department')
export type ErpBudget = z.infer<typeof BudgetSchema>

/** Budget is a spending cap, not another cash account; revisions cannot erase already reserved spending. */
export function setErpBudgets(input: {
  activeErpStars: z.infer<typeof StarsSchema>; budget: ErpBudget;
  limits: { departmentId: string; limitVnd: number }[]; availableVnd: number
}): ErpBudget {
  requireTwoStars(input.activeErpStars)
  const budget = BudgetSchema.parse(input.budget)
  const limits = z.array(BudgetLimitSchema).parse(input.limits)
  unique(limits.map(row => row.departmentId))
  if (sum(limits.map(row => row.limitVnd)) > MoneyVndSchema.parse(input.availableVnd)) throw new Error('ERP budgets exceed available funding')
  if (budget.departments.some(row => row.reservedVnd > 0 && !limits.some(limit => limit.departmentId === row.departmentId))) {
    throw new Error('ERP budget revision cannot remove reserved spending')
  }
  return BudgetSchema.parse({ companyId: budget.companyId, departments: limits.map(row => ({ ...row,
    reservedVnd: budget.departments.find(previous => previous.departmentId === row.departmentId)?.reservedVnd ?? 0,
  })) })
}

/** Existing commitments can still consume their signed budget after a downgrade; caller persists atomically with spending. */
export function reserveErpBudget(input: { budget: ErpBudget; departmentId: string; amountVnd: number }): ErpBudget {
  const budget = BudgetSchema.parse(input.budget)
  const id = IdSchema.parse(input.departmentId)
  const amount = MoneyVndSchema.positive().parse(input.amountVnd)
  const department = budget.departments.find(row => row.departmentId === id)
  if (!department) throw new Error('Unknown ERP budget department')
  const reservedVnd = sum([department.reservedVnd, amount])
  if (reservedVnd > department.limitVnd) throw new Error('ERP department budget exceeded')
  return { ...budget, departments: budget.departments.map(row => row.departmentId === id ? { ...row, reservedVnd } : row) }
}

const WarehouseAssetSchema = z.strictObject({
  id: IdSchema, companyId: CompanyIdSchema, offerId: IdSchema, purchasedDay: SimulationDaySchema,
  costVnd: MoneyVndSchema.positive(), warehouseCapacityUnits: QtySchema.positive(),
})
export type ErpWarehouseAsset = z.infer<typeof WarehouseAssetSchema>

/** Purchase offers are authoritative content; no depreciation or invented rent discount in Beta. */
export function buyErpWarehouseAsset(input: {
  company: Company; activeErpStars: z.infer<typeof StarsSchema>; assets: ErpWarehouseAsset[];
  assetId: string; offer: { id: string; purchasePriceVnd: number; warehouseCapacityUnits: number };
  txId: string; week: number; day: number
}): { company: Company; assets: ErpWarehouseAsset[]; entries: LedgerEntry[] } {
  requireTwoStars(input.activeErpStars)
  const company = CompanySchema.parse(input.company)
  const assets = z.array(WarehouseAssetSchema).parse(input.assets)
  unique(assets.map(row => row.id))
  const context = PostingContextSchema.parse({ companyId: company.id, txId: input.txId, week: input.week, day: input.day })
  const offer = z.strictObject({ id: IdSchema, purchasePriceVnd: MoneyVndSchema.positive(), warehouseCapacityUnits: QtySchema.positive() }).parse(input.offer)
  const asset = WarehouseAssetSchema.parse({ id: input.assetId, companyId: company.id, offerId: offer.id,
    purchasedDay: (context.week - 1) * 7 + context.day, costVnd: offer.purchasePriceVnd, warehouseCapacityUnits: offer.warehouseCapacityUnits })
  if (assets.some(row => row.id === asset.id)) throw new Error('Duplicate ERP asset id')
  if (company.cash < asset.costVnd) throw new Error('Insufficient cash for ERP asset purchase')
  return {
    company: { ...company, cash: company.cash - asset.costVnd,
      warehouseCapacityUnits: sum([company.warehouseCapacityUnits, asset.warehouseCapacityUnits]) },
    assets: [...assets, asset], entries: posting(context, 'erp.asset_purchase', asset.costVnd, 'fixed_asset', 'cash'),
  }
}

const SourceMixInputSchema = PurchasePlanSchema.omit({ allocations: true }).extend({
  qty: CommandSchema.options[2].shape.qty,
  sources: z.array(z.strictObject({ id: IdSchema, supplierId: SupplierIdSchema, shareBps: BpsSchema,
    paymentTermDays: PaymentTermSchema })).min(1).max(50),
})

/** Explicit order quantity only, not auto-PO; largest remainders conserve packs with supplier-id tie breaks. */
export function planErpSourceMix(input: z.infer<typeof SourceMixInputSchema>) {
  const data = SourceMixInputSchema.parse(input)
  requireTwoStars(data.activeErpStars)
  unique(data.sources.map(row => row.id))
  unique(data.sources.map(row => row.supplierId))
  if (sum(data.sources.map(row => row.shareBps)) !== 10_000) throw new Error('ERP source shares must sum to 10000 bps')
  const allocations = data.sources.map(source => {
    const numerator = BigInt(data.qty) * BigInt(source.shareBps)
    return { ...source, qty: Number(numerator / 10_000n), remainder: Number(numerator % 10_000n) }
  })
  const ranked = [...allocations].sort((a, b) => b.remainder - a.remainder
    || (a.supplierId < b.supplierId ? -1 : a.supplierId > b.supplierId ? 1 : 0))
  const leftover = data.qty - sum(allocations.map(row => row.qty))
  for (let i = 0; i < leftover; i++) ranked[i]!.qty++
  const { sources: _sources, qty: _qty, ...plan } = data
  return planErpPurchases({ ...plan, allocations: allocations.filter(row => row.qty > 0)
    .map(({ id, supplierId, qty, paymentTermDays }) => ({ id, supplierId, qty, paymentTermDays })) })
}

const MarginInputSchema = z.strictObject({
  companyId: CompanyIdSchema, activeErpStars: StarsSchema, entries: z.array(LedgerEntrySchema),
  attributions: z.array(z.strictObject({ txId: IdSchema, skuId: SkuIdSchema.nullable(), regionId: RegionIdSchema.nullable() })),
})

/** Authoritative transaction tags only; unallocated overhead stays visible rather than inventing SKU/region splits. */
export function erpMarginView(input: z.infer<typeof MarginInputSchema>) {
  const data = MarginInputSchema.parse(input)
  requireTwoStars(data.activeErpStars)
  unique(data.entries.map(row => row.txId))
  unique(data.attributions.map(row => row.txId))
  const entries = data.entries.filter(row => row.companyId === data.companyId)
  const ownerIds = new Set(entries.map(row => row.txId))
  if (data.attributions.some(row => !ownerIds.has(row.txId))) throw new Error('ERP margin attribution must reference an owner transaction')
  const tags = new Map(data.attributions.map(row => [row.txId, row]))
  const skuTotals = new Map<string | null, { revenueVnd: bigint; costVnd: bigint }>()
  const regionTotals = new Map<string | null, { revenueVnd: bigint; costVnd: bigint }>()
  let totalRevenue = 0n
  let totalCost = 0n
  for (const entry of entries) {
    let revenueVnd = 0n
    let costVnd = 0n
    for (const line of entry.lines) {
      if (line.account === 'revenue') revenueVnd += BigInt(line.credit) - BigInt(line.debit)
      if (expenseAccounts.includes(line.account)) costVnd += BigInt(line.debit) - BigInt(line.credit)
    }
    if (revenueVnd === 0n && costVnd === 0n) continue
    totalRevenue += revenueVnd
    totalCost += costVnd
    const tag = tags.get(entry.txId)
    for (const [totals, key] of [[skuTotals, tag?.skuId ?? null], [regionTotals, tag?.regionId ?? null]] as const) {
      const previous = totals.get(key) ?? { revenueVnd: 0n, costVnd: 0n }
      totals.set(key, { revenueVnd: previous.revenueVnd + revenueVnd, costVnd: previous.costVnd + costVnd })
    }
  }
  const amounts = (revenue: bigint, cost: bigint) => ({ revenueVnd: checked(revenue), costVnd: checked(cost), marginVnd: checked(revenue - cost) })
  const grouped = (totals: typeof skuTotals) => [...totals].sort(([a], [b]) => a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1)
    .map(([id, row]) => ({ id, ...amounts(row.revenueVnd, row.costVnd) }))
  return { ...amounts(totalRevenue, totalCost),
    bySku: grouped(skuTotals).map(({ id, ...row }) => ({ skuId: id, ...row })),
    byRegion: grouped(regionTotals).map(({ id, ...row }) => ({ regionId: id, ...row })),
  }
}
