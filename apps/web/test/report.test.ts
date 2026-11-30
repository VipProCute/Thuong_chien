import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fixtureContentMini, fixtureInventoryCase } from '@tc/contracts'
import type { OwnerMatchState, WeeklyReport } from '@tc/contracts'
import ReportScreen from '../src/screens/report/index.tsx'
import type { ClusterSkuReport } from '@tc/contracts'
import { deliveryExample, matchTotals, moneyTone, opportunities, reportTotals, shelfStockChange } from '../src/screens/report/selectors.ts'

const row = (overrides: Partial<ClusterSkuReport> = {}): ClusterSkuReport => ({ clusterId: 'cluster-a', skuId: 'sku-a', delivered: 60, shelfSold: 40, warehouseStock: 40, shelfStock: 20, stockoutDays: 2, ...overrides })

afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=1`)
})

describe('dropped commands notice', () => {
  it('renders an alert above the KPIs only when commands were dropped', () => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state: OwnerMatchState = { ...snapshot, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const { cohorts: _cohorts, ...content } = fixtureContentMini
    const report: WeeklyReport = { matchId: state.matchId, companyId: state.company.id, round: 1, kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
    const render = (commandsDropped?: boolean) => renderToStaticMarkup(createElement(ReportScreen, {
      view: { state }, content, companyId: state.company.id, report: { ...report, commandsDropped }, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    const title = 'Lệnh tuần này không được áp dụng'
    const html = render(true)
    expect(html).toContain('role="alert"')
    expect(html).toContain(title)
    expect(html).toContain('Máy chủ không xử lý được các lệnh bạn gửi')
    expect(html.indexOf(title)).toBeLessThan(html.indexOf('Tiền mặt cuối tuần'))
    expect(render(false)).not.toContain(title)
    expect(render()).not.toContain(title)
  })
})

describe('R07-06 report guidance', () => {
  it('replaces dead DMS actions for both problems and opportunities with next-preparation instructions', () => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state: OwnerMatchState = { ...snapshot, phase: 'REPORT', round: 1, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const report: WeeklyReport = { matchId: state.matchId, companyId: state.company.id, round: 1, kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null },
      alerts: [{ kind: 'STOCKOUT', clusterId: 'factory_gate', skuId: 'noodle_cup', message: 'Hết hàng' }],
      clusterSku: [row({ clusterId: 'factory_gate', skuId: 'noodle_cup' })], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [],
    }
    const html = renderToStaticMarkup(createElement(ReportScreen, {
      view: { state }, content: fixtureContentMini, companyId: state.company.id, report, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    expect(html).not.toContain('Xem cụm ở DMS')
    expect(html).not.toContain('href="#factory_gate"')
    expect(html.match(/Trong giai đoạn Chuẩn bị tuần sau, mở DMS/g)).toHaveLength(2)
    expect(html).toContain('tc-alert tc-alert--p1')
    expect(html).toContain('Tuần tiếp')
  })
})

describe('R08-12 supported inventory quantities', () => {
  it('does not infer opening warehouse stock from closing stock and deliveries', () => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state: OwnerMatchState = { ...snapshot, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const { cohorts: _cohorts, ...content } = fixtureContentMini
    const report: WeeklyReport = { matchId: state.matchId, companyId: state.company.id, round: 1, kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [row()], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
    const html = renderToStaticMarkup(createElement(ReportScreen, {
      view: { state }, content, companyId: state.company.id, report, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    expect(html).toContain('Đã giao tuần này')
    expect(html).toContain('Tồn cuối tuần · kho DN / quầy')
    expect(html).not.toContain('Kho đầu tuần')
    expect(html).not.toContain('Kho 100 gói')
  })
})

describe('rival signals', () => {
  it('renders zero, three and seven rivals in comparable-share order', () => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state: OwnerMatchState = { ...snapshot, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const { cohorts: _cohorts, ...content } = fixtureContentMini
    const rivals = Array.from({ length: 7 }, (_, i) => ({ companyId: `rival-${i}`, name: `Rival ${i}`, regionId: state.company.regionId, categoryId: state.company.categoryId, observedPrices: [], marketShareBps: (i + 1) * 100, activeOutletCount: 1 }))
    rivals[6] = { ...rivals[6], regionId: 'other', marketShareBps: 9900 }
    const report: WeeklyReport = { matchId: state.matchId, companyId: state.company.id, round: 1, kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
    const render = (count: number) => renderToStaticMarkup(createElement(ReportScreen, {
      view: { state }, content, companyId: state.company.id, report: { ...report, competitors: rivals.slice(0, count) }, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    expect(render(0)).toContain('Chưa có tín hiệu đối thủ.')
    const three = render(3)
    expect(three.indexOf('Rival 2')).toBeLessThan(three.indexOf('Rival 0'))
    const seven = render(7)
    expect(seven.match(/class="tc-report-rival"/g)).toHaveLength(7)
    expect(seven).toContain('Khác khu/ngành')
    expect(seven).not.toContain('99%')
    expect(seven).toContain('6%')
    expect(seven.indexOf('Rival 5')).toBeLessThan(seven.indexOf('Rival 6'))
  })
})

describe('match summary selectors', () => {
  const report = (round: number, profitLastWeek: number, cash: number): WeeklyReport => ({ matchId: 'match-a', companyId: 'company-a', round, kpi: { cash, profitLastWeek, marketShareBps: null }, alerts: [], clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] })

  it('sums all weeks and compares final cash with starting cash, regardless of input order', () => {
    const last = report(12, -30, 80)
    expect(matchTotals([last, report(1, 50, 150), report(2, 10, 120)], 100)).toEqual({ profit: 30, last, cashDelta: -20 })
    expect(matchTotals([report(1, 0, 150)], 100).cashDelta).toBe(50)
    expect(matchTotals([], 100)).toEqual({ profit: 0, last: null, cashDelta: 0 })
  })

  it('rejects profit totals outside safe integer range', () => {
    expect(() => matchTotals([report(1, Number.MAX_SAFE_INTEGER, 0), report(2, 1, 0)], 0)).toThrow()
  })
})

describe('weekly report selectors', () => {
  it('uses danger, profit and neutral tones according to the money sign', () => {
    expect(moneyTone(-17_700_000)).toBe('danger')
    expect(moneyTone(1)).toBe('profit')
    expect(moneyTone(0)).toBe('default')
  })
  it('selects the row with most deliveries and hides the example without deliveries', () => {
    const most = row({ clusterId: 'cluster-b', delivered: 100, shelfSold: 0, warehouseStock: 0, shelfStock: 100 })
    expect(deliveryExample([row(), most, row({ delivered: 1 })])).toEqual(most)
    expect(deliveryExample([row({ delivered: 0 })])).toBeNull()
    expect(deliveryExample([])).toBeNull()
  })
  it('totals cluster sales and shelf stock without counting a SKU warehouse twice', () => {
    expect(reportTotals([row(), row({ clusterId: 'cluster-b', delivered: 10, shelfSold: 5, shelfStock: 5 }), row({ skuId: 'sku-b', delivered: 3, shelfSold: 2, warehouseStock: 7, shelfStock: 1 })])).toEqual({ delivered: 73, shelfSold: 47, warehouseStock: 47, shelfStock: 26 })
    expect(reportTotals([])).toEqual({ delivered: 0, shelfSold: 0, warehouseStock: 0, shelfStock: 0 })
  })
  it('offers at most two opportunities only for stockouts with warehouse stock', () => {
    const good = row()
    expect(opportunities([row({ stockoutDays: 0 }), row({ warehouseStock: 0 }), good, row({ clusterId: 'cluster-b' }), row({ clusterId: 'cluster-c' })])).toEqual([good, row({ clusterId: 'cluster-b' })])
    expect(opportunities([])).toEqual([])
  })
  it('shows the 60 delivered and 40 sold fixture as a 20-pack shelf increase', () => {
    expect(shelfStockChange(row())).toBe(20)
  })
})
