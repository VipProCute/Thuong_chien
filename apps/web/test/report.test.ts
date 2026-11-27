import { describe, expect, it } from 'vitest'
import type { ClusterSkuReport } from '@tc/contracts'
import { opportunities, reportTotals, shelfStockChange } from '../src/screens/report/selectors.ts'

const row = (overrides: Partial<ClusterSkuReport> = {}): ClusterSkuReport => ({ clusterId: 'cluster-a', skuId: 'sku-a', delivered: 60, shelfSold: 40, warehouseStock: 40, shelfStock: 20, stockoutDays: 2, ...overrides })

describe('weekly report selectors', () => {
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
