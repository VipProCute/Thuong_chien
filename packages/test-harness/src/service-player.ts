import { z } from 'zod'
import { MAX_COMMAND_QTY, type Command, type Content, type MatchState, type WeeklyReport } from '@tc/contracts'

/** Weekly-review replenishment using only public offers, opening stock and the owner's report/inventory/POs. */
export function servicePlayer(state: MatchState, content: Content, previous?: WeeklyReport, coverDays = 10): Command[] {
  z.number().int().min(0).max(52).parse(coverDays)
  if (coverDays === 0) return []
  const player = state.companies.find(company => company.profile === 'PLAYER')!
  const report = previous?.companyId === player.id ? previous : undefined
  const lots = state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === player.id)
  const orders = state.purchaseOrders.filter(po => po.companyId === player.id)
  const reserve = 2n * player.workforce.reduce((sum, group) => sum + BigInt(group.headcount) * BigInt(group.weeklyWageVnd), 0n)
  let cash = BigInt(player.cash) - reserve - orders.reduce((sum, po) => sum + BigInt(po.qty) * BigInt(po.unitCostVnd), 0n)
  let capacity = player.warehouseCapacityUnits
    - lots.reduce((sum, lot) => sum + lot.qty * content.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits, 0)
    - orders.reduce((sum, po) => sum + po.qty * content.skus.find(sku => sku.id === po.skuId)!.pack.capacityUnits, 0)
  const commands: Command[] = []
  for (const sku of content.skus.filter(sku => sku.categoryId === player.categoryId)) {
    const stock = lots.filter(lot => lot.skuId === sku.id).reduce((sum, lot) => sum + lot.qty, 0)
    const pending = orders.filter(po => po.skuId === sku.id).reduce((sum, po) => sum + po.qty, 0)
    const opening = content.startingInventory.filter(lot => lot.skuId === sku.id).reduce((sum, lot) => sum + lot.qty, 0)
    // shortcut: clusterSku has shelfSold + stockoutDays, not own lost packs; extrapolate censored days until that telemetry exists.
    const estimate = report?.clusterSku.filter(row => row.skuId === sku.id).reduce((sum, row) =>
      sum + Math.ceil(row.shelfSold * 7 / Math.max(1, 7 - row.stockoutDays)), 0) ?? opening
    // Only one previous week is supplied; a zero week falls back to opening stock so ordering recovers.
    const demandPerDay = Math.max(estimate || opening, sku.pack.standardUnits) / 7
    const stockoutDays = (stock + pending) / demandPerDay
    const offers = content.suppliers.flatMap(supplier => supplier.offers.filter(offer => offer.skuId === sku.id).map(offer => {
      const affordable = cash <= 0n ? 0 : offer.unitCostVnd === 0 ? MAX_COMMAND_QTY
        : Number(cash / BigInt(offer.unitCostVnd))
      const cap = Math.min(MAX_COMMAND_QTY, affordable, Math.floor(Math.max(0, capacity) / sku.pack.capacityUnits))
      return { supplierId: supplier.id, ...offer, cap }
    })).filter(offer => offer.cap >= offer.moq)
    const timely = offers.filter(offer => offer.leadTimeDays <= stockoutDays)
    const selected = (timely.length ? timely.sort((a, b) => a.unitCostVnd - b.unitCostVnd || a.leadTimeDays - b.leadTimeDays || a.supplierId.localeCompare(b.supplierId))
      : offers.sort((a, b) => a.leadTimeDays - b.leadTimeDays || a.unitCostVnd - b.unitCostVnd || a.supplierId.localeCompare(b.supplierId)))[0]
    if (!selected) continue
    const target = Math.ceil(demandPerDay * (selected.leadTimeDays + 7 + coverDays)) - stock - pending
    if (target <= 0) continue
    const qty = Math.min(Math.ceil(target / selected.moq), Math.floor(selected.cap / selected.moq)) * selected.moq
    if (qty < selected.moq) continue
    commands.push({ type: 'PLACE_PO', supplierId: selected.supplierId, skuId: sku.id, qty })
    cash -= BigInt(qty) * BigInt(selected.unitCostVnd)
    capacity -= qty * sku.pack.capacityUnits
  }
  return commands
}
