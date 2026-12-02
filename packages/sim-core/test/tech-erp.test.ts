import { z } from 'zod'
import { describe, expect, it } from 'vitest'
import {
  AccountSchema, CompanySchema, SupplierSchema, LedgerEntrySchema, LoanSchema, PayableSchema, ReceivableSchema,
  SupplierCreditSchema, CompanyFinanceStateSchema, ErpBudgetSchema, ErpStateSchema,
  ErpAutomationPoliciesSchema as SharedErpAutomationPoliciesSchema, isBalanced,
  type Company, type LedgerEntry, type Payable,
} from '@tc/contracts'
import { applyEntries } from '../src/ledger/index.ts'
import {
  accrueErpLoanInterest, borrowErpLoan, erpCostView, erpCreditExposure, planErpPurchases,
  quoteErpLoanInterest, receiveErpPurchase, repayErpLoan, repayErpPayable, setErpCreditLimits,
  validateErpCredit, buyErpWarehouseAsset, erpMarginView, planErpSourceMix, reserveErpBudget, setErpBudgets,
  signErpSupplyContract, allocateErpAutoBudget, erpSpendableCash, ErpAutomationPoliciesSchema,
  executeErpInvestmentPlan, planErpAutoPurchase, refinanceErpLoan, suspendErpAutomation,
  type ErpAutomationPolicies, type ErpBudget, type ErpLoan, type ErpWarehouseAsset,
} from '../src/tech/erp.ts'

// Synthetic arithmetic fixtures, not proposed Beta rates, limits or supplier economics.
const company: Company = CompanySchema.parse({
  id: 'c1', name: 'Owner', profile: 'PLAYER', cash: 10_000, regionId: 'r1', categoryId: 'C01',
  partnerOutletIds: [], warehouseCapacityUnits: 100,
  policies: { prices: [], deliveryLimits: [], replenishment: [] }, workforce: [],
})
type Supplier = z.infer<typeof SupplierSchema>
const suppliers: Supplier[] = [
  { id: 's1', name: 'First', offers: [{ skuId: 'sku1', unitCostVnd: 101, leadTimeDays: 0, moq: 2 }] },
  { id: 's2', name: 'Second', offers: [{ skuId: 'sku1', unitCostVnd: 97, leadTimeDays: 3, moq: 3 }] },
]
const limits = { receivableLimitVnd: 10_000, payableLimitVnd: 10_000 }
const plan = () => ({
  companyId: company.id, activeErpStars: 1 as const, skuId: 'sku1', placedDay: 1, suppliers,
  allocations: [{ id: 'po1', supplierId: 's1', qty: 2, paymentTermDays: 7 },
    { id: 'po2', supplierId: 's2', qty: 3, paymentTermDays: 14 }],
  limits, payables: [] as Payable[], pendingCreditVnd: 0,
})
const receipt = () => ({
  company, commitment: planErpPurchases(plan()).commitments[0], payables: [] as Payable[],
  payableId: 'ap1', txId: 'receipt1', week: 1, day: 1, receivedDay: 1,
})
const payable = (overrides: Partial<Payable> = {}): Payable => PayableSchema.parse({
  id: 'ap0', companyId: 'c1', supplierId: 's1', purchaseOrderId: 'po0',
  amountVnd: 1000, outstandingVnd: 700, dueDay: 2, ...overrides,
})
const loan: ErpLoan = {
  id: 'loan1', companyId: 'c1', lenderId: 'lender1', principalVnd: 1001, outstandingPrincipalVnd: 1001,
  outstandingInterestVnd: 0, rateBpsPerPeriod: 123, periodDays: 7,
  openedDay: 1, dueDay: 29, lastAccruedDay: 1, interestRemainder: 0,
}
const borrow = () => ({
  company, activeErpStars: 1 as const, loans: [] as ErpLoan[],
  terms: { id: loan.id, lenderId: loan.lenderId, principalVnd: loan.principalVnd,
    rateBpsPerPeriod: loan.rateBpsPerPeriod, periodDays: loan.periodDays, openedDay: 1, dueDay: 29 },
  maxOutstandingPrincipalVnd: 10_000, txId: 'draw1', week: 1, day: 1,
})
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}
function balance(entries: LedgerEntry[], startingCash = company.cash) {
  const balances = Object.fromEntries(AccountSchema.options.map(account => [account, account === 'cash' ? startingCash : 0]))
  const initial = [{ companyId: 'c1', balances }] as Parameters<typeof applyEntries>[0]
  for (const entry of entries) {
    expect(isBalanced(entry)).toBe(true)
    expect(LedgerEntrySchema.safeParse(entry).success).toBe(true)
  }
  return applyEntries(initial, entries, row => row.companyId)[0].balances
}

describe('ERP 1 star purchase plans and supplier obligations', () => {
  it('ERROR splits integer packs at authoritative supplier prices without recognizing inventory early week=1', () => {
    const input = freeze(plan())
    const result = planErpPurchases(input)
    expect(result.totalCostVnd).toBe(493)
    expect(result.commitments.map(row => row.purchaseOrder)).toMatchObject([
      { id: 'po1', qty: 2, unitCostVnd: 101, etaDay: 1, payableId: null },
      { id: 'po2', qty: 3, unitCostVnd: 97, etaDay: 4, payableId: null },
    ])
    expect(result).toEqual(planErpPurchases(input))
    expect(input.allocations[0].qty).toBe(2)
  })

  it.each([1, 2, 3] as const)('ERROR cumulative ERP stars allow multi-supplier plans stars=%s week=1', stars => {
    expect(planErpPurchases({ ...plan(), activeErpStars: stars }).totalCostVnd).toBe(493)
  })

  it('ERROR manual ERP keeps one cash supplier but cannot create multi-source or credit plans week=1', () => {
    const input = { ...plan(), activeErpStars: null }
    expect(() => planErpPurchases(input)).toThrow('ERP 1 star')
    expect(() => planErpPurchases({ ...input, allocations: [input.allocations[0]] })).toThrow('ERP 1 star')
    const manual = { ...input, allocations: [{ ...input.allocations[0], paymentTermDays: 0 }] }
    expect(planErpPurchases(manual).totalCostVnd).toBe(202)
    const received = receiveErpPurchase({ ...receipt(), commitment: planErpPurchases(manual).commitments[0] })
    expect(received.company.cash).toBe(company.cash - 202)
    expect(received.payables[0].outstandingVnd).toBe(0)
    expect(balance(received.entries)).toMatchObject({ cash: company.cash - 202, inventory: 202, payable: 0 })
  })

  it('ERROR enforces MOQ, valid offers, distinct sources and ids, and integer packs week=1', () => {
    const input = plan()
    for (const allocation of [
      { ...input.allocations[0], qty: 1 }, { ...input.allocations[0], qty: 2.5 },
      { ...input.allocations[0], qty: 0 }, { ...input.allocations[0], supplierId: 'unknown' },
    ]) expect(() => planErpPurchases({ ...input, allocations: [allocation] })).toThrow()
    expect(() => planErpPurchases({ ...input, skuId: 'missing' })).toThrow('Unknown ERP supplier')
    expect(() => planErpPurchases({ ...input, allocations: [input.allocations[0], input.allocations[0]] })).toThrow('Duplicate')
    const duplicateOffer = { ...suppliers[0], offers: [suppliers[0].offers[0], suppliers[0].offers[0]] }
    expect(() => planErpPurchases({ ...input, suppliers: [duplicateOffer, suppliers[1]] })).toThrow('Duplicate')
  })

  it('ERROR reserves pending credit across plans and rejects exact-value overflow week=1', () => {
    expect(planErpPurchases({ ...plan(), limits: { ...limits, payableLimitVnd: 493 } }).totalCostVnd).toBe(493)
    expect(() => planErpPurchases({ ...plan(), pendingCreditVnd: 1, limits: { ...limits, payableLimitVnd: 493 } })).toThrow('credit limit')
    expect(() => planErpPurchases({ ...plan(), payables: [payable()], limits: { ...limits, payableLimitVnd: 1192 } })).toThrow('credit limit')
    expect(() => planErpPurchases({ ...plan(), suppliers: suppliers.map(row => ({ ...row,
      offers: row.offers.map(offer => ({ ...offer, unitCostVnd: Number.MAX_SAFE_INTEGER })) })) })).toThrow('overflow')
    expect(() => planErpPurchases({ ...plan(), suppliers: suppliers.map(row => ({ ...row,
      offers: row.offers.map(offer => ({ ...offer, unitCostVnd: 2_000_000_000_000_000 })) })) })).toThrow('overflow')
  })

  it('ERROR receipt recognizes inventory and one balanced supplier debt even after downgrade week=1', () => {
    const input = freeze(receipt())
    const result = receiveErpPurchase(input)
    expect(result.company.cash).toBe(company.cash)
    expect(result.payables[0]).toMatchObject({ amountVnd: 202, outstandingVnd: 202, dueDay: 8, purchaseOrderId: 'po1' })
    expect(result.purchaseOrder.payableId).toBe('ap1')
    expect(balance(result.entries)).toMatchObject({ inventory: 202, payable: -202, cash: company.cash })
    expect(receiveErpPurchase(input)).toEqual(result)
    expect(input.payables).toHaveLength(0)
  })

  it('ERROR duplicate, foreign, early or mismatched receipt is rejected without mutation week=1', () => {
    const input = freeze(receipt())
    const received = receiveErpPurchase(input)
    expect(() => receiveErpPurchase({ ...input, payables: received.payables })).toThrow('already received')
    expect(() => receiveErpPurchase({ ...input, commitment: { ...input.commitment, purchaseOrder: received.purchaseOrder } })).toThrow('already received')
    expect(() => receiveErpPurchase({ ...input, commitment: planErpPurchases(plan()).commitments[1] })).toThrow('before ETA')
    expect(() => receiveErpPurchase({ ...input, company: { ...company, id: 'c2' } })).toThrow('another company')
    expect(() => receiveErpPurchase({ ...input, day: 2 })).toThrow('match ledger period')
    const cashCommitment = { ...input.commitment, paymentTermDays: 0 }
    expect(() => receiveErpPurchase({ ...input, commitment: cashCommitment, company: { ...company, cash: 201 } })).toThrow('Insufficient cash')
    expect(input.company.cash).toBe(10_000)
  })

  it('ERROR committed credit matures from actual arrival, including final-week debt week=52', () => {
    const input = receipt()
    const result = receiveErpPurchase({ ...input, week: 52, day: 7, receivedDay: 364 })
    expect(result.payables[0].dueDay).toBe(371)
    expect(result.entries[0].week).toBe(52)
    expect(() => receiveErpPurchase({ ...input, week: 53, receivedDay: 365 })).toThrow()
  })

  it('ERROR partial and final repayment remain free, balanced and do not recognize cost twice week=1', () => {
    const received = receiveErpPurchase(receipt())
    const first = repayErpPayable({ company: received.company, payable: received.payables[0], amountVnd: 102,
      txId: 'pay1', week: 1, day: 2 })
    const last = repayErpPayable({ company: first.company, payable: first.payable, amountVnd: 100,
      txId: 'pay2', week: 1, day: 3 })
    expect(last.payable.outstandingVnd).toBe(0)
    expect(last.company.cash).toBe(company.cash - 202)
    expect(balance([...received.entries, ...first.entries, ...last.entries])).toMatchObject({ inventory: 202, payable: 0, cogs: 0 })
    for (const amountVnd of [0, -1, 203]) expect(() => repayErpPayable({ company, payable: received.payables[0], amountVnd,
      txId: 'bad', week: 1, day: 1 })).toThrow()
    expect(() => repayErpPayable({ company: { ...company, cash: 0 }, payable: received.payables[0], amountVnd: 1,
      txId: 'bad', week: 1, day: 1 })).toThrow('Insufficient cash')
    expect(() => repayErpPayable({ company: { ...company, id: 'c2' }, payable: received.payables[0], amountVnd: 1,
      txId: 'bad', week: 1, day: 1 })).toThrow('another company')
  })
})

