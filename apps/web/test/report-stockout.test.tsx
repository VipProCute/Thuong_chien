import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fixtureContentMini, fixtureInventoryCase, WeeklyReportSchema } from '@tc/contracts'
import type { OwnerMatchState, WeeklyReport } from '@tc/contracts'
import ReportScreen from '../src/screens/report/index.tsx'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
const state: OwnerMatchState = { ...snapshot, phase: 'REPORT', round: 1, weeks: 52, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
const { cohorts: _cohorts, ...publicContent } = fixtureContentMini
const content = { ...publicContent,
  clusters: [{ ...publicContent.clusters[0]!, id: 'cluster-beta', name: 'Cụm chợ Bình An' }],
  skus: [{ ...publicContent.skus[0]!, id: 'C07-01', name: 'Gói mì rau củ' }, { ...publicContent.skus[0]!, id: 'C07-02', name: 'Gói mì nấm' }],
}
const report: WeeklyReport = { matchId: state.matchId, companyId: state.company.id, round: 1,
  kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null, stockDays: 3 }, alerts: [],
  clusterSku: [{ clusterId: 'cluster-beta', skuId: 'C07-01', delivered: 60, shelfSold: 40, warehouseStock: 40, shelfStock: 20, stockoutDays: 7 }],
  revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [],
}
const opening: NonNullable<WeeklyReport['openingGtDay1']> = { deliveredPacks: 1234, shelfBeforeSalesPacks: 2000, shelfAfterSalesPacks: 755, demandFulfilledPacks: 1245,
  marketLostDemand: [{ clusterId: 'cluster-beta', skuId: 'C07-01', lostPacks: 321 }, { clusterId: 'cluster-beta', skuId: 'C07-02', lostPacks: 0 }],
}
const render = (fields: Partial<WeeklyReport> = {}, weeks: 12 | 52 = 52) => renderToStaticMarkup(createElement(ReportScreen, {
  view: { state: { ...state, weeks } }, content, companyId: state.company.id, report: { ...report, ...fields }, focusClusterId: null,
  draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
}))

afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=1`)
})

describe('own shelf stock-out days', () => {
  it.each([0, 2, 7])('shows the supplied %i/7 beside the stock rows without deriving it from market days or stock coverage', ownStockoutDays => {
    const html = render({ ownStockoutDays })
    const text = `Số ngày kệ của bạn hết hàng: ${ownStockoutDays}/7`
    expect(html).toContain(text)
    expect(html).toContain('ít nhất một kệ của bạn hết hàng, mỗi ngày chỉ tính một lần')
    expect(html).toContain('đối thủ NPC dùng cùng con số này để ra quyết định')
    expect(html.indexOf(text)).toBeGreaterThan(html.indexOf('id="stock-title"'))
    expect(html.indexOf(text)).toBeLessThan(html.indexOf('<table'))
    expect(html).toContain('<td class="tc-num">7</td>')
    expect(html).not.toContain('Ngày 1 kênh GT')
  })

  it('renders nothing new when the field is absent, even when market rows have stock-outs', () => {
    const html = render()
    expect(html).not.toContain('Số ngày kệ của bạn hết hàng')
    expect(html).not.toContain('đối thủ NPC')
    expect(html).toContain('Ngày hết hàng')
  })
})

describe('opening GT day-1 telemetry', () => {
  it('shows all four owner quantities and market lost demand with content names, never ids', () => {
    expect(WeeklyReportSchema.safeParse({ ...report, openingGtDay1: opening }).success).toBe(true)
    const html = render({ openingGtDay1: opening })
    expect(html).toContain('Ngày 1 kênh GT')
    for (const [label, value] of [['Đã giao ngày 1', '1.234'], ['Kệ của bạn trước bán', '2.000'], ['Kệ của bạn sau bán', '755'], ['Nhu cầu đã đáp ứng từ kệ của bạn', '1.245']]) {
      expect(html).toContain(`<dt>${label}</dt><dd>${value}</dd>`)
    }
    expect(html).toContain('Cụm chợ Bình An · Gói mì rau củ</dt><dd>321 gói</dd>')
    expect(html).toContain('Cụm chợ Bình An · Gói mì nấm</dt><dd>0 gói</dd>')
    expect(html).toContain('không phải doanh số bị mất riêng của bạn')
    expect(html).not.toContain('C07-01')
    expect(html).not.toContain('C07-02')
    expect(html).not.toContain('cluster-beta')
    expect(html).not.toContain('Số ngày kệ của bạn hết hàng')
  })

  it('handles zero packs and no market rows without inventing missing quantities', () => {
    const html = render({ openingGtDay1: { deliveredPacks: 0, shelfBeforeSalesPacks: 0, shelfAfterSalesPacks: 0, demandFulfilledPacks: 0, marketLostDemand: [] } })
    expect(html.match(/<dd>0<\/dd>/g)).toHaveLength(4)
    expect(html).toContain('Chưa có số liệu nhu cầu chưa được đáp ứng theo cụm và sản phẩm.')
  })

  it('never falls back to raw ids for a missing content name', () => {
    const html = render({ openingGtDay1: { ...opening, marketLostDemand: [{ clusterId: 'unknown-cluster', skuId: 'C99-01', lostPacks: 9 }] } })
    expect(html).toContain('Cụm chưa có tên · Sản phẩm chưa có tên</dt><dd>9 gói</dd>')
    expect(html).not.toContain('unknown-cluster')
    expect(html).not.toContain('C99-01')
  })

  it('shows both optional fields together and no opening card when absent or outside week 1', () => {
    const html = render({ ownStockoutDays: 2, openingGtDay1: opening })
    expect(html).toContain('Số ngày kệ của bạn hết hàng: 2/7')
    expect(html).toContain('Ngày 1 kênh GT')
    expect(render()).not.toContain('Ngày 1 kênh GT')
    expect(render({ round: 2, ownStockoutDays: 3 })).not.toContain('Ngày 1 kênh GT')
    expect(render({ round: 2, openingGtDay1: opening })).not.toContain('Ngày 1 kênh GT')
  })

  it('leaves the legacy M1 report markup unchanged when optional fields are missing', () => {
    const html = render({}, 12)
    expect(html).toBe(render({ ownStockoutDays: undefined, openingGtDay1: undefined }, 12))
    for (const text of ['Báo cáo tuần 1/12', 'Giao hàng, bán tại quầy và tồn theo vị trí', 'Ngày hết hàng', 'Doanh thu và tiền đã thu', 'Đã giao tuần này', 'Tuần tiếp']) expect(html).toContain(text)
    expect(html).not.toContain('Số ngày kệ của bạn hết hàng')
    expect(html).not.toContain('tc-report-opening')
    expect(html).not.toContain('Ngày 1 kênh GT')
  })

  it('uses the existing phone layout pattern with wrapping, single-column telemetry at 390 px', () => {
    const html = render({ ownStockoutDays: 7, openingGtDay1: { ...opening, marketLostDemand: [{ clusterId: 'cluster-beta', skuId: 'C07-01', lostPacks: Number.MAX_SAFE_INTEGER }] } })
    expect(html).toContain('tc-show-phone')
    expect(html).toContain('tc-report-opening__row tc-report-opening__lost')
    expect(html).toContain('9.007.199.254.740.991 gói')
    const css = readFileSync(new URL('../src/screens/report/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('grid-template-columns: minmax(0, 1fr) auto;')
    expect(css).toContain('min-width: 0; overflow-wrap: anywhere;')
    expect(css).toContain('@container (max-width: 767px) {\n  .tc-report-opening__row { grid-template-columns: minmax(0, 1fr); }')
    expect(css).toContain('.tc-report-opening__row dd { text-align: left; }')
  })
})
