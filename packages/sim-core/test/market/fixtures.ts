import { ContentSchema, fixtureContentMini } from '@tc/contracts'
import type { Content, GtOrder, Rng } from '@tc/contracts'
import type { ReorderInput, ShelfSale, ShelfStock } from '../../src/market/index.ts'

export function lcg(seed: number): Rng {
  const nextU32 = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0)
  return { nextU32, nextInt: maxExclusive => nextU32() % maxExclusive }
}

export function scenario(dailyPacks = 100, categoryId = 'C07'): Content {
  const content = structuredClone(fixtureContentMini)
  content.regions[0].households = 1
  content.categories[0].id = categoryId
  content.skus[0].categoryId = categoryId
  content.cohorts[0] = { ...content.cohorts[0], count: 1,
    weeklyDemandUnits: { [categoryId]: dailyPacks * 7 }, weeklyEnvelopeVnd: { [categoryId]: 1_000_000_000 } }
  return ContentSchema.parse(content)
}

export function shelf(overrides: Partial<ShelfStock> = {}): ShelfStock {
  return { outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'company_a', qty: 1000, shelfPriceVnd: 12_000, ...overrides }
}

export function sale(qty: number, overrides: Partial<ShelfSale> = {}): ShelfSale {
  return { outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup', supplierCompanyId: 'company_a',
    qty, shelfValueVnd: qty * 12_000, ...overrides }
}

export function order(overrides: Partial<GtOrder> = {}): GtOrder {
  return { id: 'order_1', companyId: 'company_a', outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup',
    qty: 10, remainingQty: 10, wholesalePriceVnd: 10_000, shelfPriceVnd: 10_900, orderedDay: 1, deliveryDay: 2, receivableDays: 14, ...overrides }
}

export function reorderInput(overrides: Partial<ReorderInput> = {}): ReorderInput {
  return { day: 7, content: scenario(), shelves: [], recentSales: [sale(70)], openOrders: [],
    offers: [{ companyId: 'company_a', outletId: 'gt_factory_01', skuId: 'noodle_cup', wholesalePriceVnd: 10_000 }],
    rng: lcg(1), ...overrides }
}
