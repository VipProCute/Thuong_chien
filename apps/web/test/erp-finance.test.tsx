import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CompanyFinanceStateSchema, GetStateResponseSchema, PublicContentSchema, fixtureContentMini, fixtureInventoryCase, type CompanyFinanceState, type Loan } from '@tc/contracts'
import ErpScreen from '../src/screens/erp/index.tsx'
import type { ScreenProps } from '../src/screens/types.ts'

const { companies, publicSignals, ledgerBalances, recentSales: _recentSales, ...snapshot } = fixtureInventoryCase.state
const { cohorts: _cohorts, events: _events, market: _market, eventRules: _eventRules, onlineReach: _onlineReach, ...publicContent } = fixtureContentMini
const companyId = companies[0]!.id
const loan: Loan = {
  id: 'loan-own-01', companyId, lenderId: 'internal-lender-not-public',
  principalVnd: 40_000_000, outstandingPrincipalVnd: 30_000_000, outstandingInterestVnd: 125_000,
  rateBpsPerPeriod: 125, periodDays: 7, openedDay: 0, dueDay: 28, lastAccruedDay: 14, interestRemainder: 0,
}
function finance(extra: Partial<CompanyFinanceState> = {}) {
  return CompanyFinanceStateSchema.parse({ companyId, creditLimits: { receivableLimitVnd: 50_000_000, payableLimitVnd: 20_000_000 }, loans: [loan], supplierCredits: [], ...extra })
}
function props(ownerFinance: CompanyFinanceState | undefined = finance(), offers = false): ScreenProps {
  return {
    view: GetStateResponseSchema.parse({ state: {
      ...snapshot, round: 3, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0],
      ...(ownerFinance ? { finance: ownerFinance } : {}),
    } }),
    content: PublicContentSchema.parse({ ...publicContent, finance: {
      loanOffers: offers ? [{ id: 'offer-01', lenderId: 'internal-lender-not-public', rateBpsPerPeriod: 125, periodDays: 7, termDays: 28, maxPrincipalVnd: 40_000_000 }] : [], supplierCreditTerms: [],
    } }),
    companyId, report: null, focusClusterId: null,
    draft: { commands: [], status: 'idle', add: vi.fn(), undo: vi.fn(), clear: vi.fn() },
    navigate: vi.fn(), refresh: vi.fn(async () => {}),
  }
}
function render(p: ScreenProps) { return renderToStaticMarkup(<ErpScreen {...p} />) }
function panel(p: ScreenProps) {
  const match = render(p).match(/<section class="tc-card tc-erp-finance"[\s\S]*?<\/section>/)
  expect(match).not.toBeNull()
  return match![0]
}
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=${fixtureInventoryCase.config.seed} week=3`)
})

describe('ERP owner finance', () => {
  it('renders schema-valid owner credit limits, loan balances, rates and dates read-only', () => {
    const p = props()
    const before = structuredClone(p.view)
    const html = panel(p)
    for (const value of ['Khoản vay và hạn mức tín dụng', 'Chỉ xem', 'Hạn mức phải thu', '50 tr', 'Hạn mức phải trả', '20 tr', 'loan-own-01', 'Gốc ban đầu', '40 tr', 'Dư nợ gốc', '30 tr', 'Lãi chưa trả', '125.000đ', '1,25% / 7 ngày', 'Ngày 0', 'Ngày 28', 'Còn 14 ngày']) expect(html).toContain(value)
    expect(html).toContain('aria-labelledby="finance-title"')
    expect(html).toContain('aria-label="Hạn mức tín dụng"')
    expect(html).toContain('aria-label="Khoản vay loan-own-01"')
    expect(html).not.toMatch(/<button|<input|<select|internal-lender-not-public/)
    expect(p.view).toEqual(before)
    expect(p.draft.add).not.toHaveBeenCalled()
  })

  it('distinguishes unset credit limits from explicit zero limits', () => {
    const unset = panel(props(finance({ creditLimits: null, loans: [] })))
    expect(unset.match(/Chưa thiết lập/g)).toHaveLength(2)
    const zero = panel(props(finance({ creditLimits: { receivableLimitVnd: 0, payableLimitVnd: 0 }, loans: [] })))
    expect(zero.match(/0đ/g)).toHaveLength(2)
    expect(zero).not.toContain('Chưa thiết lập')
  })

  it('shows no-offer unavailability until the balance pass without inventing a lender or terms', () => {
    const p = props(finance({ loans: [] }))
    for (const content of [p.content, { ...p.content, finance: undefined }]) {
      const html = panel({ ...p, content })
      expect(html).toContain('tc-state--empty')
      expect(html).toContain('Chưa có khoản vay')
      expect(html).toContain('Khoản vay chưa khả dụng. Các gói vay sẽ được bổ sung sau đợt cân bằng.')
      expect(html).not.toMatch(/<button|<input|<select|%|Ngày đáo hạn/)
    }
  })

  it('keeps an empty owner ledger read-only even if public content has offers', () => {
    const html = panel(props(finance({ loans: [] }), true))
    expect(html).toContain('Chưa có khoản vay')
    expect(html).toContain('Hiện chỉ hỗ trợ xem.')
    expect(html).not.toMatch(/Khoản vay chưa khả dụng|<button|<input|<select|offer-01/)
  })

  it('leaves M1 unchanged when the owner finance slice is absent, even with public offers', () => {
    const p = props(finance(), true)
    delete p.view.state.finance
    const html = render(p)
    expect(html).not.toMatch(/tc-erp-finance|finance-title|Khoản vay và hạn mức tín dụng|Khoản vay chưa khả dụng/)
    expect(html).toContain('Đơn mua hàng (PO)')
    expect(html).toContain('Quy tắc bổ sung hàng (tự động)')
  })

  it('renders each loan independently, including overdue and fully repaid balances', () => {
    const html = panel(props(finance({ loans: [loan,
      { ...loan, id: 'loan-overdue-02', dueDay: 7, lastAccruedDay: 7 },
      { ...loan, id: 'loan-settled-03', dueDay: 7, lastAccruedDay: 7, outstandingPrincipalVnd: 0, outstandingInterestVnd: 0 },
    ] })))
    expect(html.match(/<article/g)).toHaveLength(3)
    expect(html).toContain('loan-overdue-02')
    expect(html.match(/Quá hạn 7 ngày/g)).toHaveLength(1)
    expect(html).toContain('Đã tất toán')
    expect(html.match(/0đ/g)).toHaveLength(4)
  })

  it('remains readable without finance actions after Ready and in the report phase', () => {
    for (const phase of ['LOCKED', 'REPORT'] as const) {
      const p = props()
      p.view = GetStateResponseSchema.parse({ state: { ...p.view.state, phase, phaseDeadline: null } })
      p.draft.status = 'saved'
      const html = panel(p)
      expect(html).toContain('loan-own-01')
      expect(html).not.toMatch(/<button|<input|<select/)
      expect(p.draft.add).not.toHaveBeenCalled()
    }
  })

  it('shows no rival or hidden-demand data and rejects foreign finance at the owner boundary', () => {
    const p = props()
    p.view.state.competitors = [{ companyId: 'rival', name: 'Private rival sentinel', regionId: null, categoryId: null, observedPrices: [], marketShareBps: null, activeOutletCount: 0 }]
    const html = render(p)
    expect(html).not.toMatch(/Private rival sentinel|cohortId|demandOriginId|internal-lender-not-public/)
    expect(GetStateResponseSchema.safeParse({ state: { ...p.view.state, finance: { ...finance({ loans: [] }), companyId: 'rival' } } }).success).toBe(false)
    expect(CompanyFinanceStateSchema.safeParse({ ...finance(), loans: [{ ...loan, companyId: 'rival' }] }).success).toBe(false)
  })
})