describe('ERP credit control', () => {
  it('ERROR measures only owner outstanding debt, including overdue debt, and gates new limits week=1', () => {
    const receivable = ReceivableSchema.parse({ id: 'ar1', companyId: 'c1', outletId: 'o1', invoiceId: 'i1',
      amountVnd: 1000, outstandingVnd: 400, dueDay: 1 })
    const input = { companyId: 'c1', limits, receivables: [receivable], payables: [payable(), payable({ id: 'foreign', companyId: 'c2' })] }
    expect(erpCreditExposure(input)).toEqual({ receivableVnd: 400, payableVnd: 700, receivableHeadroomVnd: 9600, payableHeadroomVnd: 9300 })
    const check = { ...input, activeErpStars: 1 as const, newReceivableVnd: 9600, newPayableVnd: 9300 }
    expect(() => validateErpCredit(check)).not.toThrow()
    expect(() => validateErpCredit({ ...check, newReceivableVnd: 9601 })).toThrow('credit limit')
    expect(() => validateErpCredit({ ...check, newPayableVnd: 9301 })).toThrow('credit limit')
    expect(() => validateErpCredit({ ...check, newPayableVnd: 0.5 })).toThrow()
    expect(() => validateErpCredit({ ...check, activeErpStars: null })).toThrow('ERP 1 star')
    expect(() => setErpCreditLimits({ activeErpStars: null, limits })).toThrow('ERP 1 star')
    expect(() => setErpCreditLimits({ activeErpStars: 1, limits: { ...limits, payableLimitVnd: -1 } })).toThrow()
    expect(() => erpCreditExposure({ ...input, payables: [payable(), payable()] })).toThrow('Duplicate')
  })

  it('ERROR reducing limits below existing debts does not delete or settle obligations week=1', () => {
    const debt = freeze(payable())
    const lowered = setErpCreditLimits({ activeErpStars: 1, limits: { receivableLimitVnd: 0, payableLimitVnd: 0 } })
    const exposure = erpCreditExposure({ companyId: 'c1', limits: lowered, receivables: [], payables: [debt] })
    expect(exposure.payableHeadroomVnd).toBe(0)
    expect(exposure.payableVnd).toBe(700)
    expect(debt.outstandingVnd).toBe(700)
    expect(() => validateErpCredit({ companyId: 'c1', limits: lowered, receivables: [], payables: [debt],
      activeErpStars: 1, newPayableVnd: 1, newReceivableVnd: 0 })).toThrow('credit limit')
    expect(repayErpPayable({ company, payable: debt, amountVnd: 700, txId: 'settle', week: 1, day: 1 }).payable.outstandingVnd).toBe(0)
  })

  it('ERROR rejects unsafe aggregate outstanding balances week=1', () => {
    expect(() => erpCreditExposure({ companyId: 'c1', limits, receivables: [], payables: [
      payable({ amountVnd: Number.MAX_SAFE_INTEGER, outstandingVnd: Number.MAX_SAFE_INTEGER }), payable({ id: 'ap2' }),
    ] })).toThrow('overflow')
  })
})

