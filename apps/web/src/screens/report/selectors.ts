import type { ClusterSkuReport, WeeklyReport } from '@tc/contracts'

export function matchTotals(reports: WeeklyReport[], startingCash: number) {
  const profit = reports.reduce((sum, report) => {
    const next = sum + report.kpi.profitLastWeek
    if (!Number.isSafeInteger(next)) throw new Error('Tổng lợi nhuận vượt giới hạn an toàn.')
    return next
  }, 0)
  const last = reports.reduce<WeeklyReport | null>((latest, report) => !latest || report.round > latest.round ? report : latest, null)
  const cashDelta = last ? last.kpi.cash - startingCash : 0
  if (!Number.isSafeInteger(cashDelta)) throw new Error('Thay đổi tiền mặt vượt giới hạn an toàn.')
  return { profit, last, cashDelta }
}

export function moneyTone(value: number): 'danger' | 'profit' | 'default' {
  return value < 0 ? 'danger' : value > 0 ? 'profit' : 'default'
}

export function deliveryExample(rows: ClusterSkuReport[]) {
  return rows.reduce<ClusterSkuReport | null>((best, row) => row.delivered > (best?.delivered ?? 0) ? row : best, null)
}

export function reportTotals(rows: ClusterSkuReport[]) {
  const warehouses = new Map<string, number>()
  const totals = { delivered: 0, shelfSold: 0, warehouseStock: 0, shelfStock: 0 }
  for (const row of rows) {
    totals.delivered += row.delivered
    totals.shelfSold += row.shelfSold
    totals.shelfStock += row.shelfStock
    warehouses.set(row.skuId, row.warehouseStock)
  }
  totals.warehouseStock = [...warehouses.values()].reduce((sum, stock) => sum + stock, 0)
  return totals
}

export function opportunities(rows: ClusterSkuReport[]) {
  return rows.filter(row => row.stockoutDays > 0 && row.warehouseStock > 0).slice(0, 2)
}

export function shelfStockChange(row: Pick<ClusterSkuReport, 'delivered' | 'shelfSold'>) {
  return row.delivered - row.shelfSold
}
