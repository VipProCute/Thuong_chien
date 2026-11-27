import { MAX_COMMAND_QTY, type Command, type WeeklyReport } from '@tc/contracts'
import type { PublicContent } from '../types.ts'

export function outstandingTotal(rows: { outstandingVnd: number }[]): number {
  const total = rows.reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n)
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('VND total overflow')
  return Number(total)
}

export function clampQty(qty: number, moq: number): number {
  if (!Number.isFinite(qty) || qty <= 0) return 0
  return Math.min(MAX_COMMAND_QTY, Math.max(moq, Math.floor(qty)))
}

export function qtyPresets(report: WeeklyReport | null, skuId: string, moq: number): number[] {
  const rows = report?.clusterSku.filter(row => row.skuId === skuId) ?? []
  const sales = rows.length ? rows.reduce((sum, row) => sum + row.shelfSold, 0) : moq
  return [0, clampQty(sales, moq), clampQty(sales * 2, moq)]
}

export function draftPoTotal(commands: Command[], suppliers: PublicContent['suppliers']): number | null {
  let total = 0n
  for (const command of commands) {
    if (command.type !== 'PLACE_PO') continue
    const offer = suppliers.find(supplier => supplier.id === command.supplierId)?.offers.find(item => item.skuId === command.skuId)
    if (!offer) return null
    total += BigInt(offer.unitCostVnd) * BigInt(command.qty)
  }
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null
  return Number(total)
}

export function cashAfterDraft(cash: number, commands: Command[], suppliers: PublicContent['suppliers']): number | null {
  const total = draftPoTotal(commands, suppliers)
  return total === null ? null : cash - total
}
