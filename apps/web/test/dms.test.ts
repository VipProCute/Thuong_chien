import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import DmsScreen, { clearSharedDraft, restoreDrawerFocus } from '../src/screens/dms/index.tsx'
import { CommandSchema, fixtureContentMini, fixtureInventoryCase } from '@tc/contracts'
import type { Command, InventoryLot, OwnerMatchState, WeeklyReport } from '@tc/contracts'
import { clusterPins, clusterRows, draftPriceIndex, openOrderPacks, orderedAlerts, perDayCap, priceIndexExample, regionalCompetitors } from '../src/screens/dms/selectors.ts'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
const state: OwnerMatchState = { ...snapshot, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
const { cohorts: _cohorts, ...content } = fixtureContentMini
const report: WeeklyReport = {
  matchId: state.matchId, companyId: state.company.id, round: 1,
  kpi: { cash: state.company.cash, profitLastWeek: 0, marketShareBps: null },
  alerts: [
    { clusterId: 'factory_gate', skuId: 'noodle_cup', kind: 'CASH_SHORTFALL', message: 'Thiếu tiền lương' },
    { clusterId: 'factory_gate', skuId: 'noodle_cup', kind: 'STOCKOUT', message: 'Hết hàng' },
    { clusterId: 'factory_gate', skuId: 'noodle_cup', kind: 'LOW_STOCK', message: 'Sắp hết hàng' },
  ],
  clusterSku: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', delivered: 60, shelfSold: 40, warehouseStock: 40, shelfStock: 20, stockoutDays: 2 }],
  revenue: 600_000, shelfValueSold: 480_000, cashCollected: 0, receivablesOpen: 600_000, wages: 0, competitors: [],
}

function shelfLot(id: string, outletId: string, qty: number, supplierCompanyId = state.company.id): InventoryLot {
  return { ...state.inventoryLots[0], id, owner: { kind: 'OUTLET', outletId }, location: { kind: 'SHELF', outletId }, supplierCompanyId, qty }
}

afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=1`)
})

describe('DMS draft and drawer focus', () => {
  it('R07-12 clears shared DMS, ERP and HRMS drafts only after scoped confirmation', () => {
    const clear = vi.fn()
    clearSharedDraft(() => false, clear)
    expect(clear).not.toHaveBeenCalled()
    clearSharedDraft(() => true, clear)
    expect(clear).toHaveBeenCalledOnce()
  })

  it('R07-13 restores the invoking control or falls back when it is gone', () => {
    const focus = vi.fn()
    const opener = { isConnected: true, focus } as unknown as HTMLElement
    const fallback = vi.fn()
    restoreDrawerFocus(opener, fallback)
    expect(focus).toHaveBeenCalledOnce()
    expect(fallback).not.toHaveBeenCalled()
    restoreDrawerFocus({ isConnected: false, focus } as unknown as HTMLElement, fallback)
    expect(fallback).toHaveBeenCalledOnce()
  })
})

describe('DMS table', () => {
  it('renders clusters in one table with a focused group and cap hints', () => {
    const twoClusters = { ...content, clusters: [...content.clusters, { id: 'second', name: 'Cụm thứ hai', regionId: 'industrial' }], outlets: content.outlets.map((outlet, index) => index === 2 ? { ...outlet, clusterId: 'second' } : outlet) }
    const html = renderToStaticMarkup(createElement(DmsScreen, {
      view: { state }, content: twoClusters, companyId: state.company.id, report, focusClusterId: 'second',
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    expect(html.match(/<table\b/g)).toHaveLength(1)
    expect(html.match(/<thead\b/g)).toHaveLength(1)
    expect(html.match(/<tbody class="tc-table__group/g)).toHaveLength(2)
    expect(html).toContain('tc-table__group tc-table__group--focus" data-dms-cluster="second"')
    expect(html).toContain('tối đa 9/ngày')
  })
})

describe('DMS rival list', () => {
  it('renders zero, three and seven same-seat rivals sorted by share', () => {
    const rivals = Array.from({ length: 7 }, (_, i) => ({ companyId: `rival-${i}`, name: `Rival ${i}`, regionId: state.company.regionId, categoryId: state.company.categoryId, observedPrices: [], marketShareBps: i * 100, activeOutletCount: 1 }))
    const render = (count: number) => renderToStaticMarkup(createElement(DmsScreen, {
      view: { state: { ...state, competitors: rivals.slice(0, count) } }, content, companyId: state.company.id, report, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    expect(render(0)).toContain('Chưa có đối thủ công khai trong khu.')
    expect(render(3).indexOf('Rival 2')).toBeLessThan(render(3).indexOf('Rival 0'))
    const seven = render(7)
    expect(seven.match(/class="tc-row tc-row--between tc-dms-rival"/g)).toHaveLength(7)
    expect(seven.indexOf('Rival 6')).toBeLessThan(seven.indexOf('Rival 0'))
  })
})

describe('DMS selectors', () => {
  it('sums only remaining own orders at partner outlets for the exact cluster and SKU', () => {
    const order = state.gtOrders[0]
    const orders = [order,
      { ...order, id: 'partial', qty: 40, remainingQty: 13, outletId: 'gt_factory_02' },
      { ...order, id: 'fulfilled', remainingQty: 0 },
      { ...order, id: 'foreign', companyId: 'rival', remainingQty: 999 },
      { ...order, id: 'non_partner', outletId: 'non_partner', remainingQty: 999 },
      { ...order, id: 'other_cluster', clusterId: 'elsewhere', remainingQty: 999 },
      { ...order, id: 'other_sku', skuId: 'other', remainingQty: 999 },
    ]
    expect(openOrderPacks({ ...state, gtOrders: orders }, 'factory_gate', 'noodle_cup')).toBe(73)
    expect(openOrderPacks({ ...state, gtOrders: [] }, 'factory_gate', 'noodle_cup')).toBe(0)
    expect(() => openOrderPacks({ ...state, gtOrders: [{ ...order, remainingQty: Number.MAX_SAFE_INTEGER }, order] }, 'factory_gate', 'noodle_cup')).toThrow(RangeError)
  })

  it('rounds requested packs up over seven days, including empty orders', () => {
    expect([0, 1, 7, 8, 840, 1200].map(perDayCap)).toEqual([0, 1, 1, 2, 120, 172])
    expect(() => perDayCap(-1)).toThrow(RangeError)
    expect(() => perDayCap(1.5)).toThrow(RangeError)
    expect(() => perDayCap(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError)
  })

  it('matches §2.2 price 10.000đ × 105% = 10.500đ and floors to 100đ', () => {
    expect(priceIndexExample(10_000, 10_500)).toBe(10_500)
    expect(priceIndexExample(10_099, 10_500)).toBe(10_600)
    expect(priceIndexExample(10_000, 9500)).toBe(9500)
    expect(priceIndexExample(10_000, 11_000)).toBe(11_000)
    expect(priceIndexExample(10_000, 10_001)).toBe(10_000)
    expect(() => priceIndexExample(Number.MAX_SAFE_INTEGER, 11_000)).toThrow(RangeError)
    expect(() => priceIndexExample(Number.MAX_SAFE_INTEGER + 1, 10_000)).toThrow(RangeError)
    expect(() => priceIndexExample(-1, 10_000)).toThrow(RangeError)
    expect(() => priceIndexExample(10_000, 11_001)).toThrow()
  })

  it('retains server alert priority, limits to three, and does not mutate the report', () => {
    expect(orderedAlerts(report)).toEqual(report.alerts)
    expect(orderedAlerts(report)).not.toBe(report.alerts)
    expect(orderedAlerts({ ...report, alerts: [...report.alerts, report.alerts[0]] })).toEqual(report.alerts)
    expect(orderedAlerts(null)).toEqual([])
    expect(orderedAlerts({ ...report, alerts: [] })).toEqual([])
    expect(report.alerts[0].kind).toBe('CASH_SHORTFALL')
  })

  it('uses only own-supplied partner shelf lots, not warehouse or competitor stock', () => {
    const lots = [state.inventoryLots[0], shelfLot('shelf1', 'gt_factory_01', 20), shelfLot('shelf2', 'gt_factory_02', 7),
      shelfLot('competitor', 'gt_factory_01', 999, 'rival'), shelfLot('non_partner', 'non_partner', 999),
      { ...shelfLot('other_sku', 'gt_factory_01', 999), skuId: 'other' }]
    const rows = clusterRows({ ...state, inventoryLots: lots }, content, [], report)
    expect(rows).toHaveLength(1)
    expect(rows[0].outletCount).toBe(3)
    expect(rows[0].rows[0]).toMatchObject({ openPacks: 60, cap: 9, shelfStock: 27, stockoutDays: 2, priceVnd: 10_000, configuredLimit: 60, limit: 9, changed: false })
    expect(clusterRows(state, content, [], null)[0].rows[0].stockoutDays).toBeNull()
    expect(clusterRows({ ...state, company: { ...state.company, partnerOutletIds: [] } }, content, [], report)).toEqual([])
    expect(clusterRows(state, { ...content, skus: [] }, [], report)[0].rows).toEqual([])
    expect(() => clusterRows({ ...state, inventoryLots: [shelfLot('large', 'gt_factory_01', Number.MAX_SAFE_INTEGER), shelfLot('more', 'gt_factory_01', 1)] }, content, [], null)).toThrow(RangeError)
  })

  it('overlays draft delivery limits and prices, and restores saved policies on undo', () => {
    const commands: Command[] = [
      { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 9 },
      { type: 'SET_PRICE_INDEX', indexBps: 10_500 },
    ]
    commands.forEach(command => expect(CommandSchema.safeParse(command).success).toBe(true))
    expect(clusterRows(state, content, commands, report)[0].rows[0]).toMatchObject({ limit: 9, changed: true, priceVnd: 10_500 })
    expect(clusterRows(state, content, [], report)[0].rows[0]).toMatchObject({ configuredLimit: 60, limit: 9, changed: false, priceVnd: 10_000 })
    expect(draftPriceIndex(state, commands)).toBe(10_500)
    expect(draftPriceIndex(state, [...commands, { type: 'SET_PRICE_INDEX', indexBps: 9500 }])).toBe(9500)
    expect(state.company.policies.priceIndexBps).toBe(10_000)
    expect(state.company.policies.deliveryLimits[0].maxPacksPerDay).toBe(60)
  })

  it('defaults an unset delivery limit to its cap and reflects zero open orders', () => {
    const noLimits = { ...state, company: { ...state.company, policies: { ...state.company.policies, deliveryLimits: [] } } }
    expect(clusterRows(noLimits, content, [], null)[0].rows[0]).toMatchObject({ limit: 9, cap: 9 })
    expect(clusterRows({ ...noLimits, gtOrders: [] }, content, [], null)[0].rows[0]).toMatchObject({ limit: 0, cap: 0 })
  })

  it('derives map pins from partner outlet positions and reported stockouts', () => {
    expect(clusterPins(state, content, report)).toEqual([{ id: 'factory_gate', label: 'Cổng nhà máy', count: 3, x: 160, y: 90, stockout: true }])
    expect(clusterPins(state, content, null)[0].stockout).toBe(false)
    expect(clusterPins(state, content, { ...report, clusterSku: [], alerts: [report.alerts[1]] })[0].stockout).toBe(true)
    const twoClusters = { ...content, clusters: [...content.clusters, { id: 'second', name: 'Cụm thứ hai', regionId: 'industrial' }], outlets: content.outlets.map((outlet, index) => index === 2 ? { ...outlet, clusterId: 'second' } : outlet) }
    const pins = clusterPins(state, twoClusters, report)
    expect(pins.map(pin => [pin.id, pin.count, pin.x, pin.y])).toEqual([['factory_gate', 2, 40, 40], ['second', 1, 280, 130]])
    expect(clusterPins({ ...state, company: { ...state.company, partnerOutletIds: [] } }, content, report)).toEqual([])
  })

  it('shows competitor presence only at the region/category granularity of public signals', () => {
    const signal = { companyId: 'rival', name: 'Đối thủ', regionId: 'industrial', categoryId: 'C07', observedPrices: [], marketShareBps: null, activeOutletCount: 3 }
    expect(regionalCompetitors({ ...state, competitors: [signal, { ...signal, companyId: 'other_region', regionId: 'elsewhere' }, { ...signal, companyId: 'other_category', categoryId: 'other' }, { ...signal, companyId: 'inactive', activeOutletCount: 0 }] })).toEqual([signal])
  })

  it('keeps in-region expansion a real command for the server to reject, not a fake success', () => {
    expect(CommandSchema.safeParse({ type: 'EXPAND_OUTLETS', regionId: state.company.regionId, budgetVnd: 0 }).success).toBe(true)
  })
})
