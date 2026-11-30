import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fixtureContentMini, fixtureInventoryCase, fixtureMarketNews } from '@tc/contracts'
import type { MarketNews, OwnerMatchState, WeeklyReport } from '@tc/contracts'
import DmsScreen from '../src/screens/dms/index.tsx'
import ReportScreen from '../src/screens/report/index.tsx'
import { sortNews } from '../src/screens/dms/news.tsx'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
const state: OwnerMatchState = { ...snapshot, phase: 'PREPARE', company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
const { cohorts: _cohorts, ...content } = fixtureContentMini
const news: MarketNews[] = [
  { ...fixtureMarketNews, kind: 'SEASON', name: 'Mùa', weeksLeft: 0 },
  { ...fixtureMarketNews, kind: 'EVENT', name: 'Sự kiện mới', regionIds: [content.regions[0].id], categoryIds: [content.categories[0].id], weeksLeft: 2 },
  { ...fixtureMarketNews, kind: 'WARNING', name: 'Cảnh báo mới' },
]
const report: WeeklyReport = {
  matchId: state.matchId, companyId: state.company.id, round: 1,
  kpi: { cash: 0, profitLastWeek: 0, marketShareBps: null },
  alerts: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', kind: 'MARKET_EVENT', message: 'Tin mới' }],
  clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [], marketNews: news,
}
const props = {
  view: { state }, content, companyId: state.company.id, report, focusClusterId: null,
  draft: { commands: [], status: 'idle' as const, add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
}

afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=1`) })

describe('market news', () => {
  it('sorts warnings, events and seasons without changing the input', () => {
    expect(sortNews(news).map(item => item.kind)).toEqual(['WARNING', 'EVENT', 'SEASON'])
    expect(news.map(item => item.kind)).toEqual(['SEASON', 'EVENT', 'WARNING'])
  })

  it('shows current news in prepare with names, warning, duration and an alert link', () => {
    const html = renderToStaticMarkup(createElement(DmsScreen, { ...props, view: { state: { ...state, marketNews: news } } }))
    expect(html).toContain('Tin thị trường')
    expect(html).toContain('role="status" aria-live="polite" aria-atomic="true">Tin thị trường mới: 3 tin. Cảnh báo mới; Sự kiện mới</p>')
    expect(html).toContain('Có thể xảy ra tuần tới')
    expect(html).toContain(content.regions[0].name)
    expect(html).toContain(content.categories[0].name)
    expect(html).toContain('còn 2 tuần')
    expect(html).not.toContain('còn 0 tuần')
    expect(html).toContain('Sự kiện thị trường')
    expect(html).toContain('href="#dms-market-news"')
    expect(html.indexOf('Cảnh báo mới')).toBeLessThan(html.indexOf('Sự kiện mới'))
    expect(html.indexOf('Sự kiện mới')).toBeLessThan(html.indexOf('>Mùa</h3>'))
  })

  it('hides missing news and does not link market alerts to a nonexistent panel', () => {
    const html = renderToStaticMarkup(createElement(DmsScreen, props))
    expect(html).not.toContain('id="dms-market-news"')
    expect(html).not.toContain('href="#dms-market-news"')
    expect(html).toContain('Sự kiện thị trường')
    const notPreparing = renderToStaticMarkup(createElement(DmsScreen, { ...props, view: { state: { ...state, phase: 'REPORT', marketNews: news } } }))
    expect(notPreparing).not.toContain('id="dms-market-news"')
  })

  it('shows next-week news and targets it from report market alerts, but hides empty news', () => {
    const html = renderToStaticMarkup(createElement(ReportScreen, props))
    expect(html).toContain('Tin thị trường tuần tới')
    expect(html).toContain('href="#report-market-news"')
    expect(html).toContain('Có thể xảy ra tuần tới')
    expect(renderToStaticMarkup(createElement(ReportScreen, { ...props, report: { ...report, marketNews: [] } }))).not.toContain('id="report-market-news"')
  })
})
