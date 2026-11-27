import { ContentSchema } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { outletReorderDay } from '../../src/market/index.js'
import { lcg, order, reorderInput, sale, scenario, shelf } from './fixtures.js'

const total = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
const cost = (rows: { qty: number; wholesalePriceVnd: number }[]) => rows.reduce((sum, row) => sum + row.qty * row.wholesalePriceVnd, 0)

describe('outletReorderDay', () => {
  it('targets 14 days of recent sales, subtracting shelf stock and undelivered orders', () => {
    const result = outletReorderDay(reorderInput({ shelves: [shelf({ qty: 20 })], openOrders: [order({ qty: 30, remainingQty: 10 })] }))
    expect(result).toEqual([{ companyId: 'company_a', outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup',
      qty: 110, wholesalePriceVnd: 10_000, shelfPriceVnd: 10_900 }])
  })

  it('uses the available history on the first day and rounds cover up', () => {
    expect(total(outletReorderDay(reorderInput({ day: 1, recentSales: [sale(10)] })))).toBe(140)
    expect(total(outletReorderDay(reorderInput({ day: 3, recentSales: [sale(1)] })))).toBe(5)
    expect(total(outletReorderDay(reorderInput({ day: 8, recentSales: [sale(70)] })))).toBe(140)
  })

  it('makes one small trial per outlet and SKU, not per supplier, without sales history', () => {
    const input = reorderInput({ recentSales: [] })
    input.offers.push({ ...input.offers[0], companyId: 'company_b' })
    const result = outletReorderDay(input)
    expect(total(result)).toBe(1)
    expect(outletReorderDay({ ...input, openOrders: [order({ qty: 1, remainingQty: 1 })], rng: lcg(1) })).toEqual([])
    expect(outletReorderDay({ ...input, shelves: [shelf({ qty: 1 })], rng: lcg(1) })).toEqual([])
  })

  it('reserves outlet-wide capacity for stock and remaining open orders', () => {
    const input = reorderInput({ shelves: [shelf({ qty: 20 })], openOrders: [order({ qty: 50, remainingQty: 10 })] })
    input.content.outlets[0].shelfCapacityPacks = 40
    expect(total(outletReorderDay(input))).toBe(10)
    input.content.outlets[0].shelfCapacityPacks = 30
    expect(outletReorderDay(input)).toEqual([])
  })

  it('reserves credit for remaining open orders and excludes delivered quantities', () => {
    const input = reorderInput({ openOrders: [order({ qty: 50, remainingQty: 10 })] })
    input.content.outlets[0].creditLimitVnd = 155_000
    const result = outletReorderDay(input)
    expect(total(result)).toBe(5)
    expect(cost(result)).toBe(50_000)
    input.content.outlets[0].creditLimitVnd = 100_000
    expect(outletReorderDay(input)).toEqual([])
  })

  it('shares wholesale orders by attractiveness, with the cheaper supplier never receiving less', () => {
    const input = reorderInput()
    input.offers.push({ ...input.offers[0], companyId: 'company_b', wholesalePriceVnd: 20_000 })
    const result = outletReorderDay(input)
    expect(total(result)).toBe(140)
    expect(result[0].qty).toBe(93)
    expect(result[1].qty).toBe(47)
  })

  it('reuses credit left after an expensive supplier cannot fill its share', () => {
    const input = reorderInput({ day: 1, recentSales: [sale(1)] })
    input.content.outlets[0].creditLimitVnd = 55_000
    input.offers.push({ ...input.offers[0], companyId: 'company_b', wholesalePriceVnd: 100_000 })
    const result = outletReorderDay(input)
    expect(total(result)).toBe(5)
    expect(cost(result)).toBe(50_000)
  })

  it.each([['C01', 11_500], ['C07', 10_900], ['C06', 11_500], ['C16', 11_800]] as const)(
    'uses the %s margin and rounds shelf prices to 100 VND', (categoryId, shelfPriceVnd) => {
      const input = reorderInput({ content: scenario(100, categoryId) })
      input.content.outlets[0].storage = 'chilled'
      expect(outletReorderDay(input)[0].shelfPriceVnd).toBe(shelfPriceVnd)
      input.offers[0].wholesalePriceVnd = 10_037
      expect(outletReorderDay(input)[0].shelfPriceVnd % 100).toBe(0)
    },
  )

  it('rounds half steps up with exact arithmetic', () => {
    const input = reorderInput({ content: scenario(100, 'C01') })
    input.offers[0].wholesalePriceVnd = 1000
    expect(outletReorderDay(input)[0].shelfPriceVnd).toBe(1200)
  })

  it('shares capacity and credit across all SKUs and suppliers at an outlet', () => {
    const input = reorderInput()
    input.content.skus.push({ ...input.content.skus[0], id: 'second_sku' })
    input.offers.push({ ...input.offers[0], companyId: 'company_b', skuId: 'second_sku' })
    input.recentSales.push(sale(70, { skuId: 'second_sku', supplierCompanyId: 'company_b' }))
    input.content.outlets[0].shelfCapacityPacks = 170
    input.content.outlets[0].creditLimitVnd = 1_500_000
    input.content = ContentSchema.parse(input.content)
    const result = outletReorderDay(input)
    expect(total(result)).toBe(150)
    expect(cost(result)).toBe(1_500_000)
  })

  it('caps cover by shelf life and requires cold storage for chilled categories', () => {
    const input = reorderInput()
    input.content.skus[0].expiryDays = 3
    expect(total(outletReorderDay(input))).toBe(30)
    input.content.categories[0].storage = 'chilled'
    expect(outletReorderDay(input)).toEqual([])
    input.content.outlets[0].storage = 'chilled'
    expect(total(outletReorderDay(input))).toBe(30)
  })

  it('is deterministic and input-order independent, without changing inputs', () => {
    const input = reorderInput({ shelves: [shelf({ qty: 2 })], openOrders: [order()] })
    input.offers.push({ ...input.offers[0], companyId: 'company_b' })
    const before = structuredClone({ content: input.content, shelves: input.shelves, openOrders: input.openOrders, offers: input.offers, recentSales: input.recentSales })
    const result = outletReorderDay(input)
    expect(outletReorderDay({ ...input, rng: lcg(1) })).toEqual(result)
    expect(outletReorderDay({ ...input, offers: [...input.offers].reverse(), recentSales: [...input.recentSales].reverse(), rng: lcg(1) })).toEqual(result)
    expect({ content: input.content, shelves: input.shelves, openOrders: input.openOrders, offers: input.offers, recentSales: input.recentSales }).toEqual(before)
  })

  it('deduplicates offers and rejects conflicting prices for the same supplier', () => {
    const input = reorderInput()
    const result = outletReorderDay(input)
    input.offers.push({ ...input.offers[0] })
    expect(outletReorderDay({ ...input, rng: lcg(1) })).toEqual(result)
    input.offers[1].wholesalePriceVnd++
    expect(() => outletReorderDay(input)).toThrow('Conflicting outlet offer')
  })

  it('handles free offers with zero credit without dividing by zero', () => {
    const input = reorderInput()
    input.content.outlets[0].creditLimitVnd = 0
    input.offers[0].wholesalePriceVnd = 0
    const result = outletReorderDay(input)
    expect(total(result)).toBe(140)
    expect(result[0].shelfPriceVnd).toBe(0)
  })

  it('checks capacity and credit across 200 seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = lcg(seed)
      const onHand = rng.nextInt(30)
      const pending = rng.nextInt(30)
      const input = reorderInput({ shelves: [shelf({ qty: onHand })], openOrders: [order({ qty: pending + 1, remainingQty: pending })], rng: lcg(seed) })
      const capacity = onHand + pending + rng.nextInt(200)
      const availableCredit = rng.nextInt(2_000_000)
      input.content.outlets[0].shelfCapacityPacks = capacity
      input.content.outlets[0].creditLimitVnd = pending * 10_000 + availableCredit
      input.offers.push({ ...input.offers[0], companyId: 'company_b', wholesalePriceVnd: rng.nextInt(30_000) + 1 })
      const result = outletReorderDay(input)
      const label = `ERROR reorder seed=${seed} week=1`
      expect(total(result) + onHand + pending, label).toBeLessThanOrEqual(capacity)
      expect(cost(result), label).toBeLessThanOrEqual(availableCredit)
      expect(total(result) + onHand + pending, label).toBeLessThanOrEqual(140)
    }
  })

  it('does not order from suppliers without offers or top up already covered stock', () => {
    expect(outletReorderDay(reorderInput({ offers: [] }))).toEqual([])
    expect(outletReorderDay(reorderInput({ shelves: [shelf({ qty: 140 })] }))).toEqual([])
  })

  it('rejects invalid offers, open orders, and overflow in generated shelf prices', () => {
    expect(() => outletReorderDay(reorderInput({ offers: [{ companyId: 'company_a', outletId: 'missing', skuId: 'noodle_cup', wholesalePriceVnd: 10 }] }))).toThrow()
    expect(() => outletReorderDay(reorderInput({ openOrders: [order({ remainingQty: 11 })] }))).toThrow()
    const input = reorderInput({ recentSales: [] })
    input.content.outlets[0].creditLimitVnd = Number.MAX_SAFE_INTEGER
    input.offers[0].wholesalePriceVnd = Number.MAX_SAFE_INTEGER
    expect(() => outletReorderDay(input)).toThrow()
  })
})
