import { ContentSchema, fixtureContentMini } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { sellOutDay } from '../../src/market/index.js'
import type { MarketCarry, ShelfStock } from '../../src/market/index.js'
import { lcg, scenario, shelf } from './fixtures.js'

const total = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)

function stockoutScenario(categoryId = 'C07', alternativeUnits = 1) {
  const content = scenario(100, categoryId)
  content.skus.push({ ...content.skus[0], id: 'other_brand', pack: { ...content.skus[0].pack, standardUnits: alternativeUnits } })
  const shelves = [shelf({ qty: 0, shelfPriceVnd: 0 }), shelf({ skuId: 'other_brand', qty: 100 }), shelf({ outletId: 'gt_factory_02', qty: 100 })]
  return { content: ContentSchema.parse(content), shelves }
}

describe('sellOutDay', () => {
  it('carries the weekly remainder and sells the mini fixture 40 packs, not 40 per supplier', () => {
    const content = structuredClone(fixtureContentMini)
    const shelves = [shelf({ qty: 30 }), shelf({ supplierCompanyId: 'company_b', qty: 30 })]
    let carry: MarketCarry = {}
    let sold = 0
    for (let day = 1; day <= 7; day++) {
      const result = sellOutDay({ day, content, shelves, carry, rng: lcg(day) })
      expect(result.unmet).toEqual([])
      for (const sale of result.sales) shelves.find(row => row.supplierCompanyId === sale.supplierCompanyId)!.qty -= sale.qty
      sold += total(result.sales)
      carry = result.carry
    }
    expect(sold).toBe(40)
    expect(total(shelves)).toBe(20)
    expect(carry['daily:factory_households:C07']).toBe(0)
    expect(carry['wallet:0:factory_households:C07']).toBe(0)
  })

  it('conserves demand, stock, and shelf value over 200 seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = lcg(seed)
      const demand = rng.nextInt(201)
      const shelves = [shelf({ qty: rng.nextInt(81) }), shelf({ outletId: 'gt_factory_02', supplierCompanyId: 'company_b', qty: rng.nextInt(81) })]
      const before = structuredClone(shelves)
      const result = sellOutDay({ day: 1, content: scenario(demand), shelves, carry: {}, rng: lcg(seed) })
      const label = `ERROR conservation seed=${seed} week=1`
      expect(total(result.sales) + total(result.unmet), label).toBe(demand)
      expect(total(result.sales), label).toBeLessThanOrEqual(total(shelves))
      for (const sale of result.sales) {
        const original = shelves.find(row => row.outletId === sale.outletId && row.supplierCompanyId === sale.supplierCompanyId)!
        expect(original.qty - sale.qty, label).toBeGreaterThanOrEqual(0)
        expect(sale.shelfValueVnd, label).toBe(sale.qty * original.shelfPriceVnd)
      }
      expect(shelves, label).toEqual(before)
    }
  })

  it('never assigns the higher price a larger share at equal stock over 200 seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = lcg(seed)
      const content = scenario(rng.nextInt(201))
      content.cohorts[0].priceSensitivityBps = rng.nextInt(100_000) + 1
      const cheap = rng.nextInt(20_000) + 1
      const shelves = [shelf({ shelfPriceVnd: cheap }), shelf({ supplierCompanyId: 'company_b', shelfPriceVnd: cheap + rng.nextInt(20_000) + 1 })]
      const result = sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(seed) })
      const sold = (company: string) => result.sales.find(row => row.supplierCompanyId === company)?.qty ?? 0
      expect(sold('company_b'), `ERROR price seed=${seed} week=1`).toBeLessThanOrEqual(sold('company_a'))
    }
  })

  it('is deterministic, permutation invariant, and does not mutate the snapshot or carry', () => {
    const { content, shelves } = stockoutScenario()
    const carry = { 'daily:factory_households:C07': 2 }
    const before = structuredClone({ content, shelves, carry })
    const input = { day: 1, content, shelves, carry }
    const result = sellOutDay({ ...input, rng: lcg(50) })
    expect(sellOutDay({ ...input, rng: lcg(50) })).toEqual(result)
    expect(sellOutDay({ ...input, shelves: [...shelves].reverse(), rng: lcg(50) })).toEqual(result)
    expect({ content, shelves, carry }).toEqual(before)
  })

  it.each([
    ['C01', 55, 30, 5, 10], ['C07', 45, 31, 15, 9], ['C06', 40, 30, 10, 20], ['C16', 40, 35, 20, 5],
  ] as const)('applies all four %s stock-out branches exactly once', (categoryId, same, other, deferred, lost) => {
    const { content, shelves } = stockoutScenario(categoryId)
    const result = sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(1) })
    expect(result.sales.find(sale => sale.skuId === 'other_brand')?.qty).toBe(same)
    expect(result.sales.find(sale => sale.outletId === 'gt_factory_02')?.qty).toBe(other)
    expect(result.unmet.find(item => item.branch === 'DEFERRED')?.qty).toBe(deferred)
    expect(result.unmet.find(item => item.branch === 'LOST')?.qty).toBe(lost)
    expect(result.carry['deferred:2:factory_households:noodle_cup']).toBe(deferred)
  })

  it('does not cascade failed substitutions into other branches', () => {
    const content = scenario()
    const result = sellOutDay({ day: 1, content, shelves: [shelf({ qty: 0 })], carry: {}, rng: lcg(1) })
    expect(result.sales).toEqual([])
    expect(result.unmet).toEqual([
      { clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 15, branch: 'DEFERRED' },
      { clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 85, branch: 'LOST' },
    ])
  })

  it('returns deferred demand tomorrow once, then expires it even with no shelves', () => {
    const first = sellOutDay({ day: 1, content: scenario(), shelves: [], carry: {}, rng: lcg(1) })
    const content = scenario(0)
    const retry = sellOutDay({ day: 2, content, shelves: [], carry: first.carry, rng: lcg(1) })
    expect(retry.sales).toEqual([])
    expect(retry.unmet).toEqual([{ clusterId: 'factory_gate', skuId: 'noodle_cup', qty: 15, branch: 'LOST' }])
    expect(Object.keys(retry.carry).some(key => key.startsWith('deferred:'))).toBe(false)
    expect(sellOutDay({ day: 3, content, shelves: [], carry: retry.carry, rng: lcg(1) }).unmet).toEqual([])
    const restocked = sellOutDay({ day: 2, content, shelves: [shelf()], carry: first.carry, rng: lcg(1) })
    expect(total(restocked.sales)).toBe(15)
    expect(restocked.unmet).toEqual([])
  })

  it('lets a deferred need try another outlet when its original SKU shelf is absent', () => {
    const first = sellOutDay({ day: 1, content: scenario(), shelves: [], carry: {}, rng: lcg(1) })
    const content = scenario(0)
    content.skus.push({ ...content.skus[0], id: 'other_brand' })
    const result = sellOutDay({ day: 2, content, shelves: [shelf({ outletId: 'gt_factory_02', skuId: 'other_brand' })], carry: first.carry, rng: lcg(1) })
    expect(total(result.sales)).toBe(5)
    expect(total(result.unmet)).toBe(10)
    expect(result.unmet.every(item => item.branch === 'LOST')).toBe(true)
  })

  it('keeps standard-unit packing remainders across days', () => {
    const content = scenario(1)
    content.skus[0].pack.standardUnits = 3
    let carry: MarketCarry = {}
    let sold = 0
    for (let day = 1; day <= 7; day++) {
      const result = sellOutDay({ day, content, shelves: [shelf()], carry, rng: lcg(1) })
      sold += total(result.sales)
      carry = result.carry
    }
    expect(sold).toBe(2)
    expect(carry['units:factory_households:noodle_cup']).toBe(1)
  })

  it('converts substitute pack sizes without manufacturing standard units', () => {
    const { content, shelves } = stockoutScenario('C07', 2)
    const result = sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(1) })
    expect(result.sales.find(sale => sale.skuId === 'other_brand')?.qty).toBe(22)
    const standardUnits = result.sales.reduce((sum, sale) => sum + sale.qty * content.skus.find(sku => sku.id === sale.skuId)!.pack.standardUnits, 0)
    expect(standardUnits + total(result.unmet)).toBe(100)
  })

  it('conserves standard units through mixed pack sizes over 200 seeds', () => {
    for (let seed = 0; seed < 200; seed++) {
      const rng = lcg(seed)
      const demand = rng.nextInt(301)
      const content = scenario(demand)
      content.skus.push(...[2, 3].map(units => ({ ...content.skus[0], id: `pack_${units}`, pack: { ...content.skus[0].pack, standardUnits: units } })))
      const shelves = content.skus.flatMap(sku => [shelf({ skuId: sku.id, qty: rng.nextInt(31), shelfPriceVnd: rng.nextInt(20_000) + 1 }),
        shelf({ skuId: sku.id, outletId: 'gt_factory_02', qty: rng.nextInt(31), shelfPriceVnd: rng.nextInt(20_000) + 1 })])
      const result = sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(seed) })
      const units = (skuId: string) => content.skus.find(sku => sku.id === skuId)!.pack.standardUnits
      const fulfilled = result.sales.reduce((sum, sale) => sum + sale.qty * units(sale.skuId), 0)
      const unmet = result.unmet.reduce((sum, item) => sum + item.qty * units(item.skuId), 0)
      const remainder = Object.entries(result.carry).filter(([key]) => key.startsWith('units:')).reduce((sum, [, qty]) => sum + qty, 0)
      expect(fulfilled + unmet + remainder, `ERROR standard-units seed=${seed} week=1`).toBe(demand)
    }
  })

  it('shares customers between companies and confines purchases to the cohort cluster', () => {
    const content = scenario(100)
    content.clusters.push({ id: 'elsewhere', regionId: 'industrial', name: 'Elsewhere' })
    content.outlets[2].clusterId = 'elsewhere'
    const shelves = [shelf(), shelf({ supplierCompanyId: 'company_b' }), shelf({ outletId: 'gt_factory_03', shelfPriceVnd: 1 })]
    const result = sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(1) })
    expect(result.sales.map(sale => sale.qty)).toEqual([50, 50])
    expect(result.sales.every(sale => sale.outletId === 'gt_factory_01')).toBe(true)
  })

  it('respects the weekly envelope and never resets a zero wallet midweek', () => {
    const content = scenario(10)
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 24_000
    const first = sellOutDay({ day: 1, content, shelves: [shelf()], carry: {}, rng: lcg(1) })
    expect(total(first.sales)).toBe(2)
    expect(total(first.unmet)).toBe(8)
    const second = sellOutDay({ day: 2, content, shelves: [shelf()], carry: first.carry, rng: lcg(1) })
    expect(second.sales).toEqual([])
    expect(total(second.unmet)).toBe(10)
    const nextWeek = sellOutDay({ day: 8, content, shelves: [shelf()], carry: second.carry, rng: lcg(1) })
    expect(total(nextWeek.sales)).toBe(2)
  })

  it('aggregates identical shelf fragments instead of increasing their choice weight', () => {
    const content = scenario()
    const shelves = [shelf({ qty: 500 }), shelf({ supplierCompanyId: 'company_b', qty: 500 })]
    const result = sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(1) })
    expect(sellOutDay({ day: 1, content, shelves: [shelf({ qty: 200 }), shelf({ qty: 300 }), shelves[1]], carry: {}, rng: lcg(1) })).toEqual(result)
  })

  it('rejects bad quantities, unknown references, and unsafe household economics', () => {
    const content = scenario()
    const run = (shelves: ShelfStock[]) => sellOutDay({ day: 1, content, shelves, carry: {}, rng: lcg(1) })
    expect(() => run([shelf({ qty: -1 })])).toThrow()
    expect(() => run([shelf({ qty: 0.5 })])).toThrow()
    expect(() => run([shelf({ outletId: 'missing' })])).toThrow()
    expect(() => run([shelf({ shelfPriceVnd: Number.MAX_SAFE_INTEGER + 1 })])).toThrow()
    content.cohorts[0].count = 2
    content.cohorts[0].weeklyEnvelopeVnd.C07 = Number.MAX_SAFE_INTEGER
    expect(() => run([shelf()])).toThrow()
  })
})
