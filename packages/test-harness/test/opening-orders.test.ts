import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { checkInvariants } from '../src/invariants.ts'
import { runMatch } from '../src/match.ts'

const content = loadContent('an-phu-m1')

describe('An Phú week-1 pending GT orders', () => {
  it.each(Array.from({ length: 20 }, (_, index) => index + 1))('ERROR opening-orders seed=%i week=1: stocked partners open with orders, deliver, and preserve 12-week invariants', seed => {
    const result = runMatch({ seed, weeks: 12, content })
    const state = result.states[0]
    const label = `ERROR opening-orders seed=${seed} week=1`
    for (const company of state.companies) {
      for (const sku of content.skus.filter(sku => sku.categoryId === company.categoryId)) {
        const stock = state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === company.id && lot.skuId === sku.id).reduce((sum, lot) => sum + lot.qty, 0)
        if (stock === 0) continue
        const orders = state.gtOrders.filter(order => order.companyId === company.id && order.skuId === sku.id)
        const storage = content.categories.find(category => category.id === company.categoryId)!.storage
        const eligibleOutlets = company.partnerOutletIds.filter(id => storage !== 'chilled' || content.outlets.find(outlet => outlet.id === id)!.storage === 'chilled')
        expect(orders.map(order => order.outletId), label).toEqual(eligibleOutlets)
        expect(orders.every(order => order.deliveryDay === 1 && order.remainingQty === order.qty && order.qty > 0), label).toBe(true)
        expect(orders.reduce((sum, order) => sum + order.qty, 0), label).toBeLessThanOrEqual(stock)
      }
    }
    expect(result.reports[0].clusterSku.reduce((sum, row) => sum + row.delivered, 0), label).toBeGreaterThan(0)
    expect(checkInvariants(result), `ERROR opening-order-invariants seed=${seed} week=12`).toEqual([])
  }, 30000)
})