describe('ERP loans and integer simple interest', () => {
  it('ERROR loan draw creates balanced cash and debt, not profit week=1', () => {
    const input = freeze(borrow())
    const result = borrowErpLoan(input)
    expect(result.company.cash).toBe(company.cash + 1001)
    expect(result.loans).toEqual([loan])
    expect(balance(result.entries)).toMatchObject({ cash: company.cash + 1001, loan: -1001, payable: 0, revenue: 0 })
    expect(input.loans).toHaveLength(0)
    expect(result).toEqual(borrowErpLoan(input))
    expect(() => borrowErpLoan({ ...input, activeErpStars: null })).toThrow('ERP 1 star')
    expect(() => borrowErpLoan({ ...input, loans: [loan] })).toThrow('Duplicate')
    expect(() => borrowErpLoan({ ...input, maxOutstandingPrincipalVnd: 1000 })).toThrow('principal limit')
    expect(() => borrowErpLoan({ ...input, day: 2 })).toThrow('match ledger period')
    expect(() => borrowErpLoan({ ...input, terms: { ...input.terms, dueDay: 1 } })).toThrow()
    expect(() => borrowErpLoan({ ...input, company: { ...company, cash: Number.MAX_SAFE_INTEGER } })).toThrow('overflow')
  })

  it('ERROR remaining principal limits are owner-specific and include earlier draws week=1', () => {
    const existing = { ...loan, id: 'existing' }
    expect(() => borrowErpLoan({ ...borrow(), loans: [existing], maxOutstandingPrincipalVnd: 2001 })).toThrow('principal limit')
    expect(borrowErpLoan({ ...borrow(), loans: [{ ...existing, companyId: 'c2' }], maxOutstandingPrincipalVnd: 1001 }).loans).toHaveLength(2)
  })

  it('ERROR daily and weekly accrual match exactly with fractional carry week=2', () => {
    const original = freeze({ ...loan })
    const weekly = quoteErpLoanInterest(original, 8)
    expect(weekly.interestVnd).toBe(12)
    expect(weekly.loan.interestRemainder).toBe(21_861)
    let daily = original
    let total = 0
    for (let day = 2; day <= 8; day++) {
      const quote = quoteErpLoanInterest(daily, day)
      daily = quote.loan
      total += quote.interestVnd
    }
    expect(daily).toEqual(weekly.loan)
    expect(total).toBe(weekly.interestVnd)
    expect(quoteErpLoanInterest(daily, 8).interestVnd).toBe(0)
    expect(() => quoteErpLoanInterest(daily, 7)).toThrow('backwards')
    expect(original.outstandingInterestVnd).toBe(0)
  })

  it('ERROR loan interest is simple, stops at maturity and adds no made-up overdue penalty week=6', () => {
    const maturity = quoteErpLoanInterest(loan, 29)
    expect(maturity.interestVnd).toBe(49)
    expect(quoteErpLoanInterest(maturity.loan, 100).interestVnd).toBe(0)
    expect(quoteErpLoanInterest({ ...loan, outstandingInterestVnd: 10_000 }, 8).interestVnd).toBe(12)
    const tiny = { ...loan, principalVnd: 1, outstandingPrincipalVnd: 1, rateBpsPerPeriod: 1, periodDays: 1 }
    expect(quoteErpLoanInterest(tiny, 8)).toMatchObject({ interestVnd: 0, loan: { interestRemainder: 7 } })
  })

  it('ERROR loan accrual uses the canonical interest and loan accounts week=2', () => {
    const input = { loan, throughDay: 8, txId: 'accrue1', week: 2, day: 1 }
    const result = accrueErpLoanInterest(input)
    expect(result.loan.outstandingInterestVnd).toBe(12)
    expect(result.entries[0].lines).toEqual([
      { account: 'interest', debit: 12, credit: 0 }, { account: 'loan', debit: 0, credit: 12 },
    ])
    expect(isBalanced(result.entries[0])).toBe(true)
    expect(accrueErpLoanInterest({ ...input, loan: { ...loan, rateBpsPerPeriod: 0 } }).entries).toEqual([])
    expect(() => accrueErpLoanInterest({ ...input, day: 2 })).toThrow('match ledger period')
  })

  it('ERROR repayment survives downgrade and uses only accrued outstanding amounts week=2', () => {
    // Pre-existing accrued obligation: settling it does not need to recognize interest again.
    const accrued = { ...loan, lastAccruedDay: 8, outstandingInterestVnd: 12 }
    const result = repayErpLoan({ company, loan: freeze(accrued), principalVnd: 501, interestVnd: 12,
      txId: 'loanpay', week: 2, day: 1 })
    expect(result.company.cash).toBe(company.cash - 513)
    expect(result.loan).toMatchObject({ outstandingPrincipalVnd: 500, outstandingInterestVnd: 0 })
    expect(isBalanced(result.entries[0])).toBe(true)
    const future = quoteErpLoanInterest(result.loan, 15)
    expect(future.interestVnd).toBe(6)
    const base = { company, loan: accrued, principalVnd: 1001, interestVnd: 12, txId: 'loanpay', week: 2, day: 1 }
    expect(repayErpLoan(base).loan).toMatchObject({ outstandingPrincipalVnd: 0, outstandingInterestVnd: 0 })
    expect(() => repayErpLoan({ ...base, loan })).toThrow('Accrue ERP interest')
    expect(() => repayErpLoan({ ...base, principalVnd: 1002 })).toThrow('Invalid ERP loan repayment')
    expect(() => repayErpLoan({ ...base, interestVnd: 13 })).toThrow('Invalid ERP loan repayment')
    expect(() => repayErpLoan({ ...base, company: { ...company, cash: 10 } })).toThrow('Insufficient cash')
    expect(() => repayErpLoan({ ...base, company: { ...company, id: 'c2' } })).toThrow('another company')
    expect(() => repayErpLoan({ ...base, principalVnd: 0, interestVnd: 0 })).toThrow('Invalid ERP loan repayment')
  })

  it('ERROR zero-interest debt closes with exact cash and loan conservation week=2', () => {
    const input = borrow()
    const draw = borrowErpLoan({ ...input, terms: { ...input.terms, rateBpsPerPeriod: 0 } })
    const accrued = accrueErpLoanInterest({ loan: draw.loans[0], throughDay: 8, txId: 'accrue', week: 2, day: 1 })
    const repaid = repayErpLoan({ company: draw.company, loan: accrued.loan,
      principalVnd: 1001, interestVnd: 0, txId: 'close', week: 2, day: 1 })
    expect(repaid.company.cash).toBe(company.cash)
    expect(balance([...draw.entries, ...accrued.entries, ...repaid.entries])).toMatchObject({ cash: company.cash, payable: 0, loan: 0, revenue: 0 })
  })

  it('ERROR malformed rates, fractional VND, remainder and overflow are rejected week=2', () => {
    for (const bad of [
      { ...loan, rateBpsPerPeriod: -1 }, { ...loan, periodDays: 0 }, { ...loan, outstandingPrincipalVnd: 1.5 },
      { ...loan, interestRemainder: 70_000 }, { ...loan, outstandingPrincipalVnd: 1002 },
    ]) expect(() => quoteErpLoanInterest(bad, 8)).toThrow()
    expect(() => quoteErpLoanInterest({ ...loan, principalVnd: Number.MAX_SAFE_INTEGER,
      outstandingPrincipalVnd: Number.MAX_SAFE_INTEGER, rateBpsPerPeriod: 10_000, periodDays: 1 }, 29)).toThrow('overflow')
  })
})

describe('ERP cost view', () => {
  const expense = (txId: string, cause: string, amount: number, account: 'wages' | 'logistics', owner = 'c1'): LedgerEntry => ({
    txId, companyId: owner, week: 1, day: 1, cause,
    lines: [{ account, debit: amount, credit: 0 }, { account: 'cash', debit: 0, credit: amount }],
  })
  it('ERROR groups observed owner costs by operation, excluding principal and inventory purchases week=1', () => {
    const entries = freeze([
      ...borrowErpLoan(borrow()).entries, ...receiveErpPurchase(receipt()).entries,
      expense('w1', 'erp.staff', 100, 'wages'), expense('w2', 'erp.staff', 50, 'wages'),
      expense('f1', 'erp.delivery', 25, 'logistics'), expense('other', 'erp.secret', 999, 'wages', 'c2'),
    ])
    expect(erpCostView({ companyId: 'c1', activeErpStars: 1, entries })).toEqual({
      totalCostVnd: 175, byOperation: [{ cause: 'erp.delivery', costVnd: 25 }, { cause: 'erp.staff', costVnd: 150 }],
      byAccount: [{ account: 'logistics', costVnd: 25 }, { account: 'wages', costVnd: 150 }],
    })
    expect(() => erpCostView({ companyId: 'c1', activeErpStars: null, entries })).toThrow('ERP 1 star')
    expect(erpCostView({ companyId: 'c1', activeErpStars: 1, entries: [] })).toEqual({ totalCostVnd: 0, byOperation: [], byAccount: [] })
  })

  it('ERROR supports expense reversals but rejects duplicated or unbalanced ledger entries week=1', () => {
    const debit = expense('e1', 'erp.staff', 100, 'wages')
    const credit = { ...expense('e2', 'erp.staff', 30, 'wages'), lines: [
      { account: 'wages' as const, debit: 0, credit: 30 }, { account: 'cash' as const, debit: 30, credit: 0 },
    ] }
    expect(erpCostView({ companyId: 'c1', activeErpStars: 1, entries: [debit, credit] }).totalCostVnd).toBe(70)
    expect(() => erpCostView({ companyId: 'c1', activeErpStars: 1, entries: [debit, debit] })).toThrow('Duplicate')
    expect(() => erpCostView({ companyId: 'c1', activeErpStars: 1, entries: [{ ...debit, lines: debit.lines.slice(0, 1) }] })).toThrow()
    expect(() => erpCostView({ companyId: 'c1', activeErpStars: 1, entries: [
      expense('max', 'erp.staff', Number.MAX_SAFE_INTEGER, 'wages'), expense('one', 'erp.staff', 1, 'wages'),
    ] })).toThrow('overflow')
  })
})

const contractInput = () => ({
  companyId: 'c1', activeErpStars: 2 as const, id: 'contract1', signedDay: 1, skuId: 'sku1',
  supplier: suppliers[0], limits, payables: [] as Payable[], pendingCreditVnd: 0,
  deliveries: [{ id: 'longpo1', placedDay: 8, qty: 2, paymentTermDays: 7 },
    { id: 'longpo2', placedDay: 15, qty: 3, paymentTermDays: 14 }],
})
const budgetInput = () => ({ activeErpStars: 2 as const, budget: { companyId: 'c1', departments: [] } as ErpBudget,
  availableVnd: 1000, limits: [{ departmentId: 'sales', limitVnd: 600 }, { departmentId: 'warehouse', limitVnd: 400 }] })
const assetInput = () => ({ company, activeErpStars: 2 as const, assets: [] as ErpWarehouseAsset[], assetId: 'asset1',
  offer: { id: 'warehouse1', purchasePriceVnd: 2000, warehouseCapacityUnits: 50 }, txId: 'assetbuy1', week: 1, day: 1 })
const mixInput = () => {
  const { allocations: _allocations, ...base } = plan()
  return { ...base, activeErpStars: 2 as const, qty: 10, sources: [
    { id: 'mixpo1', supplierId: 's1', shareBps: 5000, paymentTermDays: 0 },
    { id: 'mixpo2', supplierId: 's2', shareBps: 5000, paymentTermDays: 7 },
  ] }
}

function observedEntry(txId: string, account: 'revenue' | 'cogs' | 'wages' | 'channel_fees' | 'tech_fees', amount: number, owner = 'c1'): LedgerEntry {
  return { txId, companyId: owner, week: 1, day: 1, cause: 'observed', lines: account === 'revenue'
    ? [{ account: 'cash', debit: amount, credit: 0 }, { account, debit: 0, credit: amount }]
    : [{ account, debit: amount, credit: 0 }, { account: 'cash', debit: 0, credit: amount }] }
}
const marginInput = () => ({ companyId: 'c1', activeErpStars: 2 as const,
  entries: [observedEntry('sale1', 'revenue', 1000), observedEntry('cost1', 'cogs', 600),
    observedEntry('sale2', 'revenue', 500), observedEntry('cost2', 'cogs', 400), observedEntry('staff', 'wages', 100)],
  attributions: [
    { txId: 'sale1', skuId: 'sku1', regionId: 'r1' }, { txId: 'cost1', skuId: 'sku1', regionId: 'r1' },
    { txId: 'sale2', skuId: 'sku2', regionId: 'r2' }, { txId: 'cost2', skuId: 'sku2', regionId: 'r2' },
  ],
})

