import { z } from 'zod'
import { describe, expect, it } from 'vitest'
import {
  AccountSchema, CompanySchema, SupplierSchema, LedgerEntrySchema, PayableSchema, ReceivableSchema, isBalanced,
  type Company, type LedgerEntry, type Payable,
} from '@tc/contracts'
import { applyEntries } from '../src/ledger/index.ts'
import {
  accrueErpLoanInterest, borrowErpLoan, erpCostView, erpCreditExposure, planErpPurchases,
  quoteErpLoanInterest, receiveErpPurchase, repayErpLoan, repayErpPayable, setErpCreditLimits,
  validateErpCredit, type ErpLoan,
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
    expect(balance(result.entries)).toMatchObject({ cash: company.cash + 1001, payable: -1001, revenue: 0 })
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

  it('ERROR loan accrual fails closed when the canonical interest account is missing week=2', () => {
    const input = { loan, throughDay: 8, txId: 'accrue1', week: 2, day: 1 }
    if (!AccountSchema.safeParse('interest').success) {
      expect(() => accrueErpLoanInterest(input)).toThrow('contracts interest expense account')
      expect(loan.outstandingInterestVnd).toBe(0)
    } else {
      const result = accrueErpLoanInterest(input)
      expect(result.loan.outstandingInterestVnd).toBe(12)
      expect(result.entries[0].lines).toEqual([
        { account: 'interest', debit: 12, credit: 0 }, { account: 'payable', debit: 0, credit: 12 },
      ])
      expect(isBalanced(result.entries[0])).toBe(true)
    }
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

  it('ERROR zero-interest debt closes with exact cash and payable conservation week=2', () => {
    const input = borrow()
    const draw = borrowErpLoan({ ...input, terms: { ...input.terms, rateBpsPerPeriod: 0 } })
    const accrued = accrueErpLoanInterest({ loan: draw.loans[0], throughDay: 8, txId: 'accrue', week: 2, day: 1 })
    const repaid = repayErpLoan({ company: draw.company, loan: accrued.loan,
      principalVnd: 1001, interestVnd: 0, txId: 'close', week: 2, day: 1 })
    expect(repaid.company.cash).toBe(company.cash)
    expect(balance([...draw.entries, ...accrued.entries, ...repaid.entries])).toMatchObject({ cash: company.cash, payable: 0, revenue: 0 })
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
