import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CompanySchema, ContentSchema, FinanceContentSchema, isBalanced, type CompanyFinanceState } from '@tc/contracts'
import { anPhuBeta as beta, betaToMeasure } from '../src/an-phu-beta.ts'
import { anPhuM1 } from '../src/an-phu-m1.ts'
import { publicContent } from '../src/public.ts'
import { applyErpCommand, applyFinanceCommand } from '../../sim-core/src/validate.ts'
import { planErpPurchases, quoteErpLoanInterest, receiveErpPurchase, repayErpPayable } from '../../sim-core/src/tech/erp.ts'
import { runMatch } from '../../test-harness/src/match.ts'

const finance = beta.finance!
const company = CompanySchema.parse({
  id: 'finance_test', name: 'Finance test', profile: 'PLAYER', cash: beta.startingCashVnd,
  regionId: 'industrial', categoryId: 'C01', partnerOutletIds: [], warehouseCapacityUnits: beta.startingWarehouseCapacityUnits,
  policies: { prices: [], deliveryLimits: [], replenishment: [] }, workforce: [],
})
const state = { purchaseOrders: [], payables: [] }
const rationale = readFileSync(new URL('../../../docs/seed-rationale.md', import.meta.url), 'utf8').split('## Beta: T262c')[1]!

const period = (day: number) => ({ week: Math.floor((day - 1) / 7) + 1, day: (day - 1) % 7 + 1 })