describe('ERP shared finance contracts and loan liability isolation', () => {
  it('ERROR persists shared loans and supplier credits with payable conservation seed=1 week=2', () => {
    const draw = borrowErpLoan(borrow())
    const interest = accrueErpLoanInterest({ loan: draw.loans[0], throughDay: 8, txId: 'interest', week: 2, day: 1 })
    expect(LoanSchema.parse(interest.loan)).toEqual(interest.loan)
    const supplierPlan = planErpPurchases(plan())
    expect(supplierPlan.supplierCredits).toEqual([
      SupplierCreditSchema.parse({ purchaseOrderId: 'po1', paymentTermDays: 7 }),
      SupplierCreditSchema.parse({ purchaseOrderId: 'po2', paymentTermDays: 14 }),
    ])
    expect(CompanyFinanceStateSchema.parse({ companyId: 'c1', creditLimits: limits,
      loans: [interest.loan], supplierCredits: supplierPlan.supplierCredits }).loans).toHaveLength(1)
    const received = receiveErpPurchase({ ...receipt(), company: draw.company })
    const repaid = repayErpLoan({ company: received.company, loan: interest.loan, principalVnd: 1001, interestVnd: 12,
      txId: 'loanclose', week: 2, day: 1 })
    const balances = balance([...draw.entries, ...interest.entries, ...received.entries, ...repaid.entries])
    expect(balances).toMatchObject({ loan: 0, payable: -202, interest: 12, cash: company.cash - 12 })
    expect(-balances.payable).toBe(received.payables.reduce((total, row) => total + row.outstandingVnd, 0))
    expect(erpCostView({ companyId: 'c1', activeErpStars: 1,
      entries: [...draw.entries, ...interest.entries, ...repaid.entries] }).totalCostVnd).toBe(12)
    expect(() => planErpPurchases({ ...plan(), allocations: [{ ...plan().allocations[0], paymentTermDays: 365 }] })).toThrow()
  })
})

describe('ERP 2 star long supply contracts', () => {
  it('ERROR freezes future POs, prices and credit for the full signed schedule seed=1 week=2', () => {
    const input = freeze(contractInput())
    const result = signErpSupplyContract(input)
    expect(result.totalCostVnd).toBe(505)
    expect(result.commitments.map(row => row.purchaseOrder)).toMatchObject([
      { id: 'longpo1', placedDay: 8, etaDay: 8, unitCostVnd: 101 },
      { id: 'longpo2', placedDay: 15, etaDay: 15, unitCostVnd: 101 },
    ])
    expect(result.supplierCredits.map(row => row.paymentTermDays)).toEqual([7, 14])
    expect(signErpSupplyContract(input)).toEqual(result)
    // No catalogue or entitlement input at execution: the signed obligation survives a downgrade.
    const received = receiveErpPurchase({ ...receipt(), commitment: result.commitments[0], week: 2, day: 1, receivedDay: 8 })
    expect(balance(received.entries)).toMatchObject({ inventory: 202, payable: -202, cash: company.cash })
    expect(received.payables[0].dueDay).toBe(15)
    expect(() => receiveErpPurchase({ ...receipt(), commitment: result.commitments[0], receivedDay: 1 })).toThrow('before ETA')
  })

  it('ERROR rejects invalid schedules and reserves all credit rather than only one delivery seed=1 week=2', () => {
    const input = contractInput()
    expect(() => signErpSupplyContract({ ...input, limits: { ...limits, payableLimitVnd: 504 } })).toThrow('credit limit')
    expect(signErpSupplyContract({ ...input, limits: { ...limits, payableLimitVnd: 505 } }).totalCostVnd).toBe(505)
    expect(() => signErpSupplyContract({ ...input, limits: { ...limits, payableLimitVnd: 505 }, pendingCreditVnd: 1 })).toThrow('credit limit')
    expect(() => signErpSupplyContract({ ...input, deliveries: [input.deliveries[0], input.deliveries[0]] })).toThrow('Duplicate')
    expect(() => signErpSupplyContract({ ...input, signedDay: 9 })).toThrow('precedes signing')
    expect(() => signErpSupplyContract({ ...input, deliveries: [] })).toThrow()
    expect(() => signErpSupplyContract({ ...input, deliveries: [{ ...input.deliveries[0], qty: 1 }] })).toThrow('MOQ')
    expect(() => signErpSupplyContract({ ...input, skuId: 'missing' })).toThrow('Unknown ERP supplier')
    expect(() => signErpSupplyContract({ ...input, supplier: { ...suppliers[0], offers: [
      { ...suppliers[0].offers[0], unitCostVnd: Number.MAX_SAFE_INTEGER },
    ] } })).toThrow('overflow')
  })
})

describe('ERP 2 star department budgets', () => {
  it('ERROR reserves exact funding without cash postings or input mutation seed=1 week=1', () => {
    const input = freeze(budgetInput())
    const budget = freeze(setErpBudgets(input))
    const first = reserveErpBudget({ budget, departmentId: 'sales', amountVnd: 599 })
    const full = reserveErpBudget({ budget: first, departmentId: 'sales', amountVnd: 1 })
    expect(full.departments[0]).toEqual({ departmentId: 'sales', limitVnd: 600, reservedVnd: 600 })
    expect(budget.departments[0].reservedVnd).toBe(0)
    expect(full.departments[1].reservedVnd).toBe(0)
    expect(setErpBudgets(input)).toEqual(budget)
    expect(() => reserveErpBudget({ budget: full, departmentId: 'sales', amountVnd: 1 })).toThrow('budget exceeded')
    expect(() => setErpBudgets({ ...input, budget: full, limits: [{ departmentId: 'warehouse', limitVnd: 400 }] })).toThrow('remove reserved spending')
    expect(() => setErpBudgets({ ...input, budget: full, limits: [{ departmentId: 'sales', limitVnd: 599 }] })).toThrow('reservation exceeds limit')
    expect(setErpBudgets({ ...input, budget: full }).departments[0].reservedVnd).toBe(600)
  })

  it('ERROR rejects over-allocation, duplicate departments, fractional money and unsafe totals seed=1 week=1', () => {
    const input = budgetInput()
    expect(() => setErpBudgets({ ...input, availableVnd: 999 })).toThrow('available funding')
    expect(() => setErpBudgets({ ...input, limits: [input.limits[0], input.limits[0]] })).toThrow('Duplicate')
    expect(() => setErpBudgets({ ...input, limits: [{ departmentId: 'sales', limitVnd: 0.5 }] })).toThrow()
    expect(() => setErpBudgets({ ...input, availableVnd: Number.MAX_SAFE_INTEGER, limits: [
      { departmentId: 'sales', limitVnd: Number.MAX_SAFE_INTEGER }, { departmentId: 'warehouse', limitVnd: 1 },
    ] })).toThrow('overflow')
    const budget = setErpBudgets(input)
    expect(() => reserveErpBudget({ budget, departmentId: 'missing', amountVnd: 1 })).toThrow('Unknown ERP budget')
    for (const amountVnd of [0, -1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => reserveErpBudget({ budget, departmentId: 'sales', amountVnd })).toThrow()
    }
    const huge = { companyId: 'c1', departments: [{ departmentId: 'sales', limitVnd: Number.MAX_SAFE_INTEGER, reservedVnd: Number.MAX_SAFE_INTEGER }] }
    expect(() => reserveErpBudget({ budget: huge, departmentId: 'sales', amountVnd: 1 })).toThrow('overflow')
    expect(() => reserveErpBudget({ budget: { ...budget, departments: [budget.departments[0], budget.departments[0]] },
      departmentId: 'sales', amountVnd: 1 })).toThrow('Duplicate')
  })
})

describe('ERP 2 star asset buying', () => {
  it('ERROR buys capacity as a carrying-value asset, not rent or immediate expense seed=1 week=1', () => {
    const input = freeze(assetInput())
    const result = buyErpWarehouseAsset(input)
    expect(result.company).toMatchObject({ cash: 8000, warehouseCapacityUnits: 150 })
    expect(result.assets).toEqual([{ id: 'asset1', companyId: 'c1', offerId: 'warehouse1', purchasedDay: 1, costVnd: 2000, warehouseCapacityUnits: 50 }])
    expect(balance(result.entries)).toMatchObject({ fixed_asset: 2000, cash: 8000, rent: 0 })
    expect(erpCostView({ companyId: 'c1', activeErpStars: 1, entries: result.entries }).totalCostVnd).toBe(0)
    expect(buyErpWarehouseAsset(input)).toEqual(result)
    expect(input.company.warehouseCapacityUnits).toBe(100)
    expect(input.assets).toHaveLength(0)
  })

  it('ERROR rejects insufficient funds, reused assets, invalid offers and capacity overflow seed=1 week=1', () => {
    const input = assetInput()
    expect(() => buyErpWarehouseAsset({ ...input, company: { ...company, cash: 1999 } })).toThrow('Insufficient cash')
    expect(() => buyErpWarehouseAsset({ ...input, assets: buyErpWarehouseAsset(input).assets })).toThrow('Duplicate')
    expect(() => buyErpWarehouseAsset({ ...input, company: { ...company, warehouseCapacityUnits: Number.MAX_SAFE_INTEGER } })).toThrow('overflow')
    for (const offer of [{ ...input.offer, purchasePriceVnd: 0 }, { ...input.offer, purchasePriceVnd: 1.5 },
      { ...input.offer, warehouseCapacityUnits: 0 }, { ...input.offer, warehouseCapacityUnits: 0.5 }]) {
      expect(() => buyErpWarehouseAsset({ ...input, offer })).toThrow()
    }
  })
})

