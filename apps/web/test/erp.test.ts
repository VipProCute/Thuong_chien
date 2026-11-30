import { describe, expect, it } from 'vitest'
import type { Command, WeeklyReport } from '@tc/contracts'
import type { PublicContent } from '../src/screens/types.ts'
import { cashAfterDraft, clampQty, draftPoTotal, outstandingTotal, qtyPresets } from '../src/screens/erp/selectors.ts'

const suppliers: PublicContent['suppliers'] = [
  { id: 's1', name: 'Một', offers: [{ skuId: 'a', unitCostVnd: 10, moq: 5, leadTimeDays: 1 }] },
  { id: 's2', name: 'Hai', offers: [{ skuId: 'b', unitCostVnd: 20, moq: 2, leadTimeDays: 2 }] },
]
const commands: Command[] = [{ type: 'PLACE_PO', supplierId: 's1', skuId: 'a', qty: 5 }, { type: 'PLACE_PO', supplierId: 's2', skuId: 'b', qty: 3 }, { type: 'SET_PRICE_INDEX', indexBps: 10000 }]

describe('ERP selectors', () => {
  it('totals outstanding balances and rejects overflow', () => {
    expect(outstandingTotal([{ outstandingVnd: 10 }, { outstandingVnd: 25 }])).toBe(35)
    expect(outstandingTotal([])).toBe(0)
    expect(() => outstandingTotal([{ outstandingVnd: Number.MAX_SAFE_INTEGER }, { outstandingVnd: 1 }])).toThrow(RangeError)
  })
  it('uses summed shelf sales or MOQ when there are no report rows', () => {
    const report = { clusterSku: [{ skuId: 'a', shelfSold: 4 }, { skuId: 'a', shelfSold: 3 }, { skuId: 'b', shelfSold: 99 }] } as WeeklyReport
    expect(qtyPresets(report, 'a', 5)).toEqual([0, 7, 14])
    expect(qtyPresets(null, 'a', 5)).toEqual([0, 5, 10])
    expect(qtyPresets(report, 'missing', 5)).toEqual([0, 5, 10])
  })
  it('keeps zero and clamps positive quantities to MOQ and command maximum', () => {
    expect(clampQty(0, 5)).toBe(0)
    expect(clampQty(2, 5)).toBe(5)
    expect(clampQty(7, 5)).toBe(7)
    expect(clampQty(2_000_000, 5)).toBe(1_000_000)
  })
  it('keeps saved-draft cash flow separate from an unsaved candidate PO', () => {
    const savedCommands: Command[] = [{ type: 'PLACE_PO', supplierId: 's2', skuId: 'b', qty: 3 }]
    const candidateCommands: Command[] = [...savedCommands, { type: 'PLACE_PO', supplierId: 's1', skuId: 'a', qty: 5 }]
    expect(cashAfterDraft(200, savedCommands, suppliers)).toBe(140)
    expect(cashAfterDraft(200, candidateCommands, suppliers)).toBe(90)
  })

  it('reserves all draft POs at their supplier prices', () => {
    expect(draftPoTotal(commands, suppliers)).toBe(110)
    expect(cashAfterDraft(200, commands, suppliers)).toBe(90)
    expect(cashAfterDraft(100, commands, suppliers)).toBe(-10)
    expect(cashAfterDraft(200, commands, [])).toBeNull()
    expect(draftPoTotal([{ type: 'PLACE_PO', supplierId: 's1', skuId: 'a', qty: 1_000_000 }], [{ ...suppliers[0]!, offers: [{ ...suppliers[0]!.offers[0]!, unitCostVnd: Number.MAX_SAFE_INTEGER }] }])).toBeNull()
  })
})
