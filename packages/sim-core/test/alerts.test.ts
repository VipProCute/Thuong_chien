import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureContentMini as content, fixtureInventoryCase, WeeklyReportSchema } from '@tc/contracts'
import type { ClusterSkuReport, MatchState } from '@tc/contracts'
import { buildAlerts, type AlertActivity } from '../src/alerts.ts'
import { resolveWeek } from '../src/index.ts'
import { sellOutDay, outletReorderDay } from '../src/market/index.ts'

vi.mock('../src/market/index.ts', { spy: true })
beforeEach(() => vi.resetAllMocks())

const day = 7, companyId = 'company_player', clusterId = 'factory_gate', skuId = 'noodle_cup'
const base = (): MatchState => ({ ...structuredClone(fixtureInventoryCase.state), inventoryLots: [], receivables: [] })
const sku = (o: Partial<ClusterSkuReport> = {}): ClusterSkuReport => ({ clusterId, skuId, delivered: 0, shelfSold: 0, warehouseStock: 0, shelfStock: 0, stockoutDays: 0, ...o })
const act = (o: Partial<AlertActivity> = {}): AlertActivity => ({ clusterId, skuId, requestedPacks: 0, deliveryLimitedPacks: 0, capacityLimitedPacks: 0, stockoutOutletCount: 0, ...o })
const run = (o: { state?: MatchState; clusterSku?: ClusterSkuReport[]; activity?: AlertActivity[]; wageShortfall?: number } = {}) =>
  buildAlerts({ state: o.state ?? base(), content, companyId, day, clusterSku: o.clusterSku ?? [], activity: o.activity ?? [], wageShortfall: o.wageShortfall ?? 0 })
const kinds = (a: ReturnType<typeof run>) => a.map(x => x.kind)
const warehouse = (qty: number, expiryDay = 180) => ({ ...fixtureInventoryCase.state.inventoryLots[0], qty, expiryDay })

describe('weekly alerts', () => {
  it('quiet week has no alerts', () => expect(run()).toEqual([]))

  it('STOCKOUT fires at 2 stock-out days, not 1', () => {
    expect(kinds(run({ clusterSku: [sku({ stockoutDays: 1 })], activity: [act({ stockoutOutletCount: 3 })] }))).toEqual([])
    expect(kinds(run({ clusterSku: [sku({ stockoutDays: 2 })], activity: [act({ stockoutOutletCount: 3 })] }))).toEqual(['STOCKOUT'])
  })

  it('GDD §9: 3 outlets short on cups name the cluster and the product', () => {
    const [alert] = run({ clusterSku: [sku({ stockoutDays: 3 })], activity: [act({ stockoutOutletCount: 3 })] })
    expect(alert.clusterId).toBe(clusterId)
    expect(alert.message).toContain('3 tạp hóa ở Cổng nhà máy')
    expect(alert.message).toContain('Mì ly 65g')
  })

  it('LOW_STOCK fires when warehouse cover is under lead time + 1 day', () => {
    const state = (qty: number) => ({ ...base(), inventoryLots: [warehouse(qty)] })
    // 70 packs/week = 10/day; lead time 2 + 1 day needs 30
    expect(kinds(run({ state: state(29), clusterSku: [sku({ delivered: 70 })] }))).toEqual(['LOW_STOCK'])
    expect(kinds(run({ state: state(30), clusterSku: [sku({ delivered: 70 })] }))).toEqual([])
  })

  it('RECEIVABLE_DUE fires within 2 days only', () => {
    const ar = (dueDay: number) => ({ ...base(), receivables: [{ id: 'ar1', companyId, outletId: 'gt_factory_01', invoiceId: 'inv1', amountVnd: 1000, outstandingVnd: 1000, dueDay }] })
    expect(kinds(run({ state: ar(day + 2) }))).toEqual(['RECEIVABLE_DUE'])
    expect(kinds(run({ state: ar(day + 3) }))).toEqual([])
  })

  it('DELIVERY_LIMIT fires at 20% held back, not below', () => {
    expect(kinds(run({ activity: [act({ requestedPacks: 100, deliveryLimitedPacks: 20 })] }))).toEqual(['DELIVERY_LIMIT'])
    expect(kinds(run({ activity: [act({ requestedPacks: 100, deliveryLimitedPacks: 19 })] }))).toEqual([])
  })

  it('CAPACITY fires only when staff capacity bound', () => {
    expect(kinds(run({ activity: [act({ capacityLimitedPacks: 5 })] }))).toEqual(['CAPACITY'])
    expect(kinds(run({ activity: [act()] }))).toEqual([])
  })

  it('EXPIRY fires for lots expiring within 3 days, not 4', () => {
    expect(kinds(run({ state: { ...base(), inventoryLots: [warehouse(10, day + 3)] } }))).toEqual(['EXPIRY'])
    expect(kinds(run({ state: { ...base(), inventoryLots: [warehouse(10, day + 4)] } }))).toEqual([])
  })

  it('CASH_SHORTFALL fires on unpaid wages', () => {
    expect(kinds(run({ wageShortfall: 500 }))).toEqual(['CASH_SHORTFALL'])
  })

  it('ranks by severity then quantity, and keeps at most 3', () => {
    const input = {
      state: { ...base(), inventoryLots: [warehouse(10, day + 1)] }, wageShortfall: 1,
      clusterSku: [sku({ stockoutDays: 4, delivered: 70 })],
      activity: [act({ stockoutOutletCount: 2, requestedPacks: 10, deliveryLimitedPacks: 10, capacityLimitedPacks: 1 })],
    }
    expect(kinds(run(input))).toEqual(['CASH_SHORTFALL', 'STOCKOUT', 'LOW_STOCK'])
  })

  it('is deterministic and does not mutate input', () => {
    const input = { state: { ...base(), inventoryLots: [warehouse(10, day + 1)] }, clusterSku: [sku({ stockoutDays: 2 })], activity: [act({ stockoutOutletCount: 1 })] }
    const before = structuredClone(input)
    expect(run(input)).toEqual(run(input))
    expect(input).toEqual(before)
  })

  it('counts a stock-out day once per cluster x SKU even with 3 empty outlets and both unmet branches', () => {
    const state = base()
    state.gtOrders = []
    state.inventoryLots = ['gt_factory_01', 'gt_factory_02', 'gt_factory_03'].map(outletId => ({
      ...warehouse(0), id: `shelf_${outletId}`, location: { kind: 'SHELF' as const, outletId }, supplierCompanyId: companyId,
    }))
    vi.mocked(sellOutDay).mockImplementation(() => ({ sales: [], carry: {}, unmet: (['DEFERRED', 'LOST'] as const).map(branch => ({ clusterId, skuId, qty: 3, branch })) }))
    vi.mocked(outletReorderDay).mockReturnValue([])
    const { report } = resolveWeek(state, [], fixtureInventoryCase.config, content)
    expect(report.clusterSku[0].stockoutDays).toBe(7)
    expect(report.alerts[0]).toMatchObject({ kind: 'STOCKOUT', clusterId })
    expect(report.alerts[0].message).toContain('3 tạp hóa')
    expect(report.alerts[0].message).toContain('7 ngày')
    expect(WeeklyReportSchema.safeParse(report).success).toBe(true)
  })
})