describe('ERP 2 star source ratios', () => {
  it('ERROR conserves integer packs, prices at supplier offers, and carries shared credit seed=1 week=1', () => {
    const input = freeze(mixInput())
    const result = planErpSourceMix(input)
    expect(result.commitments.map(row => row.purchaseOrder.qty)).toEqual([5, 5])
    expect(result.totalCostVnd).toBe(990)
    expect(result.supplierCredits).toEqual([{ purchaseOrderId: 'mixpo2', paymentTermDays: 7 }])
    expect(planErpSourceMix(input)).toEqual(result)
    const uneven = planErpSourceMix({ ...input, qty: 7 })
    expect(uneven.commitments.map(row => row.purchaseOrder.qty)).toEqual([4, 3])
    const reversed = planErpSourceMix({ ...input, qty: 7, sources: [...input.sources].reverse() })
    expect(reversed.commitments.map(row => row.purchaseOrder).sort((a, b) => a.supplierId.localeCompare(b.supplierId)))
      .toEqual(uneven.commitments.map(row => row.purchaseOrder))
    const zero = planErpSourceMix({ ...input, sources: input.sources.map((row, index) => ({ ...row, shareBps: index === 0 ? 10_000 : 0 })) })
    expect(zero.commitments).toHaveLength(1)
    expect(zero.commitments[0].purchaseOrder.qty).toBe(10)
  })

  it('ERROR source policy rejects bad ratios and does not silently violate MOQ or credit seed=1 week=1', () => {
    const input = mixInput()
    expect(() => planErpSourceMix({ ...input, qty: 1 })).toThrow('MOQ')
    expect(() => planErpSourceMix({ ...input, qty: 1.5 })).toThrow()
    expect(() => planErpSourceMix({ ...input, sources: input.sources.map(row => ({ ...row, shareBps: 4999 })) })).toThrow('sum to 10000')
    expect(() => planErpSourceMix({ ...input, sources: [input.sources[0], input.sources[0]] })).toThrow('Duplicate')
    expect(() => planErpSourceMix({ ...input, limits: { ...limits, payableLimitVnd: 484 } })).toThrow('credit limit')
    expect(() => planErpSourceMix({ ...input, sources: [{ ...input.sources[0], shareBps: -1 }] })).toThrow()
    expect(() => planErpSourceMix({ ...input, sources: [{ ...input.sources[0], supplierId: 'missing', shareBps: 10_000 }] })).toThrow('Unknown ERP supplier')
    expect(() => planErpSourceMix({ ...input, suppliers: input.suppliers.map(row => ({ ...row,
      offers: row.offers.map(offer => ({ ...offer, unitCostVnd: Number.MAX_SAFE_INTEGER })) })) })).toThrow('overflow')
  })
})

describe('ERP 2 star observed margin view', () => {
  it('ERROR reconciles observed revenue and cost by SKU and region with explicit unallocated overhead seed=1 week=1', () => {
    const input = freeze(marginInput())
    const result = erpMarginView(input)
    expect(result).toEqual({ revenueVnd: 1500, costVnd: 1100, marginVnd: 400,
      bySku: [{ skuId: null, revenueVnd: 0, costVnd: 100, marginVnd: -100 },
        { skuId: 'sku1', revenueVnd: 1000, costVnd: 600, marginVnd: 400 },
        { skuId: 'sku2', revenueVnd: 500, costVnd: 400, marginVnd: 100 }],
      byRegion: [{ regionId: null, revenueVnd: 0, costVnd: 100, marginVnd: -100 },
        { regionId: 'r1', revenueVnd: 1000, costVnd: 600, marginVnd: 400 },
        { regionId: 'r2', revenueVnd: 500, costVnd: 400, marginVnd: 100 }],
    })
    expect(erpMarginView(input)).toEqual(result)
    expect(result.bySku.reduce((total, row) => total + row.marginVnd, 0)).toBe(result.marginVnd)
    const capital = [...borrowErpLoan(borrow()).entries, ...receiveErpPurchase(receipt()).entries, ...buyErpWarehouseAsset(assetInput()).entries]
    const techCapital: LedgerEntry = { ...capital[0], txId: 'techcapital', lines: [
      { account: 'tech_asset', debit: 50, credit: 0 }, { account: 'cash', debit: 0, credit: 50 },
    ] }
    expect(erpMarginView({ ...input, entries: [...input.entries, ...capital, techCapital, observedEntry('foreign', 'revenue', 999, 'c2')] })).toEqual(result)
    expect(erpCostView({ companyId: 'c1', activeErpStars: 1, entries: [techCapital] }).totalCostVnd).toBe(0)
    expect(erpMarginView({ ...input, entries: [], attributions: [] })).toEqual({ revenueVnd: 0, costVnd: 0, marginVnd: 0, bySku: [], byRegion: [] })
  })

  it('ERROR handles returns, expense reversals and new expense accounts without double counting seed=1 week=1', () => {
    const input = marginInput()
    const refund = observedEntry('refund', 'revenue', 100)
    refund.lines = refund.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit }))
    const reversal = observedEntry('reversal', 'cogs', 60)
    reversal.lines = reversal.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit }))
    const entries = [...input.entries, refund, reversal, observedEntry('channel', 'channel_fees', 20), observedEntry('tech', 'tech_fees', 10)]
    const result = erpMarginView({ ...input, entries })
    expect(result).toMatchObject({ revenueVnd: 1400, costVnd: 1070, marginVnd: 330 })
    expect(erpCostView({ companyId: 'c1', activeErpStars: 1, entries }).totalCostVnd).toBe(1070)
    expect(erpMarginView({ ...input, entries: [observedEntry('onlycost', 'wages', 100)], attributions: [] }).marginVnd).toBe(-100)
  })

  it('ERROR rejects ambiguous, foreign and malformed tags, unbalanced entries and aggregate overflow seed=1 week=1', () => {
    const input = marginInput()
    expect(() => erpMarginView({ ...input, attributions: [...input.attributions, input.attributions[0]] })).toThrow('Duplicate')
    expect(() => erpMarginView({ ...input, entries: [...input.entries, input.entries[0]] })).toThrow('Duplicate')
    expect(() => erpMarginView({ ...input, attributions: [{ txId: 'missing', skuId: 'sku1', regionId: 'r1' }] })).toThrow('owner transaction')
    expect(() => erpMarginView({ ...input, entries: [observedEntry('foreign', 'revenue', 100, 'c2')],
      attributions: [{ txId: 'foreign', skuId: 'sku1', regionId: 'r1' }] })).toThrow('owner transaction')
    expect(() => erpMarginView({ ...input, entries: [{ ...input.entries[0], lines: input.entries[0].lines.slice(0, 1) }] })).toThrow()
    expect(() => erpMarginView({ ...input, attributions: [{ txId: 'sale1', skuId: '../invalid', regionId: 'r1' }] })).toThrow()
    expect(() => erpMarginView({ ...input, attributions: [], entries: [observedEntry('max', 'revenue', Number.MAX_SAFE_INTEGER),
      observedEntry('one', 'revenue', 1)] })).toThrow('overflow')
  })
})

describe('ERP 2 star cumulative gates', () => {
  it.each([null, 1] as const)('ERROR blocks all new 2-star features for stars=%s seed=1 week=1', activeErpStars => {
    expect(() => signErpSupplyContract({ ...contractInput(), activeErpStars })).toThrow('ERP 2 stars')
    expect(() => setErpBudgets({ ...budgetInput(), activeErpStars })).toThrow('ERP 2 stars')
    expect(() => buyErpWarehouseAsset({ ...assetInput(), activeErpStars })).toThrow('ERP 2 stars')
    expect(() => planErpSourceMix({ ...mixInput(), activeErpStars })).toThrow('ERP 2 stars')
    expect(() => erpMarginView({ ...marginInput(), activeErpStars })).toThrow('ERP 2 stars')
  })
  it.each([2, 3] as const)('ERROR keeps every 2-star feature available at stars=%s seed=1 week=1', activeErpStars => {
    expect(signErpSupplyContract({ ...contractInput(), activeErpStars }).commitments).toHaveLength(2)
    expect(setErpBudgets({ ...budgetInput(), activeErpStars }).departments).toHaveLength(2)
    expect(buyErpWarehouseAsset({ ...assetInput(), activeErpStars }).assets).toHaveLength(1)
    expect(planErpSourceMix({ ...mixInput(), activeErpStars }).commitments).toHaveLength(2)
    expect(erpMarginView({ ...marginInput(), activeErpStars }).marginVnd).toBe(400)
  })
})

