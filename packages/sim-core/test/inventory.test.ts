import { InventoryLotSchema } from '@tc/contracts'
import type { InventoryLot } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { consume, expire, moveToShelf, pickFefo, receive } from '../src/inventory/index.js'

const lot = (changes: Partial<InventoryLot> = {}): InventoryLot => InventoryLotSchema.parse({
  id: 'a', skuId: 'sku', owner: { kind: 'COMPANY', companyId: 'company' },
  location: { kind: 'WAREHOUSE', companyId: 'company', regionId: 'region' },
  supplierCompanyId: null, qty: 100, unitCostVnd: 3, costRemainderVnd: 33, receivedDay: 0, expiryDay: 10, ...changes,
})
const all = () => true
const value = (lots: readonly InventoryLot[]) => lots.reduce((sum, row) => sum + row.qty * row.unitCostVnd + row.costRemainderVnd, 0)
function freeze<T>(item: T): T {
  if (item && typeof item === 'object') {
    Object.values(item).forEach(freeze)
    Object.freeze(item)
  }
  return item
}

describe('inventory', () => {
  it('moves ownership to the outlet, retains supplier and consumes shelf stock', () => {
    const input = freeze([lot()])
    const moved = moveToShelf(input, 'company', 'outlet', 'sku', 60, 1, () => 'shelf')
    expect(moved.map(row => row.qty)).toEqual([40, 60])
    expect(moved[1]).toMatchObject({ owner: { kind: 'OUTLET', outletId: 'outlet' }, location: { kind: 'SHELF', outletId: 'outlet' }, supplierCompanyId: 'company' })
    const sale = consume(freeze(moved), row => row.location.kind === 'SHELF', 40)
    expect(sale.lots.map(row => row.qty)).toEqual([40, 20])
    expect(value(sale.lots) + sale.picks[0].costVnd).toBe(value(input))
    expect(input[0].qty).toBe(100)
  })

  it('orders FEFO by expiry, receipt and id, and reports shortages', () => {
    const input = freeze([lot({ id: 'z', qty: 2, costRemainderVnd: 0, expiryDay: 9 }), lot({ id: 'b', qty: 2, costRemainderVnd: 0, expiryDay: 5 }), lot({ id: 'a', qty: 2, costRemainderVnd: 0, expiryDay: 5 })])
    expect(pickFefo(input, all, 7)).toEqual({ picks: [{ lotId: 'a', qty: 2, costVnd: 6 }, { lotId: 'b', qty: 2, costVnd: 6 }, { lotId: 'z', qty: 2, costVnd: 6 }], shortBy: 1 })
    expect(pickFefo([lot({ id: 'a', receivedDay: 2 }), lot({ id: 'z', receivedDay: 1 })], all, 1).picks[0].lotId).toBe('z')
  })

  it('conserves fractional average costs through partial and final picks and moves', () => {
    const input = freeze([lot({ qty: 3, costRemainderVnd: 1 })])
    const first = consume(input, all, 1)
    expect(first.picks[0].costVnd).toBe(3)
    expect(value(first.lots) + first.picks[0].costVnd).toBe(value(input))
    const moved = moveToShelf(first.lots, 'company', 'outlet', 'sku', 2, 1, () => 'shelf')
    const last = consume(moved, all, 2)
    expect(last.picks[0].costVnd).toBe(7)
    expect(value(last.lots) + first.picks[0].costVnd + last.picks[0].costVnd).toBe(value(input))
  })

  it('moves multiple source lots separately, excludes expired stock and rejects duplicate ids', () => {
    const input = freeze([lot({ id: 'old', expiryDay: 1 }), lot({ id: 'a', qty: 2, costRemainderVnd: 1 }), lot({ id: 'b', qty: 2, costRemainderVnd: 1 })])
    let id = 0
    const moved = moveToShelf(input, 'company', 'outlet', 'sku', 5, 2, () => `new${id++}`)
    expect(moved.map(row => row.id)).toEqual(['old', 'new0', 'new1'])
    expect(value(moved)).toBe(value(input))
    expect(() => moveToShelf(input, 'company', 'outlet', 'sku', 1, 2, () => 'old')).toThrow()
  })

  it('expires strictly before the day and validates received lots', () => {
    const input = freeze([lot({ id: 'a', expiryDay: 2 }), lot({ id: 'b', expiryDay: 3 })])
    expect(expire(input, 3)).toEqual({ lots: [input[1]], expired: [input[0]] })
    expect(receive(input, lot({ id: 'c' }))).toHaveLength(3)
    expect(() => receive(input, lot({ id: 'a' }))).toThrow()
    expect(() => receive(input, { ...lot(), id: 'c', qty: -1 })).toThrow()
    expect(() => pickFefo(input, all, -1)).toThrow()
  })
})
