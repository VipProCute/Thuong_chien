import { InventoryLotSchema, QtySchema, SimulationDaySchema } from '@tc/contracts'
import type { InventoryLot } from '@tc/contracts'

type Filter = (lot: InventoryLot) => boolean
type Pick = { lotId: string; qty: number; costVnd: number }

export function pickFefo(lots: readonly InventoryLot[], filter: Filter, qty: number): { picks: Pick[]; shortBy: number } {
  let remaining = QtySchema.parse(qty)
  const picks: Pick[] = []
  const ordered = lots.filter(lot => lot.qty > 0 && filter(lot)).sort((a, b) =>
    a.expiryDay - b.expiryDay || a.receivedDay - b.receivedDay || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  for (const lot of ordered) {
    if (remaining === 0) break
    const taken = Math.min(remaining, lot.qty)
    const cost = BigInt(taken) * BigInt(lot.unitCostVnd) + BigInt(taken === lot.qty ? lot.costRemainderVnd : 0)
    if (cost > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Lot value overflow')
    picks.push({ lotId: lot.id, qty: taken, costVnd: Number(cost) })
    remaining -= taken
  }
  return { picks, shortBy: remaining }
}

export function consume(lots: readonly InventoryLot[], filter: Filter, qty: number): { lots: InventoryLot[]; picks: Pick[]; shortBy: number } {
  const { picks, shortBy } = pickFefo(lots, filter, qty)
  const byId = new Map(picks.map(pick => [pick.lotId, pick]))
  const result: InventoryLot[] = []
  for (const lot of lots) {
    const pick = byId.get(lot.id)
    if (!pick) result.push(lot)
    else if (pick.qty !== lot.qty) result.push({ ...lot, qty: lot.qty - pick.qty })
  }
  return { lots: result, picks, shortBy }
}

export function moveToShelf(lots: readonly InventoryLot[], companyId: string, outletId: string, skuId: string, qty: number, day: number, newLotId: () => string): InventoryLot[] {
  SimulationDaySchema.parse(day)
  const result = consume(lots, lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === companyId &&
    lot.location.kind === 'WAREHOUSE' && lot.location.companyId === companyId && lot.skuId === skuId &&
    lot.receivedDay <= day && lot.expiryDay >= day, qty)
  const sources = new Map(lots.map(lot => [lot.id, lot]))
  const ids = new Set(lots.map(lot => lot.id))
  for (const pick of result.picks) {
    const source = sources.get(pick.lotId)!
    const id = newLotId()
    if (ids.has(id)) throw new Error('Duplicate inventory lot id')
    ids.add(id)
    result.lots.push(InventoryLotSchema.parse({ ...source, id, owner: { kind: 'OUTLET', outletId },
      location: { kind: 'SHELF', outletId }, supplierCompanyId: companyId, qty: pick.qty,
      costRemainderVnd: pick.costVnd - pick.qty * source.unitCostVnd, receivedDay: day }))
  }
  return result.lots
}

export function expire(lots: readonly InventoryLot[], day: number): { lots: InventoryLot[]; expired: InventoryLot[] } {
  SimulationDaySchema.parse(day)
  return { lots: lots.filter(lot => lot.expiryDay >= day), expired: lots.filter(lot => lot.expiryDay < day) }
}

export function receive(lots: readonly InventoryLot[], lot: InventoryLot): InventoryLot[] {
  const parsed = InventoryLotSchema.parse(lot)
  if (lots.some(existing => existing.id === parsed.id)) throw new Error('Duplicate inventory lot id')
  return [...lots, parsed]
}