const automationPolicies = (): ErpAutomationPolicies => ({
  autoPo: { enabled: true, supplierId: 's1', paymentTermDays: 0, minQty: 4, targetQty: 10, maxSpendVnd: 1010 },
  cashFloor: { enabled: true, minimumVnd: 1000 },
  investmentPlan: { enabled: true, maxSpendVnd: 4000, schedule: [
    { assetId: 'invest1', offerId: 'warehouse1', txId: 'investbuy1', day: 8 },
    { assetId: 'invest2', offerId: 'warehouse1', txId: 'investbuy2', day: 15 },
  ] },
  autoBudget: { enabled: true, shares: [
    { departmentId: 'sales', shareBps: 5000 }, { departmentId: 'warehouse', shareBps: 5000 },
  ] },
})
const autoPurchaseInput = () => {
  const { allocations: _allocations, ...base } = plan()
  return { ...base, activeErpStars: 3 as const, id: 'autopo1', policies: automationPolicies(),
    stockQty: 1, inboundQty: 2, cashVnd: company.cash, reservedCashVnd: 0 }
}
const investmentInput = () => ({ company, activeErpStars: 3 as const, policies: automationPolicies(),
  assets: [] as ErpWarehouseAsset[], offers: [assetInput().offer], reservedCashVnd: 0, week: 2, day: 1 })
const autoBudgetInput = () => ({ activeErpStars: 3 as const, policies: automationPolicies(),
  budget: setErpBudgets(budgetInput()), availableVnd: 2001, reservedCashVnd: 0 })
const refinanceInput = () => ({ company, activeErpStars: 3 as const, loans: [loan], loanId: loan.id, newLoanId: 'loan2',
  offer: { id: 'offer1', lenderId: 'lender2', rateBpsPerPeriod: 50, periodDays: 7, termDays: 28, maxPrincipalVnd: 2000 },
  maxOutstandingPrincipalVnd: 1001, maxCashContributionVnd: 12, reservedCashVnd: 0,
  cashFloor: automationPolicies().cashFloor, txIds: { accrual: 'refinterest', draw: 'refdraw', repayment: 'refpay' }, week: 2, day: 1 })

it('ERROR auto-PO waits for supplier MOQ without overshooting target seed=1 week=2', () => {
  const input = autoPurchaseInput()
  input.policies.autoPo = { enabled: true, supplierId: 's1', paymentTermDays: 0,
    minQty: 100, targetQty: 110, maxSpendVnd: 10_000 }
  input.suppliers = [{ ...suppliers[0], offers: [{ ...suppliers[0].offers[0], moq: 50 }] }]
  input.stockQty = 95
  input.inboundQty = 0
  const before = structuredClone(input)
  expect(planErpAutoPurchase(input)).toEqual({ commitments: [], totalCostVnd: 0, supplierCredits: [] })
  expect(input).toEqual(before)
  expect(planErpAutoPurchase({ ...input, stockQty: 61 }).commitments).toEqual([])
  const ready = planErpAutoPurchase({ ...input, stockQty: 60 })
  expect(ready.commitments[0].purchaseOrder.qty).toBe(50)
  expect(ready.totalCostVnd).toBe(5050)
  expect(planErpAutoPurchase({ ...input, stockQty: 60, reservedCashVnd: 5000 }).commitments).toEqual([])
  expect(planErpAutoPurchase({ ...input, stockQty: 60, policies: { ...input.policies,
    autoPo: { ...input.policies.autoPo, maxSpendVnd: 5049 } } }).commitments).toEqual([])
})

describe('ERP shared state ordering', () => {
  it('ERROR budget revisions, reservations and automation canonicalize reversed departments seed=1 week=2', () => {
    const input = budgetInput()
    input.limits.reverse()
    const revised = setErpBudgets(freeze(input))
    expect(ErpBudgetSchema.parse(revised)).toEqual(revised)
    const reversed = { ...revised, departments: [...revised.departments].reverse() }
    expect(ErpBudgetSchema.safeParse(reversed).success).toBe(false)
    const automation = autoBudgetInput()
    automation.policies.autoBudget!.shares.reverse()
    const before = structuredClone(automation)
    for (const budget of [reserveErpBudget({ budget: reversed, departmentId: 'sales', amountVnd: 1 }),
      allocateErpAutoBudget({ ...automation, budget: reversed }),
      allocateErpAutoBudget({ ...automation, budget: reversed, activeErpStars: 2 }),
      allocateErpAutoBudget({ ...automation, budget: reversed, policies: {} })]) {
      expect(ErpBudgetSchema.parse(budget)).toEqual(budget)
      expect(budget.departments.map(row => row.departmentId)).toEqual(['sales', 'warehouse'])
    }
    expect(automation).toEqual(before)
  })

  it('ERROR retained and suspended policies canonicalize reversed schedules and shares seed=1 week=2', () => {
    const policies = automationPolicies()
    policies.investmentPlan!.schedule.reverse()
    policies.autoBudget!.shares.reverse()
    expect(SharedErpAutomationPoliciesSchema.safeParse(policies).success).toBe(false)
    freeze(policies)
    for (const activeErpStars of [3, 2] as const) {
      const result = suspendErpAutomation({ policies, activeErpStars })
      expect(SharedErpAutomationPoliciesSchema.parse(result)).toEqual(result)
      expect(Object.values(result).every(policy => policy.enabled === (activeErpStars === 3))).toBe(true)
    }
    expect(policies.investmentPlan!.schedule[0].assetId).toBe('invest2')
  })

  it('ERROR asset purchases and active or skipped investment plans canonicalize asset ids seed=1 week=2', () => {
    const first = buyErpWarehouseAsset({ ...assetInput(), assetId: 'zasset' })
    const second = buyErpWarehouseAsset({ ...assetInput(), company: first.company, assets: first.assets, assetId: 'yasset' })
    const assets = [...second.assets].reverse()
    const input = freeze({ ...investmentInput(), company: second.company, assets })
    expect(ErpStateSchema.safeParse({ companyId: company.id, assets }).success).toBe(false)
    for (const result of [buyErpWarehouseAsset({ ...assetInput(), company: second.company, assets }),
      executeErpInvestmentPlan(input), executeErpInvestmentPlan({ ...input, activeErpStars: 2 }),
      executeErpInvestmentPlan({ ...input, policies: {} }), executeErpInvestmentPlan({ ...input, week: 1 })]) {
      expect(ErpStateSchema.parse({ companyId: company.id, assets: result.assets }).assets).toEqual(result.assets)
      expect(result.company.workforce).toEqual(company.workforce)
      expect(result.company.partnerOutletIds).toEqual(company.partnerOutletIds)
    }
    expect(input.assets.map(row => row.id)).toEqual(['zasset', 'yasset'])
  })
})

describe('ERP 3 star opt-in and safe entitlement loss', () => {
  it.each([null, 1, 2] as const)('ERROR suspends retained policies and all automatic actions at stars=%s seed=1 week=2', activeErpStars => {
    const policies = freeze(automationPolicies())
    const suspended = suspendErpAutomation({ activeErpStars, policies })
    expect(Object.values(suspended).every(policy => !policy.enabled)).toBe(true)
    expect(suspended.autoPo).toEqual({ ...policies.autoPo, enabled: false })
    expect(suspended.investmentPlan?.schedule).toEqual(policies.investmentPlan?.schedule)
    expect(policies.autoPo?.enabled).toBe(true)
    expect(planErpAutoPurchase({ ...autoPurchaseInput(), activeErpStars }).commitments).toEqual([])
    expect(executeErpInvestmentPlan({ ...investmentInput(), activeErpStars }).entries).toEqual([])
    expect(allocateErpAutoBudget({ ...autoBudgetInput(), activeErpStars })).toEqual(autoBudgetInput().budget)
    expect(() => refinanceErpLoan({ ...refinanceInput(), activeErpStars })).toThrow('ERP 3 stars')
    const restored = suspendErpAutomation({ activeErpStars: 3, policies: suspended })
    expect(planErpAutoPurchase({ ...autoPurchaseInput(), policies: restored }).commitments).toEqual([])
    expect(suspendErpAutomation({ activeErpStars: 3, policies })).toEqual(policies)
  })

  it('ERROR absent or disabled policies leave old saves and manual actions unchanged seed=1 week=2', () => {
    for (const policies of [{}, suspendErpAutomation({ activeErpStars: null, policies: automationPolicies() })]) {
      expect(planErpAutoPurchase({ ...autoPurchaseInput(), policies })).toEqual({ commitments: [], totalCostVnd: 0, supplierCredits: [] })
      const investment = executeErpInvestmentPlan({ ...investmentInput(), policies })
      expect(investment).toEqual({ company, assets: [], entries: [] })
      expect(allocateErpAutoBudget({ ...autoBudgetInput(), policies })).toEqual(autoBudgetInput().budget)
    }
    expect(ErpAutomationPoliciesSchema.parse({})).toEqual({})
  })

  it('ERROR validates strict policy shapes, min-target, schedules and CEO shares seed=1 week=2', () => {
    const policies = automationPolicies()
    for (const bad of [
      { ...policies, autoPo: { ...policies.autoPo, minQty: 11 } },
      { ...policies, autoPo: { ...policies.autoPo, minQty: 0.5 } },
      { ...policies, cashFloor: { enabled: true, minimumVnd: -1 } },
      { ...policies, unknown: true },
      { ...policies, investmentPlan: { ...policies.investmentPlan, schedule: [
        policies.investmentPlan!.schedule[0], policies.investmentPlan!.schedule[0],
      ] } },
      { ...policies, autoBudget: { enabled: true, shares: [{ departmentId: 'sales', shareBps: 9999 }] } },
      { ...policies, autoBudget: { enabled: true, shares: [
        { departmentId: 'sales', shareBps: 5000 }, { departmentId: 'sales', shareBps: 5000 },
      ] } },
    ]) expect(() => ErpAutomationPoliciesSchema.parse(bad)).toThrow()
  })
})