describe('T262c Beta finance content', () => {
  it('ERROR T262c validates and publishes offers without opting legacy content in', () => {
    expect(FinanceContentSchema.parse(finance)).toEqual(finance)
    expect(ContentSchema.parse(beta).finance).toEqual(finance)
    expect(publicContent(beta).finance).toEqual(finance)
    expect(finance.loanOffers.length).toBeGreaterThanOrEqual(2)
    expect(finance.loanOffers.length).toBeLessThanOrEqual(4)
    expect(finance.supplierCreditTerms.map(row => row.supplierId).sort()).toEqual(beta.suppliers.map(row => row.id).sort())
    expect(finance.supplierCreditTerms.every(row => row.maxPaymentTermDays === 15)).toBe(true)
    expect(anPhuM1).not.toHaveProperty('finance')
    expect(ContentSchema.parse(anPhuM1)).not.toHaveProperty('finance')
    const { finance: _removed, ...withoutFinance } = beta
    expect(ContentSchema.parse(withoutFinance)).not.toHaveProperty('finance')
  })

  it.each(finance.loanOffers)('ERROR T262c borrow max, hold full term and repay loses cash: $id week=1', offer => {
    const before = JSON.stringify(beta)
    const input = { state, company, content: beta, activeErpStars: 1 as const, week: 1, day: 1,
      id: 'test_loan', cashVnd: BigInt(company.cash) }
    const borrowed = applyFinanceCommand({ ...input,
      command: { type: 'BORROW_LOAN', offerId: offer.id, principalVnd: offer.maxPrincipalVnd } })
    const loan = borrowed.finance.loans[0]!
    expect(borrowed.company.cash).toBe(company.cash + offer.maxPrincipalVnd)
    expect(loan).toMatchObject({ principalVnd: offer.maxPrincipalVnd, openedDay: 1, dueDay: 1 + offer.termDays,
      rateBpsPerPeriod: offer.rateBpsPerPeriod, periodDays: offer.periodDays })
    // No deposit product or idle-cash yield exists in the engine; holding cash earns zero.
    expect(offer.rateBpsPerPeriod / offer.periodDays).toBeGreaterThan(0)
    const accrued = quoteErpLoanInterest(loan, loan.dueDay)
    const paid = applyFinanceCommand({ ...input, ...period(loan.dueDay), id: 'test_repayment', activeErpStars: null,
      company: borrowed.company, finance: borrowed.finance, cashVnd: BigInt(borrowed.company.cash),
      command: { type: 'REPAY_LOAN', loanId: loan.id, principalVnd: loan.principalVnd, interestVnd: accrued.interestVnd } })
    const expected = { beta_bridge_28d: 461_538, beta_working_84d: 2_307_692, beta_extended_182d: 8_000_000 }
    expect(accrued.interestVnd).toBe(expected[offer.id as keyof typeof expected])
    expect(paid.company.cash).toBe(company.cash - accrued.interestVnd)
    expect(paid.company.cash).toBeLessThan(company.cash)
    expect(paid.finance.loans[0]).toMatchObject({ outstandingPrincipalVnd: 0, outstandingInterestVnd: 0 })
    expect([...borrowed.entries, ...paid.entries].every(isBalanced)).toBe(true)
    expect(() => applyFinanceCommand({ ...input, company: borrowed.company, finance: borrowed.finance,
      command: { type: 'BORROW_LOAN', offerId: offer.id, principalVnd: 1 }, id: 'over_limit' })).toThrow('ERP loan principal limit exceeded')
    expect(() => applyFinanceCommand({ ...input, activeErpStars: null,
      command: { type: 'BORROW_LOAN', offerId: offer.id, principalVnd: offer.maxPrincipalVnd } })).toThrow('ERP 1 star')
    expect(JSON.stringify(beta)).toBe(before)
  })

  it('ERROR T262c refinance replaces principal and pays interest instead of granting cash week=2', () => {
    const original = finance.loanOffers[0]!
    const replacement = finance.loanOffers[1]!
    const borrowed = applyFinanceCommand({ state, company, content: beta, activeErpStars: 1, week: 1, day: 1,
      id: 'old_loan', cashVnd: BigInt(company.cash),
      command: { type: 'BORROW_LOAN', offerId: original.id, principalVnd: original.maxPrincipalVnd } })
    const interest = quoteErpLoanInterest(borrowed.finance.loans[0]!, 8).interestVnd
    const refinanced = applyErpCommand({ state, company: borrowed.company, erp: { companyId: company.id },
      finance: borrowed.finance, content: beta, activeErpStars: 3, week: 2, id: 'new_loan',
      cashVnd: BigInt(borrowed.company.cash), command: { type: 'REFINANCE_ERP_LOAN', loanId: 'old_loan',
        offerId: replacement.id, maxCashContributionVnd: interest } })
    expect(interest).toBeGreaterThan(0)
    expect(refinanced.company.cash).toBe(borrowed.company.cash - interest)
    expect(refinanced.finance!.loans[0]).toMatchObject({ outstandingPrincipalVnd: 0, outstandingInterestVnd: 0 })
    const loan = refinanced.finance!.loans[1]!
    expect(loan).toMatchObject({ principalVnd: original.maxPrincipalVnd, rateBpsPerPeriod: replacement.rateBpsPerPeriod,
      openedDay: 8, dueDay: 8 + replacement.termDays })
    const finalInterest = quoteErpLoanInterest(loan, loan.dueDay).interestVnd
    const paid = applyFinanceCommand({ state, company: refinanced.company, finance: refinanced.finance,
      content: beta, activeErpStars: null, ...period(loan.dueDay), id: 'final_repayment', cashVnd: BigInt(refinanced.company.cash),
      command: { type: 'REPAY_LOAN', loanId: loan.id, principalVnd: loan.principalVnd, interestVnd: finalInterest } })
    expect(paid.company.cash).toBe(company.cash - interest - finalInterest)
    expect(paid.company.cash).toBeLessThan(company.cash)
    expect([...refinanced.entries, ...paid.entries].every(isBalanced)).toBe(true)
  })

  it('ERROR T262c every supplier/SKU credit invoice costs no less than cash after settlement week=1', () => {
    const before = JSON.stringify(beta)
    for (const supplier of beta.suppliers) {
      const term = finance.supplierCreditTerms.find(row => row.supplierId === supplier.id)!
      for (const offer of supplier.offers) {
        const owner = { ...company, categoryId: beta.skus.find(sku => sku.id === offer.skuId)!.categoryId }
        const amount = offer.unitCostVnd * offer.moq
        const credit = applyFinanceCommand({ state, company: owner, content: beta, activeErpStars: 1,
          finance: { companyId: owner.id, creditLimits: { receivableLimitVnd: 0, payableLimitVnd: amount }, loans: [], supplierCredits: [] },
          week: 1, day: 1, id: 'credit_po', cashVnd: BigInt(owner.cash), command: { type: 'PLACE_CREDIT_PO',
            supplierId: supplier.id, skuId: offer.skuId, qty: offer.moq, paymentTermDays: term.maxPaymentTermDays } })
        const creditPo = credit.purchaseOrders[0]!
        const cash = planErpPurchases({ companyId: owner.id, activeErpStars: null, skuId: offer.skuId, placedDay: 1,
          suppliers: [supplier], allocations: [{ id: 'cash_po', supplierId: supplier.id, qty: offer.moq, paymentTermDays: 0 }],
          limits: { receivableLimitVnd: 0, payableLimitVnd: 0 }, payables: [], pendingCreditVnd: 0 })
        const message = `ERROR T262c price parity ${supplier.id}/${offer.skuId} week=1`
        expect(creditPo.unitCostVnd, message).toBeGreaterThanOrEqual(cash.commitments[0]!.purchaseOrder.unitCostVnd)
        expect(credit.company.cash, message).toBe(owner.cash)
        const receipt = { company: owner, payables: [], payableId: 'invoice', txId: 'receipt',
          ...period(creditPo.etaDay), receivedDay: creditPo.etaDay }
        const cashReceipt = receiveErpPurchase({ ...receipt, commitment: cash.commitments[0]! })
        const creditReceipt = receiveErpPurchase({ ...receipt,
          commitment: { purchaseOrder: creditPo, paymentTermDays: credit.finance.supplierCredits[0]!.paymentTermDays } })
        const payable = creditReceipt.payables[0]!
        expect(payable.amountVnd, message).toBe(amount)
        expect(payable.outstandingVnd, message).toBe(amount)
        expect(payable.dueDay, message).toBe(creditPo.etaDay + term.maxPaymentTermDays)
        const paid = repayErpPayable({ company: creditReceipt.company, payable, amountVnd: amount,
          txId: 'settlement', ...period(payable.dueDay) })
        expect(owner.cash - paid.company.cash, message).toBeGreaterThanOrEqual(owner.cash - cashReceipt.company.cash)
        expect(paid.company.cash, message).toBe(cashReceipt.company.cash)
        expect(paid.payable.outstandingVnd, message).toBe(0)
      }
    }
    expect(JSON.stringify(beta)).toBe(before)
  })

  it('ERROR T262c supplier term and outstanding/pending credit limits are enforced week=1', () => {
    const supplier = beta.suppliers[0]!
    const offer = supplier.offers[0]!
    const amount = offer.unitCostVnd * offer.moq
    const input = { state, company, content: beta, activeErpStars: 1 as const, week: 1, day: 1,
      id: 'credit_po', cashVnd: BigInt(company.cash), command: { type: 'PLACE_CREDIT_PO' as const,
        supplierId: supplier.id, skuId: offer.skuId, qty: offer.moq, paymentTermDays: 15 } }
    const limited: CompanyFinanceState = { companyId: company.id,
      creditLimits: { receivableLimitVnd: 0, payableLimitVnd: amount }, loans: [], supplierCredits: [] }
    expect(() => applyFinanceCommand({ ...input, command: { ...input.command, paymentTermDays: 16 }, finance: limited }))
      .toThrow('Unsupported supplier credit term')
    expect(() => applyFinanceCommand(input)).toThrow('Set ERP credit limits')
    expect(() => applyFinanceCommand({ ...input, finance: { ...limited,
      creditLimits: { receivableLimitVnd: 0, payableLimitVnd: amount - 1 } } })).toThrow('ERP credit limit exceeded')
    const pending = applyFinanceCommand({ ...input, finance: limited })
    expect(() => applyFinanceCommand({ ...input, state: { ...state, purchaseOrders: pending.purchaseOrders },
      finance: pending.finance, id: 'second_po' })).toThrow('ERP credit limit exceeded')
    const outstanding = receiveErpPurchase({ company, commitment: { purchaseOrder: pending.purchaseOrders[0]!, paymentTermDays: 15 },
      payables: [], payableId: 'invoice', txId: 'receipt', ...period(1 + offer.leadTimeDays), receivedDay: 1 + offer.leadTimeDays })
    expect(() => applyFinanceCommand({ ...input, state: { purchaseOrders: [], payables: outstanding.payables },
      finance: limited, id: 'second_po' })).toThrow('ERP credit limit exceeded')
  })

  it('ERROR T262c rejects malformed authoritative finance data', () => {
    const invalid = [
      { ...finance, loanOffers: [...finance.loanOffers, finance.loanOffers[0]!] },
      { ...finance, supplierCreditTerms: [...finance.supplierCreditTerms, finance.supplierCreditTerms[0]!] },
      { ...finance, supplierCreditTerms: [{ supplierId: 'unknown_supplier', maxPaymentTermDays: 15 }] },
      { ...finance, loanOffers: [{ ...finance.loanOffers[0]!, rateBpsPerPeriod: -1 }] },
      { ...finance, loanOffers: [{ ...finance.loanOffers[0]!, maxPrincipalVnd: Number.MAX_SAFE_INTEGER + 1 }] },
      { ...finance, supplierCreditTerms: [{ ...finance.supplierCreditTerms[0]!, maxPaymentTermDays: 15.5 }] },
    ]
    for (const value of invalid) expect(ContentSchema.safeParse({ ...beta, finance: value }).success).toBe(false)
  })

  it('ERROR T262c documents numeric assumptions, missing anchors and the warehouse schema request', () => {
    expect(betaToMeasure.loanOffersAndSupplierCreditTerms).toBe('to measure')
    expect(rationale).toContain('loanOffersAndSupplierCreditTerms')
    expect(rationale).toContain('no SME lending-rate range or supplier payment-term source')
    expect(rationale).toContain('maxPaymentTermDays=15')
    expect(rationale).toContain('finance.warehouseAssetOffers')
    for (const offer of finance.loanOffers) {
      const row = rationale.split('\n').find(line => line.startsWith(`| \`${offer.id}\` |`))!
      expect(row, `ERROR T262c undocumented ${offer.id}`).toBeDefined()
      for (const value of [offer.rateBpsPerPeriod, offer.periodDays, offer.termDays, offer.maxPrincipalVnd]) {
        expect(row.replaceAll(',', ''), `ERROR T262c rationale ${offer.id}=${value}`).toContain(String(value))
      }
    }
  })

  it('ERROR T262c unused finance offers keep default-policy replay hashes unchanged seed=1 week=2', () => {
    const before = runMatch({ seed: 1, weeks: 2, content: { ...beta, finance: { loanOffers: [], supplierCreditTerms: [] } } })
    const after = runMatch({ seed: 1, weeks: 2, content: beta })
    expect(after.stateHashes).toEqual(before.stateHashes)
    expect(after.states.every(row => row.financeState!.companies.every(owner => owner.loans.length === 0 && owner.supplierCredits.length === 0))).toBe(true)
  }, 60_000)
})