describe('ERP 3 star cash floor and min-target auto-PO', () => {
  it('ERROR protects the floor and signed reservations without creating money seed=1 week=2', () => {
    const input = { activeErpStars: 3 as const, cashVnd: 1000, reservedCashVnd: 200, cashFloor: { enabled: true, minimumVnd: 300 } }
    expect(erpSpendableCash(freeze(input))).toBe(500)
    expect(erpSpendableCash({ ...input, cashVnd: 400 })).toBe(0)
    expect(erpSpendableCash({ ...input, activeErpStars: 2 })).toBe(800)
    expect(erpSpendableCash({ ...input, cashFloor: undefined })).toBe(800)
    expect(erpSpendableCash({ ...input, cashFloor: { ...input.cashFloor, enabled: false } })).toBe(800)
    expect(erpSpendableCash({ ...input, reservedCashVnd: Number.MAX_SAFE_INTEGER,
      cashFloor: { enabled: true, minimumVnd: Number.MAX_SAFE_INTEGER } })).toBe(0)
    for (const reservedCashVnd of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => erpSpendableCash({ ...input, reservedCashVnd })).toThrow()
    }
  })

  it('ERROR orders only below min using on-hand plus inbound position and authoritative prices seed=1 week=2', () => {
    const input = freeze(autoPurchaseInput())
    const result = planErpAutoPurchase(input)
    expect(result.commitments[0].purchaseOrder).toMatchObject({ id: 'autopo1', qty: 7, unitCostVnd: 101 })
    expect(result.totalCostVnd).toBe(707)
    expect(planErpAutoPurchase(input)).toEqual(result)
    expect(planErpAutoPurchase({ ...input, stockQty: 2 }).commitments).toEqual([])
    expect(planErpAutoPurchase({ ...input, inboundQty: 9 }).commitments).toEqual([])
    expect(planErpAutoPurchase({ ...input, inboundQty: 9, id: 'nextpo' }).commitments).toEqual([])
    expect(input.inboundQty).toBe(2)
    const received = receiveErpPurchase({ ...receipt(), commitment: result.commitments[0] })
    expect(balance(received.entries)).toMatchObject({ cash: company.cash - 707, inventory: 707, payable: 0 })
  })

  it('ERROR stops at cash, reservation, floor and per-order cap boundaries seed=1 week=2', () => {
    const input = autoPurchaseInput()
    expect(planErpAutoPurchase({ ...input, cashVnd: 1707 }).totalCostVnd).toBe(707)
    expect(planErpAutoPurchase({ ...input, cashVnd: 1706 }).commitments).toEqual([])
    expect(planErpAutoPurchase({ ...input, cashVnd: 1707, reservedCashVnd: 1 }).commitments).toEqual([])
    expect(planErpAutoPurchase({ ...input, policies: { ...input.policies,
      autoPo: { ...input.policies.autoPo!, maxSpendVnd: 706 } } }).commitments).toEqual([])
  })

  it('ERROR preserves credit caps, MOQ, valid sources and safe integer economics seed=1 week=2', () => {
    const input = autoPurchaseInput()
    const credit = { ...input, cashVnd: 0, policies: { ...input.policies,
      autoPo: { ...input.policies.autoPo!, paymentTermDays: 7 } }, limits: { ...limits, payableLimitVnd: 707 } }
    expect(planErpAutoPurchase(credit).supplierCredits).toEqual([{ purchaseOrderId: 'autopo1', paymentTermDays: 7 }])
    expect(() => planErpAutoPurchase({ ...credit, pendingCreditVnd: 1 })).toThrow('credit limit')
    expect(planErpAutoPurchase({ ...input, policies: { ...input.policies,
      autoPo: { ...input.policies.autoPo!, minQty: 10 } }, stockQty: 9, inboundQty: 0 }).commitments).toEqual([])
    expect(() => planErpAutoPurchase({ ...input, suppliers: [] })).toThrow('Unknown ERP supplier')
    expect(() => planErpAutoPurchase({ ...input, stockQty: Number.MAX_SAFE_INTEGER, inboundQty: 1 })).toThrow('overflow')
    expect(() => planErpAutoPurchase({ ...input, suppliers: [{ ...suppliers[0], offers: [
      { ...suppliers[0].offers[0], unitCostVnd: Number.MAX_SAFE_INTEGER },
    ] }] })).toThrow('overflow')
  })
})

describe('ERP 3 star capped investment schedule', () => {
  it('ERROR executes due investments once and carries asset cost rather than expense seed=1 week=2', () => {
    const input = freeze(investmentInput())
    const result = executeErpInvestmentPlan(input)
    expect(result.company).toMatchObject({ cash: 8000, warehouseCapacityUnits: 150 })
    expect(result.assets.map(row => row.id)).toEqual(['invest1'])
    expect(balance(result.entries)).toMatchObject({ fixed_asset: 2000, cash: 8000, rent: 0 })
    expect(executeErpInvestmentPlan(input)).toEqual(result)
    const replay = executeErpInvestmentPlan({ ...input, company: result.company, assets: result.assets })
    expect(replay.entries).toEqual([])
    const later = executeErpInvestmentPlan({ ...input, company: result.company, assets: result.assets, week: 3 })
    expect(later.company).toMatchObject({ cash: 6000, warehouseCapacityUnits: 200 })
    expect(later.assets).toHaveLength(2)
    expect(balance([...result.entries, ...later.entries])).toMatchObject({ cash: 6000, fixed_asset: 4000 })
    expect(input.assets).toEqual([])
  })

  it('ERROR never exceeds cumulative cap, available cash or future schedule seed=1 week=3', () => {
    const input = investmentInput()
    expect(executeErpInvestmentPlan({ ...input, week: 1 }).entries).toEqual([])
    for (const restricted of [
      { ...input, company: { ...company, cash: 2999 } },
      { ...input, company: { ...company, cash: 3000 }, reservedCashVnd: 1 },
      { ...input, policies: { ...input.policies, investmentPlan: { ...input.policies.investmentPlan!, maxSpendVnd: 1999 } } },
    ]) expect(executeErpInvestmentPlan(restricted).entries).toEqual([])
    const capped = { ...input, week: 3, policies: { ...input.policies,
      investmentPlan: { ...input.policies.investmentPlan!, maxSpendVnd: 3999 } } }
    const first = executeErpInvestmentPlan(capped)
    expect(first.assets).toHaveLength(1)
    expect(executeErpInvestmentPlan({ ...capped, company: first.company, assets: first.assets }).entries).toEqual([])
    const reversed = { ...capped, policies: { ...capped.policies,
      investmentPlan: { ...capped.policies.investmentPlan, schedule: [...capped.policies.investmentPlan.schedule].reverse() } } }
    expect(executeErpInvestmentPlan(reversed)).toEqual(first)
  })

  it('ERROR rejects unknown offers, conflicting assets, reused transactions and capacity overflow seed=1 week=2', () => {
    const input = investmentInput()
    expect(() => executeErpInvestmentPlan({ ...input, offers: [] })).toThrow('Unknown ERP investment offer')
    expect(() => executeErpInvestmentPlan({ ...input, offers: [input.offers[0], input.offers[0]] })).toThrow('Duplicate')
    const asset = executeErpInvestmentPlan(input).assets[0]
    for (const bad of [{ ...asset, companyId: 'c2' }, { ...asset, offerId: 'different' }]) {
      expect(() => executeErpInvestmentPlan({ ...input, assets: [bad] })).toThrow('another company or offer')
    }
    expect(() => executeErpInvestmentPlan({ ...input, policies: { ...input.policies,
      investmentPlan: { ...input.policies.investmentPlan!, schedule: input.policies.investmentPlan!.schedule.map(row => ({ ...row, txId: 'same' })) } } })).toThrow('Duplicate')
    expect(() => executeErpInvestmentPlan({ ...input, company: { ...company, warehouseCapacityUnits: Number.MAX_SAFE_INTEGER } })).toThrow('overflow')
  })

  it('ERROR executes final-week schedules without future or out-of-period postings seed=1 week=52', () => {
    const input = investmentInput()
    const result = executeErpInvestmentPlan({ ...input, week: 52, day: 7, policies: { ...input.policies,
      investmentPlan: { enabled: true, maxSpendVnd: 2000, schedule: [
        { assetId: 'lastasset', offerId: 'warehouse1', txId: 'lastbuy', day: 364 },
      ] } } })
    expect(result.assets[0].purchasedDay).toBe(364)
    expect(result.entries[0]).toMatchObject({ week: 52, day: 7 })
  })
})

describe('ERP 3 star CEO-share automatic budgets', () => {
  it('ERROR conserves integer VND with stable largest-remainder ties seed=1 week=2', () => {
    const input = freeze(autoBudgetInput())
    const result = allocateErpAutoBudget(input)
    expect(result.departments).toEqual([
      { departmentId: 'sales', limitVnd: 501, reservedVnd: 0 },
      { departmentId: 'warehouse', limitVnd: 500, reservedVnd: 0 },
    ])
    expect(allocateErpAutoBudget(input)).toEqual(result)
    const reversed = allocateErpAutoBudget({ ...input, policies: { ...input.policies,
      autoBudget: { ...input.policies.autoBudget!, shares: [...input.policies.autoBudget!.shares].reverse() } } })
    expect(reversed.departments).toEqual(result.departments)
    expect(allocateErpAutoBudget({ ...input, availableVnd: 1000 }).departments.every(row => row.limitVnd === 0)).toBe(true)
    expect(allocateErpAutoBudget({ ...input, reservedCashVnd: 1 }).departments.map(row => row.limitVnd)).toEqual([500, 500])
  })

  it('ERROR preserves reservations before distributing remaining funds and rejects erasing debt seed=1 week=2', () => {
    const input = autoBudgetInput()
    const budget = reserveErpBudget({ budget: input.budget, departmentId: 'sales', amountVnd: 600 })
    const result = allocateErpAutoBudget({ ...input, budget, availableVnd: 2000 })
    expect(result.departments).toEqual([
      { departmentId: 'sales', limitVnd: 800, reservedVnd: 600 },
      { departmentId: 'warehouse', limitVnd: 200, reservedVnd: 0 },
    ])
    expect(() => allocateErpAutoBudget({ ...input, budget, availableVnd: 1599 })).toThrow('below reserved spending')
    expect(() => allocateErpAutoBudget({ ...input, budget, policies: { ...input.policies,
      autoBudget: { enabled: true, shares: [{ departmentId: 'warehouse', shareBps: 10000 }] } } })).toThrow('remove reserved spending')
    expect(allocateErpAutoBudget({ ...input, budget, policies: { ...input.policies,
      autoBudget: { enabled: true, shares: [{ departmentId: 'sales', shareBps: 0 }, { departmentId: 'warehouse', shareBps: 10000 }] } } })
      .departments[0]).toMatchObject({ limitVnd: 600, reservedVnd: 600 })
    expect(() => allocateErpAutoBudget({ ...input, availableVnd: 0.5 })).toThrow()
  })

  it('ERROR allocates safe-integer funding exactly and rejects unsafe aggregate reservations seed=1 week=2', () => {
    const input = autoBudgetInput()
    const result = allocateErpAutoBudget({ ...input, availableVnd: Number.MAX_SAFE_INTEGER, policies: { ...input.policies, cashFloor: undefined } })
    expect(result.departments.reduce((total, row) => total + BigInt(row.limitVnd), 0n)).toBe(BigInt(Number.MAX_SAFE_INTEGER))
    expect(() => allocateErpAutoBudget({ ...input, budget: { companyId: 'c1', departments: [
      { departmentId: 'sales', limitVnd: Number.MAX_SAFE_INTEGER, reservedVnd: Number.MAX_SAFE_INTEGER },
      { departmentId: 'warehouse', limitVnd: 1, reservedVnd: 1 },
    ] } })).toThrow('overflow')
  })
})

describe('ERP 3 star explicit atomic refinance', () => {
  it('ERROR accrues old interest, replaces principal at content terms and isolates loan from payables seed=1 week=2', () => {
    const input = freeze(refinanceInput())
    const result = refinanceErpLoan(input)
    expect(result.company.cash).toBe(company.cash - 12)
    expect(result.loans[0]).toMatchObject({ id: 'loan1', outstandingPrincipalVnd: 0, outstandingInterestVnd: 0, lastAccruedDay: 8 })
    expect(result.loans[1]).toMatchObject({ id: 'loan2', lenderId: 'lender2', principalVnd: 1001,
      outstandingPrincipalVnd: 1001, outstandingInterestVnd: 0, rateBpsPerPeriod: 50, periodDays: 7, openedDay: 8, dueDay: 36 })
    expect(balance([...borrowErpLoan(borrow()).entries, ...result.entries])).toMatchObject({
      cash: company.cash + 1001 - 12, loan: -1001, payable: 0, interest: 12, revenue: 0,
    })
    expect(CompanyFinanceStateSchema.parse({ companyId: 'c1', creditLimits: limits,
      loans: result.loans, supplierCredits: [] }).loans).toHaveLength(2)
    expect(refinanceErpLoan(input)).toEqual(result)
    expect(input.loans[0]).toEqual(loan)
    const later = accrueErpLoanInterest({ loan: result.loans[1], throughDay: 15, txId: 'newinterest', week: 3, day: 1 })
    expect(later.loan.outstandingInterestVnd).toBe(5)
    const settled = repayErpLoan({ company: result.company, loan: later.loan, principalVnd: 1001,
      interestVnd: 5, txId: 'afterdowngrade', week: 3, day: 1 })
    expect(settled.loan.outstandingPrincipalVnd).toBe(0)
    expect(balance(settled.entries).loan).toBe(1006)
  })

  it('ERROR permits cash-poor refinance but never consumes reserves, capitalizes interest or bypasses limits seed=1 week=2', () => {
    const input = refinanceInput()
    expect(refinanceErpLoan({ ...input, company: { ...company, cash: 1012 } }).company.cash).toBe(1000)
    expect(() => refinanceErpLoan({ ...input, company: { ...company, cash: 1011 } })).toThrow('cash contribution')
    expect(() => refinanceErpLoan({ ...input, company: { ...company, cash: 1012 }, reservedCashVnd: 1 })).toThrow('cash contribution')
    expect(() => refinanceErpLoan({ ...input, maxCashContributionVnd: 11 })).toThrow('cash contribution')
    expect(() => refinanceErpLoan({ ...input, offer: { ...input.offer, maxPrincipalVnd: 1000 } })).toThrow('offer principal')
    expect(() => refinanceErpLoan({ ...input, maxOutstandingPrincipalVnd: 1000 })).toThrow('principal limit')
    expect(() => refinanceErpLoan({ ...input, loans: [loan, { ...loan, id: 'other' }] })).toThrow('principal limit')
    expect(refinanceErpLoan({ ...input, loans: [loan, { ...loan, id: 'foreign', companyId: 'c2' }] }).loans[1].companyId).toBe('c2')
  })

  it('ERROR rejects unknown or foreign loans, reused ids, malformed offers, overflow and full history seed=1 week=2', () => {
    const input = refinanceInput()
    expect(() => refinanceErpLoan({ ...input, loanId: 'missing' })).toThrow('Unknown or foreign')
    expect(() => refinanceErpLoan({ ...input, loans: [{ ...loan, companyId: 'c2' }] })).toThrow('Unknown or foreign')
    expect(() => refinanceErpLoan({ ...input, newLoanId: loan.id })).toThrow('Duplicate')
    expect(() => refinanceErpLoan({ ...input, loans: [loan, loan] })).toThrow('Duplicate')
    expect(() => refinanceErpLoan({ ...input, loans: [{ ...loan, outstandingPrincipalVnd: 0 }] })).toThrow('outstanding principal')
    expect(() => refinanceErpLoan({ ...input, txIds: { ...input.txIds, draw: input.txIds.repayment } })).toThrow('Duplicate')
    expect(() => refinanceErpLoan({ ...input, offer: { ...input.offer, rateBpsPerPeriod: 1.5 } })).toThrow()
    expect(() => refinanceErpLoan({ ...input, company: { ...company, cash: Number.MAX_SAFE_INTEGER } })).toThrow('overflow')
    expect(() => refinanceErpLoan({ ...input, loans: [loan, ...Array.from({ length: 51 }, (_, i) => ({ ...loan,
      id: `closed${i}`, outstandingPrincipalVnd: 0, outstandingInterestVnd: 0 }))] })).toThrow('history is full')
    expect(() => refinanceErpLoan({ ...input, week: 1, day: 1, loans: [{ ...loan, lastAccruedDay: 8 }] })).toThrow('backwards')
  })

  it('ERROR carries overdue whole interest and zero-rate final-week debt without made-up penalties seed=1 week=52', () => {
    const input = refinanceInput()
    const zeroRate = { ...loan, rateBpsPerPeriod: 0, outstandingInterestVnd: 20 }
    const result = refinanceErpLoan({ ...input, loans: [zeroRate], maxCashContributionVnd: 20, week: 52, day: 7 })
    expect(result.company.cash).toBe(company.cash - 20)
    expect(result.loans[1]).toMatchObject({ openedDay: 364, dueDay: 392 })
    expect(result.entries).toHaveLength(2)
    expect(result.entries.every(row => row.week === 52 && row.day === 7)).toBe(true)
  })
})
